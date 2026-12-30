/**
 * Where the site is live.
 *
 * The site is built for all of Australia, but launches one region at a time.
 * LIVE_REGIONS drives the map's opening view, suburb search and "outside our area" messages.
 * Still Tasmania-only before another state can open: the Join page regions and the site's wording.
 */
import type { AustralianState } from '@/types';

export interface Region {
  code: AustralianState;
  name: string;
  /** [[south, west], [north, east]] */
  bounds: [[number, number], [number, number]];
}

export const REGIONS: Record<AustralianState, Region> = {
  TAS: { code: 'TAS', name: 'Tasmania', bounds: [[-43.7, 143.7], [-39.3, 148.6]] },
  VIC: { code: 'VIC', name: 'Victoria', bounds: [[-39.2, 140.9], [-33.9, 150.0]] },
  NSW: { code: 'NSW', name: 'New South Wales', bounds: [[-37.6, 140.9], [-28.1, 153.7]] },
  ACT: { code: 'ACT', name: 'Canberra', bounds: [[-35.95, 148.75], [-35.1, 149.4]] },
  QLD: { code: 'QLD', name: 'Queensland', bounds: [[-29.2, 137.9], [-10.6, 153.6]] },
  SA: { code: 'SA', name: 'South Australia', bounds: [[-38.1, 129.0], [-25.9, 141.0]] },
  WA: { code: 'WA', name: 'Western Australia', bounds: [[-35.2, 112.9], [-13.7, 129.0]] },
  NT: { code: 'NT', name: 'Northern Territory', bounds: [[-26.0, 129.0], [-10.9, 138.0]] },
};

/** Is this a state or territory code we know? */
export function isStateCode(value: unknown): value is AustralianState {
  return typeof value === 'string' && Object.hasOwn(REGIONS, value);
}

/** Regions currently live. Start: Tasmania only. */
export const LIVE_REGIONS: Region[] = [REGIONS.TAS];

export const LIVE_AREA_NAME = LIVE_REGIONS.map((r) => r.name).join(', ');

/** One box covering every live region - used for the map's opening view and search. */
export function liveBounds(): [[number, number], [number, number]] {
  const s = Math.min(...LIVE_REGIONS.map((r) => r.bounds[0][0]));
  const w = Math.min(...LIVE_REGIONS.map((r) => r.bounds[0][1]));
  const n = Math.max(...LIVE_REGIONS.map((r) => r.bounds[1][0]));
  const e = Math.max(...LIVE_REGIONS.map((r) => r.bounds[1][1]));
  return [[s, w], [n, e]];
}

/**
 * Is this spot somewhere we're live? Pass the state from the map lookup when you have it:
 * the boxes above are rough and overlap (Canberra is inside three of them), so they're only the fallback.
 */
export function isInLiveArea(lat: number, lng: number, state?: string | null): boolean {
  if (isStateCode(state)) return LIVE_REGIONS.some((r) => r.code === state);
  return LIVE_REGIONS.some(
    (r) => lat >= r.bounds[0][0] && lat <= r.bounds[1][0] && lng >= r.bounds[0][1] && lng <= r.bounds[1][1]
  );
}

/** Best guess at the state for a point when the map lookup didn't say. Only live states are considered. */
export function guessState(lat: number, lng: number): AustralianState {
  const hit = LIVE_REGIONS.find(
    (r) => lat >= r.bounds[0][0] && lat <= r.bounds[1][0] && lng >= r.bounds[0][1] && lng <= r.bounds[1][1]
  );
  return (hit ?? LIVE_REGIONS[0]).code;
}
