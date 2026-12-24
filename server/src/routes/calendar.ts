import { Router } from 'express';
import { getCalendarConfig } from '../config/calendars';
import { prisma } from '../db';

export const calendarRouter = Router();

const MINUTES_PER_DAY = 24 * 60;

function localMidnight(date: Date, daysLater = 0): Date {
  const midnight = new Date(date);
  midnight.setDate(midnight.getDate() + daysLater);
  midnight.setHours(0, 0, 0, 0);
  return midnight;
}

function dateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${month}-${day}`;
}

function weekStart(input: unknown): Date | undefined {
  if (input === undefined || input === '') return localMidnight(new Date());
  if (typeof input !== 'string') return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [year, month, day] = input.split('-').map(Number);
    const local = new Date(0);
    local.setFullYear(year, month - 1, day);
    local.setHours(0, 0, 0, 0);
    return dateKey(local) === input ? local : undefined;
  }

  const date = new Date(input);
  return Number.isFinite(date.getTime()) ? localMidnight(date) : undefined;
}

function eventsTouching(from: Date, until: Date) {
  const { calendarIds } = getCalendarConfig();
  return prisma.calendarEvent.findMany({
    where: { calendarId: { in: calendarIds }, start: { lt: until }, end: { gte: from } },
    orderBy: [{ start: 'asc' }, { publicId: 'asc' }],
    select: { publicId: true, title: true, start: true, end: true, isAllDay: true, color: true },
  });
}

type Event = Awaited<ReturnType<typeof eventsTouching>>[number];

function overlapsDay(event: Event, from: Date, until: Date) {
  if (event.start >= until) return false;
  // Google can return a timed event with a zero-length interval.
  if (!event.isAllDay && event.start.getTime() === event.end.getTime()) return event.start >= from;
  return event.end > from && event.end > event.start;
}

function eventLabel(event: Event, dayStart: Date) {
  return {
    id: event.publicId,
    title: event.title,
    time: event.isAllDay ? 'All Day' : event.start < dayStart ? 'Continued'
      : event.start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    color: event.color || 'bg-calendar-blueberry text-calendar-blueberry-text',
  };
}

function wallMinute(date: Date) {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

calendarRouter.get('/today', async (req, res) => {
  try {
    const start = localMidnight(new Date());
    const end = localMidnight(start, 1);
    const events = await eventsTouching(start, end);
    res.json(events.filter(event => overlapsDay(event, start, end)).map(event => eventLabel(event, start)));
  } catch {
    res.status(500).json({ error: 'Failed to fetch today\'s events' });
  }
});

calendarRouter.get('/week', async (req, res) => {
  const start = weekStart(req.query.start);
  if (!start) {
    res.status(400).json({ error: 'Invalid week start' });
    return;
  }

  try {
    const until = localMidnight(start, 7);
    const events = await eventsTouching(start, until);
    const segments = [];
    for (let dayStart = start; dayStart < until; dayStart = localMidnight(dayStart, 1)) {
      const dayEnd = localMidnight(dayStart, 1);
      const date = dateKey(dayStart);
      const day = dayStart.toLocaleDateString([], { weekday: 'long' });
      for (const event of events) {
        if (!overlapsDay(event, dayStart, dayEnd)) continue;
        const segmentStart = event.start > dayStart ? event.start : dayStart;
        const segmentEnd = event.end < dayEnd ? event.end : dayEnd;
        const startMinute = event.isAllDay ? 0 : wallMinute(segmentStart);
        const endAtMidnight = segmentEnd.getTime() === dayEnd.getTime();
        // The grid uses civil clock labels. During a repeated hour an event
        // can end at an earlier wall time, so keep its start and show a marker.
        const endMinute = event.isAllDay || endAtMidnight ? MINUTES_PER_DAY
          : Math.max(startMinute, wallMinute(segmentEnd));
        segments.push({
          ...eventLabel(event, dayStart),
          day,
          date,
          startMinute,
          endMinute,
          duration: event.isAllDay ? 24 : (segmentEnd.getTime() - segmentStart.getTime()) / (1000 * 60 * 60),
          isAllDay: event.isAllDay,
        });
      }
    }
    res.json(segments);
  } catch {
    res.status(500).json({ error: 'Failed to fetch week\'s events' });
  }
});
