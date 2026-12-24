import { Router } from 'express';
import dotenv from 'dotenv';
import { getBoardIds } from '../config/boards';
import { listPhotos } from './photos';
import { prisma } from '../db';
import { syncTrello, trelloStatus } from '../services/trelloSync';
import { syncGoogleCalendar, googleCalendarStatus } from '../services/googleCalendarSync';

dotenv.config();

export const systemRouter = Router();

systemRouter.get('/status', async (req, res) => {
  try {
    const [trello, googleCalendar] = await Promise.all([
      trelloStatus(), googleCalendarStatus(), prisma.systemConfig.findFirst({ select: { key: true } }),
    ]);
    res.json({
      database: { connected: true, type: 'SQLite' },
      trello,
      googleCalendar,
      mealPlan: {
        connected: !!(process.env.GOOGLE_APPLICATION_CREDENTIALS && process.env.GOOGLE_MEAL_PLAN_SHEET_ID),
        details: 'Sheets API',
      },
      weather: {
        connected: !!process.env.OPENWEATHER_API_KEY,
        details: process.env.WEATHER_CITY || 'Austin, TX',
      },
    });
  } catch {
    res.status(503).json({ error: 'System status unavailable' });
  }
});

systemRouter.post('/sync', async (req, res) => {
  const results = await Promise.allSettled([syncTrello(), syncGoogleCalendar()]);
  if (results.some(result => result.status === 'rejected')) {
    res.status(500).json({ error: 'Sync failed' });
    return;
  }
  res.json({ success: true });
});

systemRouter.get('/display-name', (_req, res) => {
  res.json({ displayName: process.env.FAMILY_DISPLAY_NAME?.trim() || 'Our Family' });
});

systemRouter.get('/boards', (_req, res) => {
  res.json(getBoardIds());
});

systemRouter.get('/photos', async (_req, res) => {
  try {
    res.json(await listPhotos());
  } catch {
    res.status(500).json({ error: 'Failed to read photos' });
  }
});
