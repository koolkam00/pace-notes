import FrameActions from '@/components/viz/FrameActions.client';
import { shareImages } from '@/lib/share-card';

/**
 * The actions under a research page's lead figure: "Table" in its ruled row (to the page's fold of tables at its foot),
 * then the share row every page has (components/share/ShareRow.client.tsx), with "Save image" while the page has a card
 * whose reading holds. Once a page. Until December 22, 2026 a story had the share row after its last beat, and
 * /finish-times, /slowdown and the analyses had none.
 */
export default function PageActions({ path, title, tables = true }: {
  /** The page's canonical path: its card is looked up by it. */
  path: string;
  /** The page's title, handed to the system share sheet. */
  title: string;
  /** The page folds its tables at its foot (AllNumbers). */
  tables?: boolean;
}) {
  const images = shareImages(path);
  return (
    <div className="page-acts" data-share={images ? 'card' : 'link'}>
      <FrameActions tables={tables ? '#tables' : undefined} share={{ title: `${title} | Pace Notes`, image: images?.save ?? null, imageName: images?.name }} />
    </div>
  );
}
