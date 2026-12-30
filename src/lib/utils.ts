import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { CuisineType, DietaryTag, FilterState, ScheduleEntry, Vendor, VendorLocation } from '@/types';
import { distanceKm } from '@/lib/geo';
import { localParts, timeZoneFor } from '@/lib/time';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatDistance(km: number): string {
  if (km < 0.1) return 'Under 100m away';
  if (km < 1) return `${Math.round(km * 10) * 100}m away`;
  return `${km.toFixed(1)}km away`;
}

export const cuisineEmoji: Record<CuisineType, string> = {
  coffee: '☕',
  tacos: '🌮',
  bbq: '🔥',
  asian: '🍜',
  dessert: '🍦',
  burgers: '🍔',
  vegan: '🌿',
  pizza: '🍕',
  thai: '🇹🇭',
  japanese: '🍣',
  'fish-chips': '🐟',
  'bubble-tea': '🧋',
  indian: '🍛',
  mexican: '🌯',
  other: '🍽️',
};

export function cuisineLabel(type: CuisineType): string {
  const labels: Record<CuisineType, string> = {
    coffee: '☕ Coffee',
    tacos: '🌮 Tacos',
    bbq: '🔥 BBQ',
    asian: '🍜 Asian',
    dessert: '🍦 Dessert',
    burgers: '🍔 Burgers',
    vegan: '🌿 Vegan',
    pizza: '🍕 Pizza',
    thai: '🇹🇭 Thai',
    japanese: '🍣 Japanese',
    'fish-chips': '🐟 Fish & Chips',
    'bubble-tea': '🧋 Bubble Tea',
    indian: '🍛 Indian',
    mexican: '🌯 Mexican',
    other: '🍽️ Other',
  };
  return labels[type] || type;
}

export function formatPrice(range: 1 | 2 | 3 | 4): string {
  return '$'.repeat(range);
}

export function isVendorLive(location?: VendorLocation): boolean {
  if (!location) return false;
  return location.is_live === true && new Date(location.expires_at) > new Date();
}

export function getNextSchedule(schedule?: ScheduleEntry[]): string | null {
  if (!schedule || schedule.length === 0) return null;
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let nearest: { wait: number; daysAway: number; entry: ScheduleEntry } | null = null;

  for (const entry of schedule) {
    const [h, m] = entry.start_time.split(':').map(Number);
    const start = h * 60 + m;
    // "Today" and "tomorrow" are judged by the local time where the van trades
    const { day, minutes } = localParts(timeZoneFor(entry.state, entry.lng));
    let daysAway = (entry.day_of_week - day + 7) % 7;
    if (daysAway === 0 && minutes >= start) daysAway = 7;
    const wait = daysAway * 1440 + start - minutes;
    if (!nearest || wait < nearest.wait) nearest = { wait, daysAway, entry };
  }
  if (!nearest) return null;

  const { daysAway, entry } = nearest;
  const dayLabel = daysAway === 0 ? 'Today' : daysAway === 1 ? 'Tomorrow' : dayNames[entry.day_of_week];
  const [h, m] = entry.start_time.split(':').map(Number);
  const timeLabel = `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h >= 12 ? 'pm' : 'am'}`;
  return `${dayLabel} ${timeLabel} · ${entry.location_name}`;
}

/** Does the text search match a van's name, suburb, state or cuisine? */
export function matchesText(v: Vendor, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    v.business_name.toLowerCase().includes(q) ||
    v.suburb.toLowerCase().includes(q) ||
    v.state.toLowerCase().includes(q) ||
    v.cuisine_type.some((c) => c.toLowerCase().includes(q))
  );
}

/** Where a van can be found: every live pin, or its current spot, or else its home base and regular spots. */
export function vendorPoints(v: Vendor): { lat: number; lng: number }[] {
  if (v.live_locations?.length) return v.live_locations;
  if (v.location?.lat != null && v.location?.lng != null) return [v.location];
  const usual = (v.schedule ?? [])
    .filter((e) => e.lat != null && e.lng != null)
    .map((e) => ({ lat: e.lat as number, lng: e.lng as number }));
  return v.home ? [v.home, ...usual] : usual;
}

export function filterVendors(vendors: Vendor[], filters: FilterState): Vendor[] {
  const { centre } = filters;

  // With a centre (near me / suburb / postcode): work out distances,
  // keep vans inside the radius, trading-now vans first, then nearest. Text search is not applied,
  // because the search box text is the place name.
  if (centre) {
    return vendors
      .map((v) => {
        // A van with several pins counts from whichever is closest
        const points = vendorPoints(v);
        return { ...v, distance_km: points.length ? Math.min(...points.map((p) => distanceKm(centre, p))) : undefined };
      })
      .filter((v) => v.distance_km !== undefined && v.distance_km <= filters.radius)
      .filter((v) => passesFilters(v, { ...filters, searchQuery: '' }))
      // Trading now first, then the vans that are just based nearby
      .sort((a, b) => Number(isVendorLive(b.location)) - Number(isVendorLive(a.location)) || (a.distance_km ?? 0) - (b.distance_km ?? 0));
  }

  // Featured (Premium) vans first, then trading-now vans, then the rest
  const rank = (v: Vendor) => (v.subscription_tier === 'premium' ? 0 : 2) + (isVendorLive(v.location) ? 0 : 1);
  return vendors
    .filter((v) => passesFilters(v, filters))
    .map((v, i) => ({ v, i }))
    .sort((a, b) => rank(a.v) - rank(b.v) || a.i - b.i)
    .map(({ v }) => v);
}

function passesFilters(v: Vendor, filters: FilterState): boolean {
  if (filters.openNow && !isVendorLive(v.location)) return false;

  if (filters.cuisineTypes.length > 0) {
    const hasMatch = filters.cuisineTypes.some((c) => v.cuisine_type.includes(c));
    if (!hasMatch) return false;
  }

  if (filters.dietaryTags.length > 0) {
    const hasAll = filters.dietaryTags.every((d) => v.dietary_tags.includes(d));
    if (!hasAll) return false;
  }

  if (filters.state !== 'ALL' && v.state !== filters.state) return false;

  if (filters.searchQuery && !matchesText(v, filters.searchQuery)) return false;

  return true;
}

export function dietaryShortLabel(tag: DietaryTag): string {
  const map: Record<DietaryTag, string> = {
    vegan: 'VG',
    vegetarian: 'V',
    halal: 'H',
    'gluten-free': 'GF',
    'nut-free': 'NF',
    'dairy-free': 'DF',
  };
  return map[tag] || tag;
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
