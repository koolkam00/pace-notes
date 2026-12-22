import fs from 'node:fs';
import path from 'node:path';
import FrameActions from '@/components/viz/FrameActions.client';

/**
 * The chart frame's row of actions under a beat whose finding has a "From the half" card (public/charts/cards/, drawn by
 * scripts/build-chart-cards.cjs --set half): "Save image", and with `send` the page's "Share" at the right, as the row under every
 * chart on the site has it: once a page (/half's opening figure; a story sends its link from the share row at its end) (components/viz/FrameActions.client.tsx). Until December 22, 2026 "Save image" stood there alone. Nothing
 * shows until the card's image is in the build. In a file of its own, apart from the server-drawn charts (HalfCharts.tsx): a page
 * that draws one of those without this row (the half marathon pace chart) then does not load the share script.
 */
export function HalfActions({ slug, title, send = false }: { slug: string; title: string; send?: boolean }) {
  const name = [`${slug}.png`, `half-${slug}.png`].find((f) => fs.existsSync(path.join(process.cwd(), 'public/charts/cards', f)));
  if (!name) return null;
  return <FrameActions share={{ title: `${title} | Pace Notes`, image: `/charts/cards/${name}`, imageName: `pace-notes-${slug}.png`, main: false, send }} />;
}
