import { getBoardIds } from '../config/boards';
import { Router } from 'express';
import { prisma } from '../db';
import dotenv from 'dotenv';
import { writeToTrello } from '../services/writeToTrello';

dotenv.config();

const API_KEY = process.env.TRELLO_API_KEY;
const API_TOKEN = process.env.TRELLO_API_TOKEN;

export const kanbanRouter = Router();

// Retain old boards for recovery without exposing them to the kiosk.
function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id);
}

function configured(id: unknown): id is string {
  return validId(id) && Object.values(getBoardIds()).includes(id);
}

async function columnBoard(id: unknown) {
  if (!validId(id)) return;
  const column = await prisma.listColumn.findUnique({ where: { id }, select: { boardId: true } });
  if (configured(column?.boardId)) return column.boardId;
}

async function taskBoard(id: unknown) {
  if (!validId(id)) return;
  const task = await prisma.task.findUnique({ where: { id }, select: { columnId: true } });
  return columnBoard(task?.columnId);
}

// Card/list IDs outlive a board move. Recheck ownership before a remote write,
// even when sync has not yet refreshed the cached association.
async function stillOnBoard(resource: 'cards' | 'lists', id: string, boardId?: string) {
  if (!boardId || !validId(id) || !API_KEY || !API_TOKEN) return false;
  const query = new URLSearchParams({ fields: 'idBoard,closed', key: API_KEY, token: API_TOKEN });
  try {
    const response = await fetch(`https://api.trello.com/1/${resource}/${id}?${query}`, {
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 200) return false;
    const item = await response.json();
    return item?.id === id && item.idBoard === boardId && item.closed === false;
  } catch {
    return false;
  }
}

// Get focus items (tasks in 'Doing' column of TODO board)
kanbanRouter.get('/focus', async (req, res) => {
  const todoBoardId = getBoardIds().todo;
  if (!todoBoardId) {
    console.warn('[Focus Items] TRELLO_BOARD_TODO_ID is not configured');
    return res.json([]);
  }
  try {
    const doingCol = await prisma.listColumn.findFirst({
      where: {
        boardId: todoBoardId,
        OR: [
          { title: 'Doing' },
          { title: 'doing' }
        ]
      }
    });

    if (!doingCol) {
      console.warn('[Focus Items] Could not find a column named "Doing" or "doing" on TODO board');
      return res.json([]);
    }

    const tasks = await prisma.task.findMany({
      where: { columnId: doingCol.id },
      orderBy: { order: 'asc' }
    });
    res.json(tasks);
  } catch (error) {
    console.error('[Focus Items] Failed to fetch tasks');
    res.status(500).json({ error: 'Failed to fetch focus tasks' });
  }
});

// Get board data by Board ID
kanbanRouter.get('/:boardId', async (req, res) => {
  const { boardId } = req.params;
  if (!configured(boardId)) return res.sendStatus(404);
  try {
    const columns = await prisma.listColumn.findMany({
      where: { boardId },
      include: {
        tasks: {
          orderBy: { order: 'asc' },
        },
      },
      orderBy: { order: 'asc' },
    });
    res.json(columns);
  } catch (error) {
    console.error('[Kanban] Board read failed');
    res.status(500).json({ error: 'Failed to fetch kanban data' });
  }
});

// Card Endpoints
kanbanRouter.post('/card', async (req, res) => {
  const { columnId, content } = req.body;
  if (!await stillOnBoard('lists', columnId, await columnBoard(columnId))) return res.sendStatus(404);
  try {
    const response = await writeToTrello(`https://api.trello.com/1/cards?idList=${columnId}&name=${encodeURIComponent(content)}&pos=bottom&key=${API_KEY}&token=${API_TOKEN}`, 'POST');
    const card = await response.json();
    
    // Save locally
    const newTask = await prisma.task.create({
      data: {
        id: card.id,
        content: card.name,
        order: card.pos,
        columnId: card.idList
      }
    });
    res.json(newTask);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create card' });
  }
});

kanbanRouter.put('/card/:id', async (req, res) => {
  const { id } = req.params;
  const { content } = req.body;
  if (!await stillOnBoard('cards', id, await taskBoard(id))) return res.sendStatus(404);
  try {
    await writeToTrello(`https://api.trello.com/1/cards/${id}?name=${encodeURIComponent(content)}&key=${API_KEY}&token=${API_TOKEN}`, 'PUT');
    
    const updated = await prisma.task.update({
      where: { id },
      data: { content }
    });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update card' });
  }
});

kanbanRouter.delete('/card/:id', async (req, res) => {
  const { id } = req.params;
  if (!await stillOnBoard('cards', id, await taskBoard(id))) return res.sendStatus(404);
  try {
    await writeToTrello(`https://api.trello.com/1/cards/${id}?key=${API_KEY}&token=${API_TOKEN}`, 'DELETE');
    await prisma.task.delete({ where: { id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete card' });
  }
});

kanbanRouter.put('/card/:id/complete', async (req, res) => {
  const { id } = req.params;
  const { completed } = req.body;
  if (typeof completed !== 'boolean' || !await stillOnBoard('cards', id, await taskBoard(id))) return res.sendStatus(404);
  try {
    await writeToTrello(`https://api.trello.com/1/cards/${id}?dueComplete=${completed}&key=${API_KEY}&token=${API_TOKEN}`, 'PUT');
    
    const updated = await prisma.task.update({
      where: { id },
      data: { completed }
    });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Failed to toggle completion' });
  }
});

kanbanRouter.put('/move', async (req, res) => {
  const { taskId, destinationColumnId, newOrder } = req.body;
  const board = await taskBoard(taskId);
  if (!board || board !== await columnBoard(destinationColumnId)
    || !await stillOnBoard('lists', destinationColumnId, board)
    || !await stillOnBoard('cards', taskId, board)) return res.sendStatus(404);
  try {
    const destTasks = await prisma.task.findMany({
      where: { columnId: destinationColumnId },
      orderBy: { order: 'asc' }
    });
    
    let pos = 0;
    if (destTasks.length === 0) {
      pos = 65536;
    } else if (newOrder === 0) {
      pos = destTasks[0].order / 2;
    } else if (newOrder >= destTasks.length) {
      pos = destTasks[destTasks.length - 1].order + 65536;
    } else {
      const prev = destTasks[newOrder - 1].order;
      const next = destTasks[newOrder].id === taskId && destTasks.length > newOrder + 1 
          ? destTasks[newOrder + 1].order 
          : destTasks[newOrder].order;
      pos = (prev + next) / 2;
    }

    await writeToTrello(`https://api.trello.com/1/cards/${taskId}?idList=${destinationColumnId}&pos=${pos}&key=${API_KEY}&token=${API_TOKEN}`, 'PUT');

    await prisma.task.update({
       where: { id: taskId },
       data: { columnId: destinationColumnId, order: pos },
    });
    res.json({ success: true, pos });
  } catch (error) {
    res.status(500).json({ error: 'Failed to move task' });
  }
});

// List Endpoints
kanbanRouter.post('/column', async (req, res) => {
  const { title, boardId } = req.body;
  if (!configured(boardId)) return res.sendStatus(404);
  try {
    const response = await writeToTrello(`https://api.trello.com/1/lists?name=${encodeURIComponent(title)}&idBoard=${boardId}&pos=bottom&key=${API_KEY}&token=${API_TOKEN}`, 'POST');
    const list = await response.json();
    
    const newCol = await prisma.listColumn.create({
      data: {
        id: list.id,
        title: list.name,
        order: list.pos,
        boardId: boardId
      }
    });
    res.json(newCol);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create column' });
  }
});

kanbanRouter.put('/column/:id/color', async (req, res) => {
  const { id } = req.params;
  const { color } = req.body;
  if (!await columnBoard(id)) return res.sendStatus(404);
  try {
    const updated = await prisma.listColumn.update({
      where: { id },
      data: { color }
    });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update column color' });
  }
});

kanbanRouter.delete('/column/:id', async (req, res) => {
  const { id } = req.params;
  if (!await stillOnBoard('lists', id, await columnBoard(id))) return res.sendStatus(404);
  try {
    await writeToTrello(`https://api.trello.com/1/lists/${id}/closed?value=true&key=${API_KEY}&token=${API_TOKEN}`, 'PUT');
    await prisma.listColumn.delete({ where: { id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to archive column' });
  }
});

kanbanRouter.get('/urgent/:boardId', async (req, res) => {
  const { boardId } = req.params;
  if (!configured(boardId)) return res.sendStatus(404);
  try {
    const firstCol = await prisma.listColumn.findFirst({
      where: { boardId },
      orderBy: { order: 'asc' }
    });
    
    if (!firstCol) return res.json([]);
    
    const tasks = await prisma.task.findMany({
      where: { columnId: firstCol.id },
      orderBy: { order: 'asc' },
      take: 3,
    });
    res.json(tasks);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch urgent tasks' });
  }
});
