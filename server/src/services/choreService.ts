import { getBoardIds } from '../config/boards';
import { prisma } from '../db';
import { TrelloWriteError, writeToTrello } from './writeToTrello';
import {
  buildRotationPlan, readRotationPlan, rotationBoard, rotationStepState, type RotationPlan,
} from './choreRotationPlan';

const LOCAL_ROTATION_DATE_KEY = 'lastChoreRotationLocalDate';
const ROTATION_ATTEMPT_DATE_KEY = 'lastChoreRotationAttemptDate';
const ROTATION_PLAN_KEY = 'choreRotationPlan';
const LEGACY_UTC_ROTATION_DATE_KEY = 'lastChoreRotationDate';

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function readAssignments(raw: string | undefined): Record<string, Record<string, string>> {
  const assignments = JSON.parse(raw || 'null');
  // A partial schedule could delete rotating cards without recreating them.
  if (!assignments || typeof assignments !== 'object' || Array.isArray(assignments)
    || !Object.keys(assignments).length) throw new Error('Missing rotation schedule');
  for (const [chore, days] of Object.entries(assignments)) {
    if (!chore.trim() || !days || typeof days !== 'object' || Array.isArray(days)
      || Object.keys(days).length !== weekdays.length
      || !weekdays.every(day => {
        const name = (days as Record<string, unknown>)[day];
        return typeof name === 'string' && !!name.trim();
      })) throw new Error('Invalid rotation schedule');
  }
  return assignments;
}

function localDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function saveConfig(key: string, value: string) {
  return prisma.systemConfig.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}

export async function rotateChoresIfNeeded(): Promise<boolean> {
  if (process.env.TRELLO_CHORE_ROTATION_ENABLED !== 'true') return true;

  const API_KEY = process.env.TRELLO_API_KEY;
  const API_TOKEN = process.env.TRELLO_API_TOKEN;
  const CHORES_BOARD_ID = getBoardIds().chores;
  if (!API_KEY || !API_TOKEN || !CHORES_BOARD_ID) return true;

  const startedAt = new Date();
  const today = localDate(startedAt);
  const weekday = startedAt.toLocaleDateString('en-US', { weekday: 'long' });
  const lastRotation = await prisma.systemConfig.findUnique({
    where: { key: LOCAL_ROTATION_DATE_KEY },
  });

  if (lastRotation?.value === today) {
    console.log('[Chore Service] Chores already rotated today.');
    return true;
  }

  const lastAttempt = await prisma.systemConfig.findUnique({
    where: { key: ROTATION_ATTEMPT_DATE_KEY },
  });

  if (!lastRotation && lastAttempt?.value !== today) {
    const legacyRotation = await prisma.systemConfig.findUnique({
      where: { key: LEGACY_UTC_ROTATION_DATE_KEY },
    });

    if (legacyRotation) {
      // The old record only identifies a UTC day. If it overlaps today, avoid a second reset.
      const firstPossibleDay = localDate(new Date(`${legacyRotation.value}T00:00:00.000Z`));
      const lastPossibleDay = localDate(new Date(`${legacyRotation.value}T23:59:59.999Z`));
      if (firstPossibleDay <= today && today <= lastPossibleDay) {
        await saveConfig(LOCAL_ROTATION_DATE_KEY, today);
        console.log('[Chore Service] Skipping rotation for today based on the previous UTC record.');
        return true;
      }
    }
  }

  try {
    const assignments = readAssignments(process.env.CHORE_ROTATION_JSON);
    const storedPlan = await prisma.systemConfig.findUnique({ where: { key: ROTATION_PLAN_KEY } });
    const previousPlan = storedPlan && readRotationPlan(storedPlan.value);
    let plan = previousPlan?.day === today ? previousPlan : undefined;
    const resuming = !!plan;
    if (plan && plan.boardId !== CHORES_BOARD_ID) return false;
    if (!plan && lastAttempt?.value === today) return false;

    const credentials = new URLSearchParams({ key: API_KEY, token: API_TOKEN });
    const boardUrl = `https://api.trello.com/1/boards/${CHORES_BOARD_ID}`;
    const cardParams = new URLSearchParams(credentials);
    cardParams.set('fields', 'id,name,idList,dueComplete,desc,closed,dateLastActivity');
    const cardRes = await fetch(`${boardUrl}/cards?${cardParams}`);
    if (!cardRes.ok) throw new Error('Failed to fetch cards for rotation');
    const listRes = await fetch(`${boardUrl}/lists?${credentials}`);
    if (!listRes.ok) throw new Error('Failed to fetch lists for rotation');

    const board = rotationBoard(await cardRes.json(), await listRes.json());
    if (!plan) {
      for (const days of Object.values(assignments)) {
        const matching = board.lists.filter(list =>
          !list.closed && list.name.toLowerCase() === days[weekday].toLowerCase());
        if (matching.length !== 1) return false;
      }
      plan = buildRotationPlan(board, CHORES_BOARD_ID, today, weekday, assignments);
      if (plan.steps.length) {
        // Older versions only understand the date hold. They must see it with the new plan.
        await prisma.$transaction([
          saveConfig(ROTATION_ATTEMPT_DATE_KEY, today),
          saveConfig(ROTATION_PLAN_KEY, JSON.stringify(plan)),
        ]);
      }
    }

    if (!await resumeRotation(plan, board, credentials, resuming)) return false;

    await prisma.$transaction([
      saveConfig(LOCAL_ROTATION_DATE_KEY, today),
      prisma.systemConfig.deleteMany({ where: { key: ROTATION_PLAN_KEY } }),
    ]);
    console.log('[Chore Service] Chores rotation and reset completed successfully.');
    return true;
  } catch (error) {
    if (error instanceof TrelloWriteError) console.error('[Chore Service]', error.message);
    else console.error('[Chore Service] Rotation did not complete.');
    return false;
  }
}

async function resumeRotation(
  plan: RotationPlan,
  board: ReturnType<typeof rotationBoard>,
  credentials: URLSearchParams,
  resuming: boolean,
): Promise<boolean> {
  const cardsUrl = 'https://api.trello.com/1/cards';
  while (plan.next < plan.steps.length) {
    const step = plan.steps[plan.next];
    const state = rotationStepState(step, board, plan.inFlight, resuming);
    if (state === 'uncertain') return false;
    if (state === 'missing' && (step.kind === 'create'
      || !await confirmMissingStep(`${cardsUrl}/${step.card.id}?${credentials}`, step.card.id, step.kind))) {
      return false;
    }

    if (state === 'ready') {
      plan.inFlight = true;
      await saveConfig(ROTATION_PLAN_KEY, JSON.stringify(plan));
      try {
        if (step.kind === 'create') {
          const params = new URLSearchParams(credentials);
          params.set('idList', step.listId);
          params.set('name', step.name);
          params.set('desc', step.marker);
          params.set('pos', 'top');
          await writeToTrello(`${cardsUrl}?${params}`, 'POST');
        } else if (step.kind === 'delete') {
          await writeToTrello(`${cardsUrl}/${step.card.id}?${credentials}`, 'DELETE');
        } else {
          await writeToTrello(`${cardsUrl}/${step.card.id}?dueComplete=false&${credentials}`, 'PUT');
        }
      } catch (error) {
        // Trello documents 429 as a request rejected by its rate limiter.
        if (error instanceof TrelloWriteError && error.status === 429) {
          plan.inFlight = false;
          await saveConfig(ROTATION_PLAN_KEY, JSON.stringify(plan));
        }
        throw error;
      }
    }
    plan.next++;
    plan.inFlight = false;
    await saveConfig(ROTATION_PLAN_KEY, JSON.stringify(plan));
  }
  return true;
}

// An incomplete list response is not evidence that a planned card was removed.
async function confirmMissingStep(url: string, cardId: string, kind: 'delete' | 'reset'): Promise<boolean> {
  const response = await fetch(url, { redirect: 'error' });
  if (response.status === 404) return true;
  if (!response.ok) return false;
  const card = await response.json();
  return card?.id === cardId && (card.closed === true || (kind === 'reset' && card.dueComplete === false));
}
