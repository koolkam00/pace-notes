import Reading from '@/components/ui/Reading';
import { ChapterCrumbs } from '@/components/ui/ChapterHeader';
import Values, { AllNumbers } from '@/components/ui/Values';
import ShareBar, { type ShareSegment } from '@/components/viz/ShareBar';
import ChapterRail from '@/components/ChapterRail';
import ChapterEnd from '@/components/ChapterEnd';
import PageActions from '@/components/share/PageActions';
import Columns from '@/components/viz/Columns';
import { Beat, Say } from '@/components/analysis/Shell';
import { getStudyEvidence } from '@/lib/research-data';
import { howWeKnowOf, placeOf, readingAttrs } from '@/lib/chapters';
import { getNugget, settledReadingOf } from '@/lib/nuggets';
import { approxWords, count, pct, sectionLabel } from '@/lib/nuggets/format';
import { capitalize } from '@/lib/nuggets/build';
import { JsonLd, pageCrumbs, pageMetadata } from '@/lib/seo';
import { UnitLink as Link } from '@/components/UnitsProvider';

const PATH = '/slowdown';

export function generateMetadata() {
  const study = getStudyEvidence();
  const share = study && Number.isFinite(study.rate) ? ` (${study.rate.toFixed(1)}% of finishes)` : '';
  const describe = (detail: string) => `How often recorded marathon finishes had a sustained slowdown${detail}, where they began, and how often by earlier recorded best.`;
  return pageMetadata({
    title: 'Sustained Slowdown in the Marathon | Pace Notes',
    description: describe(share).length <= 155 ? describe(share) : describe(''),
    path: '/slowdown',
  });
}

/** An earlier-best band as a short column label: "Under 3 hours" → "Under 3:00", "4 hours or longer" → "4:00+". */
const bestLabel = (label: string) => label.replace(/(\d+)\s*hours?/g, '$1:00').replace(/^(\d+)–/, '$1:00–').replace(' or longer', '+');

/**
 * Chapter 05's opener (the redesign spec, section 7.7, under section 00): where sustained slowdowns began, then one
 * finding: how it rose with an earlier best's time. The spread across courses is course comparison's finding (chapter
 * 08), so it is not repeated here. The definition and its citation are on /methodology#sustained-slowdown, linked once
 * from the unit line under the figure (never from the H1, where a dotted underline would outweigh the accent).
 */
export default function Page() {
  const study = getStudyEvidence();
  const onset = getNugget('slowdown.onset'), history = getNugget('slowdown.history');
  const rows = study?.timing.charts[0]?.rows ?? [];
  const total = rows.reduce((s, r) => s + Number(r.episodes ?? 0), 0) || 1;
  const late = rows.filter((r) => Number(r.label) >= 30).reduce((s, r) => s + Number(r.episodes ?? 0), 0);
  // The two earlier sections are context, in one quiet tone, each named under its own segment.
  const segments: ShareSegment[] = [
    ...rows.filter((r) => Number(r.label) < 30).map((r) => ({ id: String(r.label), label: sectionLabel(Number(r.label), Number(r.label) + 5), share: Number(r.episodes) / total, display: pct(Number(r.episodes) / total), tone: 'quiet' as const })),
    // The big figure states this share, so the orange segment is named in place without it ("30K or later"): the reading
    // is on the bar, not carried across from the figure.
    { id: 'late', label: '30K or later', share: late / total, display: '', tone: 'signal' as const },
  ];
  const barLabel = `Where sustained slowdowns began: ${segments.map((s) => `${s.label} ${s.display || pct(s.share)}`).join(', ')}`;
  const rate = Number(onset.values.rate);
  // The H1 is the finding; the figure under it gives the share, its unit line the base (every sustained slowdown, the
  // term linked to its definition), and the dek how common one was.
  const title = { ...onset, headline: 'Most sustained slowdowns began at *30K or later*.', fallback: 'Sustained slowdown: when it began, and where.' };
  const bands = (study?.figures.find((f) => f.id === 'history')?.charts[0]?.rows ?? []).filter((r) => Number(r.n_value) >= 100);
  const first = bands[0];
  // The breadcrumb's last name is the page's name in the chapters registry (lib/chapters.ts), the one the rail and the
  // contents print, never typed here; until November 9, 2026 this page carried no structured data.
  const place = placeOf(PATH);
  const name = place && 'page' in place ? place.page.title : null;
  const tables = [
    first ? <Values key="history" bare id="sd-history" caption="Sustained slowdown by earlier recorded best" columns={[{ key: 'b', label: 'Earlier best', text: true }, { key: 's', label: 'Sustained slowdown' }, { key: 'n', label: 'Finishes' }]}
      rows={bands.map((r) => [bestLabel(String(r.label)), pct(Number(r.value) / 100), count(Number(r.n_value))])} /> : null,
  ];
  return (
    <>
    {/* Before the page's root, as on the analyses (app/analyses/[slug]/page.tsx), so the rail's layout is unchanged. */}
    {name ? <JsonLd data={pageCrumbs(PATH, name)} /> : null}
    <div className="analysis-page slowdown-page with-rail" {...readingAttrs(PATH)}>
      <ChapterRail path={PATH} />
      <article className="analysis-flow">
        <section className="analysis-hero" id="answer" data-track-section="hero" data-beat="Where it began">
          <Reading crumbs={<ChapterCrumbs path={PATH} />} title={<Say nugget={title} />} titleSize="title"
            dek={Number.isFinite(rate) ? `${capitalize(approxWords(rate, 'finishes'))} had one.` : 'Where sustained slowdowns began.'}
            figure={onset.figure ? { ...onset.figure } : undefined}
            unitLine={<>of the {count(total)} <Link href={onset.term ?? '/methodology#sustained-slowdown'} className="term-link">sustained slowdowns</Link></>}
            instrument={<ShareBar segments={segments} labels="each" title="Where they began, share of all sustained slowdowns" label={barLabel} />} />
          <PageActions path={PATH} title="Sustained slowdown in the marathon" tables={tables.filter(Boolean).length} />
        </section>
        {first ? (
          <Beat id="history" track="chapter-1" label="Earlier best" title={history}>
            {/* The accent is the H2's: the slowest band's share, the end the gradient rises to. */}
            <Columns items={bands.map((r, i) => ({ id: String(i), label: bestLabel(String(r.label)), value: Number(r.value), display: pct(Number(r.value) / 100), tone: i === bands.length - 1 ? 'signal' : 'quiet' }))}
              axisTitle="Share with a sustained slowdown, by earlier best"
              label={`Sustained slowdown by earlier recorded best: ${bands.map((r) => `${r.label} ${pct(Number(r.value) / 100)}`).join(', ')}`} />
          </Beat>
        ) : null}
        {/* The page's tables in one row at its foot, as on every story and course page. */}
        <AllNumbers tables={tables} className="story-numbers" how={howWeKnowOf(PATH) ?? undefined} />
        <ChapterEnd path={PATH} readingOf={settledReadingOf} />
      </article>
    </div>
    </>
  );
}
