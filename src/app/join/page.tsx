import { Check } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import type { Metadata } from 'next';
import { BUSINESS } from '@/lib/business';
import { PlanButton } from '@/components/ui/PlanButton';
import { FOUNDING, FOUNDING_REGIONS, PLANS, PRO_TRIAL_DAYS, formatPrice, isRegionId, type PlanId } from '@/lib/plans';
import { foundingSpotsByRegion, getStripe } from '@/lib/stripe';

export const metadata: Metadata = {
  title: 'List Your Food Van - Food Vans Near Me',
  description:
    'List your food truck, coffee cart or market stall free on Food Vans Near Me. Get found by hungry Tasmanians looking for their next favourite food van.',
};

/** Which plan each feature starts on. Higher plans include everything in the plans before them. */
const FEATURES: { label: string; from: PlanId }[] = [
  { label: 'Your own page with logo, cover photo and contact links', from: 'basic' },
  { label: '"Based here" pin, so you\'re on the map even when you\'re closed', from: 'basic' },
  { label: '"I\'m here" button to go live on the map', from: 'basic' },
  { label: 'Customer reviews', from: 'basic' },
  { label: 'Monthly page view count', from: 'basic' },
  { label: 'Full menu with prices', from: 'pro' },
  { label: 'Weekly trading times that show you automatically', from: 'pro' },
  { label: 'Email alerts to people who save your van', from: 'pro' },
  { label: '"Book this van" enquiry form', from: 'pro' },
  { label: 'Full stats: taps and nearby searches', from: 'pro' },
  { label: 'Featured gold pin and top spot in lists', from: 'premium' },
  { label: 'Up to 5 vans or events on the map at once', from: 'premium' },
  { label: 'Vendor of the Week eligibility', from: 'premium' },
  { label: 'Priority support', from: 'premium' },
];
const PLAN_ORDER: PlanId[] = ['basic', 'pro', 'premium'];

const FAQS = [
  {
    q: 'How do customers find me?',
    a: 'When you mark yourself as trading, your van appears on the map for people searching nearby. Customers can also browse by cuisine, dietary needs, payment method and suburb, and see which markets you trade at.',
  },
  {
    q: 'Can I update my location from my phone?',
    a: 'Yes. Your vendor dashboard works on your phone: tap "I\'m here" and your pin appears on the map straight away. It comes off by itself when your trading time is up.',
  },
  {
    q: 'What payment methods do customers use?',
    a: 'You can specify which payment methods you accept: EFTPOS, cash, Apple Pay and Google Pay. This is displayed on your profile so customers know what to bring.',
  },
  {
    q: 'Is the Free plan really free?',
    a: `Yes. No card, no trial that turns into a bill and no end date. New vans get ${PRO_TRIAL_DAYS} days of Pro first so you can try everything, then move to Free by themselves. You only pay if you choose to upgrade.`,
  },
  {
    q: 'What happens when my 30 days of Pro ends?',
    a: 'Your van stays on the map with its page, "Based here" pin, "I\'m here" button and reviews. Your menu, weekly times, trading alerts, booking form and full stats switch off. We keep your menu and times, so they come back if you upgrade.',
  },
  {
    q: 'Do I need an ABN to sign up?',
    a: 'No. If you have one, adding it helps us check and approve your van faster. It isn\'t shown publicly.',
  },
  {
    q: 'What is the founding vendor offer?',
    a: 'We have 15 founding spots for Tasmanian food vans, coffee carts and mobile food businesses, shared across the state: 6 in the South, 4 in the North, 3 in the North West and 2 on the East Coast. Founding vendors get Premium, our top plan, free for 12 months. No credit card needed. We\'ll email you before the free year ends. You only pay if you add a card and choose to continue. Otherwise you move to the Free plan and stay on the map.',
  },
  {
    q: 'I run more than one van. Do I need more than one listing?',
    a: 'No. On Premium, one listing can be on the map in up to 5 places at once, for example a second van, or a market and a wedding on the same day. Each spot gets its own name, so customers can tell them apart.',
  },
  {
    q: 'Can I cancel anytime?',
    a: 'Yes. There are no lock-in contracts. Cancel any time and your plan stays active until the end of the period you\'ve paid for. Then you move to the Free plan and stay on the map.',
  },
];

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; region?: string }>;
}) {
  const { checkout, region: regionParam } = await searchParams;
  const checkoutEnabled = getStripe() !== null;
  const spotsByRegion = checkoutEnabled ? await foundingSpotsByRegion() : null;
  const spotsLeft = spotsByRegion ? Object.values(spotsByRegion).reduce((sum, n) => sum + n, 0) : null;
  // If we can't count (e.g. Stripe not set up yet), keep showing the offer.
  const offerOpen = spotsLeft === null || spotsLeft > 0;
  // Founding spots are per region. The vendor picks theirs in the offer box below.
  const region = isRegionId(regionParam) ? FOUNDING_REGIONS.find((r) => r.id === regionParam) : undefined;
  const regionFull = Boolean(region && spotsByRegion && spotsByRegion[region.id] === 0);
  // The free Premium year shows on the plans unless the vendor's own region has run out.
  const foundingOpen = offerOpen && !regionFull;
  const freeHref = `/vendor/login?new=1${region ? `&region=${region.id}` : ''}`;
  const proPrice = `${formatPrice(PLANS.pro.priceCents)}/mo`;
  const premiumPrice = `${formatPrice(PLANS.premium.priceCents)}/mo`;

  return (
    <>
      <Header showSearch={false} />

      <main id="main-content">
        {/* Hero */}
        <div
          className="py-16 px-4 text-center"
          style={{
            background: 'linear-gradient(160deg, color-mix(in srgb, var(--primary) 10%, var(--bg)) 0%, var(--bg) 60%)',
          }}
        >
          <h1
            className="text-3xl sm:text-4xl lg:text-5xl font-extrabold mb-4"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--text)' }}
          >
            List Your Food Van
          </h1>
          <p className="text-[17px] max-w-2xl mx-auto mb-2" style={{ color: 'var(--muted)' }}>
            Get found by hungry Tasmanians looking for their next favourite food van. It&apos;s free to be on the map.
          </p>
        </div>

        {/* Pricing cards */}
        <section
          id="pricing"
          className="py-14 px-4"
          aria-label="Pricing plans"
          style={{ backgroundColor: 'var(--surface-off)' }}
        >
          {checkout === 'pick-region' && (
            <div
              role="alert"
              className="max-w-3xl mx-auto mb-6 rounded-xl border p-4 text-center text-[15px]"
              style={{ borderColor: 'var(--primary)', backgroundColor: 'var(--surface)', color: 'var(--text)' }}
            >
              Please choose where you mostly trade first.
            </div>
          )}
          {checkout && checkout !== 'pick-region' && (
            <div
              role="alert"
              className="max-w-3xl mx-auto mb-6 rounded-xl border p-4 text-center text-[15px]"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)' }}
            >
              Sorry, sign-up isn&apos;t working right now. Please try again shortly, or email{' '}
              <a href={`mailto:${BUSINESS.email}`} style={{ color: 'var(--primary)' }}>{BUSINESS.email}</a> and
              we&apos;ll set you up.
            </div>
          )}
          {offerOpen && (
          <div
            className="max-w-3xl mx-auto mb-10 rounded-2xl border-2 p-6 text-center"
            style={{ borderColor: 'var(--primary)', backgroundColor: 'color-mix(in srgb, var(--primary) 7%, var(--surface))' }}
          >
            <p className="text-[12px] font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--primary)' }}>
              Founding vendor offer
            </p>
            <p className="text-[20px] font-extrabold mb-2" style={{ fontFamily: 'var(--font-display)', color: 'var(--text)' }}>
              {FOUNDING.spots} founding vendors across Tasmania get Premium free for 12 months
            </p>
            <p className="text-[15px] mb-4" style={{ color: 'var(--muted)' }}>
              Every feature, no card. After 12 months, stay on Premium, switch to Pro or move to Free. Choose where you mostly trade, then tap Claim free Premium year below.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
              {FOUNDING_REGIONS.map((r) => {
                const left = spotsByRegion ? spotsByRegion[r.id] : null;
                const selected = region?.id === r.id;
                return (
                  <a
                    key={r.id}
                    href={`/join?region=${r.id}#pricing`}
                    aria-current={selected ? 'true' : undefined}
                    className="block rounded-xl border-2 p-3"
                    style={{
                      borderColor: selected ? 'var(--primary)' : 'var(--border)',
                      backgroundColor: selected ? 'color-mix(in srgb, var(--primary) 14%, var(--surface))' : 'var(--surface)',
                      color: 'var(--text)',
                    }}
                  >
                    <span className="block text-[15px] font-bold">{r.name}</span>
                    <span className="block text-[12px]" style={{ color: 'var(--muted)' }}>{r.hint}</span>
                    <span className="block text-[13px] font-bold mt-1" style={{ color: left === 0 ? 'var(--muted)' : 'var(--primary)' }}>
                      {left === null ? `${r.spots} spots` : left === 0 ? 'All taken' : `${left} of ${r.spots} left`}
                    </span>
                  </a>
                );
              })}
            </div>
            {region && (
              <p className="text-[15px] font-bold mt-4" style={{ color: 'var(--text)' }}>
                {regionFull
                  ? `The ${region.name} founding spots are all taken. You can still list your van free below.`
                  : `${region.name} selected. Now tap Claim free Premium year below.`}
              </p>
            )}
          </div>
          )}
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
            {PLAN_ORDER.map((id) => {
              const card = {
                basic: {
                  price: '$0',
                  note: `No card, no end date. Starts with ${PRO_TRIAL_DAYS} days of Pro.`,
                  heading: 'Get found',
                },
                pro: { price: proPrice, note: `Free for your first ${PRO_TRIAL_DAYS} days, no card needed.`, heading: 'Bring in customers and bookings' },
                premium: {
                  price: premiumPrice,
                  note: foundingOpen ? 'Free for 12 months for founding vendors.' : 'Billed monthly from the day you start.',
                  heading: 'Be seen first',
                },
              }[id];
              const highlight = foundingOpen ? id === 'premium' : id === 'pro';
              const level = PLAN_ORDER.indexOf(id);
              const own = FEATURES.filter((f) => f.from === id);
              const buttonClass = 'block w-full text-center rounded-full py-2.5 text-[15px] font-semibold';
              const solid = { backgroundColor: 'var(--primary)', color: 'white' } as React.CSSProperties;
              const outline = { border: '1px solid var(--border)', color: 'var(--text)' } as React.CSSProperties;
              return (
                <div
                  key={id}
                  className="rounded-2xl p-5 flex flex-col"
                  style={{ backgroundColor: 'var(--surface)', border: highlight ? '2px solid var(--primary)' : '1px solid var(--border)' }}
                >
                  <h3 className="text-[20px] font-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--text)' }}>
                    {PLANS[id].name}
                  </h3>
                  <p className="text-[14px] mb-3" style={{ color: 'var(--muted)' }}>{card.heading}</p>
                  <p className="text-[26px] font-extrabold" style={{ fontFamily: 'var(--font-display)', color: 'var(--text)' }}>{card.price}</p>
                  <p className="text-[13px] mb-4" style={{ color: 'var(--muted)' }}>{card.note}</p>
                  <ul className="space-y-2 mb-6 flex-1">
                    {level > 0 && (
                      <li className="text-[14px] font-semibold" style={{ color: 'var(--text)' }}>
                        Everything in {PLANS[PLAN_ORDER[level - 1]].name}, plus:
                      </li>
                    )}
                    {own.map((f) => (
                      <li key={f.label} className="flex items-start gap-2 text-[14px]" style={{ color: 'var(--text)' }}>
                        <Check size={16} className="mt-0.5 flex-shrink-0" style={{ color: 'var(--success)' }} aria-hidden="true" />
                        {f.label}
                      </li>
                    ))}
                  </ul>
                  {id === 'premium' ? (
                    <PlanButton plan="premium" region={region?.id} enabled={checkoutEnabled} className={buttonClass} style={highlight ? solid : outline}>
                      {foundingOpen ? 'Claim free Premium year' : 'Get Premium'}
                    </PlanButton>
                  ) : (
                    <a href={freeHref} className={buttonClass} style={highlight ? solid : outline}>
                      {id === 'basic' ? 'List my van free' : `Try Pro free for ${PRO_TRIAL_DAYS} days`}
                    </a>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-center text-[13px] mt-4" style={{ color: 'var(--muted)' }}>
            All prices include GST. Cancel any time.
          </p>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="py-14 px-4" aria-label="How it works">
          <div className="max-w-4xl mx-auto">
            <h2
              className="text-[26px] font-bold text-center mb-10"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--text)' }}
            >
              How it works
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
              {[
                {
                  icon: '📝',
                  title: 'Create your profile',
                  desc: 'Add photos, what you sell, dietary info and social links. Takes less than 10 minutes.',
                },
                {
                  icon: '📍',
                  title: 'Update your location',
                  desc: 'Tap "I\'m Here!" when you start trading. Your live pin appears on the map instantly.',
                },
                {
                  icon: '🔍',
                  title: 'Get discovered',
                  desc: 'Hungry customers nearby find you on the map and come straight to your van.',
                },
              ].map(({ icon, title, desc }) => (
                <div key={title} className="text-center">
                  <div className="text-5xl mb-4" aria-hidden="true">
                    {icon}
                  </div>
                  <h3
                    className="text-[18px] font-bold mb-2"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--text)' }}
                  >
                    {title}
                  </h3>
                  <p className="text-[15px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                    {desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>


        {/* FAQ */}
        <section className="py-14 px-4" aria-label="Frequently asked questions">
          <div className="max-w-2xl mx-auto">
            <h2
              className="text-[26px] font-bold text-center mb-10"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--text)' }}
            >
              Frequently asked questions
            </h2>
            <div className="space-y-4">
              {FAQS.map(({ q, a }) => (
                <details
                  key={q}
                  className="rounded-xl border overflow-hidden"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <summary
                    className="px-5 py-4 text-[15px] font-semibold cursor-pointer select-none list-none flex items-center justify-between"
                    style={{ backgroundColor: 'var(--surface)', color: 'var(--text)' }}
                  >
                    {q}
                    <span className="ml-3 flex-shrink-0 text-[20px]" style={{ color: 'var(--primary)' }} aria-hidden="true">+</span>
                  </summary>
                  <div
                    className="px-5 py-4 text-[14px] leading-relaxed"
                    style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
                  >
                    {a}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section
          className="py-16 px-4 text-center"
          style={{
            background: 'linear-gradient(135deg, color-mix(in srgb, var(--primary) 12%, var(--bg)) 0%, var(--bg) 70%)',
          }}
          aria-label="Sign up call to action"
        >
          <h2
            className="text-[28px] sm:text-[32px] font-extrabold mb-3"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--text)' }}
          >
            Ready to get started?
          </h2>
          <p className="text-[16px] mb-8" style={{ color: 'var(--muted)' }}>
            {foundingOpen
              ? `${FOUNDING.spots} founding vendors across Tasmania get Premium free for 12 months. Every other van can be on the map free.`
              : 'Being on the map is free. Upgrade only if you want more.'}
          </p>
          <a
            href="#pricing"
            className="inline-flex items-center gap-2 rounded-full px-8 py-4 text-[16px] font-bold text-white"
            style={{ backgroundColor: 'var(--primary)' }}
          >
            {foundingOpen ? 'See the plans' : 'List my van free'}
          </a>
          <p className="mt-3 text-[13px]" style={{ color: 'var(--muted)' }}>
            No credit card needed for the Free plan.
          </p>
        </section>
      </main>

      <Footer />
    </>
  );
}
