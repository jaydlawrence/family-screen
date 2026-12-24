import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { prisma } from './db';
import { photosRouter } from './routes/photos';
import { kanbanRouter } from './routes/kanban';
import { calendarRouter } from './routes/calendar';
import { weatherRouter } from './routes/weather';
import { systemRouter } from './routes/system';
import { mealsRouter } from './routes/meals';
import { pocketMoneyRouter } from './routes/pocketMoney';
import { syncTrello } from './services/trelloSync';
import { syncGoogleCalendar } from './services/googleCalendarSync';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || '3005');
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('PORT must be an integer from 1 to 65535');
}

app.use((req, res, next) => {
  const host = req.get('host') ?? '';
  const origin = req.get('origin');
  if (!/^(?:localhost|127\.0\.0\.1)(?::[0-9]+)?$/i.test(host)
    || (origin !== undefined && origin !== `http://${host}`)
    || req.get('sec-fetch-site') === 'cross-site') {
    res.status(403).json({ error: 'Local requests only' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});
app.use(express.json());

app.get('/api/health', async (req, res) => {
  try {
    await prisma.systemConfig.findFirst({ select: { key: true } });
    const invocation = process.env.INVOCATION_ID;
    if (invocation && /^[a-f0-9]{32}$/.test(invocation)) {
      res.setHeader('X-Family-Screen-Instance', invocation);
    }
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

app.use('/api/kanban', kanbanRouter);
app.use('/api/calendar', calendarRouter);
app.use('/api/weather', weatherRouter);
app.use('/api/system', systemRouter);
app.use('/api/meals', mealsRouter);
app.use('/api/pocket-money', pocketMoneyRouter);
app.use('/photos', photosRouter);
app.use('/photos', (_req, res) => { res.sendStatus(404); });
app.use(express.static(path.join(__dirname, '../../client/dist')));

// Express' development error page and logger can include paths and request data.
const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) return res.end();
  const status = error?.status;
  res.status(Number.isInteger(status) && status >= 400 && status < 500 ? status : 500)
    .json({ error: 'Request failed' });
};
app.use(handleError);

function startSyncLoop(sync: () => Promise<void>, intervalMs: number, provider: string) {
  async function run() {
    try {
      await sync();
    } catch {
      console.error(`[${provider} Sync] Scheduled sync failed`);
    }

    setTimeout(run, intervalMs);
  }

  void run();
}

app.listen(port, '127.0.0.1', () => {
  console.log(`Server is running on http://127.0.0.1:${port}`);
  startSyncLoop(syncTrello, 5_000, 'Trello');
  startSyncLoop(syncGoogleCalendar, 30_000, 'Google Calendar');
});
