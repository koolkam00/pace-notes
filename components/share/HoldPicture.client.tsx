'use client';
import Sheet from '@/components/ui/Sheet.client';
import { holdWords } from '@/lib/share';

/**
 * A picture to press and hold, for a browser that can neither hand a picture to the device nor download one: the kind
 * inside some apps, which takes the press and does nothing (lib/share.ts insideApp). Its picture is the one the page
 * would have saved. Loaded only there. Styles: app/styles/components/share.css.
 */
export default function HoldPicture({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  return (
    <Sheet id="hold-picture" title="Save the image" open onClose={onClose} className="hold-picture">
      <p className="hold-picture-how">{holdWords()}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} />
    </Sheet>
  );
}
