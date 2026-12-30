import 'server-only';
import { BUSINESS } from '@/lib/business';
import { escapeHtml, sendEmail } from '@/lib/email';

const SITE = BUSINESS.website;

/** Tells us a new listing is waiting for approval, so the "usually within a day" promise holds. */
export async function notifyNewListing(opts: { businessName: string; suburb: string; ownerEmail: string | null | undefined }) {
  const name = opts.businessName;
  const text = `${name}${opts.suburb ? ` (${opts.suburb})` : ''} has just set up their listing and is waiting for approval.\n\nOwner's login email: ${opts.ownerEmail ?? 'unknown'}\n\nReview it here: ${SITE}/admin`;
  await sendEmail({
    to: BUSINESS.email,
    subject: `New listing to approve: ${name}`,
    text,
    html: `<p><strong>${escapeHtml(name)}</strong>${opts.suburb ? ` (${escapeHtml(opts.suburb)})` : ''} has just set up their listing and is waiting for approval.</p>
<p>Owner's login email: ${escapeHtml(opts.ownerEmail ?? 'unknown')}</p>
<p><a href="${SITE}/admin">Review it in admin</a></p>`,
    ...(opts.ownerEmail ? { replyTo: opts.ownerEmail } : {}),
  });
}

/** Tells the vendor their listing is live. */
export async function notifyApproved(opts: { to: string | null | undefined; businessName: string; slug: string; proTrial?: boolean }) {
  if (!opts.to) return;
  const url = `${SITE}/van/${opts.slug}`;
  const login = `${SITE}/vendor/login`;
  const trial = opts.proTrial
    ? 'You have every Pro feature free for the next 30 days: your full menu, weekly trading times, booking enquiries, stats and email alerts to people who save your van. After that you move to our Free plan by yourself and stay on the map. There is nothing to cancel and nothing to pay.'
    : '';
  await sendEmail({
    to: opts.to,
    subject: `${opts.businessName} is now on the map`,
    text: `Good news - ${opts.businessName} is now live on Food Vans Near Me.\n\nYour page: ${url}\n\nWhen you start trading, log in on your phone (${login}) and tap "I'm here". Your pin appears on the map straight away and comes off by itself when you finish.${trial ? `\n\n${trial}` : ''}\n\nTip: share your page on your Facebook and Instagram so regulars can find you.\n\nQuestions? Just reply to this email.\n\nDave\nFood Vans Near Me`,
    html: `<p>Good news - <strong>${escapeHtml(opts.businessName)}</strong> is now live on Food Vans Near Me.</p>
<p><a href="${url}">See your page</a></p>
<p>When you start trading, <a href="${login}">log in on your phone</a> and tap <strong>"I'm here"</strong>. Your pin appears on the map straight away and comes off by itself when you finish.</p>
${trial ? `<p>${trial}</p>` : ''}
<p>Tip: share your page on your Facebook and Instagram so regulars can find you.</p>
<p>Questions? Just reply to this email.</p>
<p>Dave<br>Food Vans Near Me</p>`,
    replyTo: BUSINESS.email,
  });
}

/** Tells us someone has just signed up through Stripe, so we can help them set up their listing. */
export async function notifyNewSignup(opts: {
  businessName: string | null;
  email: string | null;
  phone: string | null;
  plan: string;
  region: string | null;
  founding: boolean;
}) {
  const name = opts.businessName || opts.email || 'A new vendor';
  const lines = [
    `Business: ${opts.businessName ?? 'not given'}`,
    `Email: ${opts.email ?? 'not given'}`,
    `Phone: ${opts.phone ?? 'not given'}`,
    `Plan: ${opts.plan}${opts.founding ? ' - FOUNDING (free 12 months)' : ''}`,
    `Region: ${opts.region ?? 'not given'}`,
  ];
  await sendEmail({
    to: BUSINESS.email,
    subject: `${opts.founding ? 'Founding vendor' : 'New vendor'} signed up: ${name}`,
    text: `${lines.join('\n')}\n\nThey still need to log in and set up their listing. Admin: ${SITE}/admin`,
    html: `<p>${lines.map(escapeHtml).join('<br>')}</p><p>They still need to log in and set up their listing. <a href="${SITE}/admin">Open admin</a></p>`,
    ...(opts.email ? { replyTo: opts.email } : {}),
  });
}

/**
 * Someone signed up again with an email that already has a plan. The new sign-up was cancelled
 * automatically; this tells the vendor how to log in, and tells us it happened.
 */
export async function notifyDuplicateSignup(opts: { email: string; originalId: string; duplicateId: string }) {
  const login = `${SITE}/vendor/login`;
  await sendEmail({
    to: opts.email,
    subject: "You're already signed up with Food Vans Near Me",
    text: `Hi,\n\nThanks for signing up again - but you're already signed up with this email, so we've kept your original plan and cancelled the new one. Nothing has changed for you and nothing has been charged.\n\nTo get into your listing, go to ${login}, enter ${opts.email} and tap the link in the email we send (or type the code from it).\n\nIf you get stuck, just reply to this email.\n\nDave\nFood Vans Near Me`,
    html: `<p>Hi,</p>
<p>Thanks for signing up again - but you're already signed up with this email, so we've kept your original plan and cancelled the new one. Nothing has changed for you and nothing has been charged.</p>
<p>To get into your listing, <a href="${login}">log in here</a> with <strong>${escapeHtml(opts.email)}</strong> and tap the link in the email we send (or type the code from it).</p>
<p>If you get stuck, just reply to this email.</p>
<p>Dave<br>Food Vans Near Me</p>`,
    replyTo: BUSINESS.email,
  });
  await sendEmail({
    to: BUSINESS.email,
    subject: `Duplicate sign-up cancelled: ${opts.email}`,
    text: `${opts.email} signed up again while already having a plan. The new subscription (${opts.duplicateId}) was cancelled automatically and its founding spot freed. Their original plan (${opts.originalId}) is unchanged.\n\nThey may be having trouble logging in - worth a quick check.`,
    html: `<p>${escapeHtml(opts.email)} signed up again while already having a plan. The new subscription (${opts.duplicateId}) was cancelled automatically and its founding spot freed. Their original plan (${opts.originalId}) is unchanged.</p><p>They may be having trouble logging in - worth a quick check.</p>`,
  });
}
