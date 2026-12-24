import { getBoardIds } from '../config/boards';
import { prisma } from '../db';
import dotenv from 'dotenv';
import { trackSync } from './syncStatus';
import { rotateChoresIfNeeded } from './choreService';

dotenv.config();

const API_KEY = process.env.TRELLO_API_KEY ?? '';
const API_TOKEN = process.env.TRELLO_API_TOKEN ?? '';

// Trello caps collection reads at 1,000. A full page is not proof of a complete board.
const COLLECTION_LIMIT = 1000;

type List = { id: string; name: string; pos: number; closed?: boolean };
type Card = List & { idList: string; idMembers?: string[]; dueComplete?: boolean };
type Snapshot = {
  boardId: string;
  lists: List[];
  cards: Card[];
  archivedListIds: Set<string>;
  retainedListIds: Set<string>;
  retiredOwners: Map<string, string>;
};

function readCache(client: Pick<typeof prisma, 'listColumn'>, boardIds: string[]) {
  return client.listColumn.findMany({
    where: { boardId: { in: boardIds } },
    orderBy: { id: 'asc' },
    include: { tasks: { orderBy: { id: 'asc' } } },
  });
}

type CachedList = Awaited<ReturnType<typeof readCache>>[number];

function isList(value: unknown): value is List {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && !!item.id && typeof item.name === 'string'
    && typeof item.pos === 'number' && Number.isFinite(item.pos)
    && (item.closed === undefined || typeof item.closed === 'boolean');
}

function isCard(value: unknown): value is Card {
  return isList(value) && 'idList' in value && typeof value.idList === 'string' && !!value.idList
    && (!('idMembers' in value) || (Array.isArray(value.idMembers) && value.idMembers.every(id => typeof id === 'string')))
    && (!('dueComplete' in value) || typeof value.dueComplete === 'boolean');
}

function isComplete<T extends { id: string }>(value: unknown, check: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.length < COLLECTION_LIMIT && value.every(check)
    && new Set(value.map(item => item.id)).size === value.length;
}

async function readTrello(url: string): Promise<unknown> {
  const response = await fetch(url, { redirect: 'error' });
  if (response.status !== 200 || response.headers.has('content-range')
    || /rel="?next"?/i.test(response.headers.get('link') ?? '')) {
    throw new Error('Trello response was unsuccessful or partial');
  }
  return response.json();
}

async function readBoard(boardId: string, credentials: URLSearchParams): Promise<Snapshot> {
  const url = `https://api.trello.com/1/boards/${encodeURIComponent(boardId)}`;
  const lists = await readTrello(`${url}/lists?filter=all&${credentials}`);
  if (!isComplete(lists, isList)) throw new Error('Incomplete Trello list collection');
  const cards = await readTrello(`${url}/cards?filter=visible&limit=${COLLECTION_LIMIT}&${credentials}`);
  if (!isComplete(cards, isCard)) throw new Error('Incomplete Trello card collection');

  const knownLists = new Set(lists.map(list => list.id));
  if (cards.some(card => !card.closed && !knownLists.has(card.idList))) {
    throw new Error('Trello returned a card whose list was missing');
  }

  const openLists = lists.filter(list => !list.closed);
  const openListIds = new Set(openLists.map(list => list.id));
  return {
    boardId,
    lists: openLists,
    cards: cards.filter(card => !card.closed && openListIds.has(card.idList)),
    archivedListIds: new Set(lists.filter(list => list.closed).map(list => list.id)),
    retainedListIds: new Set(),
    retiredOwners: new Map(),
  };
}

function conflictingBoards(snapshots: Snapshot[]): Set<string> {
  const conflicts = new Set<string>();
  for (const collection of ['lists', 'cards'] as const) {
    const owners = new Map<string, string>();
    for (const snapshot of snapshots) {
      for (const item of snapshot[collection]) {
        const prior = owners.get(item.id);
        if (prior !== undefined) {
          conflicts.add(prior);
          conflicts.add(snapshot.boardId);
        }
        owners.set(item.id, snapshot.boardId);
      }
    }
  }
  return conflicts;
}

async function verifyMissingLists(
  snapshots: Snapshot[],
  before: CachedList[],
  unavailable: Set<string>,
  configured: Map<string, string>,
  credentials: URLSearchParams,
) {
  const observedIds = new Set(snapshots.flatMap(snapshot => snapshot.lists.map(list => list.id)));
  for (const snapshot of snapshots) {
    if (unavailable.has(snapshot.boardId)) continue;
    for (const list of before) {
      if (list.boardId !== snapshot.boardId || observedIds.has(list.id) || snapshot.archivedListIds.has(list.id)) continue;
      // A missing list can have moved between reads. Only an explicit archive lets us
      // remove its local color. An inaccessible list may still exist on another board.
      try {
        const url = `https://api.trello.com/1/lists/${encodeURIComponent(list.id)}?fields=id,idBoard,closed&${credentials}`;
        const value = await readTrello(url);
        if (value && typeof value === 'object' && 'id' in value && value.id === list.id
          && 'idBoard' in value && typeof value.idBoard === 'string' && value.idBoard
          && 'closed' in value && typeof value.closed === 'boolean') {
          if (value.closed) {
            snapshot.archivedListIds.add(list.id);
            continue;
          }
          if (!configured.has(value.idBoard)) {
            snapshot.retiredOwners.set(list.id, value.idBoard);
            continue;
          }
          if (value.idBoard !== snapshot.boardId) {
            unavailable.add(value.idBoard);
            unavailable.add(snapshot.boardId);
            break;
          }
        }
      } catch {
        // Keep this list when a direct lookup cannot confirm the archive.
      }
      snapshot.retainedListIds.add(list.id);
    }
  }
}

function linkedBoards(snapshots: Snapshot[], cache: CachedList[]): [string, string][] {
  const listOwners = new Map(cache.map(list => [list.id, list.boardId]));
  const cardOwners = new Map(cache.flatMap(list => list.tasks.map(card => [card.id, list.boardId] as const)));
  const links: [string, string][] = [];
  for (const snapshot of snapshots) {
    for (const [items, owners] of [[snapshot.lists, listOwners], [snapshot.cards, cardOwners]] as const) {
      for (const item of items) {
        const previous = owners.get(item.id);
        if (previous && previous !== snapshot.boardId) links.push([previous, snapshot.boardId]);
      }
    }
  }
  return links;
}

function* idBatches(ids: string[]) {
  // Leave room for the board filter under SQLite's query parameter limit.
  const batchSize = 500;
  for (let offset = 0; offset < ids.length; offset += batchSize) {
    yield ids.slice(offset, offset + batchSize);
  }
}

async function applyBoards(snapshots: Snapshot[], unavailable: Set<string>, before: CachedList[]): Promise<number> {
  return prisma.$transaction(async tx => {
    const current = await readCache(tx, [...new Set([...snapshots.map(snapshot => snapshot.boardId), ...unavailable])]);
    for (const { boardId } of snapshots) {
      // A confirmed API write can change the cache while these snapshots are being collected.
      const prior = before.filter(list => list.boardId === boardId);
      const now = current.filter(list => list.boardId === boardId);
      if (JSON.stringify(prior) !== JSON.stringify(now)) unavailable.add(boardId);
    }

    // Hold both ends of any observed move when either cache cannot be refreshed.
    const links = linkedBoards(snapshots, current);
    let count: number;
    do {
      count = unavailable.size;
      for (const [source, destination] of links) {
        if (unavailable.has(source) || unavailable.has(destination)) {
          unavailable.add(source);
          unavailable.add(destination);
        }
      }
    } while (unavailable.size > count);
    const remaining = snapshots.filter(snapshot => !unavailable.has(snapshot.boardId));

    // Apply every accepted snapshot before cleanup so a list moving between refreshed
    // boards retains its local color, and its cards can move without a cascading delete.
    for (const { boardId, lists, cards } of remaining) {
      for (const list of lists) {
        const data = { title: list.name, order: list.pos, boardId };
        await tx.listColumn.upsert({ where: { id: list.id }, update: data, create: { id: list.id, ...data } });
      }
      for (const card of cards) {
        const data = {
          content: card.name, order: card.pos, columnId: card.idList,
          assignee: card.idMembers?.[0] ?? null, completed: card.dueComplete ?? false,
        };
        await tx.task.upsert({ where: { id: card.id }, update: data, create: { id: card.id, ...data } });
      }
    }
    for (const { boardId, archivedListIds, retainedListIds, retiredOwners, cards } of remaining) {
      // Keep confirmed moves and their cached tasks for recovery outside the active board.
      for (const [id, owner] of retiredOwners) {
        await tx.listColumn.updateMany({ where: { id, boardId }, data: { boardId: owner } });
      }
      const cachedCards = await tx.task.findMany({ where: { column: { boardId } }, select: { id: true, columnId: true } });
      const seenCards = new Set(cards.map(card => card.id));
      const staleCards = cachedCards
        .filter(card => !seenCards.has(card.id) && !retainedListIds.has(card.columnId))
        .map(card => card.id);
      for (const ids of idBatches(staleCards)) {
        await tx.task.deleteMany({ where: { column: { boardId }, id: { in: ids } } });
      }
      for (const ids of idBatches([...archivedListIds])) {
        await tx.listColumn.deleteMany({ where: { boardId, id: { in: ids }, tasks: { none: {} } } });
      }
    }
    return remaining.length;
  });
}

const activeBoards = new Map(Object.entries(getBoardIds()).flatMap(([name, id]) => id ? [[id, name] as const] : []));
const boardIds = [...activeBoards.keys()];

export const { sync: syncTrello, status: trelloStatus } = trackSync({
  provider: 'trello',
  feedIds: boardIds,
  configured: !!(API_KEY && API_TOKEN && boardIds.length),
  staleAfterMs: 60_000,
  hasCache: async (ids, scope) => !!(await prisma.listColumn.findFirst({
    where: { boardId: { in: scope === 'within' ? ids : boardIds.filter(id => !ids.includes(id)) } },
    select: { id: true },
  })),
  run: runTrelloSync,
});

async function runTrelloSync() {
  const rotationSucceeded = await rotateChoresIfNeeded();
  const before = await readCache(prisma, boardIds);
  const credentials = new URLSearchParams({ key: API_KEY, token: API_TOKEN });
  const snapshots: Snapshot[] = [];
  const unavailable = new Set<string>();
  for (const [boardId, name] of activeBoards) {
    try {
      snapshots.push(await readBoard(boardId, credentials));
    } catch {
      console.error(`[Trello Sync] Kept cached data for ${name}: board read failed or was incomplete.`);
      unavailable.add(boardId);
    }
  }

  for (const id of conflictingBoards(snapshots)) unavailable.add(id);
  const accepted = snapshots.filter(snapshot => !unavailable.has(snapshot.boardId));
  await verifyMissingLists(accepted, before, unavailable, activeBoards, credentials);
  const count = accepted.length ? await applyBoards(accepted, unavailable, before) : 0;
  console.log(`[Trello Sync] Refreshed ${count} of ${activeBoards.size} configured boards.`);

  const hasRetainedLists = accepted.some(snapshot => snapshot.retainedListIds.size > 0);
  if (!rotationSucceeded || count < activeBoards.size || hasRetainedLists) throw new Error('Trello sync is incomplete');
}
