import { NextResponse, type NextRequest } from 'next/server';
import type Stripe from 'stripe';
import { FOUNDING, FOUNDING_REGIONS, PAID_PLANS, isPaidPlanId, isRegionId } from '@/lib/plans';
import { createClient, supabaseConfigured } from '@/lib/supabase/server';
import { FOUNDING_METADATA, foundingSpotsByRegion, getOrCreatePrice, getStripe } from '@/lib/stripe';

export const dynamic = 'force-dynamic';

/** Remembers this browser's founding checkouts, so going back and picking another plan doesn't use up extra spots. */
const CHECKOUT_COOKIE = 'fvnm_founding_checkouts';

/**
 * The Join page posts a plan here. We create a Stripe Checkout session and send the
 * vendor straight to it. While founding spots remain in their region, the vendor gets Premium
 * free for 12 months, whichever plan they clicked.
 * No card is asked for unless something is due today.
 */
export async function POST(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const back = (reason: string) => NextResponse.redirect(`${origin}/join?checkout=${reason}#pricing`, 303);

  const form = await request.formData().catch(() => null);
  const planId = form?.get('plan');
  // The Free plan has nothing to pay, so it skips Stripe
  if (planId === 'basic') return NextResponse.redirect(`${origin}/vendor/login?new=1`, 303);
  if (!isPaidPlanId(planId)) return back('invalid-plan');
  const chosenPlan = PAID_PLANS[planId];

  const regionId = form?.get('region');

  const stripe = getStripe();
  if (!stripe) return back('unavailable');

  // Upgrading from the dashboard: use their login email so the plan finds its listing, and never sell a second plan
  let loginEmail: string | undefined;
  if (supabaseConfigured) {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      const { data: van } = await supabase.from('vendors').select('plan_status').eq('owner_id', auth.user.id).maybeSingle();
      if (van) loginEmail = auth.user.email;
      if (van?.plan_status && ['trialing', 'active', 'past_due', 'unpaid', 'paused'].includes(van.plan_status)) {
        return NextResponse.redirect(`${origin}/vendor#billing`, 303);
      }
    }
  }

  try {
    // 10% GST, already included in the price. Shows GST on invoices without needing Stripe Tax.
    const gst = (await stripe.taxRates.list({ active: true, inclusive: true, limit: 100 })).data.find(
      (r) => r.display_name === 'GST' && r.percentage === 10
    );

    // If this browser already has founding checkouts open (they went back to change plan), close them first.
    // Otherwise each open checkout holds a spot, and the vendor can end up blocking themselves.
    const previous = (request.cookies.get(CHECKOUT_COOKIE)?.value ?? '')
      .split(',')
      .filter((id) => /^cs_(live|test)_[A-Za-z0-9]+$/.test(id))
      .slice(-5);
    await Promise.all(
      previous.map(async (id) => {
        try {
          const old = await stripe.checkout.sessions.retrieve(id);
          if (old.status === 'open') await stripe.checkout.sessions.expire(id);
        } catch {
          // Already gone or not ours: nothing to do
        }
      })
    );

    const spots = await foundingSpotsByRegion();
    const anyLeft = spots !== null && Object.values(spots).some((n) => n > 0);
    // Founding spots are per region, so we need to know where they trade before going on.
    if (anyLeft && !isRegionId(regionId)) return back('pick-region');
    const region = isRegionId(regionId) ? FOUNDING_REGIONS.find((r) => r.id === regionId) : undefined;
    const founding = Boolean(spots && region && spots[region.id] > 0);
    // Founding vendors always get Premium, so they have every feature from day one
    const plan = founding ? PAID_PLANS.premium : chosenPlan;
    const price = await getOrCreatePrice(stripe, plan);
    // The free month of Pro happens on the site when they list, so a paid plan starts straight away
    const trialDays = founding ? FOUNDING.freeDays : 0;

    const subscription_data: Stripe.Checkout.SessionCreateParams.SubscriptionData = {
      billing_mode: { type: 'flexible' },
      description: founding
        ? `Founding vendor (${region?.name}) - ${plan.name} free for 12 months`
        : `${plan.name} plan`,
      metadata: { plan: plan.id, ...(region ? { region: region.id } : {}), ...(founding ? FOUNDING_METADATA : {}) },
    };
    if (trialDays > 0) {
      subscription_data.trial_period_days = trialDays;
      // If they haven't added a card by the end of the free period, the plan simply ends.
      subscription_data.trial_settings = { end_behavior: { missing_payment_method: 'cancel' } };
    }

    const metadata = subscription_data.metadata as Record<string, string>;
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      ...(loginEmail ? { customer_email: loginEmail } : {}),
      // Copied onto the checkout too, so an open founding checkout holds its region's spot
      metadata,
      // Founding checkouts expire after 30 minutes (Stripe's minimum) so an abandoned one frees its spot quickly
      ...(founding ? { expires_at: Math.floor(Date.now() / 1000) + 31 * 60 } : {}),
      line_items: [{ price: price.id, quantity: 1, ...(gst ? { tax_rates: [gst.id] } : {}) }],
      subscription_data,
      payment_method_collection: trialDays > 0 ? 'if_required' : 'always',
      billing_address_collection: 'auto',
      phone_number_collection: { enabled: true },
      custom_fields: [
        {
          key: 'business_name',
          label: { type: 'custom', custom: 'Food van or business name' },
          type: 'text',
          text: { maximum_length: 80 },
        },
      ],
      tax_id_collection: { enabled: true },
      allow_promotion_codes: founding ? undefined : true,
      consent_collection: { terms_of_service: 'required' },
      custom_text: {
        terms_of_service_acceptance: {
          message: `I agree to the [Terms](${origin}/terms) and [Privacy Policy](${origin}/privacy).`,
        },
        submit: founding
          ? { message: `Founding vendor: ${plan.name} is free for 12 months. No card needed.` }
          : undefined,
      },
      success_url: `${origin}/join/welcome?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: loginEmail ? `${origin}/vendor#billing` : `${origin}/join#pricing`,
      locale: 'en-GB',
    });

    if (!session.url) return back('unavailable');
    const response = NextResponse.redirect(session.url, 303);
    if (founding) {
      response.cookies.set(CHECKOUT_COOKIE, [...previous, session.id].slice(-5).join(','), {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/api/checkout',
        maxAge: 60 * 60,
      });
    }
    return response;
  } catch (err) {
    console.error('Stripe checkout failed', err);
    return back('unavailable');
  }
}
