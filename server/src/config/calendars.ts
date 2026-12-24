import 'dotenv/config';

// A failed provider request can still use the cache. Removing the settings
// disables reads as well as sync, without deleting any calendar rows.
export function getCalendarConfig() {
  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ?? '';
  const ids = (process.env.GOOGLE_CALENDAR_IDS ?? '').split(',').map(id => id.trim()).filter(Boolean);
  return { credentialsPath, calendarIds: credentialsPath ? [...new Set(ids)] : [] };
}
