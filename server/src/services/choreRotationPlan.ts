import { randomUUID } from 'node:crypto';

type BoardCard = {
  id: string;
  name: string;
  idList: string;
  dueComplete?: boolean;
  closed?: boolean;
  desc?: string;
  dateLastActivity?: string;
};

type BoardList = { id: string; name: string; closed?: boolean };

type RotationStep =
  | { kind: 'create'; listId: string; name: string; marker: string }
  | { kind: 'delete' | 'reset'; card: BoardCard };

export type RotationPlan = {
  boardId: string;
  day: string;
  steps: RotationStep[];
  next: number;
  inFlight: boolean;
};

export type RotationBoard = { cards: BoardCard[]; lists: BoardList[] };

function isNamedItem(value: unknown): value is { id: string; name: string; closed?: boolean } {
  if (!value || typeof value !== 'object' || !('id' in value) || !('name' in value)) return false;
  return typeof value.id === 'string' && !!value.id && typeof value.name === 'string'
    && (!('closed' in value) || typeof value.closed === 'boolean');
}

function isCard(value: unknown): value is BoardCard {
  return isNamedItem(value) && 'idList' in value && typeof value.idList === 'string' && !!value.idList
    && (!('desc' in value) || typeof value.desc === 'string')
    && (!('dueComplete' in value) || typeof value.dueComplete === 'boolean')
    && (!('dateLastActivity' in value) || typeof value.dateLastActivity === 'string');
}

export function rotationBoard(cards: unknown, lists: unknown): RotationBoard {
  if (!Array.isArray(cards) || !cards.every(isCard) || !Array.isArray(lists) || !lists.every(isNamedItem)) {
    throw new Error('Trello returned an unusable rotation snapshot');
  }
  return { cards, lists };
}

export function buildRotationPlan(
  board: RotationBoard,
  boardId: string,
  day: string,
  weekday: string,
  assignments: Record<string, Record<string, string>>,
): RotationPlan {
  const steps: RotationStep[] = [];
  for (const card of board.cards) {
    if (card.closed) continue;
    const { id, idList, name, dateLastActivity } = card;
    const source = { id, idList, name, dateLastActivity };
    if (name.startsWith('🔄') || name.startsWith('[Rotating]') || Object.hasOwn(assignments, name)) {
      steps.push({ kind: 'delete', card: source });
    } else if (card.dueComplete) {
      steps.push({ kind: 'reset', card: source });
    }
  }
  for (const [chore, days] of Object.entries(assignments)) {
    const assignee = days[weekday];
    if (!assignee) continue;
    const list = board.lists.find(item => !item.closed && item.name.toLowerCase() === assignee.toLowerCase());
    if (!list) continue;
    steps.push({
      kind: 'create', listId: list.id, name: `🔄 ${chore}`,
      marker: `Family screen rotation reference: ${randomUUID()}`,
    });
  }
  return { boardId, day, steps, next: 0, inFlight: false };
}

export function readRotationPlan(value: string): RotationPlan {
  const plan: RotationPlan | null = JSON.parse(value);
  if (!plan || typeof plan.boardId !== 'string' || typeof plan.day !== 'string'
    || !Number.isInteger(plan.next) || plan.next < 0 || typeof plan.inFlight !== 'boolean'
    || !Array.isArray(plan.steps) || plan.next > plan.steps.length
    || (plan.inFlight && plan.next === plan.steps.length)
    || !plan.steps.every(step =>
      step?.kind === 'create'
        ? typeof step.listId === 'string' && !!step.listId && typeof step.name === 'string' && !!step.name
          && typeof step.marker === 'string' && step.marker.startsWith('Family screen rotation reference: ')
        : (step?.kind === 'delete' || step?.kind === 'reset') && isCard(step.card),
    )) {
    throw new Error('Stored chore rotation plan is invalid');
  }
  return plan;
}

export function rotationStepState(step: RotationStep, board: RotationBoard, inFlight: boolean, resuming: boolean) {
  if (step.kind === 'create') {
    const matches = board.cards.filter(card => card.desc?.split(/\r?\n/).includes(step.marker));
    if (matches.length > 1) return 'uncertain';
    if (matches.length === 1) return 'done';
    const targetOpen = board.lists.some(list => list.id === step.listId && !list.closed);
    return inFlight || !targetOpen ? 'uncertain' : 'ready';
  }

  const card = board.cards.find(item => item.id === step.card.id);
  if (!card) return 'missing';
  if (card.closed || (step.kind === 'reset' && card.dueComplete === false)) return 'done';
  if (inFlight) return 'uncertain';
  if (card.name !== step.card.name || card.idList !== step.card.idList) return 'done';
  if (resuming && (!Number.isFinite(Date.parse(card.dateLastActivity ?? ''))
    || !Number.isFinite(Date.parse(step.card.dateLastActivity ?? '')))) return 'uncertain';
  if (card.dateLastActivity !== step.card.dateLastActivity) return 'done';
  if (step.kind === 'reset' && card.dueComplete !== true) return 'uncertain';
  return 'ready';
}
