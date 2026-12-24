import { google, type calendar_v3 } from 'googleapis';
import { prisma } from '../db';
import { getCalendarConfig } from '../config/calendars';
import { trackSync } from './syncStatus';
import path from 'path';

const { calendarIds, credentialsPath } = getCalendarConfig();

const COLOR_MAP: Record<string, string> = {
  '1': 'bg-calendar-lavender text-calendar-lavender-text',
  '2': 'bg-calendar-sage text-calendar-sage-text',
  '3': 'bg-calendar-grape text-calendar-grape-text',
  '4': 'bg-calendar-flamingo text-calendar-flamingo-text',
  '5': 'bg-calendar-banana text-calendar-banana-text',
  '6': 'bg-calendar-tangerine text-calendar-tangerine-text',
  '7': 'bg-calendar-peacock text-calendar-peacock-text',
  '8': 'bg-calendar-graphite text-calendar-graphite-text',
  '9': 'bg-calendar-blueberry text-calendar-blueberry-text',
  '10': 'bg-calendar-basil text-calendar-basil-text',
  '11': 'bg-calendar-tomato text-calendar-tomato-text',
};

type EventData = {
  title: string;
  start: Date;
  end: Date;
  isAllDay: boolean;
  color: string;
};

type Snapshot = {
  calendarId: string;
  timeZone: string;
  events: Map<string, EventData>;
  cancelled: Set<string>;
};

const READ_ACCESS = new Set(['reader', 'writerWithoutPrivateAccess', 'writer', 'owner']);
const DEFAULT_COLOR = 'bg-calendar-blueberry text-calendar-blueberry-text';
const DELETE_BATCH_SIZE = 500;

function parseLocalDate(date: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Invalid calendar date');
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    throw new Error('Invalid calendar date');
  }
  return parsed;
}

function parseTimestamp(value: string): Date {
  const pattern = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i;
  if (!pattern.test(value)) throw new Error('Invalid Google Calendar timestamp');
  const day = value.slice(0, 10);
  const check = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(check.getTime()) || check.toISOString().slice(0, 10) !== day) {
    throw new Error('Invalid Google Calendar timestamp date');
  }
  return new Date(value);
}

function parseEvent(event: calendar_v3.Schema$Event): EventData {
  let start: Date;
  let end: Date;
  const startDate = event.start?.date;
  const endDate = event.end?.date;
  const isAllDay = typeof startDate === 'string';
  if (isAllDay && typeof endDate === 'string' && !event.start?.dateTime && !event.end?.dateTime) {
    start = parseLocalDate(startDate);
    end = parseLocalDate(endDate);
  } else if (!isAllDay && !event.end?.date
    && typeof event.start?.dateTime === 'string' && typeof event.end?.dateTime === 'string') {
    start = parseTimestamp(event.start.dateTime);
    end = parseTimestamp(event.end.dateTime);
  } else {
    throw new Error('Incomplete calendar event dates');
  }

  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start
    || (isAllDay && end.getTime() === start.getTime())) {
    throw new Error('Invalid calendar event interval');
  }
  return {
    title: event.summary || 'Untitled event',
    start,
    end,
    isAllDay,
    color: COLOR_MAP[event.colorId ?? ''] ?? DEFAULT_COLOR,
  };
}

async function readCalendar(calendar: calendar_v3.Calendar, calendarId: string, from: Date, until: Date): Promise<Snapshot> {
  const events = new Map<string, EventData>();
  const cancelled = new Set<string>();
  const seenTokens = new Set<string>();
  let pageToken: string | undefined;
  let timeZone = '';
  // Requesting a sort can suppress Google's terminal sync token. The local
  // calendar routes sort cached events before returning them to the UI.
  const query = {
    calendarId, timeMin: from.toISOString(), timeMax: until.toISOString(), singleEvents: true,
    fields: 'kind,accessRole,timeZone,nextPageToken,nextSyncToken,items(id,status,summary,start,end,colorId)',
  };

  do {
    const { status, data } = await calendar.events.list({ ...query, pageToken });
    if (status !== 200 || data?.kind !== 'calendar#events' || !READ_ACCESS.has(data.accessRole ?? '')
      || typeof data.timeZone !== 'string' || !data.timeZone || (timeZone && data.timeZone !== timeZone)) {
      throw new Error('Incomplete Google Calendar page');
    }
    timeZone = data.timeZone;

    const next = data.nextPageToken;
    const terminal = data.nextSyncToken;
    const hasNext = typeof next === 'string' && next.trim().length > 0;
    const hasTerminal = typeof terminal === 'string' && terminal.trim().length > 0;
    if ((next != null && !hasNext) || (terminal != null && !hasTerminal)
      || hasNext === hasTerminal || (hasNext && seenTokens.has(next))) {
      throw new Error('Incomplete or invalid Google Calendar pagination');
    }

    const items = data.items;
    if (items !== undefined && !Array.isArray(items)) {
      throw new Error('Google Calendar page did not contain an event collection');
    }
    for (const event of items ?? []) {
      const id = event?.id;
      if (typeof id !== 'string' || !id || events.has(id) || cancelled.has(id)) {
        throw new Error('Missing or repeated Google Calendar event ID');
      }
      if (event.status === 'cancelled') cancelled.add(id);
      else events.set(id, parseEvent(event));
    }

    pageToken = next || undefined;
    if (pageToken) seenTokens.add(pageToken);
  } while (pageToken);

  return { calendarId, timeZone, events, cancelled };
}

function allDayCleanupBounds(timeZone: string, from: Date, until: Date) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  function calendarDate(boundary: Date): Date {
    const parts = Object.fromEntries(formatter.formatToParts(boundary).map(part => [part.type, part.value]));
    return parseLocalDate(`${parts.year}-${parts.month}-${parts.day}`);
  }
  // Google filters date-only events in the calendar's zone. Only prune away
  // from the upper calendar-date boundary, where a date can straddle the query.
  return { from: calendarDate(from), until: calendarDate(until) };
}

function isLocalMidnight(date: Date) {
  return date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0 && date.getMilliseconds() === 0;
}

async function applyCalendar(snapshot: Snapshot, from: Date, until: Date) {
  const { calendarId, timeZone, events, cancelled } = snapshot;
  const allDay = allDayCleanupBounds(timeZone, from, until);
  await prisma.$transaction(async tx => {
    const cached = await tx.calendarEvent.findMany({
      where: { calendarId },
      select: { id: true, start: true, end: true, isAllDay: true },
    });
    const expired: string[] = [];
    for (const row of cached) {
      const eligible = row.isAllDay
        ? isLocalMidnight(row.start) && isLocalMidnight(row.end) && row.start < allDay.until && row.end > allDay.from
        : row.start < until && row.end > from;
      if (cancelled.has(row.id) || (eligible && !events.has(row.id))) expired.push(row.id);
    }

    for (const [id, event] of events) {
      await tx.calendarEvent.upsert({
        where: { calendarId_id: { calendarId, id } },
        // Clear legacy details only when this event has been refreshed successfully.
        update: { ...event, description: null, location: null },
        create: { calendarId, id, ...event },
      });
    }
    for (let offset = 0; offset < expired.length; offset += DELETE_BATCH_SIZE) {
      await tx.calendarEvent.deleteMany({
        where: { calendarId, id: { in: expired.slice(offset, offset + DELETE_BATCH_SIZE) } },
      });
    }
  });
}

export const { sync: syncGoogleCalendar, status: googleCalendarStatus } = trackSync({
  provider: 'calendar',
  feedIds: calendarIds,
  configured: calendarIds.length > 0,
  staleAfterMs: 180_000,
  // Retired calendars are invisible, so they cannot make the display stale.
  hasCache: async (ids, scope) => scope === 'within' && !!(await prisma.calendarEvent.findFirst({
    where: { calendarId: { in: ids } },
    select: { publicId: true },
  })),
  run: runGoogleCalendarSync,
});

async function runGoogleCalendarSync() {
  const keyFile = path.resolve(__dirname, '../../', credentialsPath);
  const auth = new google.auth.GoogleAuth({ keyFile, scopes: ['https://www.googleapis.com/auth/calendar.readonly'] });
  const calendar = google.calendar({ version: 'v3', auth });

  const now = new Date();
  now.setMilliseconds(0);
  const from = new Date(now);
  from.setDate(from.getDate() - (from.getDay() + 6) % 7);
  from.setHours(0, 0, 0, 0);
  const until = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const snapshots: Snapshot[] = [];
  for (const calendarId of calendarIds) {
    try {
      snapshots.push(await readCalendar(calendar, calendarId, from, until));
    } catch {
      console.error('[Google Calendar Sync] Kept cached events after an incomplete calendar read.');
    }
  }

  let refreshed = 0;
  for (const snapshot of snapshots) {
    try {
      await applyCalendar(snapshot, from, until);
      refreshed++;
    } catch {
      console.error('[Google Calendar Sync] Kept cached events after a failed calendar update.');
    }
  }
  console.log(`[Google Calendar Sync] Refreshed ${refreshed} of ${calendarIds.length} configured calendars.`);
  if (refreshed !== calendarIds.length) throw new Error('Google Calendar sync is incomplete');
}
