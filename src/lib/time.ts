import type { AustralianState } from '@/types';

const ZONES: Record<AustralianState, string> = {
  TAS: 'Australia/Hobart',
  VIC: 'Australia/Melbourne',
  NSW: 'Australia/Sydney',
  ACT: 'Australia/Sydney',
  QLD: 'Australia/Brisbane',
  SA: 'Australia/Adelaide',
  NT: 'Australia/Darwin',
  WA: 'Australia/Perth',
};

/** The time zone a van trades in. Broken Hill (far west NSW) runs on South Australian time. */
export function timeZoneFor(state: string | null | undefined, lng?: number | null): string {
  if (state === 'NSW' && lng != null && lng < 142) return 'Australia/Broken_Hill';
  return ZONES[state as AustralianState] ?? ZONES.TAS;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Local day of week (0 = Sunday), hour, minutes past midnight and date (YYYY-MM-DD) in a time zone. */
export function localParts(timeZone: string, at: Date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone,
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const hour = Number(get('hour')) % 24;
  return {
    weekday: get('weekday'),
    day: DAYS.indexOf(get('weekday')),
    hour,
    minutes: hour * 60 + Number(get('minute')),
    date: `${get('year')}-${get('month')}-${get('day')}`,
  };
}
