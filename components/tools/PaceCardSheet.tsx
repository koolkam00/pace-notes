'use client';

import { useEffect, useRef, useState } from 'react';
import { useCopyLink } from '@/components/tools/ui';
import Sheet from '@/components/ui/Sheet.client';
import { paceCardFile, renderPaceCard, savePaceCard, type CardLook } from '@/lib/tools/pace-card';
import { paceCardAlt, type PaceCardModel } from '@/lib/tools/plan-splits';

const LOOKS: { value: CardLook; label: string; caption: string }[] = [
  { value: 'night', label: 'Night', caption: 'Night, on a lock screen' },
  { value: 'paper', label: 'Paper', caption: 'Paper, on a lock screen' },
];

/**
 * How to set the picture as a lock screen, by where the panel is open (read from the browser once it is open): an
 * iPhone or iPad, an Android phone, or a computer, where saving puts the image on the computer and the one useful step
 * is to open the same plan on the phone (December 19, 2026: the iPhone's three taps were shown to everyone).
 */
type Device = 'ios' | 'android' | 'computer';
const STEPS: Record<Exclude<Device, 'computer'>, string[]> = {
  ios: ['Save the image to Photos.', 'Open it, tap Share, then Use as Wallpaper.', 'Choose Lock Screen. The phone’s clock sits in the clear space at the top.'],
  android: ['Save the image.', 'Open it in Photos, tap the three dots, then Use as, then Wallpaper.', 'Choose Lock screen. The phone’s clock sits in the clear space at the top.'],
};
function deviceOf(): Device {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  // An iPad asks for the desktop site and calls itself a Mac; it is the one "Mac" with a touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return window.matchMedia('(pointer: coarse)').matches ? 'ios' : 'computer';
}

/** The time and the date a lock screen would show now, for the preview's clock (the device's own, never a typed figure). */
function lockClock(now: Date): { time: string; date: string } {
  return {
    time: `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`,
    date: now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }),
  };
}

/**
 * The pace card's panel (the site-ten spec, section 3): the card as it will sit on a lock screen, the choice of look,
 * Save image and the three steps to set it. The image is drawn on the device from the planner's rows (`model`) once the
 * fonts are ready, and shown as a real <img>, so pressing and holding the picture saves it too. Loaded only when the
 * visitor opens it (the planner imports it lazily). Its buttons are not edits of the plan (data-not-edit).
 */
export default function PaceCardSheet({ open, onClose, model, kicker }: { open: boolean; onClose: () => void; model: PaceCardModel; kicker: string }) {
  const [look, setLook] = useState<CardLook>('night');
  const [image, setImage] = useState<{ key: string; url: string; blob: Blob } | null>(null);
  const [failed, setFailed] = useState(false);
  const [save, setSave] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle');
  const [clock, setClock] = useState<{ time: string; date: string } | null>(null);
  const [device, setDevice] = useState<Device>('ios');
  useEffect(() => { setDevice(deviceOf()); }, []);
  const { copied, copy } = useCopyLink();
  const key = `${look}|${JSON.stringify(model)}`;
  const current = image && image.key === key ? image : null;

  // Draw when the panel is open and whenever the plan, the units or the look change; the last picture's address is released.
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setFailed(false);
    renderPaceCard(model, look).then(
      (blob) => { if (live) setImage((old) => { if (old) URL.revokeObjectURL(old.url); return { key, url: URL.createObjectURL(blob), blob }; }); },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
    // `key` stands for the model and the look.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);
  useEffect(() => { if (open) { setClock(lockClock(new Date())); setSave('idle'); } }, [open]);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onSave = async () => {
    if (!current || save === 'busy') return;
    setSave('busy');
    window.clearTimeout(timer.current);
    try {
      const done = await savePaceCard(current.blob, paceCardFile(model));
      setSave(done === 'cancelled' ? 'idle' : 'saved');
      if (done !== 'cancelled') timer.current = window.setTimeout(() => setSave('idle'), 2000);
    } catch {
      setSave('failed');
    }
  };

  const caption = LOOKS.find((l) => l.value === look)!.caption;
  return (
    <Sheet id="pace-card" title="Your pace card" open={open} onClose={onClose} className="pace-card-sheet">
      <div className="tool-results pace-card" data-not-edit="">
        <p className="t-kicker pace-card-kicker">{kicker}</p>
        <p className="pace-card-dek">An image for your lock screen. Raise the phone, find the mat you are coming to, read the clock time beside it.</p>
        <div className="pace-card-look">
          <span id="pace-card-look-label">Look</span>
          <div className="seg pace-card-seg" role="radiogroup" aria-labelledby="pace-card-look-label">
            {LOOKS.map((l) => (
              <button key={l.value} type="button" role="radio" aria-checked={look === l.value} className="seg-btn" tabIndex={look === l.value ? 0 : -1}
                onClick={() => setLook(l.value)}
                onKeyDown={(e) => {
                  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
                  e.preventDefault();
                  const next = l.value === 'night' ? 'paper' : 'night';
                  setLook(next);
                  (e.currentTarget.parentElement?.querySelector(`[data-look="${next}"]`) as HTMLElement | null)?.focus();
                }} data-look={l.value}><span className="seg-label">{l.label}</span></button>
            ))}
          </div>
        </div>
        {/* On a computer the one step comes before the tall picture, or it sits under the fold of the panel. */}
        {device === 'computer' ? (
          <p className="pace-card-desk">
            Saving here puts the image on this computer. To set it on your phone, open this plan there:{' '}
            <button type="button" className="pace-card-copy" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
            <span className="sr-only" aria-live="polite">{copied ? 'Link copied to the clipboard' : ''}</span>
          </p>
        ) : null}
        <figure className="pace-card-figure">
          <div className={`pace-card-phone is-${look}${current ? '' : failed ? ' is-failed' : ' is-rendering'}`} aria-busy={!current && !failed ? true : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {current ? <img src={current.url} width={1080} height={1920} alt={paceCardAlt(model)} /> : failed ? <p>The picture could not be drawn in this browser.</p> : (
              <div className="pace-card-ghost" aria-hidden="true">{model.rows.map((r) => <i key={r.name} />)}</div>
            )}
            {current && clock ? <div className="pace-card-lock" aria-hidden="true"><span>{clock.date}</span><b>{clock.time}</b><i /><i /><u /></div> : null}
          </div>
          <figcaption>{caption}</figcaption>
        </figure>
        {device === 'computer' ? null : <ol className="pace-card-steps">{STEPS[device].map((step) => <li key={step}>{step}</li>)}</ol>}
      </div>
      <div className="pace-card-save" data-not-edit="">
        <button type="button" className="btn btn-primary pace-card-save-button" disabled={!current || save === 'busy'} onClick={onSave}>{save === 'saved' ? 'Saved' : 'Save image'}</button>
        <p className="pace-card-save-note" role="status">{save === 'failed' ? 'Could not save. Press and hold the picture instead.' : ''}</p>
      </div>
    </Sheet>
  );
}
