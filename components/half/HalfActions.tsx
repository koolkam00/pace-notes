import fs from 'node:fs';
import path from 'node:path';
import ShareRow from '@/components/share/ShareRow.client';
import TablesRow from '@/components/viz/TablesRow.client';
import type { TablesNote } from '@/components/ui/Values';

/**
 * The half chapter's share row, the one every page has (components/share/ShareRow.client.tsx), under the opening figure,
 * after the row to the page's tables, as on every research page (components/share/PageActions.tsx):
 * "Save image" hands over that finding's card (public/charts/cards/, drawn by scripts/build-chart-cards.cjs --set half)
 * and goes with it when the card is withdrawn. One row a page: until December 22, 2026 a lone "Save image" also stood
 * under a beat of the page and of the story from half to full, whose own row closes it. In a file of its own, apart from
 * the server-drawn charts (HalfCharts.tsx): a page that draws one of those without this row (the half marathon pace
 * chart) then does not load the share script.
 */
export function HalfActions({ slug, title, tables }: { slug: string; title: string; tables?: TablesNote | null }) {
  const drawn = fs.existsSync(path.join(process.cwd(), 'public/charts/cards', `${slug}.png`));
  return (
    <div className="page-acts" data-share={drawn ? 'card' : 'link'}>
      {tables ? <TablesRow {...tables} /> : null}
      <ShareRow title={`${title} | Pace Notes`} image={drawn ? `/charts/cards/${slug}.png` : null} imageName={`pace-notes-${slug}.png`} />
    </div>
  );
}
