import { UnitLink as Link } from '@/components/UnitsProvider';
import EndStrip from '@/components/EndStrip';
import { StoryHero } from '@/components/story/StoryPage';
import { TierTerm } from '@/components/ui/TierTag';
import { getHalfRaceManifest, readHalfRaces } from '@/lib/half-server';
import { dataHref } from '@/components/methods/shared';
import { HALF_NAME, HALF_PATH } from './HalfPage';
import { tierWords } from '@/lib/tiers';
import { RaceFold } from './HalfRaceRows';
import HalfRacesAll from './HalfRacesAll.client';

export const HALF_RACES_PATH = '/half/races';
export const HALF_RACES_NAME = 'Half marathon races';

/** "Weaker-source": what the tier's name adds to "Verified", in the module's own words (lib/tiers.ts). */
const WEAKER = tierWords('stamped_weaker_source').split(', ')[1].replace(/^w/, 'W').replace(' ', '-');

/**
 * /half/races: every half marathon race with results, year by year (docs/HALF_MARATHON.md, rule R6; the files of
 * public/data/half/races/). Static and light: the page opens on the search of every race, then lists, a row each with its years in a fold, the races with three or more years of a
 * verified tier (the file's `full_list`), and every other race comes on demand (HalfRacesAll). No race or year has an
 * address of its own. The root names the scope "races" for verify-half: every year carries its own tier label (drawn by
 * the tier module's components), no figure pools years, no chip is needed and no time is shown for a year that may not
 * show one. The page ranks nothing: races are in name order and years in year order.
 */
export default function HalfRaces() {
  const directory = readHalfRaces('directory.json');
  const summary = readHalfRaces('summary.json');
  const manifest = getHalfRaceManifest();
  const byLabel = new Map(directory.races.map((race) => [race.label, race]));
  const full = directory.full_list.races.map((label) => byLabel.get(label)).filter((race) => race !== undefined);
  return (
    <div className="story-page half-page half-races" data-half-scope="races">
      <article className="story-flow">
        <StoryHero path={HALF_RACES_PATH} title={HALF_RACES_NAME}
          crumbs={<Link href={HALF_PATH} className="crumb-chapter">{HALF_NAME}</Link>}
          dek={<>Each race with its years, their results and their labels. <TierTerm>What the labels say</TierTerm></>} />

        {/* The search first, then the short list as rows, each race's years in a fold (review round M8, November 20, 2026:
            every year of the 33 listed races printed before the only search box made the page 29.6 phone screens). */}
        {/* One row under the H1, which already says what is searched (December 23, 2026: an "Every race" heading over a
            field, a button and a link down the left third left the right half of a desktop screen empty). */}
        <section id="all" className="beat story-beat" aria-label="Every race" data-beat="Every race">
          <div className="js-only"><HalfRacesAll sha={manifest.files['directory.json'].sha256} total={summary.races.total.toLocaleString('en-US')} /></div>
          <p className="half-races-csv arrow-line"><a href={dataHref('half/races/editions.csv')} download="pace-notes-half-marathon-races.csv">The whole list as a table (CSV)</a></p>
        </section>

        {/* "Checked", in plain words: "verified" is a label's word, and off /methodology only the labels say it
            (December 24, 2026; verify-half --html). */}
        <section id="listed" className="beat story-beat" aria-labelledby="listed-title" data-beat="Three or more checked years">
          <div className="beat-head">
            <h2 id="listed-title" className="index-group-title">Races with {directory.full_list.min_verified_editions === 3 ? 'three' : directory.full_list.min_verified_editions} or more checked years</h2>
            <p className="story-beat-dek">{WEAKER} years count too. Open a race for its years.</p>
          </div>
          <div className="half-race-folds">{full.map((race) => <RaceFold key={race.label} race={race} codes={directory.codes} />)}</div>
        </section>

        <div className="chapter-end"><EndStrip back={{ href: HALF_PATH, label: HALF_NAME }} /></div>
      </article>
    </div>
  );
}
