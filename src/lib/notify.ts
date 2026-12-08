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
export async function notifyApproved(opts: { to: string | null | undefined; businessName: string; slug: string }) {
  if (!opts.to) return;
  const url = `${SITE}/van/${opts.slug}`;
  const login = `${SITE}/vendor/login`;
  await sendEmail({
    to: opts.to,
    subject: `${opts.businessName} is now on the map`,
    text: `Good news - ${opts.businessName} is now live on Food Vans Near Me.\n\nYour page: ${url}\n\nWhen you start trading, log in on your phone (${login}) and tap "I'm here". Your pin appears on the map straight away and comes off by itself when you finish.\n\nTip: share your page on your Facebook and Instagram so regulars can save you and get a heads-up when you're trading.\n\nQuestions? Just reply to this email.\n\nDave\nFood Vans Near Me`,
    html: `<p>Good news - <strong>${escapeHtml(opts.businessName)}</strong> is now live on Food Vans Near Me.</p>
<p><a href="${url}">See your page</a></p>
<p>When you start trading, <a href="${login}">log in on your phone</a> and tap <strong>"I'm here"</strong>. Your pin appears on the map straight away and comes off by itself when you finish.</p>
<p>Tip: share your page on your Facebook and Instagram so regulars can save you and get a heads-up when you're trading.</p>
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
