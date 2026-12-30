/**
 * Vendor plans. Prices are in cents, AUD, GST included.
 * 'basic' is the Free plan (the name in the database and Stripe from when it cost $19). It never goes through Stripe.
 * Each paid plan's Stripe price is found by its lookup key, so no price IDs need copying around.
 */
export type PlanId = 'basic' | 'pro' | 'premium';
export type PaidPlanId = Exclude<PlanId, 'basic'>;

export interface Plan {
  id: PlanId;
  name: string;
  priceCents: number;
}
export interface PaidPlan extends Plan {
  id: PaidPlanId;
  lookupKey: string;
}

export const PAID_PLANS: Record<PaidPlanId, PaidPlan> = {
  pro: { id: 'pro', name: 'Pro', priceCents: 3900, lookupKey: 'fvnm_pro_monthly' },
  premium: { id: 'premium', name: 'Premium', priceCents: 6900, lookupKey: 'fvnm_premium_monthly' },
};

export const PLANS: Record<PlanId, Plan> = {
  basic: { id: 'basic', name: 'Free', priceCents: 0 },
  ...PAID_PLANS,
};

/** Every new listing gets Pro free for this many days, then moves to Free unless they upgrade. */
export const PRO_TRIAL_DAYS = 30;

export function proTrialEnd(from = new Date()): string {
  return new Date(from.getTime() + PRO_TRIAL_DAYS * 86_400_000).toISOString();
}

type TierRow = { subscription_tier?: string | null; pro_trial_ends_at?: string | null };

/** Is this van on its free month of Pro right now? */
export function onProTrial(row: TierRow | null | undefined): boolean {
  if (!row || (row.subscription_tier ?? 'basic') !== 'basic' || !row.pro_trial_ends_at) return false;
  return new Date(row.pro_trial_ends_at) > new Date();
}

/** The plan whose features a van has right now. Always use this, not subscription_tier, to decide what to show. */
export function effectiveTier(row: TierRow | null | undefined): PlanId {
  if (onProTrial(row)) return 'pro';
  return isPlanId(row?.subscription_tier) ? row.subscription_tier : 'basic';
}

/** Founding spots are shared out by region so the whole state is covered. Change the numbers here only. */
export const FOUNDING_REGIONS = [
  { id: 'south', name: 'South', hint: 'Hobart, Huon, Derwent Valley', spots: 6 },
  { id: 'north', name: 'North', hint: 'Launceston, Tamar, Midlands', spots: 4 },
  { id: 'north-west', name: 'North West', hint: 'Devonport, Burnie, West Coast', spots: 3 },
  { id: 'east-coast', name: 'East Coast', hint: 'St Helens, Bicheno, Swansea', spots: 2 },
] as const;

export type RegionId = (typeof FOUNDING_REGIONS)[number]['id'];

export function isRegionId(value: unknown): value is RegionId {
  return FOUNDING_REGIONS.some((r) => r.id === value);
}

export const FOUNDING = {
  /** How many founding spots there are in total (the regions added together). */
  spots: FOUNDING_REGIONS.reduce((sum, r) => sum + r.spots, 0),
  /** Founding vendors get Premium free for this many days. */
  freeDays: 365,
} as const;

export function isPlanId(value: unknown): value is PlanId {
  return value === 'basic' || value === 'pro' || value === 'premium';
}

export function isPaidPlanId(value: unknown): value is PaidPlanId {
  return value === 'pro' || value === 'premium';
}

export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

/** What each plan unlocks. Free: own page with photos, "Based here" pin, one "I'm here" pin, reviews. */
export const PLAN_FEATURES = {
  menu: ['pro', 'premium'],
  /** Emails to people who saved the van, when it starts trading */
  alerts: ['pro', 'premium'],
  schedule: ['pro', 'premium'],
  enquiries: ['pro', 'premium'],
  analytics: ['pro', 'premium'],
  featuredPin: ['premium'],
  vendorOfWeek: ['premium'],
  /** Several "I'm here" pins at once, for more than one van or event */
  multiPin: ['premium'],
} as const satisfies Record<string, readonly PlanId[]>;

export type PlanFeature = keyof typeof PLAN_FEATURES;

export function hasFeature(tier: string | undefined | null, feature: PlanFeature): boolean {
  return (PLAN_FEATURES[feature] as readonly string[]).includes(tier ?? 'basic');
}

/** The cheapest plan that includes a feature, for "upgrade to ..." messages. */
export function planFor(feature: PlanFeature): Plan {
  return PLANS[PLAN_FEATURES[feature][0]];
}
