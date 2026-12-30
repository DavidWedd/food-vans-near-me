'use client';

import { useState, useTransition } from 'react';
import { MapPin } from 'lucide-react';
import { goLive, stopLive, type ActionResult } from '@/app/vendor/actions';
import { geocodeSpot, reversePlace } from '@/lib/geo';
import { isInLiveArea, LIVE_AREA_NAME } from '@/lib/regions';
import { MAX_LIVE_PINS } from '@/lib/live';
import { Card, Notice, PrimaryButton, SecondaryButton, inputClass, inputStyle } from './ui';

function timeLeft(expiresAt: string) {
  const mins = Math.round((new Date(expiresAt).getTime() - Date.now()) / 60000);
  if (mins <= 0) return null;
  if (mins < 60) return `${mins} minutes`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h} hours`;
}

type Pin = { id: string; suburb: string; event_name?: string | null; expires_at: string; notes?: string | null };

export function ImHereCard({
  pins,
  multi,
  approved,
}: {
  /** Pins on the map right now, newest first */
  pins: Pin[];
  /** Premium: can have several pins at once */
  multi: boolean;
  approved: boolean;
}) {
  const live = pins[0] ?? null;
  const [hours, setHours] = useState(4);
  const [note, setNote] = useState('');
  const [eventName, setEventName] = useState('');
  const [mode, setMode] = useState<'gps' | 'address'>('gps');
  const [address, setAddress] = useState('');
  const [result, setResult] = useState<ActionResult | null>(null);
  const [locating, setLocating] = useState(false);
  const [pending, start] = useTransition();
  const remaining = live ? timeLeft(live.expires_at) : null;

  const byAddress = async () => {
    setResult(null);
    if (address.trim().length < 3) {
      setResult({ ok: false, error: 'Type the street address or place, with the suburb, e.g. "Salamanca Place, Hobart".' });
      return;
    }
    setLocating(true);
    const spot = await geocodeSpot(address.trim(), '');
    if (!spot) {
      setLocating(false);
      setResult({ ok: false, error: `We couldn't find that address in ${LIVE_AREA_NAME}. Try adding the suburb.` });
      return;
    }
    const place = await reversePlace(spot.lat, spot.lng);
    setLocating(false);
    start(async () => setResult(await goLive({ lat: spot.lat, lng: spot.lng, hours, suburb: place.suburb, state: place.state ?? spot.state, note, eventName, addAnother: multi })));
  };

  const go = () => (mode === 'gps' ? imHere() : byAddress());

  const imHere = () => {
    setResult(null);
    if (!navigator.geolocation) {
      setResult({ ok: false, error: 'Your phone or browser can\'t share its location.' });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const place = await reversePlace(lat, lng);
        setLocating(false);
        if (!isInLiveArea(lat, lng, place.state)) {
          setResult({ ok: false, error: `Your location looks like it's outside ${LIVE_AREA_NAME}, so we can't pin you yet.` });
          return;
        }
        start(async () => setResult(await goLive({ lat, lng, hours, suburb: place.suburb, state: place.state, note, eventName, addAnother: multi })));
      },
      (err) => {
        setLocating(false);
        setResult({
          ok: false,
          error:
            err.code === err.PERMISSION_DENIED
              ? 'Location is blocked. Allow location for foodvansnear.me in your phone or browser settings, then try again.'
              : 'We couldn\'t get your location. Make sure location is turned on and try again.',
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const form = (
        <div>
          <div className="flex flex-wrap gap-2 mb-4" role="radiogroup" aria-label="How to find your spot">
            {([
              ['gps', 'Use my phone\'s location'],
              ['address', 'Type the address'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={mode === key}
                onClick={() => setMode(key)}
                className="rounded-full px-4 py-2 text-[14px] font-semibold border"
                style={{
                  borderColor: mode === key ? 'var(--primary)' : 'var(--border)',
                  backgroundColor: mode === key ? 'var(--primary)' : 'transparent',
                  color: mode === key ? 'white' : 'var(--text)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 'address' && (
            <label className="block mb-4">
              <span className="block text-[14px] font-semibold mb-1" style={{ color: 'var(--text)' }}>
                Where are you?
              </span>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                maxLength={150}
                placeholder="e.g. Salamanca Place, Hobart"
                className={inputClass}
                style={inputStyle}
              />
              <span className="block text-[12px] mt-1" style={{ color: 'var(--muted)' }}>
                Handy if you&apos;re setting up from home before you leave.
              </span>
            </label>
          )}
          <div className="grid sm:grid-cols-2 gap-4 mb-4">
            <label className="block">
              <span className="block text-[14px] font-semibold mb-1" style={{ color: 'var(--text)' }}>
                How long are you here?
              </span>
              <select
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
                className={inputClass}
                style={inputStyle}
              >
                {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((h) => (
                  <option key={h} value={h}>
                    {h} hour{h > 1 ? 's' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-[14px] font-semibold mb-1" style={{ color: 'var(--text)' }}>
                {multi ? 'Event, market or van name' : 'Event or market (optional)'}
              </span>
              <input
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                maxLength={80}
                placeholder="e.g. Salamanca Market"
                className={inputClass}
                style={inputStyle}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="block text-[14px] font-semibold mb-1" style={{ color: 'var(--text)' }}>
                Note for customers (optional)
              </span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
                placeholder="e.g. Next to the playground"
                className={inputClass}
                style={inputStyle}
              />
            </label>
          </div>
          <PrimaryButton type="button" busy={pending || locating} onClick={go} colour="var(--success)">
            {locating ? 'Finding you…' : multi && pins.length > 0 ? 'Add this spot to the map' : "I'm here - put me on the map"}
          </PrimaryButton>
        </div>
  );

  return (
    <Card
      title="I'm here"
      intro="When you start trading, tap the button. We use your phone's location (or an address you type) to put your van on the map, and it comes off by itself when your time's up."
    >
      {!approved && (
        <p className="text-[14px] mb-4" style={{ color: 'var(--muted)' }}>
          You can try this now, but your pin only shows to the public once we&apos;ve approved your listing.
        </p>
      )}
      {multi ? (
        <div>
          {pins.length > 0 && (
            <div className="mb-6">
              <p className="text-[16px] mb-3" style={{ color: 'var(--text)' }}>
                <MapPin size={18} className="inline -mt-1 mr-1" style={{ color: 'var(--success)' }} />
                <strong>
                  You&apos;re on the map in {pins.length} {pins.length === 1 ? 'spot' : 'spots'}
                </strong>
              </p>
              <ul className="space-y-2 mb-4">
                {pins.map((pin) => (
                  <li
                    key={pin.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <span className="text-[15px]" style={{ color: 'var(--text)' }}>
                      <strong>{pin.event_name || pin.suburb || 'Your spot'}</strong>
                      {pin.event_name && pin.suburb ? `, ${pin.suburb}` : ''}
                      {timeLeft(pin.expires_at) ? (
                        <span style={{ color: 'var(--muted)' }}> - {timeLeft(pin.expires_at)} left</span>
                      ) : null}
                    </span>
                    <SecondaryButton disabled={pending} onClick={() => start(async () => setResult(await stopLive(pin.id)))}>
                      Take this spot off
                    </SecondaryButton>
                  </li>
                ))}
              </ul>
              {pins.length > 1 && (
                <SecondaryButton disabled={pending} onClick={() => start(async () => setResult(await stopLive()))}>
                  I&apos;ve finished for the day (take all spots off)
                </SecondaryButton>
              )}
            </div>
          )}
          {pins.length >= MAX_LIVE_PINS ? (
            <p className="text-[14px]" style={{ color: 'var(--muted)' }}>
              That&apos;s the most spots you can have at once ({MAX_LIVE_PINS}). Take one off to add another.
            </p>
          ) : (
            <>
              {pins.length > 0 && (
                <p className="text-[15px] font-semibold mb-1" style={{ color: 'var(--text)' }}>
                  Add another spot
                </p>
              )}
              {pins.length > 0 && (
                <p className="text-[13px] mb-3" style={{ color: 'var(--muted)' }}>
                  For a second van or another event. Give it a name so customers can tell your spots apart.
                </p>
              )}
              {form}
            </>
          )}
        </div>
      ) : live && remaining ? (
        <div>
          <p className="text-[16px] mb-4" style={{ color: 'var(--text)' }}>
            <MapPin size={18} className="inline -mt-1 mr-1" style={{ color: 'var(--success)' }} />
            <strong>You&apos;re on the map</strong>
            {live.suburb ? ` in ${live.suburb}` : ''} for another {remaining}.
          </p>
          <div className="flex flex-wrap gap-3">
            <PrimaryButton type="button" busy={pending || locating} onClick={imHere}>
              Update my spot (use my location)
            </PrimaryButton>
            <SecondaryButton disabled={pending} onClick={() => start(async () => setResult(await stopLive()))}>
              I&apos;ve finished for the day
            </SecondaryButton>
          </div>
        </div>
      ) : (
        form
      )}
      {!multi && (
        <p className="text-[13px] mt-5" style={{ color: 'var(--muted)' }}>
          Running more than one van, or at two events at once? Premium shows all your spots on the map at the same time. You can change plan under Billing below.
        </p>
      )}
      <Notice result={result} />
    </Card>
  );
}
