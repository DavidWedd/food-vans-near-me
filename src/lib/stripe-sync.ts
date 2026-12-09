import 'server-only';
import type Stripe from 'stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { getOrCreatePrice, getStripe } from '@/lib/stripe';
import { PLANS, isPlanId, type PlanId } from '@/lib/plans';

/** Statuses where the vendor keeps their plan's features. */
const ACTIVE = new Set(['trialing', 'active', 'past_due']);

export interface PlanState {
  tier: PlanId;
  founding: boolean;
  status: string;
}

/** Works out the plan from a Stripe subscription: by its price's lookup key, falling back to metadata. */
export function planFromSubscription(sub: Stripe.Subscription): PlanState {
  const lookup = sub.items.data[0]?.price?.lookup_key ?? '';
  const fromPrice = lookup.match(/^fvnm_(basic|pro|premium)_monthly$/)?.[1];
  const fromMeta = sub.metadata?.plan;
  const paidTier: PlanId = isPlanId(fromPrice) ? fromPrice : isPlanId(fromMeta) ? fromMeta : 'basic';
  const active = ACTIVE.has(sub.status);
  return {
    // A cancelled or unpaid vendor drops to Basic features; the admin decides whether to hide them
    tier: active ? paidTier : 'basic',
    founding: sub.metadata?.founding === 'true',
    status: sub.status,
  };
}

async function customerEmail(stripe: Stripe, customer: string | Stripe.Customer | Stripe.DeletedCustomer) {
  if (typeof customer !== 'string') return 'email' in customer ? customer.email : null;
  const c = await stripe.customers.retrieve(customer);
  return 'email' in c ? c.email : null;
}

/** Applies a subscription to the matching vendor (by Stripe customer, else by login email). */
export async function applySubscription(
  sub: Stripe.Subscription
): Promise<'updated' | 'no-vendor' | 'not-configured' | 'duplicate'> {
  // A cancelled duplicate sign-up never changes the vendor's real plan
  if (sub.metadata?.duplicate_of) return 'duplicate';
  const stripe = getStripe();
  const db = createAdminClient();
  if (!stripe || !db) return 'not-configured';
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;

  let { data: link } = await db
    .from('vendor_private')
    .select('vendor_id')
    .eq('stripe_customer_id', customerId)
    .maybeSingle();
  if (!link) {
    const email = await customerEmail(stripe, sub.customer);
    if (email) {
      const { data } = await db
        .from('vendor_private')
        .select('vendor_id')
        .eq('owner_email', email.trim().toLowerCase())
        .limit(1)
        .maybeSingle();
      link = data;
    }
  }
  if (!link) return 'no-vendor';

  const plan = planFromSubscription(sub);
  await Promise.all([
    db
      .from('vendors')
      .update({ subscription_tier: plan.tier, founding: plan.founding, plan_status: plan.status })
      .eq('id', link.vendor_id),
    db.from('vendor_private').update({ stripe_customer_id: customerId }).eq('vendor_id', link.vendor_id),
  ]);
  return 'updated';
}

/**
 * Another live subscription for the same email (an earlier sign-up), if there is one.
 * Cancelled ones and ones already marked as duplicates don't count.
 */
async function otherLiveSubscription(stripe: Stripe, email: string, exceptId: string) {
  const customers = await stripe.customers.list({ email, limit: 10 });
  const others: Stripe.Subscription[] = [];
  for (const customer of customers.data) {
    const subs = await stripe.subscriptions.list({ customer: customer.id, status: 'all', limit: 10 });
    others.push(...subs.data.filter((s) => s.id !== exceptId && ACTIVE.has(s.status) && !s.metadata?.duplicate_of));
  }
  // The oldest one is the real sign-up
  return others.sort((a, b) => a.created - b.created)[0] ?? null;
}

/**
 * Stops someone signing up twice with the same email (for example because they couldn't log in),
 * which would otherwise use up a second founding spot. If this email already has a live plan and
 * nothing has been paid on the new one, the new one is marked as a duplicate (freeing its founding
 * spot) and cancelled, and the vendor stays on their original plan.
 * Returns the original subscription if this was a duplicate, otherwise null.
 */
export async function cancelIfDuplicate(sub: Stripe.Subscription, email: string | null | undefined) {
  const stripe = getStripe();
  if (!stripe || !email || sub.status !== 'trialing') return null;
  const original = await otherLiveSubscription(stripe, email.trim().toLowerCase(), sub.id);
  if (!original) return null;
  await stripe.subscriptions.update(sub.id, {
    metadata: { ...(sub.metadata?.founding === 'true' ? { founding: 'duplicate' } : {}), duplicate_of: original.id },
    description: `Duplicate sign-up - cancelled automatically (original ${original.id})`,
  });
  await stripe.subscriptions.cancel(sub.id, {
    cancellation_details: { comment: `Duplicate of ${original.id} (same email)` },
  });
  // Make sure the listing is linked to the original plan, not the duplicate
  await applySubscription(original);
  return original;
}

/** Finds a vendor's newest subscription by their login email and applies it. Used when a listing is created. */
export async function syncVendorByEmail(email: string | null | undefined) {
  const stripe = getStripe();
  if (!stripe || !email) return;
  try {
    const customers = await stripe.customers.list({ email, limit: 5 });
    for (const customer of customers.data) {
      const subs = await stripe.subscriptions.list({ customer: customer.id, status: 'all', limit: 10 });
      const sub = subs.data.find((s) => !s.metadata?.duplicate_of);
      if (sub) {
        await applySubscription(sub);
        return;
      }
    }
  } catch (err) {
    console.error('Stripe sync by email failed', err);
  }
}

/** The vendor's Stripe customer id, from our records or by their login email. */
export async function findCustomerId(vendorId: string, email: string | null | undefined): Promise<string | null> {
  const stripe = getStripe();
  const db = createAdminClient();
  if (!stripe || !db) return null;
  const { data } = await db.from('vendor_private').select('stripe_customer_id').eq('vendor_id', vendorId).maybeSingle();
  if (data?.stripe_customer_id) return data.stripe_customer_id;
  if (!email) return null;
  const customers = await stripe.customers.list({ email, limit: 1 });
  return customers.data[0]?.id ?? null;
}

/**
 * Makes sure Stripe's self-service billing page is set up: vendors can switch between our three plans,
 * update their card, see invoices and cancel at the end of the period.
 */
export async function ensurePortalConfiguration(stripe: Stripe): Promise<string> {
  const existing = await stripe.billingPortal.configurations.list({ active: true, limit: 20 });
  const ours = existing.data.find((c) => c.metadata?.fvnm === 'v2');
  if (ours) return ours.id;

  // Make sure all three plans exist in Stripe first. Prices are otherwise only created the first time
  // someone signs up to that plan, and a billing page built before then could never offer an upgrade.
  const prices = await Promise.all(Object.values(PLANS).map((plan) => getOrCreatePrice(stripe, plan)));
  const products = prices.map((p) => ({
    product: typeof p.product === 'string' ? p.product : p.product.id,
    prices: [p.id],
  }));
  const config = await stripe.billingPortal.configurations.create({
    business_profile: {
      headline: 'Food Vans Near Me - manage your plan',
      privacy_policy_url: 'https://foodvansnear.me/privacy',
      terms_of_service_url: 'https://foodvansnear.me/terms',
    },
    features: {
      customer_update: { enabled: true, allowed_updates: ['email', 'name', 'address', 'phone', 'tax_id'] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: {
        enabled: true,
        mode: 'at_period_end',
        cancellation_reason: {
          enabled: true,
          options: ['too_expensive', 'missing_features', 'unused', 'other'],
        },
      },
      subscription_update: products.length
        ? {
            enabled: true,
            default_allowed_updates: ['price'],
            proration_behavior: 'create_prorations',
            products,
          }
        : { enabled: false },
    },
    metadata: { fvnm: 'v2' },
  });
  return config.id;
}
