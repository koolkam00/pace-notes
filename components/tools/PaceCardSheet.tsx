'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useCopyLink } from '@/components/tools/ui';
import Sheet from '@/components/ui/Sheet.client';
import { paceCardFile, renderPaceCard, savePaceCard, type CardLook } from '@/lib/tools/pace-card';
import { paceCardAlt, type PaceCardModel } from '@/lib/tools/plan-splits';

const LOOKS: { value: CardLook; label: string }[] = [{ value: 'night', label: 'Night' }, { value: 'paper', label: 'Paper' }];
/** The width from which the panel is a dialog with both looks side by side (plan.css). */
const WIDE = '(min-width: 900px)';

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
 * the save button, which names that look, and the steps to set it. The image is drawn on the device from the planner's rows (`model`) once the fonts
 * are ready, and shown as a real <img>, so pressing and holding the picture saves it too. Loaded only when the visitor
 * opens it (the planner imports it lazily). Its buttons are not edits of the plan (data-not-edit).
 *
 * Under 900 px one look shows at a time, with a switch; from 900 px (December 22, 2026, review round 2) both looks stand
 * side by side and a click on one, or its name under it, chooses it. A ring by each name, filled on the chosen one, says so.
 */
export default function PaceCardSheet({ open, onClose, model }: { open: boolean; onClose: () => void; model: PaceCardModel }) {
  const [look, setLook] = useState<CardLook>('night');
  const [images, setImages] = useState<Partial<Record<CardLook, { key: string; url: string; blob: Blob }>>>({});
  const [failed, setFailed] = useState(false);
  const [save, setSave] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle');
  const [clock, setClock] = useState<{ time: string; date: string } | null>(null);
  const [device, setDevice] = useState<Device>('ios');
  const [wide, setWide] = useState(false);
  useEffect(() => { setDevice(deviceOf()); }, []);
  useEffect(() => {
    const mq = window.matchMedia(WIDE), set = () => setWide(mq.matches);
    set();
    mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  }, []);
  const { copied, copy } = useCopyLink();
  const key = JSON.stringify(model);
  const shown = wide ? LOOKS : LOOKS.filter((l) => l.value === look);
  const imageOf = (l: CardLook) => (images[l]?.key === key ? images[l]! : null);
  const current = imageOf(look);
  const wanted = shown.filter((l) => !imageOf(l.value)).map((l) => l.value).join();

  // Draw what is on show and not drawn yet, when the panel is open and whenever the plan or the units change; a replaced
  // picture's address is released.
  useEffect(() => {
    if (!open || !wanted) return undefined;
    let live = true;
    setFailed(false);
    for (const l of wanted.split(',') as CardLook[]) {
      renderPaceCard(model, l).then(
        (blob) => { if (live) setImages((old) => { if (old[l]) URL.revokeObjectURL(old[l]!.url); return { ...old, [l]: { key, url: URL.createObjectURL(blob), blob } }; }); },
        () => { if (live) setFailed(true); },
      );
    }
    return () => { live = false; };
    // `key` stands for the model.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key, wanted]);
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
  const choose = (l: CardLook) => { setLook(l); setSave('idle'); };

  // One look's radio button: in the switch on a phone, under its picture on a wide screen. Arrow keys move the choice.
  const radio = (l: (typeof LOOKS)[number], className: string, text: ReactNode) => (
    <button key={l.value} type="button" role="radio" aria-checked={look === l.value} className={className} tabIndex={look === l.value ? 0 : -1} data-look={l.value}
      onClick={() => choose(l.value)}
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const next = l.value === 'night' ? 'paper' : 'night';
        choose(next);
        (e.currentTarget.closest('[role="radiogroup"]')?.querySelector(`[data-look="${next}"]`) as HTMLElement | null)?.focus();
      }}>{text}</button>
  );
  const phone = (l: CardLook) => {
    const image = imageOf(l);
    return (
      <div className={`pace-card-phone is-${l}${image ? '' : failed ? ' is-failed' : ' is-rendering'}`} aria-busy={!image && !failed ? true : undefined}>
        {/* The two looks hold the same words, so the one not chosen is not read out a second time. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {image ? <img src={image.url} width={1080} height={1920} alt={l === look ? paceCardAlt(model) : ''} /> : failed ? <p>The picture could not be drawn in this browser.</p> : (
          <div className="pace-card-ghost" aria-hidden="true">{model.rows.map((r) => <i key={r.name} />)}</div>
        )}
        {image && clock ? <div className="pace-card-lock" aria-hidden="true"><span>{clock.date}</span><b>{clock.time}</b><i /><i /><u /></div> : null}
      </div>
    );
  };
  return (
    <Sheet id="pace-card" title="Your pace card" open={open} onClose={onClose} className="pace-card-sheet">
      <div className="tool-results pace-card" data-not-edit="">
        <div className="pace-card-words">
          <p className="pace-card-dek">For your lock screen: find the next distance, see the race time to be on.</p>
          {wide ? null : (
            <div className="pace-card-look">
              <span id="pace-card-look-label">Look</span>
              <div className="seg pace-card-seg" role="radiogroup" aria-labelledby="pace-card-look-label">
                {LOOKS.map((l) => radio(l, 'seg-btn', <span className="seg-label">{l.label}</span>))}
              </div>
            </div>
          )}
        </div>
        {wide ? (
          <div className="pace-card-looks" role="radiogroup" aria-label="Look">
            {shown.map((l) => (
              // The picture is a second way to press its name, for the pointer: the name under it is the control.
              <figure key={l.value} className={`pace-card-figure${look === l.value ? ' is-chosen' : ''}`} onClick={() => choose(l.value)}>
                {phone(l.value)}
                <figcaption>{radio(l, 'pace-card-pick', l.label)}</figcaption>
              </figure>
            ))}
          </div>
        ) : <figure className="pace-card-figure">{phone(look)}</figure>}
        {wide ? null : <PhoneSteps device={device} copied={copied} copy={copy} />}
      </div>
      <div className="pace-card-save" data-not-edit="">
        <button type="button" className="btn btn-primary pace-card-save-button" disabled={!current || save === 'busy'} onClick={onSave}>{save === 'saved' ? 'Saved' : `Save ${look} image`}</button>
        <p className="pace-card-save-note" role="status">{save === 'failed' ? 'Could not save. Press and hold the picture instead.' : ''}</p>
      </div>
      {wide ? <div className="pace-card-after" data-not-edit=""><PhoneSteps device={device} copied={copied} copy={copy} /></div> : null}
    </Sheet>
  );
}

/** How the picture gets on a lock screen: three taps on a phone; on a computer, the one step to the phone. */
function PhoneSteps({ device, copied, copy }: { device: Device; copied: boolean; copy: () => void }) {
  if (device !== 'computer') return <ol className="pace-card-steps">{STEPS[device].map((step) => <li key={step}>{step}</li>)}</ol>;
  return (
    <p className="pace-card-desk">
      To set it on your phone, open this plan there.{' '}
      <button type="button" className="pace-card-copy" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
      <span className="sr-only" aria-live="polite">{copied ? 'Link copied to the clipboard' : ''}</span>
    </p>
  );
}
