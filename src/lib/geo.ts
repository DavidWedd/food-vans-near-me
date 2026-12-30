/**
 * Map tiles, distance maths and place search.
 *
 * Map tiles: uses Mapbox when NEXT_PUBLIC_MAPBOX_TOKEN is set (Vercel env var),
 * otherwise falls back to the free OpenStreetMap tiles so the map never goes blank.
 */

import { isInLiveArea, isStateCode, liveBounds } from '@/lib/regions';
import type { AustralianState } from '@/types';

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

export const HOBART_CENTRE = { lat: -42.8821, lng: 147.3272 };

export interface TileConfig {
  url: string;
  attribution: string;
  tileSize: number;
  zoomOffset: number;
  maxZoom: number;
}

export function getTileConfig(): TileConfig {
  if (MAPBOX_TOKEN) {
    return {
      url: `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/{z}/{x}/{y}{r}?access_token=${MAPBOX_TOKEN}`,
      attribution:
        '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> <a href="https://www.mapbox.com/map-feedback/" target="_blank" rel="noopener">Improve this map</a>',
      tileSize: 512,
      zoomOffset: -1,
      maxZoom: 20,
    };
  }
  return {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    tileSize: 256,
    zoomOffset: 0,
    maxZoom: 19,
  };
}

/** Straight-line distance between two points, in kilometres. */
export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface SearchCentre {
  lat: number;
  lng: number;
  label: string;
  /** State or territory, when the map lookup knows it. */
  state?: AustralianState;
}

const GEOCODE = 'https://api.mapbox.com/search/geocode/v6';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toPlace(f: any, fallback: string): SearchCentre | null {
  if (!f?.geometry?.coordinates) return null;
  const [lng, lat] = f.geometry.coordinates as [number, number];
  const code = f.properties?.context?.region?.region_code;
  return {
    lat,
    lng,
    label: f.properties?.name_preferred || f.properties?.name || fallback,
    state: isStateCode(code) ? code : undefined,
  };
}

/**
 * One Mapbox lookup inside the live area. `keep` is for places we save (a home base, a weekly spot):
 * Mapbox only lets saved results come from its "permanent" lookup. If that isn't available on the
 * account, it falls back to the ordinary lookup so vendors aren't stuck.
 */
async function lookup(q: string, types: string, opts: { keep?: boolean; signal?: AbortSignal } = {}): Promise<SearchCentre | null> {
  if (!MAPBOX_TOKEN) return null;
  const [[south, west], [north, east]] = liveBounds();
  const run = async (permanent: boolean) => {
    const params = new URLSearchParams({
      q,
      country: 'au',
      bbox: `${west},${south},${east},${north}`,
      types,
      limit: '1',
      proximity: `${HOBART_CENTRE.lng},${HOBART_CENTRE.lat}`,
      access_token: MAPBOX_TOKEN as string,
    });
    if (permanent) params.set('permanent', 'true');
    return fetch(`${GEOCODE}/forward?${params}`, { signal: opts.signal });
  };
  try {
    let res = await run(Boolean(opts.keep));
    if (!res.ok && opts.keep) res = await run(false);
    if (!res.ok) return null;
    const place = toPlace((await res.json())?.features?.[0], q);
    return place && isInLiveArea(place.lat, place.lng, place.state) ? place : null;
  } catch {
    return null;
  }
}

/**
 * Looks up an Australian suburb, town or postcode with Mapbox geocoding.
 * Only searches the live area (Tasmania for now), so "Kingston" finds Kingston TAS rather than Kingston ACT.
 * Returns null if there's no token, no match, or the request fails.
 */
export async function geocodePlace(
  query: string,
  opts: { signal?: AbortSignal; keep?: boolean } = {}
): Promise<SearchCentre | null> {
  const q = query.trim();
  if (q.length < 3) return null;
  return lookup(q, 'postcode,place,locality,neighborhood', opts);
}

/**
 * Finds a trading spot from an address or place plus suburb (e.g. "Salamanca Place, Hobart").
 * Falls back to the suburb alone. Returns null if nothing in the live area matches.
 */
export async function geocodeSpot(spot: string, suburb: string): Promise<SearchCentre | null> {
  const full = [spot, suburb].filter(Boolean).join(', ');
  return (
    (full && (await lookup(full, 'address,street,neighborhood,locality,place,postcode', { keep: true }))) ||
    (suburb && (await lookup(suburb, 'neighborhood,locality,place,postcode', { keep: true }))) ||
    null
  );
}

/** Suburb or town and state for a point, for the "I'm here" pin. Empty suburb if unknown. */
export async function reversePlace(lat: number, lng: number): Promise<{ suburb: string; state?: AustralianState }> {
  if (!MAPBOX_TOKEN) return { suburb: '' };
  const params = new URLSearchParams({
    longitude: String(lng),
    latitude: String(lat),
    types: 'neighborhood,locality,place',
    access_token: MAPBOX_TOKEN,
  });
  try {
    const res = await fetch(`${GEOCODE}/reverse?${params}`);
    if (!res.ok) return { suburb: '' };
    const place = toPlace((await res.json())?.features?.[0], '');
    return { suburb: place?.label ?? '', state: place?.state };
  } catch {
    return { suburb: '' };
  }
}
