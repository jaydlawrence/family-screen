import { createHash } from 'node:crypto';
import { prisma } from '../db';
import { shareActiveSync } from './shareActiveSync';

type History = {
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  failed: boolean;
};

const emptyHistory: History = { lastSuccessAt: null, lastFailureAt: null, failed: false };

function timestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value ? value : null;
}

async function readHistory(key: string): Promise<History> {
  const row = await prisma.systemConfig.findUnique({ where: { key } });
  try {
    const saved = JSON.parse(row?.value ?? 'null');
    return {
      lastSuccessAt: timestamp(saved?.lastSuccessAt),
      lastFailureAt: timestamp(saved?.lastFailureAt),
      failed: saved?.failed === true,
    };
  } catch {
    return emptyHistory;
  }
}

export function trackSync(options: {
  provider: 'trello' | 'calendar';
  feedIds: string[];
  configured: boolean;
  staleAfterMs: number;
  hasCache: (ids: string[], scope: 'within' | 'outside') => Promise<boolean>;
  run: () => Promise<void>;
}) {
  const { provider, feedIds, configured, staleAfterMs, hasCache, run } = options;
  const scope = createHash('sha256').update(JSON.stringify([...new Set(feedIds)].sort())).digest('hex');
  const key = `sync-status:${provider}:${scope}`;

  async function record(failed: boolean) {
    const previous = await readHistory(key);
    const now = new Date().toISOString();
    const value = JSON.stringify({
      lastSuccessAt: failed ? previous.lastSuccessAt : now,
      lastFailureAt: failed ? now : previous.lastFailureAt,
      failed,
    });
    await prisma.systemConfig.upsert({ where: { key }, update: { value }, create: { key, value } });
  }

  const sync = shareActiveSync(async () => {
    if (!configured) return;
    try {
      await run();
    } catch (error) {
      await record(true);
      throw error;
    }
    await record(false);
  });

  async function status() {
    if (!configured) {
      return {
        state: 'unconfigured', lastSuccessAt: null, lastFailureAt: null, stale: await hasCache([], 'outside'),
      } as const;
    }

    const [history, cached, retained] = await Promise.all([
      readHistory(key), hasCache(feedIds, 'within'), hasCache(feedIds, 'outside'),
    ]);
    const { lastSuccessAt, lastFailureAt, failed } = history;
    const overdue = !lastSuccessAt || Date.now() - Date.parse(lastSuccessAt) >= staleAfterMs;
    const stale = retained || (cached && (failed || overdue));
    const state = failed ? 'failed' : overdue ? 'waiting' : cached ? 'ready' : 'empty';
    return { state, lastSuccessAt, lastFailureAt, stale } as const;
  }

  return { sync, status };
}
