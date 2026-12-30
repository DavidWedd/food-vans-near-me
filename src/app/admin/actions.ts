'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { PLANS, effectiveTier, isPlanId, onProTrial, proTrialEnd } from '@/lib/plans';
import { guessState, isInLiveArea, isStateCode } from '@/lib/regions';
import { syncVendorByEmail } from '@/lib/stripe-sync';
import { notifyApproved } from '@/lib/notify';

export type AdminResult = { ok: true; message?: string } | { ok: false; error: string };

async function requireAdmin() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect('/vendor/login?next=/admin');
  const { data } = await supabase.from('admin_emails').select('email').limit(1);
  if (!data || data.length === 0) redirect('/vendor');
  return supabase;
}

function refresh(slug?: string) {
  revalidatePath('/');
  revalidatePath('/markets');
  revalidatePath('/admin');
  if (slug) revalidatePath(`/van/${slug}`);
}

type VendorForApproval = {
  slug: string;
  business_name: string;
  status: string;
  pro_trial_ends_at: string | null;
  home_lat: number | null;
  vendor_private: { owner_email: string | null } | { owner_email: string | null }[] | null;
};

async function loadForApproval(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data } = await supabase
    .from('vendors')
    .select('slug, business_name, status, pro_trial_ends_at, home_lat, vendor_private(owner_email)')
    .eq('id', id)
    .single();
  const v = data as VendorForApproval | null;
  const priv = v ? (Array.isArray(v.vendor_private) ? v.vendor_private[0] : v.vendor_private) : null;
  return { v, ownerEmail: priv?.owner_email ?? null };
}

/** A van needs a home pin before it goes live, or it would vanish from the map whenever it's not trading. */
const NEEDS_HOME = 'Not approved: this van has no home suburb we can find on the map. Ask the owner to log in and enter their suburb or town.';

/**
 * First time a listing goes live: their free month of Pro starts now (not when they filled in the form),
 * and the owner gets a "you're on the map" email.
 */
async function firstApproval(supabase: Awaited<ReturnType<typeof createClient>>, id: string, v: VendorForApproval | null, ownerEmail: string | null) {
  if (!v || v.status !== 'pending') return;
  let trial = false;
  if (v.pro_trial_ends_at) {
    const { data } = await supabase
      .from('vendors')
      .update({ pro_trial_ends_at: proTrialEnd() })
      .eq('id', id)
      .select('subscription_tier, pro_trial_ends_at')
      .single();
    trial = onProTrial(data);
  }
  if (ownerEmail) after(() => notifyApproved({ to: ownerEmail, businessName: v.business_name, slug: v.slug, proTrial: trial }));
}

export async function setStatus(id: string, status: 'approved' | 'hidden' | 'pending'): Promise<AdminResult> {
  const supabase = await requireAdmin();
  const { v, ownerEmail } = await loadForApproval(supabase, id);
  if (status === 'approved' && v && v.home_lat == null) return { ok: false, error: NEEDS_HOME };
  const { data, error } = await supabase.from('vendors').update({ status }).eq('id', id).select('slug').single();
  if (error) return { ok: false, error: 'That didn\'t save.' };
  if (status === 'approved') await firstApproval(supabase, id, v, ownerEmail);
  refresh(data.slug);
  return { ok: true, message: status === 'approved' ? 'Approved - they\'re on the map.' : status === 'hidden' ? 'Hidden from the public.' : 'Moved back to waiting.' };
}

/** Approves a vendor and copies their plan from Stripe in one go. */
export async function approveWithStripe(id: string): Promise<AdminResult> {
  const supabase = await requireAdmin();
  const { v, ownerEmail } = await loadForApproval(supabase, id);
  if (v && v.home_lat == null) return { ok: false, error: NEEDS_HOME };
  const { error } = await supabase.from('vendors').update({ status: 'approved' }).eq('id', id);
  if (error) return { ok: false, error: 'That didn\'t save.' };
  await syncVendorByEmail(ownerEmail);
  await firstApproval(supabase, id, v, ownerEmail);
  const { data: after_ } = await supabase.from('vendors').select('subscription_tier, founding, plan_status, pro_trial_ends_at').eq('id', id).single();
  refresh(v?.slug);
  return {
    ok: true,
    message: onProTrial(after_)
      ? 'Approved. They have Pro free for 30 days, then move to the Free plan.'
      : `Approved on the ${PLANS[effectiveTier(after_)].name} plan${after_?.founding ? ' (founding)' : ''}.`,
  };
}

/** Re-reads the vendor's plan from Stripe. */
export async function syncFromStripe(id: string): Promise<AdminResult> {
  const supabase = await requireAdmin();
  const { data: v } = await supabase.from('vendors').select('slug, vendor_private(owner_email)').eq('id', id).single();
  const priv = v ? (Array.isArray(v.vendor_private) ? v.vendor_private[0] : v.vendor_private) : null;
  await syncVendorByEmail(priv?.owner_email);
  refresh(v?.slug);
  return { ok: true, message: 'Plan refreshed from Stripe.' };
}

export async function setPlan(id: string, tier: string, founding: boolean): Promise<AdminResult> {
  if (!isPlanId(tier)) return { ok: false, error: 'Unknown plan.' };
  const supabase = await requireAdmin();
  const { data, error } = await supabase
    .from('vendors')
    .update({ subscription_tier: tier, founding })
    .eq('id', id)
    .select('slug')
    .single();
  if (error) return { ok: false, error: 'That didn\'t save.' };
  refresh(data.slug);
  return { ok: true, message: 'Plan updated.' };
}

export async function saveNotes(id: string, notes: string): Promise<AdminResult> {
  const supabase = await requireAdmin();
  const { error } = await supabase
    .from('vendor_private')
    .upsert({ vendor_id: id, admin_notes: notes.slice(0, 2000) || null }, { onConflict: 'vendor_id' });
  if (error) return { ok: false, error: 'That didn\'t save.' };
  revalidatePath('/admin');
  return { ok: true, message: 'Notes saved.' };
}

export async function clearLive(id: string): Promise<AdminResult> {
  const supabase = await requireAdmin();
  const { error } = await supabase.from('vendor_live_locations').delete().eq('vendor_id', id);
  if (error) return { ok: false, error: 'That didn\'t work.' };
  refresh();
  return { ok: true, message: 'Taken off the live map.' };
}

/** Picks (or clears) the Vendor of the Week shown on the homepage. Premium vendors only. */
export async function setVendorOfWeek(id: string | null): Promise<AdminResult> {
  const supabase = await requireAdmin();
  if (id) {
    const { data: v } = await supabase.from('vendors').select('status, subscription_tier').eq('id', id).single();
    if (!v || v.status !== 'approved' || v.subscription_tier !== 'premium') {
      return { ok: false, error: 'Only approved Premium vendors can be Vendor of the Week.' };
    }
  }
  const { error } = await supabase
    .from('site_settings')
    .upsert({ key: 'vendor_of_week', value: { vendor_id: id }, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: 'That didn\'t save.' };
  refresh();
  return { ok: true, message: id ? 'Now Vendor of the Week on the homepage.' : 'Vendor of the Week cleared.' };
}

export async function setReviewHidden(id: string, hidden: boolean): Promise<AdminResult> {
  const supabase = await requireAdmin();
  const { data, error } = await supabase.from('reviews').update({ hidden }).eq('id', id).select('vendors(slug)').single();
  if (error) return { ok: false, error: 'That didn\'t save.' };
  const v = Array.isArray(data?.vendors) ? data.vendors[0] : data?.vendors;
  refresh((v as { slug?: string } | null)?.slug);
  return { ok: true, message: hidden ? 'Review hidden.' : 'Review shown again.' };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ADD_CUISINES = ['coffee', 'tacos', 'bbq', 'asian', 'dessert', 'burgers', 'vegan', 'pizza', 'thai', 'japanese', 'fish-chips', 'bubble-tea', 'indian', 'mexican', 'other'];

function slugify(name: string) {
  return (
    name.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'food-van'
  );
}

/** Admin adds a van themselves. If an owner email is given, that person takes it over when they log in. */
export async function addVendor(formData: FormData): Promise<AdminResult> {
  const supabase = await requireAdmin();
  const get = (k: string, max: number) => String(formData.get(k) ?? '').trim().slice(0, max);
  const business_name = get('business_name', 80);
  if (business_name.length < 2) return { ok: false, error: 'Please enter the van\'s name.' };
  const ownerEmail = get('owner_email', 120).toLowerCase();
  if (ownerEmail && !EMAIL_RE.test(ownerEmail)) return { ok: false, error: 'Please check the owner\'s email.' };
  const instagram = get('instagram_handle', 100).replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/\/.*$/, '');
  const website = get('website_url', 200);
  const lat = Number(formData.get('home_lat') || NaN);
  const lng = Number(formData.get('home_lng') || NaN);
  const state = get('state', 3);
  const home = isInLiveArea(lat, lng, state) ? { home_lat: lat, home_lng: lng, state: isStateCode(state) ? state : guessState(lat, lng) } : null;
  const publish = formData.get('publish') === 'on';
  if (publish && !home) return { ok: false, error: 'We couldn\'t find that suburb on the map, and a van needs one to go live. Check the suburb or town name.' };
  const fields = {
    business_name,
    suburb: get('suburb', 60),
    description: get('description', 1500) || null,
    cuisine_type: formData.getAll('cuisine_type').map(String).filter((c) => ADD_CUISINES.includes(c)),
    instagram_handle: instagram || null,
    website_url: website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`) : null,
    phone: get('phone', 30) || null,
    status: publish ? 'approved' : 'pending',
    ...(home ?? {}),
  };

  const base = slugify(business_name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`;
    const { data, error } = await supabase.from('vendors').insert({ ...fields, slug }).select('id, slug').single();
    if (error?.code === '23505') continue;
    if (error || !data) return { ok: false, error: 'That didn\'t save.' };
    if (ownerEmail) {
      await supabase.from('vendor_private').upsert({ vendor_id: data.id, owner_email: ownerEmail }, { onConflict: 'vendor_id' });
    }
    refresh(data.slug);
    return {
      ok: true,
      message: ownerEmail
        ? `Added. When ${ownerEmail} logs in at foodvansnear.me/vendor/login, the listing becomes theirs.`
        : 'Added. You can hand it over later by adding the owner\'s email on its card below.',
    };
  }
  return { ok: false, error: 'That didn\'t save.' };
}

/** Sets who takes over a van the admin added. Only for vans nobody has logged in to yet. */
export async function setOwnerEmail(id: string, email: string): Promise<AdminResult> {
  const supabase = await requireAdmin();
  const clean = email.trim().toLowerCase().slice(0, 120);
  if (clean && !EMAIL_RE.test(clean)) return { ok: false, error: 'Please check the email.' };
  const { data: v } = await supabase.from('vendors').select('owner_id').eq('id', id).single();
  if (v?.owner_id) return { ok: false, error: 'This van is already linked to a login, so it can\'t be handed over.' };
  const { error } = await supabase.from('vendor_private').upsert({ vendor_id: id, owner_email: clean || null }, { onConflict: 'vendor_id' });
  if (error) return { ok: false, error: 'That didn\'t save.' };
  revalidatePath('/admin');
  return {
    ok: true,
    message: clean ? `Done. When ${clean} logs in at foodvansnear.me/vendor/login, the listing becomes theirs.` : 'Hand-over email removed.',
  };
}
