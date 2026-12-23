import Arrow from '@/components/ui/Arrow';
import { shareImages } from '@/lib/share-card';
import ShareRow from './ShareRow.client';

/**
 * The actions under a research page's lead figure: the row to the page's tables, in the words of the fold it opens at the
 * foot ("Table", or "Tables 4"; AllNumbers) with a down arrow, since it goes there rather than opening in place (a bare
 * "Table" until December 23, 2026 said neither how many nor that it moves; the site-ten review, round 4); then the share
 * row every page has (components/share/ShareRow.client.tsx), with "Save image" while the page has a card whose reading
 * holds. Once a page. Until December 22, 2026 a story had the share row after its last beat, and
 * /finish-times, /slowdown and the analyses had none.
 */
export default function PageActions({ path, title, tables = 0 }: {
  /** The page's canonical path: its card is looked up by it. */
  path: string;
  /** The page's title, handed to the system share sheet. */
  title: string;
  /** How many tables the fold at the page's foot holds (AllNumbers counts the same list; verify-seo compares the two). */
  tables?: number;
}) {
  const images = shareImages(path);
  return (
    <div className="page-acts" data-share={images ? 'card' : 'link'}>
      {tables ? <a className="frame-act is-jump" href="#tables">{tables === 1 ? 'Table' : <>Tables<small>{tables}</small></>}<Arrow dir="down" /></a> : null}
      <ShareRow title={`${title} | Pace Notes`} image={images?.save ?? null} imageName={images?.name} />
    </div>
  );
}
