export type ThemeMode = 'auto' | 'light' | 'dark';

export interface SolarTimes {
  sunrise: number;
  sunset: number;
}

const HOUR = 60 * 60 * 1000;

export function readSolarTimes(value: unknown): SolarTimes | undefined {
  if (!value || typeof value !== 'object' || !('sunrise' in value) || !('sunset' in value)) return;
  const { sunrise, sunset } = value;
  if (typeof sunrise !== 'number' || typeof sunset !== 'number') return;
  if (!Number.isInteger(sunrise) || !Number.isInteger(sunset) || sunrise <= 0 || sunset <= sunrise || sunset - sunrise >= 86400) return;
  if (!Number.isFinite(new Date(sunset * 1000).getTime())) return;
  return { sunrise, sunset };
}

function onLocalDay(now: Date, dayOffset: number, timestamp: number | undefined, fallbackHour: number): number {
  const day = new Date(now);
  day.setDate(day.getDate() + dayOffset);
  const sample = timestamp === undefined ? undefined : new Date(timestamp * 1000);
  if (sample?.toDateString() === day.toDateString()) return sample.getTime();
  return day.setHours(sample?.getHours() ?? fallbackHour, sample?.getMinutes() ?? 0, sample?.getSeconds() ?? 0, 0);
}

export function isSolarNight(now: Date, times?: SolarTimes): boolean {
  // Compare the most recent transitions. Either sunset or the one-hour delay
  // can place the evening transition on the following calendar day.
  const elapsed = (at: number) => at <= +now ? at : -Infinity;
  const lastLight = Math.max(
    elapsed(onLocalDay(now, -1, times?.sunrise, 7)),
    elapsed(onLocalDay(now, 0, times?.sunrise, 7)),
  );
  const lastDark = Math.max(
    elapsed(onLocalDay(now, -1, times?.sunset, 18) + HOUR),
    elapsed(onLocalDay(now, 0, times?.sunset, 18) + HOUR),
  );
  return lastDark > lastLight;
}
