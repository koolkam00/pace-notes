# Search and social metadata

How Pace Notes tells search engines and link previews what each page is. It describes the code on `main` (first written October 8, 2026); dated records of earlier states are in [history](history/seo-2026-10.md).

## What is indexed, and why

The route policy lives in [`lib/seo-routes.ts`](../lib/seo-routes.ts). The sitemap, page metadata and the SEO checks all read it, so there is one list to change.

| Pages | Robots | Canonical | In the sitemap |
| --- | --- | --- | --- |
| Home, the research hub `/research` (October 16, 2026), stories, tools, analyses, courses, about, methodology, privacy, slowdown | index, follow | the page itself | yes |
| The search pages: the two pace charts, the five goal pages, the six qualifying race pages and `/finish-times` ([below](#search-pages-october-2026)) | index, follow | the page itself | yes |
| The moved addresses' stubs (`movedTo()`, [below](#moved-addresses-october-18-2026)): `/packs` and every `/packs/<id>`, `/research/personalized`, `/your-race`, `/htw`, `/packs/smyth_htw` and the two weather questions | noindex, follow | none (`og:url` names the target) | no |
| `NOINDEX`: `/runners`, `/your-race`, `/request-analysis`, `/report` | noindex, follow | none | no |
| 404 | noindex, follow (`app/not-found.tsx`; see the note below) | none | no |

`app/not-found.tsx` sets `robots: { index: false, follow: true }`, which replaces the layout's `index, follow`. Next.js adds its own `noindex` tag to the not-found page as well, so `out/404.html` carries two robots tags, `noindex` and `noindex, follow`, and they agree. The page is also served with a 404 status, so it is never indexed.

Reasons:
- **Moved addresses** answer a 308 on Vercel; their stubs exist only for a host that cannot redirect.
- **`/runners`** looks up recorded names. Runner profiles must never be indexable.
- **`/your-race`** is a client-side redirect (a moved address with no 308, so it can read old `#guide-*` links). **`/request-analysis`** is an email form.
- **`/report`** (October 16, 2026) is one race's report, read from the nine times in its own address: no canonical, no structured data, no share card of its own (it uses the default words-only card) and not in the sitemap.

Query strings (`?units=`, `?race=`, `?goal=` and so on) never appear in a canonical, an `og:url` or the sitemap. The static export serves the same HTML for every query, so the canonical on the clean path covers all of them. Runner names, birth dates, labels and search text never go in a URL, the sitemap, structured data or analytics.

## Where metadata comes from

- **[`app/layout.tsx`](../app/layout.tsx)** sets site-wide defaults only:
  - `metadataBase` is hard-coded to `https://splithappens.run`. Without it, Vercel would fall back to the deployment host.
  - **Vercel previews point `og:image` at the preview host, by design.** Next.js 14.2 resolves a relative social image (every `og:image` and `twitter:image` here is a path such as `/og/tools/pace-band.png`) against the deployment's own URL (`VERCEL_BRANCH_URL`, else `VERCEL_URL`) whenever `VERCEL_ENV=preview`, ignoring `metadataBase` (`getSocialImageFallbackMetadataBase` in `next/dist/lib/metadata/resolvers/resolve-url.js`). This keeps previews from showing production images. Canonicals, `og:url`, the sitemap and JSON-LD use `absoluteUrl()` and stay on `https://splithappens.run`. Production builds (`VERCEL_ENV=production`) and local builds resolve images against `metadataBase`, so `https://splithappens.run`, which is what `verify-seo` checks. Do not "fix" a preview's image host; check production with `npm run verify:seo:live`.
  - Default Open Graph (`siteName` Pace Notes, `en_US`, `/og/default.png`), an X `summary_large_image` card and `robots: index, follow, max-image-preview:large`.
  - A fallback description that uses the build-time finish count and the number of analyses `/analyses` lists, in words (`countWord(listedAnalyses().length)`; `countWord()` is in `lib/nuggets/format.ts`, `listedAnalyses()` in `lib/chapters.ts`). Until November 9, 2026 the count was a typed "ten" while the hub listed eleven. No page in the export shows this description, because each sets its own (0 pages on a local build of `master-20261103b`, November 10, 2026).
  - Never put a canonical, `openGraph.url` or `title.template` here. Titles carry their own "| Pace Notes" suffix where it fits, so a template would double it.
- **[`lib/seo.tsx`](../lib/seo.tsx)** (server components only):
  - `pageMetadata({ title, description, path, type, noindex, canonicalPath, image, imageAlt, publishedTime, modifiedTime })` returns the title, description, absolute canonical, the full Open Graph block, the X card and robots. It throws if `path` contains `?` or `#`. A page-level `openGraph` replaces the layout's, so the helper always returns the whole object.
  - `finishesM()` gives the analysis cohort in millions ("3.4"), read from `analysis_n` in `public/data/insights/manifest.json`. Use it for every "N.N million" in a title or description, never a typed number.
  - `JsonLd` renders a JSON-LD block with `<` escaped. `breadcrumbs()` builds a BreadcrumbList; `pageCrumbs(path, name, { section, parents })` builds one with the page's chapter (`chapterCrumb()`: "Chapter 08 · Where you run", linked to `/research`) as its second crumb when the page is in the race (October 18, 2026; the course pages use it, and the other areas switch to it as they land).
  - `articleLd({ headline, description, path, published, modified })` builds the one `Article` node of a story or analysis page (November 9, 2026). The headline is the page's H1; `url` and `mainEntityOfPage` are the canonical; the image is the page's share card (`ogImageFor(path)`); `inLanguage` is "en"; the author and publisher are "Andrew Kam", with no link. A story (`app/stories/[slug]/page.tsx`) passes its H1 (`story.heading ?? story.title`), its `published` day from `lib/stories.ts` and, as `dateModified`, the later of that day and its sitemap `lastmod`. An analysis (`app/analyses/[slug]/page.tsx`) passes the sentence of its nugget (`headlineFor()`, the H1 the page shows) and its sitemap `lastmod` as `dateModified` and `article:modified_time`, with `og:type` `article`; it has no `datePublished`, because none is recorded. Until then the story page built the node itself, with its short title as the headline, and an analysis page carried breadcrumbs alone. `sitemapLastmod(path)` reads the day from `sitemapEntries()`. `/slowdown` gained a BreadcrumbList the same day (`pageCrumbs()` in `app/slowdown/page.tsx`; it had no structured data before). `verify-seo` `article` checks each page ([below](#automated-checks-verify-seo)).
  - `movedMetadata(path, title, description)` is the metadata of a moved address's stub.
- **[`lib/og-paths.ts`](../lib/og-paths.ts)** picks the social image for a page: its own card (a story, tool, goal page, qualifying race page, course or `/finish-times`), else the parent tool's card, else its section's card, else `/og/default.png`. It only returns files that exist in `public/`. See [Share cards](#share-cards-publicog).

How a page uses it:

```tsx
import { pageMetadata } from '@/lib/seo';
import { canonicalPathFor, isNoindex } from '@/lib/seo-routes';

export const metadata = pageMetadata({ title: 'Printable Marathon Pace Band for Any Goal | Pace Notes', description: '…', path: '/tools/pace-band' });

// A moved address's stub (noindex, og:url on the target; throws if lib/seo-routes.ts does not list the path as moved):
export const metadata = movedMetadata('/packs', 'Research Archive: Moved | Pace Notes', '…');
```

## robots.txt and the sitemap

- **[`app/robots.ts`](../app/robots.ts)** writes `out/robots.txt`. It allows everything except `/data/runners/index/` and `/data/runners/profiles/`, the two folders that hold recorded names. Pages render their charts from the rest of `/data`, so `/data`, `/_next`, `/og` and `/icons` stay crawlable. It also points to the sitemap.
  - It writes one group, `User-agent: *`, and names no crawler. That is what the code does (read November 10, 2026), not a decision about any crawler ([open decisions](#decisions-still-open-for-the-owner)). `verify-seo` `robots-txt` holds every group to the same rules, so a group added for one crawler must repeat the two `Disallow` lines.
- **[`app/sitemap.ts`](../app/sitemap.ts)** writes `out/sitemap.xml` from `sitemapEntries()`. It uses absolute URLs and no `priority` or `changefreq`, because Google ignores both.
  - The list comes from the same registries as the pages: `STORIES` (filtered by `storyPublished`, so a story arrives with its data), `TOOLS`, `TEN_ANALYSES` plus downhill-start, `getCourseNames()`, `/charts` and its hundred pages, `/half` when the half data is in the build, the fixed pages and `EXTRA_SITEMAP_PAGES` (the search pages). Moved addresses are never listed. The count is whatever these registries hold; `verify-seo` `sitemap` checks every entry against the export.
  - `sitemapEntries()` throws if a path repeats, has a query or fragment, is noindex, or is not its own canonical.
  - **New content pages** register in their own module under [`lib/seo-pages/`](../lib/seo-pages/), which `EXTRA_SITEMAP_PAGES` in `lib/seo-routes.ts` collects (see [Search pages](#search-pages-october-2026)). A new entry in `TOOLS` is picked up automatically.
- **`lastmod` is honest.** It is the newest `as_of` date of the data the page shows (insights manifest, study, weather, personalized guide, fast-start, all-finisher, `pack_meta`, or `VERIFIED_AT` for qualifying and the qualifying race pages). Pages that are mostly written text use the hand-kept `CONTENT_DATES` map (`/privacy`, for example: October 19, 2026). A page with neither kind of date would be listed without a `lastmod`; none is: all 225 entries carry one on a local build of `pace-notes-marathon-half-20261223-1812` (December 25, 2026). The build never uses today's date or git dates. **When you change the visible text of a page in `CONTENT_DATES`, update its date.**
- **The merge day moves dates.** A page whose visible text changes takes the merge day as its `lastmod`, so the hand-kept dates are set in the merge commit, on the day it merges: `published` in `lib/stories.ts` for a new story (its JSON-LD `datePublished` and `article:published_time`, `app/stories/[slug]/page.tsx`), the page's entry in `CONTENT_DATES`, `COURSE_PAGES_WRITTEN` when the course pages' text changes, `HALF_TEXT_WRITTEN` for the half lines on host pages, and, since December 25, 2026, `RESULTS_PAGES_REWRITTEN` for single results pages whose editions changed with a release (all in `lib/seo-routes.ts`). Since December 24, 2026 no page's date is earlier than `REDESIGN_MERGED`, the merge day of the site-wide redesign (#110), except the two pages in `REDESIGN_UNCHANGED`. A data date that equals production's tells search engines nothing changed. `verify-seo --today <date>` (default: today, UTC) fails a `lastmod` after that date, so a date set ahead of the merge fails until the day comes.
- **Article dates follow the sitemap** (November 9, 2026). A story's or analysis's `dateModified` and `article:modified_time` come from the same `sitemapEntries()` as its `lastmod` (`sitemapLastmod()` in `lib/seo.tsx`), so setting the merge-day fields above moves all three; `verify-seo` `article` fails when they differ.
- Both routes use `dynamic = 'force-static'`, so they stay static files in the export.

## Search pages (October 2026)

Pages written for what runners search for, each static, indexable, its own canonical, in the sitemap, with a BreadcrumbList and its own share card. Numbers on them are computed at build time from the libraries and data named below; none is typed into the page.

| Page | Route | What it shows | Numbers | Sitemap module, `lastmod` |
| --- | --- | --- | --- | --- |
| `/tools/marathon-pace-chart` | `app/tools/marathon-pace-chart/page.tsx` | Pace per mile and per km for every goal in `MARATHON_CHART` (`lib/tools/pace-chart.ts`), the time at each 5 km mat and halfway, and mile markers | calculated at even pace, labelled as such | `lib/seo-pages/pace.ts`, the date the text was written (`PACE_CHARTS_WRITTEN`) |
| `/tools/half-marathon-pace-chart` | `app/tools/half-marathon-pace-chart/page.tsx` | The same for every goal in `HALF_CHART` | calculated | `lib/seo-pages/pace.ts`, `PACE_CHARTS_WRITTEN` |
| `/tools/marathon-pace/<goal>` (one per `GOAL_PAGE_MINUTES`: 3-00, 3-30, 4-00, 4-30, 5-00) | `app/tools/marathon-pace/[goal]/page.tsx` | Even-pace splits for the goal beside what finishes in the five minutes under it ran at each mat (the pace band's All-courses group), held pace against sustained slowdown, and finish-time bunching under the goal when the data shows it | calculated splits; Pace Notes data panels badged | `lib/seo-pages/pace.ts`, the later of the insights `as_of` date and 2026-10-08, when the pages were written (`GOAL_PAGES_WRITTEN`) |
| `/tools/qualifying/<race>` (one per `STANDARDS` key: boston, nyc, london, chicago, berlin, sydney) | `app/tools/qualifying/[race]/page.tsx`, `components/tools/QualifyingRace.tsx` | The race's official standards, window, age and application rules, what meeting a standard does not guarantee, Boston's published cut-offs, and even pace for each standard | official standards (dated `VERIFIED_AT`) and calculated even pace | `lib/seo-pages/qualifying.ts`, `VERIFIED_AT` |
| `/finish-times` | `app/finish-times/page.tsx`, `components/FinishTimeSummary.tsx` | Median finish (all, recorded women, recorded men), the minute-by-minute spread, observed shares under round times, percentiles and what the data covers | Pace Notes data (`lib/finish-times-summary.ts` reads `finish-times.json`, `courses.json` and the insights manifest) | `lib/seo-pages/finish-times.ts`, the later of the insights `as_of` date and 2026-10-08, when the page was written |
| `/tools/compare` | `app/tools/compare/page.tsx`, `components/tools/CompareFinish.tsx` | One finish time among the recorded marathon finishes: the share it is faster than, for every race or by race, recorded sex and age band (December 19, 2026; sitemap entry `lib/seo-pages/compare.ts`, lastmod the later of the data's as-of day and the day the page was written) | Pace Notes data |

Five goal pages only, on purpose: one page per minute would be mass-produced near-duplicates. Internal links: the `/tools` index links both charts and the goal pages, the marathon chart links the goal pages, the qualifying checker and each race page link the race pages, and two pages link `/finish-times`: the round-numbers story (`/stories/round-numbers`, in its first section) and the finish-time-context analysis (`/analyses/finish-time-context`, in the aside after the analysis). No other analysis page links it.

**How a page registers.** A new search page needs four things, and the checks catch a missing one:
1. The route under `app/`, with `pageMetadata({ title, description, path })` (the canonical, Open Graph, X card and robots) and `JsonLd` breadcrumbs.
2. A module in [`lib/seo-pages/`](../lib/seo-pages/) that exports `ExtraPage[]` (`{ path, lastmod }`, typed in `lib/seo-pages/types.ts`), built from the route's own list (`GOAL_PAGE_MINUTES` with `goalPagePath`, `STANDARDS`), never a typed copy. `lastmod` is a `YYYY-MM-DD` string or a function such as `() => dataDate('insights')`; the function form lets the module import `dataDate` from `lib/seo-routes.ts`, which imports it back. Add the module to `EXTRA_SITEMAP_PAGES` in `lib/seo-routes.ts`. `sitemapEntries()` then lists the paths and throws on a repeat, an unclean path, a page that is noindex or not its own canonical, or a malformed date; `allSourceDates()` accepts the dates, so the `sitemap` check in `verify-seo` passes.
3. A share card: add the page to the card list in `scripts/build-og-images.cjs` (read from the same list), run `npm run og:images`, and commit the PNGs. Until then the page uses its parent's card and `verify-seo` warns (`og-image-fallback`).
4. Analytics: add the path to `searchPages` in [`lib/analytics-policy.ts`](../lib/analytics-policy.ts), from the route's own list where one is client-safe (`GOAL_PAGE_MINUTES` with `goalPagePath`, `STANDARDS`). Otherwise PostHog records the page as `/other`. `npm run verify:analytics` fails until it is there, because it checks that every sitemap page keeps its own path (see [ANALYTICS](ANALYTICS.md)).

**`verify-finish-times`.** [`scripts/verify-finish-times.cjs`](../scripts/verify-finish-times.cjs), the last step of `npm run verify:data`, checks every number `/finish-times` prints three ways: the helpers in `lib/finish-times-summary.ts` on small hand-made bins; an independent recount from `finish-times.json`, `courses.json` and the manifest, written without the helpers' code; and a rebuild of the story cohort from the checksum-verified runner shards in whole seconds, against which every printed figure must match exactly (about 400 MB, about 30 seconds; `--skip-records` skips this step). The goal pages' even-pace values and the goal list are checked by `scripts/verify-tools.cjs`.

## Course pages (October 2026)

One page per course at `/courses/<slug>` (`getCourseNames()` in `lib/course-data.ts`, read from the marathon cohort's manifest since November 14, 2026): the 27 courses that had a page under `master-20261103b` (`KEPT_COURSE_PAGES`) and every other race with three or more counted editions (`COURSE_PAGE_MIN_EDITIONS`; adoption decision D15). Under `pace-notes-marathon-half-20261223-1812` (counted from the cohort manifest on December 25, 2026, as under `pace-notes-marathon-half-20261113-1113`) that is 28 pages of two kinds. 26 are full pages: 25 of the kept courses and Los Angeles (five counted editions), which has no supplied route and no weather row, so its page prints no elevation and no race-morning weather. Two only list their editions: Auckland and Singapore are kept courses with no counted edition, so the page (`CourseEditionList`) has the race as its H1, every edition of the race with its tier label (`EditionTags` in `components/ui/TierTag.tsx`, linked to `/methodology#edition-tiers`), the line "No pacing figures for this race." and the closing stack, with no figure, no share and no link into a tool; its title is `{race}: Editions` and its description names its editions. `/courses` lists both as rows without figures, and its title and description count the full pages only. A full page of a course with one or two counted editions (Barcelona, Frankfurt, Paris and Stockholm with two; Gold Coast and Sydney with one) keeps its edition facts, and shows a reading across editions only where that reading's own guard holds: finish times by year, goal times and race-morning weather each need three editions (the table below). Oklahoma City (one counted edition) and Toronto Waterfront (two) are in the story data and have no page. The pages are written for what runners search for a race: its pacing, its elevation, its finish times by year and its race-morning weather. Search demand for them is unmeasured (the pages' first record, with the October 2026 numbers, is in [history](history/seo-2026-10.md)). A course that leaves the data answers a 308 to `/courses` ([redirects](#redirects-and-headers-verceljson)): `/courses/melbourne` since release 1652 and `/courses/vienna` since release 1050 (no eligible edition; [1050 refresh](REFRESH_20261021_1050.md)).

- **Titles.** `courseTitle(race, hasElevation)` in `lib/course-page.ts`: `{race}: Elevation, Pacing and Finish Times` where the page prints the route's climb, or `{race}: Pacing and Finish Times by Year` where it prints none (a course without a supplied route, or one whose profile reads the water under a bridge: `!!page.geometry && !profileUnderWater(page)` in `app/courses/[city]/page.tsx`), with " | Pace Notes" only when the whole title fits 60 characters. Until November 9, 2026 the first form went to every course with a supplied route, so two pages that print no climb promised elevation (`/courses/dubai` and `/courses/new-york` under `master-20261103b`). The race name is the data's (the supplied route's race, else the course summary's), except that the race the data calls "Washington Marathon" is the Marine Corps Marathon (`fullRace` in `lib/race-names.ts`; owner decision of December 24, 2026, [history](#closed-on-december-24-2026-the-name-of-the-marathon-keyed-washington)).
- **Descriptions** come from the figures the page prints (`courseDescription()`): the race, the elevation profile where the page prints the route's climb (the same condition as the title), finish times by year, the number of finishes, the editions that make them up and their span, and race-morning weather where the course has it, with clauses dropped until it fits 155 characters.
- **The hub.** `generateMetadata()` in `app/courses/page.tsx` counts its rows: "Marathon Courses: Pacing for N Races, Elevation for M", M being the rows that print a climb ("Marathon Courses: Elevation and Pacing for N Races" when every row prints one). Since November 19, 2026 its description is "{count} marathons, year by year, with sustained slowdown, climb, finishes and race-morning weather for N courses.", the count being the race directory's (`summary.json` `races.total`).
- **Structured data.** Each course page and each results page keeps its `BreadcrumbList` and has nothing else: no `FAQPage`, `SportsEvent` (the data has no future race dates) or `Dataset` (no licence yet). `/courses` has a `BreadcrumbList` and an `ItemList` of the races with a page (course pages and, since November 19, 2026, results pages) in alphabetical order, each `ListItem` with its position, the race name and the page URL. A race without a page is a row of the on-demand list and is in no structured data.
- **New pages of the combined release** (November 19, 2026, pull request #101): the 35 results pages (35 still since December 25, 2026, one new and one gone: Irving, `/courses/irving`, gained five earlier editions with `pace-notes-marathon-half-20261223-1812` and with them passed the 3,000 recorded results a results page needs: 2,386 before, 3,719 now; Lévis-Québec is one race with Québec in the race list since that day, so `/courses/quebec` holds the years of both and `/courses/levis-quebec` forwards to it) join `COURSE_SLUGS` and the sitemap with the course pages; `/half/races` is added to the sitemap in `lib/seo-routes.ts` (`add('/half/races', 'content', 'half')`); the four stories of chapter 10 (`/stories/fast-and-slow-years`, `/stories/race-to-race`, `/stories/recorded-bests`, `/stories/getting-older`) are in the sitemap through `lib/stories.ts`. Their dates are the merge day of #101 or of a later pull request that changed their text. `verify-seo` passed 27 of 27 on the export of `9aa61af43` (2026-11-20).
- **`lastmod`** of a course page is the later of the insights `as_of`, the course-profile pack's `as_of` and `COURSE_PAGES_WRITTEN` (in `lib/seo-routes.ts`, also accepted by `allSourceDates()`). Change that date when the pages' text is rewritten.

What a page shows, in order (`app/courses/[city]/page.tsx`): the night top (since December 19, 2026, the site-ten spec, section 7: the way back to `/courses`, the race name as H1, one line with the finishes, the counted editions and their years, the course's reading, the route instrument where the course has a route and a profile that can be drawn, and `#plan`, "Plan your {race}", the call to action; [architecture](WEBSITE_ARCHITECTURE.md#course-pages) has the instrument's rules), a row of tabs when four or more sections show (the section in view underlined; since the review round of December 19, 2026 the row stays under the header as the page scrolls and the page has no reading bar, see [architecture](WEBSITE_ARCHITECTURE.md#course-pages)), then one finding and one chart per section, each only where the course's data gives it something to show. The sentence on how far the share ran edition by edition and its year strip are the second picture of `#slowdown`:

| Section | Anchor | `section_viewed` id | Shown when |
| --- | --- | --- | --- |
| At a glance | `#at-a-glance` | `chapter-1` | it has rows (`glanceRows`) |
| Finish times by year | `#finish-times` | `chapter-2` | three or more editions and the `course.times` guard (`timesShown`) |
| Elevation | `#elevation` | `chapter-3` | a drawn route that does not sit under water, the `course.climb` guard, and, on a course with a corrected profile, the two profiles within a fifth of each other on the climb the heading names (`profilesPart`) (`elevationShown`) |
| Pacing | `#pacing` | `chapter-4` | the course has pacing types |
| Sustained slowdowns | `#slowdown` | `chapter-5` | always |
| Goal times | `#goals` | `chapter-6` | the course chooser has rows for the course |
| Race-morning weather | `#weather` | `chapter-7` | a hot-and-cool pair of mornings, enough weather rows (`WEATHER_MIN_MORNINGS`) and the `course.weather` guard |

The long tables sit in one All numbers fold (`#all-numbers`, `CourseNumbers`), which ends on "How these were measured →". The page closes on `#other-courses` (`related`): the next card, the way back and "Was this useful?". Every figure is a published field printed as it is, through `Fact` (`<data value="…" data-k="…">`), and each sentence is a course nugget (`lib/nuggets/courses.ts`) with its guard. The pages carry no method, source or coverage copy (insights only): that is on `/methodology#course-pages` and `#weather-routes`, and "sustained slowdown" links to its definition there.

**Results pages (November 19, 2026; branch `claude/release-20261113-m6`, in pull request #101).** A race the race directory marks `results` (`public/data/races/pages.json`; docs/RACES.md rule 8) has a page at `/courses/<slug>` from the second template (`components/races/ResultsPage.tsx`). Title `{race}: Finish Times by Year | Pace Notes` (the brand dropped past 60 characters); description "{race} in {place}: the median finish of each year and every edition from {first} to {last}, with the status of its results." (the place dropped past 155 characters). `lastmod` is `RESULTS_PAGES_WRITTEN`, or the page's own day in `RESULTS_PAGES_REWRITTEN` (`lib/seo-routes.ts`). Its sections are the hero, `#finish-times` (`chapter-2`, from three edition medians), `#editions`, `#find` (`cta`) and `#other-courses` (`related`); `verify-courses --html` holds that list, the H1, the "Finish times only" label, every edition row and figure against the race file, the links and the absence of any pacing word.

**Review round (November 20, 2026; pull request #101).** A course page's medians and finish counts are of the finishes with all splits (`courses.json`; the cohort did not change), and the page says so wherever it states one (lead decision D46): the finish-times sentence opens "Among finishes with all splits, …" (`ALL_SPLITS` in `lib/nuggets/courses.ts`), and the readout, the All numbers rows ("Finishes with all splits", "Median of finishes with all splits, average edition") and the edition table's column take `FINISHES_ALL_SPLITS`. The hero's dek counts counted editions ("One counted edition, …" or "N counted editions, …"), and one line under it, the nugget `course.also`, names the years with results that are not counted and their tiers, linked to the edition table ("Results also for 2022–2025 (4 with partial results)."); `/courses` says "counted editions" too, in its A–Z note, its foot ("Fewer than three counted editions") and its chart key (review M9). In an edition table, on course and results pages alike, a label true of more than half the rows and of all but at most three of them (a tier, "Finish times only", "Gun times") is said once in a key above the table, with the years it is not true of ("…, except 2015.", or "…, every year."; the label and its ", except" never part at a line break), and rows show it only where they differ; a label true of fewer rows stays on the rows; a table of fewer than three rows keeps every label on its rows (`components/course/EditionKey.tsx`; lead decision D48, review M5; amended by D53 the same day, after the second review). Under 600 px each edition row stacks: its year and labels, then the median finish and the finishes, then every other figure after its column's name, a cell without a figure left out, so nothing scrolls sideways (review M4). A results page's reading names its years in the tier module's words: "a typical verified year", "a typical year (verified, weaker source)" where every one is a weaker-source stamp, "verified year (3 of 9 verified, weaker source)" where some are (`verifiedYearWords`; review m1), and it states no reading when the file's count of those years disagrees with the reading's. Warsaw's two series are named once, under the hero's dek (review m5). On `/courses` the results pages' list "Finish times by year" is folded, with its count in the summary (review m8: the hub had run to 6.9 phone screens), each row's years in tier words, and "Find any marathon" is a secondary button. A results page lists its editions newest year first, each edition once (`scripts/verify-courses.cjs` checks that the years strictly descend); the course pages' "All numbers" tables keep ascending order (lead decision D54, the second review's finding E4, November 20, 2026).

**Review round 2 of the site-ten programme (December 22, 2026).** The three templates under `/courses/<slug>` share one top (`.course-top`): a results page has the way back, the H1, one line (its place only where its name does not say it, its editions, their years, "Finish times only" where it applies), its reading, the median finish by edition at the right and one action, "Plan your race" to `/tools/plan` (the planner has no preset for these races, so the button names none); it has no chapter kicker and no reading bar, and "Look up a result" keeps the runner search. A course page's line is "{n} finishes, {n} editions, {years}" (the counted ones), its figure is set against the other courses with three or more counted editions (`course.standing`), its instrument reads whole miles and opens where the ground does something ([architecture](WEBSITE_ARCHITECTURE.md#course-pages) has the rule; December 23, 2026). A course page ends on doors to the three courses paced most like it, each with its page's share, and the strip with the way back, "All courses"; the others end on the strip. Their share row stands on the first line of the night panel and shows no picture; a course with no route instrument has its medians by edition in that panel, and a page with recorded results alone leads with their number and offers the runner search (December 23, 2026). On `/courses` each figure carries its word in its row ("29% slowed", "4:36 median") and a results row is its place and its editions; how a median's years were checked is on the race's page. `verify-courses --html` recounts each of these; `verify-seo` checks the share row.

**Review round 3 of the site-ten programme (December 22, 2026).** Where this differs from the paragraphs above, this holds. A results page's action is "Plan any marathon"; its reading is "median finish in a typical year" and the line over its chart says how many years it rests on ("Across 3 of its 5 years, the median finish ran from …"); the tier those years share is said once, as its badge in the meta line. Its edition table has one count column, the finishes, or the recorded results marked "recorded" for a year without them (where a year has both, the file's two numbers are the same, which `verify-courses` holds), and on a phone it stays a table of three columns. The linked-runners column of either edition table shows only where some year was fast or slow. A course page's finish-times sentence leads with the finding ("The median Boston finish got …") and the readout alone says "finishes with all splits"; its slowdown heading gives the range over the same courses the hero counts; its first 5K is the corrected profile's at 5.000 km, the planner's own number (`firstFiveNet`; `verify-courses --html` compares the two printed values), so the 5K table prints the climb and the descent and no net. Race names print a typographic apostrophe (`raceDisplayName`); the data's names are unchanged.

**Review round 1 of the site-ten programme (December 19, 2026).** The line of years with results that are not counted (`course.also`) is the note under `#slowdown`'s edition strip, no longer in the hero, and links to the edition table inside "All numbers" (`#numbers-editions`), which the link opens. A course with no figures opens on the course page's own top: the way back "Courses", the H1, one line "{n} editions, {years} · {total} recorded results" (the sum of the editions its table lists, a neutral count: `rr.total`), "No pacing figures for this race." across the width and one door, "Courses with pacing figures", to `/courses`; it has no chapter kicker and no next-chapter card. `/courses` has one search: "Every marathon" lists no row until the visitor types or presses "Show all {n}", and prints "{n} marathons. Type a name or a place." (the directory's count) in their place; its order sets aside an edition number a recorded name opens on ("10th …", "34éme …"), and names print as recorded. `/courses` has no reading bar either, and its section headings are the serif at weight 440. `verify-courses --html` recounts the total, the top's line and door, the count line, the place of the `course.also` line and its target, and that no course page carries the reading bar.

**The finishing pass (December 23, 2026).** Where this differs from the paragraphs above, this holds.

- **Results pages.** No linked-runners column (a course page's closed table keeps it, with the note "Linked runners: the same runners here against their other years, records linked by name."). The tier's badge stands in the top only where every listed edition carries that tier. No table is wider than its box from 360 px up: two labels stack in a cell of 170 px, and on a phone they share the line under the year.
- **Edition tables.** The key is a line of plain text whose label is an underlined link; a label the page's top already says of every year is not said again; the Status column stands only where some row has a label of its own. A page that lists its editions has the newest year first, and one edition is headed "The 2025 edition".
- **Elevation.** The section draws the corrected profile the page's top draws, on the same height scale, where the course has one. Where the supplied route's climb over the stretch the heading would name is more than 20% off the corrected profile's (both read every 0.5 km), the section, its tab and the climbs by 5K are left out (Madrid, 272 ft against 189; Boston, 207 against 251, and Austin, 206 against 198, keep theirs). Its paces are said to be of "4:00 finishes on all courses".
- **At a glance** shows the start's descent only beside a pace curve, never alone (Sydney has no such section).
- **Sentences.** A course outside the compared set is set against "20 other courses", and a share outside their range says so ("is lower still at 18%"); a slowdown range names every year that prints an end's share, past three the first and how many more.

**`verify-courses`.** [`scripts/verify-courses.cjs`](../scripts/verify-courses.cjs) runs twice; the list at the top of the script is the contract. As the last step of `npm run verify:data` it tests the page helpers on fixtures, checks that the page code refuses runner context the story data was not built from, and recounts every edition's finishes, the course totals and the editions that make them up, the medians and sustained-slowdown range, the weather rows, the route sections and the course-profile pack from the published files, without the page code. With `--html`, appended to `npm run verify:seo` after the build, it reads every exported course page and `/courses`: every printed figure against its file (value and text in the default miles view), every edition and goal row present, no other number in a table cell, one H1, the sections the data supports and no others, each section's H2 and the hero's sentence exactly the course nuggets', no method, source or coverage copy, no banned or rank words, copy editions never printed with numbers, the course total named only with the editions that make it up, the 5 °C gate, table regions with names, links only to exported pages with presets only where the target publishes the course, the planner on every page and the qualifying page on the six qualifying courses, breadcrumbs as the only structured data, and on `/courses` the `ItemList` and each row's share. The key grammar for `data-k` is at the top of the script; an unknown key fails. Since November 20, 2026 it also recounts each edition table's key from the rows' codes, the labels each row keeps, the key's own links, the hero's counted editions and the `course.also` line; and before its method-copy patterns run it skips exactly one label, the tier words "Verified, weaker source" (`TIER_WORDS.stamped_weaker_source`, the whole phrase, any case), so a weaker-source stamp may say "weaker source" while "source" anywhere else, and "independently verified", still fail.

## Top 100 charts (October 2026)

Added October 23, 2026 (PR #81, merged as `24caac1` and live the same day; the production sitemap lists all 101 pages). `/charts` and the hundred pages `/charts/1` … `/charts/100` are indexable and in the sitemap; their `lastmod` is the charts manifest's date (`dataDate('charts')`), so a data rebuild moves it and nothing else does. Each chart page's title is the chart's title (`<title> | Pace Notes`), its description the takeaway's plain sentence (without the accent marks) or the chart's own description, its canonical the numbered address, and it carries `BreadcrumbList` structured data (Pace Notes › Top 100 charts › the chart). The section's share card is `/og/sections/charts.png` (`lib/og-paths.ts`); each page's own card image is the chart's Instagram card, `/charts/cards/<number>.png`, linked as "Save the image" on the page. The section's one way in from the core site is a line on `/research`; it is off the chapter chain, so `verify-chapters` does not count it.

## The half marathon (October 2026)

Added by pull request #85 (merged as `a2c6e507`, October 30, 2026). Two pages join the sitemap, both indexable, both built only when the verified half data is in the build:

- **`/half`**: "Half Marathon Finish Times: What the Field Ran | Pace Notes" (59 characters). The description is built from the page's first two readings when both guards hold, "Just over half of half marathon finishes came in under 2:00, 1 in 4 under 1:45. Women and men, round times, and the same cities’ marathons." (the field reading alone otherwise). Breadcrumbs "Pace Notes › The half marathon" (JSON-LD `BreadcrumbList`); share card `og/pages/half.png`. Sources `half` (`dataDate('half')`, the half manifest's `as_of`); `CONTENT_DATES` October 31, 2026 (the follow-ups’ merge day, which the v4 adoption keeps; it moves with the code if the merge slips, as the v4 bullet below says; October 30 until the follow-ups set it). Both guards still hold after the stamp correction of October 30, 2026 (55.2% under 2:00, 25.8% under 1:45), so the description is unchanged.
- **`/stories/half-to-full`**: from the `half.extra` nugget: while its guard holds, "Half to Marathon: Double It Plus N Minutes | Pace Notes" and "After a half, the typical marathon took double it plus N minutes. See the marathons that followed each half time, 3 to 16 weeks later.", N the pooled minutes over double from `linked.json` (21 on the first pin); without it, "From the Half to the Marathon | Pace Notes" and a description without the figure. Since the stamp correction (October 30, 2026) the guard fails (the verified-halves weighting, now 8.5% of the pairs, took +16 minutes over double; [half marathons](HALF_MARATHON.md#what-is-published)), so the page ships the second pair and its share card shows the fallback heading; the page's figure, and the chapter 11 row's, is the count of pairs (23,929 on the first pin; review, October 30, 2026). On the v4 build of October 31, 2026 (on `main` since #89, November 5, 2026) the guard still fails, on two pre-registered one-edition reruns of the verified halves, so the title stays "From the Half to the Marathon | Pace Notes", the figure is the 58,497 pairs and the description carries `half.sexes`'s reading (below; [half marathons](HALF_MARATHON.md#what-is-published)). Source `half`; `CONTENT_DATES` November 5, 2026 (the merge day of the v4 adoption, #89, and of the distance label, #90; October 31, 2026 from the follow-ups, and October 30 before them).
- **Dates:** the story's `published` (`lib/stories.ts`: the page's JSON-LD `datePublished` and its `article:published_time`) and the `CONTENT_DATES` of `/half`, `/stories/half-to-full` and `/methodology` (`lib/seo-routes.ts`; `/methodology` for its half folds and downloads) say October 30, 2026, the owner's merge day ("publish everything and full merge"). If the merge slips past that day, move them, the host pages' dates below and `HALF_TEXT_WRITTEN` to the merge day in the merge commit, so neither the story's date nor the sitemap predates the pages going live.
- **Host pages** take the half data date in their `lastmod`: `/research` (chapter 11's lead is the half story's reading) and the predictor (its half panel) add the `half` source in `sitemapEntries()` (`lib/seo-routes.ts`); the half pace chart (the later of its text date and `halfDataDate()`) and the five goal pages (the later of the insights date, their text date and `halfDataDate()`) take it in `lib/seo-pages/pace.ts`. `allSourceDates()` includes the half date when the data is present.
- **And the merge day.** The half data's date (October 29) was production's `lastmod` for most host pages already, so the merge would have changed no date where the visible text changed (review, October 30, 2026). The `CONTENT_DATES` of `/`, `/research`, `/about` and `/stories/who-holds-pace` (each gains a half row, line or link) are October 30, 2026; the predictor, the five goal pages, the half pace chart and `/finish-times` take `HALF_TEXT_WRITTEN` (October 30, 2026, through `halfTextDate()`, only in a build with the half data). If the merge slips past that day, move these with the story's `published` and the other `CONTENT_DATES` in the merge commit.
- **The post-merge review's merge day** (`fix/half-followups`, October 31, 2026). The routes whose built text that branch changes against `main` (`f8869591`), found by diffing the visible text of both builds, take October 31, 2026: in `CONTENT_DATES` `/`, `/research`, `/stories`, `/methodology`, `/half`, `/stories/half-to-full`, `/stories/who-holds-pace` and `/stories/round-numbers` (the home page and round numbers for their guesses' answers shown without JavaScript), and in `HALF_TEXT_REWRITTEN` (`halfTextDate(path)`, the later of it and `HALF_TEXT_WRITTEN`) `/tools/predictor`, `/tools/half-marathon-pace-chart` and, since the branch's round 4 review (their "The half marathon before" heading states no share), the five goal pages; `/finish-times`, whose text did not change, keeps `HALF_TEXT_WRITTEN`. The story's `published` stays October 30, 2026, the day it went live. If that merge slips past October 31, move these dates to its day in the merge commit. The story's description now carries `half.sexes`'s reading while `half.extra` falls back and `half.sexes` holds: "After the same half, recorded women’s marathons had far fewer sustained slowdowns, for records linked by name with a marathon 3 to 16 weeks later." (146 characters).
- **The v4 adoption's merge day** (`feat/half-v4`, measured October 31, 2026; merged as #89 on November 5, 2026). Its built text, diffed against `fix/half-followups` (`b35da73e`), changed 13 routes: `/`, `/research`, `/stories`, `/half`, `/stories/half-to-full` and `/methodology` (all already October 31, 2026 in `CONTENT_DATES` from the follow-ups), the five goal pages (in `HALF_TEXT_REWRITTEN` at October 31, 2026; `lib/seo-pages/pace.ts` passes each goal page's path to `halfTextDate`), and `/report` and `/runners` (the chapter 11 next card; noindex, no `lastmod`). The predictor's and the half pace chart's half panels render in the browser, so their built text did not change; `/finish-times` and `/about` did not change either. The story's `published` stays October 30, 2026. The merge came on November 5, 2026, and the dates moved with it: `CONTENT_DATES` holds November 5, 2026 for `/`, `/research`, `/stories`, `/methodology`, `/analyses`, `/half`, `/stories/half-to-full` and `/stories/who-holds-pace`, and `HALF_TEXT_REWRITTEN` holds it for the five goal pages (the comments in `lib/seo-routes.ts` give each reason). The `/half` description is unchanged ("Just over half … 1 in 4 under 1:45 …": 55.3% and 25.8% on the v4 build).
- **The predictor's metadata** names the half: "Marathon Time Predictor from a Half, 10K or 5K | Pace Notes" and "A marathon range from a recent half, 10K or 5K, from published formulas, beside the marathons that followed the same half time." No title or description counts half finishes or pairs (`finish-counts` allows only the marathon's `finishesM()`), and none says "fastest".
- **`/stories`** counts its stories from the list ("Eleven stories, one finding each." while every listed reading holds; "Eleven stories." while one has fallen back, as `half.extra` has since October 30, 2026; post-merge review, round 2, October 31, 2026), and its description now says "most from 4.1 million recorded marathon finishes", because the half story is not a marathon-finish story; `verify-seo` `hub-counts` checks the count line against the list.
- **Checks** (October 30, 2026, on a plain build): `verify-seo` passed all 24 checks (the two older description-length warnings, `/tools/plan` and `/tools/pace-band`, unchanged); `methods-anchors` found every `/methodology#half-*` id the half pages link (`half-data`, `half-coverage`, `half-linking`, `half-multiple`, `half-field`, `story-half-to-full`, `half-cards`, `downloads-half`), and `orphans` found both pages linked (in the export, the home guide, `/research`, `/about`, `/finish-times`, `/methodology` and the half pace chart link `/half`; chapter 11's rows in the contents and the chapters menu, `/half`'s night card and `/stories` link the story).

## Icons and manifest

- `app/manifest.ts` writes `out/manifest.webmanifest`: name Pace Notes, paper colour `#F5F0E6`, `display: browser`, icons in `public/icons/` (192, 512 and a maskable 512).
  - With `NEXT_PUBLIC_BASE_PATH` set (the optional GitHub Pages build), the manifest's own paths carry the base path, but Next.js 14.2.5 writes the `<link rel="manifest">` tag as `/manifest.webmanifest` without it, so the manifest does not load there. Favicons, canonicals, Open Graph images and the sitemap are unaffected. The Vercel site has no base path.
- `app/icon1.png` (192 px) gives Google a PNG favicon; SVG is not a Google favicon format. `app/icon.svg`, `favicon.ico` and `apple-icon.png` stay.
- `public/og/default.png` is the 1200×630 card for pages without a more specific one. Since December 19, 2026 `scripts/build-og-images.cjs` draws it with the other page cards (`DEFAULT_CARD`): the kicker "Research, tools and courses", the line "Free pacing research from recorded marathon splits." in the serif, and the foot with the mark, "Pace Notes" and `splithappens.run`. It has no numbers and no runner names. The other cards are described in [Share cards](#share-cards-publicog).

## Share cards (`public/og/`)

Every page's `og:image` and X card is a 1200×630 PNG picked by `ogImageFor(path)` in [`lib/og-paths.ts`](../lib/og-paths.ts). It returns the most specific card that exists in `public/`:

| Page | Card | Text on the card |
| --- | --- | --- |
| `/stories/<slug>` | `og/stories/<slug>.png` | the story's share card (below): the chapter, the story's figure and its key sentence. While the story's reading fails its guard, the words-only card: "Data story" and the kicker, the story title (`lib/stories.ts`) |
| `/tools/<slug>` | `og/tools/<slug>.png` | "Tools", the tool's name (its H1) and its line on `/tools` (`title` and `short` in `lib/tools/registry.ts`); "Compare your finish" with its line on the home page (`OTHER_TOOL_CARDS` in the script). `plan` and `pace-band` also show a sliver of their output: even-pace splits for a 4:00 goal (`EXAMPLE_GOAL`), the goal divided over the distance, not a data figure |
| `/tools/marathon-pace-chart`, `/tools/half-marathon-pace-chart` | `og/tools/<slug>.png` | "Tools · Pace charts", the page's heading, and beside it the even pace per mile for five round goals |
| `/tools/marathon-pace/<goal>` | `og/tools/marathon-pace/<goal>.png` | "Marathon pace chart", "4:00 marathon pace", the even pace per mile and per km, and beside them a sliver of the page's own table: the even-pace times at 10K, 20K, Half, 30K and 40K and the finish, the goal itself, in the signal (one per `GOAL_PAGE_MINUTES` in `lib/tools/pace-chart.ts`; the times are the goal divided over the distance by `evenAt`, never a data figure) |
| `/tools/qualifying/<race>` | `og/tools/qualifying/<race>.png` | "Qualifying times", the race name and the page's noun: "Boston Marathon qualifying times", London's "Good For Age times" (one per `STANDARDS` in `lib/tools/qualifying.ts`; no race year) |
| any other page below `/tools/<slug>` | the parent tool's card | |
| `/courses/<slug>` | `og/courses/<slug>.png` | a full course page: the course's share card (below), its sustained-slowdown figure and sentence beside the route and the profile. A results page: its name and the median of its latest verified year (`resultsShareCard()`, December 22, 2026). A page with no reading, a list-only page and a results page with no verified year: the page card, "Courses" (a results page: "Courses · Finish times by year") and the race name, with the supplied route and its elevation profile where the course has them, drawn as the share card draws them. It states no reading (AGENTS rule 13) |
| `/charts/<number>` | `og/charts/<number>.png` | the chart's share card (below); a chart in the fallback state: a title-only card at the same path, its theme, number and neutral title (December 22, 2026) |
| `/finish-times` | `og/pages/finish-times.png` | the median finish over the distribution (a share card, `pageShareCards()`; December 22, 2026). While its reading fails, the page card "Marathon finish times" (`PAGE_CARDS` in the script; any top-level page outside the sections can have a card in `og/pages/`) |
| `/research` | `og/pages/research.png` | the finishes read, by race year (a share card); else the page card "Explore the research" |
| `/half` | `og/pages/half.png` | the share under 2:00 over the field's columns (the wide form of `half-under-2`); else the page card "The half marathon". The half story's card is the usual `og/stories/half-to-full.png`, made only when the story is published (`storyPublished`) |
| `/stories`, `/tools`, `/courses` | `og/sections/<section>.png` | the section's own line |
| `/analyses` and every analysis page | `og/sections/analyses.png` | "Analyses · the essential eleven", the count being the number of analyses `/analyses` lists, in words (`listedAnalyses()`; eleven on a build of `master-20261103b`), and "Marathon pacing questions, answered with recorded splits." |
| `/packs` and every pack page | `og/sections/packs.png` (the research archive) | |
| everything else (home, about, methodology, slowdown, …) | `og/default.png` | "Research, tools and courses", "Free pacing research from recorded marathon splits." |

If a page has no card yet, it falls back to the parent tool's card, then the section card, then the default, so a page never points at a missing file. `verify-seo` warns when a page uses a less specific card than the one the script makes for it: it reads the script's card list (`plannedCards()` in `scripts/build-og-images.cjs`, no browser needed), so a new goal page, race or story is expected to have its own card as soon as its list includes it. A goal time on a card ("4:00 marathon pace") is the page's name, not a data number.

**Share cards with a figure** (December 19, 2026, the site-ten spec, section 6). A story, a chart and a full course page use a card that states the page's reading: the night ground, a kicker, the figure in orange, the sentence that completes it, a drawing with direct labels (the page's chart, or the route over the profile; a course card opens on the race's name instead of a kicker) and a foot with the mark and the page's address. `lib/share-card.ts` builds each card's model from the page's own nugget or chart words, so every number comes from a data file and carries the guard: a card whose reading fails is withdrawn (AGENTS rule 13), its files are removed, and the page falls back to the page card or the section card. `node scripts/build-chart-cards.cjs` draws them (`--set charts`, `stories`, `courses`, `half`, `pages`; [Top 100 charts](TOP_100_CHARTS.md#pages-cards-and-captions)), each stamped with a hash of its model, code and fonts; `--check` for the three sets runs in `npm run verify:data` and fails on a stale, missing or leftover card. A story, a chart and a course also have a portrait card (1080 × 1350: `public/share/stories/<slug>.png`, `public/charts/cards/<number>.png`, `public/share/courses/<slug>.png`) that the page's "Save image" saves. No card is drawn on its page (December 22, 2026). The generator refuses to draw a card on which two texts of the drawing touch, a text runs past the card's margin or a row's label runs under its bar (`OVERLAPS` in `scripts/share/cards.cjs`), or whose sentence ends on a line under 35% of its longest; `node scripts/build-chart-cards.cjs --scan` lists such cards without writing any. `scripts/build-og-images.cjs` leaves these files to that script and draws its page card for a story, a chart or a course only while the share card is withdrawn. `verify-seo` `share-card` fails when such a page's `og:image` or `twitter:image` is not its own card, when the page lacks the share row (every page under `/courses` has one; a list-only page and a results page offer "Share" and "Copy link"), when "Save image" links anything but the card it saves, or when a withdrawn card is still used. The rules below are the page cards'.

**Every page that holds a guarded figure has one** (December 22, 2026; `lib/share-pages.ts`, recounted by `scripts/verify-share.cjs`): `/half`, `/finish-times`, `/research`, the tools with a reading (compare, split check, projector, weather match, course chooser) and a race with finish times alone (its name, the median of its latest verified year, and the verified years' medians as a line where there are three of one timing class). A course page with no route draws its slowdown share by year. Title-only cards stay for the tools without a reading of their own, a withdrawn chart, and a race or course with no usable year. `scripts/build-og-images.cjs` leaves out every file a share card takes (`scripts/share/planned.cjs`) and draws its title card again if that card is withdrawn. A results page's row still saves no image: its card is wide only.

**Rules for the page cards** (the design of December 19, 2026: one frame with the share cards). The night ground; a kicker in quiet grey capitals; the page's name or sentence in the serif, with at most one italic phrase in the signal ink; under it at most one plain line (a tool's line on `/tools`, a goal's even pace); a drawing of something the page holds: a course's route and profile, a goal's splits, a lookup's table (the qualifying ones with their race year and the day they were checked, the predictor's as a published range), and on the hubs six supplied routes, the shapes of their own charts or some of the archive's titles (December 23, 2026: those cards were words on an empty field). The default card draws every finish by the minute; the minutes before 3:00 and 4:00 are lit only while the round-numbers reading (`round.top`) stands. `/analyses` keeps its words alone; and the foot: the mark and "Pace Notes" at the left, the page's address at the right. No dots, no coloured rule, no byline, no accent hue per card (`accent` in `lib/tools/registry.ts` is no longer read). No data figure, because a figure's card is a share card with its guard; no runner names; 1200×630; at most 120 KB each. The race name follows the course page's rule: the supplied route's race name, else the course summary's, else the city plus " Marathon". The race the data calls "Washington Marathon" is the Marine Corps Marathon (December 24, 2026), and `raceName()` in the script maps it as `lib/race-names.ts` does.

**The one label that counts** (November 9, 2026). The analyses card says how many analyses `/analyses` lists, in words to twelve and in figures from 13, as `countWord()` writes a count (`sectionLabel()` and `cardSpecs()` in the script, from `listedAnalyses()` in `lib/chapters.ts`). `verify-seo` `hub-counts` reads the label back from the PNG's stamp (`cardStamp()`), so a changed list fails until `npm run og:images` renders the card again. Until then the label was typed, "the essential ten", while the hub listed eleven.

**Making them.** [`scripts/build-og-images.cjs`](../scripts/build-og-images.cjs) renders the cards with Playwright and headless Chromium from an HTML template styled by the share cards' own sheet, `scripts/share/card.css`, over `app/styles/tokens.css` and the fonts in `public/fonts` (the `.is-title` rules); a course's drawing is the share cards' `courseSvg` with `courseArt` from `lib/share-card.ts`. It loads `playwright` from `node_modules` (a devDependency, for the browser privacy checks), else `/opt/node-tools/node_modules/playwright`; `npx playwright install chromium` installs the browser. No CI job runs `npm run og:check`: run it after a change to anything a share card is stamped with (the tokens, the fonts, the card sheet, the chart drawing code), a registry name or a title.

Where the machine's Chromium is not the build this Playwright asks for, set `PLAYWRIGHT_CHROMIUM_PATH` to the browser's executable, as the capture scripts do ([design system](DESIGN_SYSTEM.md#capture)); the script passes it to `chromium.launch` (November 9, 2026).

```bash
npm run og:images                                  # render missing or changed cards; unchanged ones are skipped
node scripts/build-og-images.cjs --force           # render every card again
node scripts/build-og-images.cjs --only courses/   # only cards whose file name contains the text
npm run og:check                                   # no browser: report missing, changed, oversized or orphaned cards
```

Re-run it, and commit the PNGs, when you add or rename a story, tool, goal page, qualifying race or course, change a title, kicker, tool name or line, race name or route, or change the card design. Delete the cards it reports as orphans. Then run `npm run build` so the pages pick up the new files.

The card list comes from the registries in a fixed order (the default, stories, tools, the other tool pages, `GOAL_PAGE_MINUTES`, `STANDARDS`, courses, results pages, pages, sections), so runs are repeatable. Cards below a tool sit in a folder named after it (`og/tools/qualifying/boston.png`); `og:check` scans those folders for orphans too. Each PNG carries a `tEXt` chunk (`pace-notes-og`) with a hash of its HTML and of everything the share cards are stamped with (`code()` in `scripts/share/cards.cjs`: the styles, the fonts and the drawing code); that is how the script skips unchanged cards and how `og:check` spots stale ones without a browser. Pixels are identical between runs on the same machine; another Chromium or font build may anti-alias slightly differently, which only shows up as a binary change.

## Automated checks: `verify-seo`

[`scripts/verify-seo.cjs`](../scripts/verify-seo.cjs) reads the static export and fails if any page breaks the rules on this page. It loads `lib/seo-routes.ts` (and `finishesM()` from `lib/seo.tsx`) with the same TypeScript require hook as `scripts/verify-units.cjs`, so it checks the build against the same policy the pages were built from. It has no dependencies and takes a few seconds.

```bash
npm run build && npm run verify:seo
node scripts/verify-seo.cjs --out <folder>    # another export folder
node scripts/verify-seo.cjs --all             # list every page in a failed group, not just the first 25
node scripts/verify-seo.cjs --self-test       # only the built-in fixtures; no export needed
```

Every run starts with a self-test: the banned-words patterns against fixture phrases ("your personal chance", "your own personal chances", and phrases they must not catch, such as "your race. Chance …") and a small fixture page, parsed by the same code as the export, that must hit "your chance" in its description, `og:title`, visible text and alt text. If a fixture fails, the script stops before reading the export.

Since November 9, 2026 the self-test also runs fixtures for the checks added or widened that day: the redirect table on the old host with and without a root rule, and with another host's rule left out; a `Dataset` that lists a file twice, and one whose download is not in the export; the analyses hub's counts and its card's label; an `Article` against its page; a course page's and the hub's promise of elevation; and robots.txt groups.

CI runs it after `npm run build` in [`site-validation.yml`](../.github/workflows/site-validation.yml). Failures are grouped by check, with the page and the reason; the script exits 1 if any check fails. Since October 16, 2026 `npm run verify:seo` then runs `node scripts/verify-courses.cjs --html`, the built-page checks of the course pages ([above](#course-pages-october-2026)).

| Check | Fails when |
| --- | --- |
| `head-tags` | a page (404 excepted) lacks exactly one non-empty `<title>`, meta description or `<h1>` |
| `robots-meta` | noindex is missing from a `NOINDEX` path, a moved address's stub or the 404, is on any other page, or two robots tags disagree |
| `canonical` | an indexable page lacks exactly one canonical, or it is off `https://splithappens.run`, has `?`, `#` or a trailing slash, or differs from `canonicalPathFor(path)`; or a noindex page has one |
| `stubs` | a moved address (`movedPages()`) has no stub in the export, or its stub lacks the H1 "This page has moved", a visible link to the target, the forward (one `<script data-forward>`, whose target, base path and, on the guide's two stubs, `#guide-*` map must match `lib/seo-routes.ts`) or `og:url` on the target, or carries JSON-LD; or the target is missing, noindex, or lacks the `#anchor` it names; or a built page is a moved address `movedPages()` does not list |
| `redirects` | `vercel.json`, matched the way Vercel matches it (in order, first match wins; `:name*` also matches nothing, so `/packs/:id*` matches `/packs`, but `/:path*` never matches the bare `/`), does not 308 a moved address to `movedTo()` (the forward-only `/your-race` must not redirect), redirects a sitemap or indexable page, sends a rule to a page that is not built and indexable, or answers anything but 308; or, on the old host (`htw-live-study.vercel.app`: the rules whose `has` condition names it), the root, a sitemap page, a built page or a moved address is not answered with a 308 to the same path on `https://splithappens.run` (November 9, 2026) |
| `moved-links` | a page links a moved address instead of its target (the redesign's pending-link list was emptied and removed at integration, October 18, 2026; a weather tab named in a target's hash counts as an anchor through its `data-tab`) |
| `social-tags` | an indexable page lacks `og:title`, `og:description`, `og:image`, `twitter:card` or `og:url`, or `og:url` is not the canonical |
| `og-image` | an `og:image` or `twitter:image` is off the host, missing from the export, or not 1200×630 (read from the PNG, JPEG or WebP header) |
| `duplicates` | two indexable pages share a title or a description |
| `sitemap` | `sitemap.xml` does not parse, repeats a `<loc>`, has a relative or unclean `<loc>`, lists a page that is missing, noindex or not its own canonical, misses an indexable self-canonical page, disagrees with `sitemapEntries()`, or has a `lastmod` in the future or not among the data and content dates |
| `robots-txt` | the `Sitemap:` line is missing, a group disallows `/`, any group blocks the pages, `/_next/`, `/data/` (outside the two runner folders), `/og/` or `/icons/`, or any group, not the `*` group alone, leaves a runner folder crawlable (every group since November 9, 2026: a crawler obeys only the most specific group that names it), or there is no `User-agent: *` group |
| `json-ld` | a block does not parse, its `@context` is not schema.org, a `Person` is anyone but "Andrew Kam" or carries a URL, `/runners` has any, a `ProfilePage` appears, a site URL has a query, or breadcrumb positions are not 1..n or point off the host; or a `Dataset` lists a download twice (by `contentUrl` or by `name`), has a download without a `contentUrl`, names a download on the site that is not a file in the export, or repeats a clause of three or more words in its description (November 9, 2026: `/methodology`'s `Dataset` listed `courses.json`, and its topic, twice, because two stories share the file; `storyDataset()` in `app/methodology/page.tsx` now lists each file once) |
| `article` | a story or analysis page (`/stories/<slug>` or `/analyses/<slug>`, indexable) has no `Article`; any page has more than one; an `Article`'s headline is missing or is not the page's one `<h1>`, its `url` or `mainEntityOfPage` is not the canonical, its image is not the page's `og:image`, or the page's `og:type` is not "article"; a page without one says `og:type` "article" or carries `article:published_time` or `article:modified_time`; a date is not ISO 8601 or differs from its Open Graph tag; `dateModified` is not the later of `datePublished` and the page's sitemap `lastmod`; or no page in the export carries an `Article` (November 9, 2026) |
| `banned-words` | "the wall", "arithmetic" or "your chance" (any form: "your chances", or up to two words between, as in "your personal chance") is in visible text, alt, title or aria-label text, metadata or JSON-LD |
| `fastest` | "fastest" is in a title, description, `<h1>` or og/X tag (body text may use it) |
| `runner-counts` | a title or description says "million runners" or "N runners" (counts are finishes) |
| `personal-data` | `q=` is in a canonical, `og:url`, the sitemap or JSON-LD, or `/runners` is not noindex |
| `units-links` | an internal `href` in the static HTML carries `units=mi`, the unit the static HTML is drawn in |
| `old-host` | `htw-live-study.vercel.app` is in any `<head>` (or in JSON-LD) |
| `finish-counts` | an "N.N million" or "N.NM" in a title or description is not `finishesM()` |
| `orphans` | a story or analysis page in the sitemap is not linked from `/research`, or any other sitemap page but the home page is linked from no other page in the export (October 16, 2026) |
| `hub-counts` | a hub whose line counts its pages ("Ten stories, one finding each.") lists a different number, or its meta description and `og:description` do not open on the same count word (WP9 round 6, October 20, 2026); or, on `/analyses`, the number before "Analyses" in its title ("Marathon Pacing: N Analyses \| Pace Notes"), the number or count word its description or `og:description` opens on, or the label of its share card (read from the PNG's stamp in the export: it must be the label `sectionLabel()` in `scripts/build-og-images.cjs` writes for the rows listed, and a card without a stamp fails) is not the number of analyses it lists (November 9, 2026) |
| `course-elevation` | a course page names "elevation" in its title, description or their og/X copies while it prints no climb for the route (a `<data data-k>` of `geo.gain`, `route.gain` or `cg.gain`), or prints one and does not name it; on `/courses`, "for N races" or "for N marathon courses" is not the number of rows (`<a class="course-index-row">`), "elevation for N" is not the number of rows that print a climb (a digit in `<span class="f-climb">`), "Elevation and Pacing for N Races" appears while a row prints none, a row has no climb cell or no indexable course page, or a row and its page disagree on printing a climb; or no course page is in the export, or none prints a climb (November 9, 2026) |
| `title-brand` | a title without "Pace Notes" would still fit 60 characters with " \| Pace Notes", or a title names the brand twice: every title ends the same way unless the suffix would pass the limit or the title opens on the brand (release preparation, October 20, 2026; the course pages' `courseTitle()` follows the same rule) |
| `home-form` | the home page's course select (`#home-plan-course`) does not have the planner's options (`#plan-course` on `/tools/plan`), the same values, names and groups in the same order: both come from `lib/tools/plan-courses.ts`, and since December 23, 2026 both group the courses ("Paces follow the hills", "Even pace") |
| `methods-anchors` | a `/methodology#<id>` link (in the exported HTML, or as a literal in `app/`, `components/` or `lib/`), or a `#<id>` link on `/methodology`, names an id `/methodology` does not have |

`npm run verify:seo` ends with `scripts/verify-race-names.cjs --build` (December 24, 2026): no built page's text, title, description, alt, aria text, picker option or structured data calls the Marine Corps Marathon "Washington". The other places of that name a page may print are listed in the script, each with what it is.

Warnings only: titles over 60 characters (`title-length`) and descriptions over 155 (`description-length`), the site's limits; `og-image-fallback` (a page that uses a less specific card than the one `scripts/build-og-images.cjs` makes for it: a stale build or a missing card); and policy notes (noindex pages that also say nofollow, JSON-LD on pages the plan keeps without it, `changefreq` or `priority` in the sitemap).

## Moved addresses (October 18, 2026)

The redesign (merged October 20, 2026) closed the research archive (`/packs` and its 84 question pages), the archived personalized guide (`/research/personalized`) and the two weather-question pages (now tabs of race-day weather). Each old address is listed in `lib/seo-routes.ts`: `movedTo(path)` says where it went and `movedPages()` lists every address that keeps a stub. The courses that left the data (`/courses/melbourne`, `/courses/vienna`) 308 to `/courses` without a stub, and the `/design-system` gallery was deleted with no address and no redirect (it was never public). The record of the export at release preparation is in [history](history/seo-2026-10.md).

- **On Vercel** each answers a 308 from `vercel.json`, so a visitor never sees the old page. A 308 keeps the query; the browser keeps the visitor's `#hash` unless the target names its own (`#downloads`, a weather tab).
- **The stub** (`components/MovedPage.tsx`) is for a host that cannot redirect (the optional GitHub Pages build): the H1 "This page has moved", one sentence, one button to the target, and `components/LegacyAnalysisLink.tsx`, a small classic script in the page that replaces it with the target while the HTML is read, with no JavaScript bundle (base path, query and hash kept as a 308 would; the guide's two stubs also send an old `#guide-<question>` link to the analysis that answers it). Stubs are noindex, have no canonical link and no JSON-LD, and name the target in `og:url`.
- **`/your-race`** is the one moved address without a 308 (`FORWARD_ONLY`): a redirect would drop the hash before the page could read it.
- **The data stays.** The research packs' files under `public/data/packs/` are unchanged and published; `/methodology#downloads` lists them.
- `verify-seo` checks the stubs (`stubs`), matches `vercel.json` against `movedTo()` the way Vercel does (`redirects`), and fails when a page links an old address (`moved-links`); `verify-seo-live` asks the live site for every path redirect in `vercel.json` after a deploy.

## After a deploy: `verify-seo-live`

[`scripts/verify-seo-live.cjs`](../scripts/verify-seo-live.cjs) checks what only the live site can show. Run it by hand right after each production deploy; it prints PASS or FAIL per check and exits 1 on any failure.

```bash
npm run verify:seo:live
node scripts/verify-seo-live.cjs --base https://<preview>.vercel.app   # path checks only; host checks are skipped
```

| Check | Passes when |
| --- | --- |
| www host | `https://www.splithappens.run/tools?x=1` answers 308 to `https://splithappens.run/tools?x=1` |
| old host | `https://htw-live-study.vercel.app/slowdown?a=1` answers 308 to `https://splithappens.run/slowdown?a=1` |
| old host, the root (November 9, 2026) | `https://htw-live-study.vercel.app/` answers 308 to `https://splithappens.run/`. It fails until a production deploy carries the root rule ([below](#redirects-and-headers-verceljson)) |
| `/htw`, `/packs/smyth_htw` | each answers 308 to `/slowdown` |
| every other path redirect in `vercel.json` (October 18, 2026) | answers 308 to its destination, `#anchor` included; a `:name` parameter is tried with a sample segment (`/packs/r01_banking_time`) |
| `/robots.txt` | 200 `text/plain`, with the `Sitemap:` line and no `Disallow: /` |
| `/sitemap.xml` | 200 XML with a sitemaps.org `<urlset>`, and every `<loc>` answers 200 without a redirect |
| `/data/insights/manifest.json` | sends `X-Robots-Tag: noindex` |
| `/runners?q=x` | sends `X-Robots-Tag: noindex, nofollow` |
| `/tools/`, `/tools.html` | `/tools/` answers 308 to `/tools` (which answers 200) in one hop; `/tools.html` answers 404 |
| `/data/live.json` | answers 200 and parses as JSON (the pacing-analysis workflow reads it with `curl --fail`, no `-L`) |
| home page | has the canonical `https://splithappens.run` and an `og:image` that loads as a 1200×630 PNG |

On a preview, the host checks are skipped, and Vercel already sends `x-robots-tag: noindex` on every preview response, so the header checks prove only that a header is there.

The old host's root check failed against production until #93 brought the root rule (November 11, 2026). On December 25, 2026, after #112, all 26 checks passed. The autopilot's page test (`scripts/autopilot-smoke.cjs`) runs this script beside its browser, on the preview and on production before one of its merges and on production after it, and in its daily watch when something was deployed. What fails on production already does not hold a merge back; what a change breaks does ([autopilot](AUTOPILOT.md#when-something-breaks)).

## Redirects and headers (`vercel.json`)

Next.js `redirects()` and `headers()` do not work with `output: 'export'`, so these live in [`vercel.json`](../vercel.json):

| Rule | Effect |
| --- | --- |
| Host `htw-live-study.vercel.app`, the root and any path | 308 to `https://splithappens.run/<same path>`. Two rules, `/` and then `/:path*`, because `/:path*` does not match the bare `/`: on production the root answered 200 (`text/html`) on November 9, 2026 (22:44 UTC) and on November 10, 2026 (00:16 UTC), while `/slowdown?a=1` and `/tools` answered 308. The root rule is in the repository since November 9, 2026 and is unproven on production until a deploy carries it |
| `/htw` | 308 to `/slowdown` |
| `/packs/smyth_htw` | 308 to `/slowdown` |
| `/tools/marathon-pace` | 308 to `/tools/marathon-pace-chart` (the goal pages sit below this path, which has no page of its own) |
| `/courses/melbourne` | 308 to `/courses` (October 17, 2026: Melbourne's only edition is excluded in release 1652, so the page is not built) |
| `/courses/vienna` | 308 to `/courses` (October 21, 2026: Vienna has no eligible edition in release 1050, so the page is not built) |
| `/courses/levis-quebec` | 308 to `/courses/quebec` (December 25, 2026: one race under two names, joined in the race list; the page of the later name holds the years of both) |
| `/packs`, `/packs/:id*` | 308 to `/methodology#downloads` (October 18, 2026: the research archive closed; its data files stay under `/data/packs/`). The `/packs/smyth_htw` rule comes first, so that address keeps `/slowdown` |
| `/research/personalized` | 308 to `/research` (the guide's questions are the analyses) |
| `/analyses/warming-and-pacing`, `/analyses/wind-and-pacing` | 308 to `/analyses/race-day-weather#warming` and `#wind` (tabs of race-day weather) |
| Every path | `Referrer-Policy: strict-origin`, the same policy as the `<meta name="referrer">` tag from `app/layout.tsx`, so the requests a page makes before that tag is parsed also send only the origin |
| Every path | `X-Content-Type-Options: nosniff` (November 11, 2026): a browser never runs a file as a script or stylesheet unless its type says so |
| Every path | `Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), browsing-topics=()` (November 11, 2026): turns off only features no file in `app/`, `components/` or `lib/` uses; `clipboard-write` and `web-share` (copy a link, share a report card) keep their default |
| Every `.txt` path except `/robots.txt` | `X-Robots-Tag: noindex` (the React Server Components payloads the export writes beside each page, such as `out/tools.txt`, which the client fetches on in-app navigation) |
| `/data/*` | `X-Robots-Tag: noindex` (files stay downloadable and fetchable) |
| `/runners` with a `q` query | `X-Robots-Tag: noindex, nofollow` (old links that carry a name) |
| `trailingSlash: false` | `/tools/` goes to `/tools` in one hop, as before |

The expected values of the three every-path headers live in `scripts/lib/headers.cjs`.
`verify-seo` (check `headers`) reads them from `vercel.json` and fails if the Permissions-Policy turns off a feature the source uses (each feature has its API pattern there) or names `clipboard-write` or `web-share`.
`verify-seo-live` reads all three from `/` and `/data/live.json` on the deployed site, so the two new ones are provable only after a deploy, and it fails on production until this change is deployed.
No frame protection and no Content-Security-Policy (owner decisions).
HSTS is Vercel's default: production answered `strict-transport-security: max-age=63072000` on November 11, 2026.
Fonts and digest-versioned data keep Vercel's revalidating default, because their file names are not content-addressed (architecture review P2-2, left).

The pacing-analysis workflow reads `https://splithappens.run/data/live.json` directly. It uses `curl --fail` without `-L`, so it must never point at the old host.

### What a preview deployment cannot test

- **The host redirect.** Preview URLs have a different host, so the rule never fires there. Previews also already send `x-robots-tag: noindex`, so check that the `/data` and `/runners?q=` headers are present, not their value.
- **Whether a redirect beats an existing static file** (`out/htw.html`) and **whether query strings survive the host 308.** Neither is verified yet; check both in production.
- **The production `og:image` host.** On a preview, `og:image` and `twitter:image` name the preview host (`VERCEL_ENV=preview`; see [Where metadata comes from](#where-metadata-comes-from)). Only a production deploy shows `https://splithappens.run/og/…`.

Right after each production deploy (keep Vercel Instant Rollback ready), run `npm run verify:seo:live` ([above](#after-a-deploy-verify-seo-live)). It makes these requests and more; the same checks by hand:

```bash
curl -sI 'https://htw-live-study.vercel.app/slowdown?a=1'   # 308, location https://splithappens.run/slowdown?a=1
curl -sI 'https://htw-live-study.vercel.app/'                # 308, location https://splithappens.run/ (once a deploy carries the root rule)
curl -sI 'https://splithappens.run/htw'                      # 308, location /slowdown
curl -sI 'https://splithappens.run/packs/smyth_htw'          # 308, location /slowdown
curl -sI 'https://splithappens.run/data/insights/manifest.json' | grep -i x-robots-tag   # noindex
curl -sI 'https://splithappens.run/runners?q=x' | grep -i x-robots-tag                   # noindex, nofollow
curl -sI 'https://splithappens.run/tools/'                   # 308 to /tools in one hop
curl -sI 'https://splithappens.run/tools/marathon-pace'      # 308, location /tools/marathon-pace-chart
curl -sI 'https://splithappens.run/packs/r01_banking_time'   # 308, location /methodology#downloads
curl -sI 'https://splithappens.run/tools.txt' | grep -i -e x-robots-tag -e referrer-policy   # noindex; strict-origin
curl -sI 'https://splithappens.run/' | grep -i -e referrer-policy -e x-content-type-options -e permissions-policy   # strict-origin; nosniff; the policy above (once deployed)
curl -s  'https://splithappens.run/robots.txt'               # the rules above and the Sitemap line
curl -s  'https://splithappens.run/sitemap.xml' | grep -c '<loc>'
curl -sf 'https://splithappens.run/data/live.json' | python3 -m json.tool > /dev/null && echo live.json ok
```

## Owner checklist (outside the repo, after the deploy)

- [x] **Right after the production deploy.** (Done: 13 of 13 passed after PR #53 and again on October 13, 2026.) Run `npm run verify:seo:live` ([above](#after-a-deploy-verify-seo-live)); every check should PASS once the www redirect below is 308. Keep Vercel Instant Rollback ready.
- [x] **Vercel www redirect.** (Done: `www.splithappens.run` redirects with 308.) Project → Settings → Domains. Set `www.splithappens.run` to "Redirect to splithappens.run" with **308 Permanent** (add it if it is not listed). Before the change it answered 307. Check: `curl -sI 'https://www.splithappens.run/tools?x=1'` returns 308 to `https://splithappens.run/tools?x=1`.
- [x] **Old vercel.app host.** (Done: covered by the live check, which passes.) Run the first `curl` above. If it does not return 308, set the redirect in Settings → Domains instead. Do not remove the domain.
- [ ] **Old vercel.app host, the root.** `https://htw-live-study.vercel.app/` answered 200 on production on November 9, 2026 (22:44 UTC) and on November 10, 2026 (00:16 UTC): the live check above asked for `/slowdown?a=1`, never the root. After the deploy that carries the root rule ([redirects](#redirects-and-headers-verceljson)), run `npm run verify:seo:live`. If the root still does not answer 308, set the redirect in Settings → Domains. Do not remove the domain.
- [ ] **Google Search Console.** (The `google-site-verification` TXT record was added in Vercel DNS and resolves publicly; the owner finishes verification in Search Console.) Add a Domain property for `splithappens.run` and verify it with a TXT record in Vercel DNS. Submit `sitemap.xml`. Request indexing for `/`, `/tools/pace-calculator`, `/tools/qualifying`, `/tools/marathon-pace-chart`, `/finish-times`, `/courses`, `/courses/boston`, `/stories/round-numbers` and `/slowdown`.
- [ ] **After two to three weeks.** Inspect `/slowdown`: Google's chosen canonical should be on `splithappens.run`. Since the October 2026 redesign the old pack pages answer 308 and should drop out as "Page with redirect". Look into any "Duplicate, Google chose different canonical".
- [ ] **Bing Webmaster Tools.** Import the site from Search Console, or add it and verify by DNS. Submit `https://splithappens.run/sitemap.xml`.
- [ ] **GitHub.** Set the repository's About → Website to `https://splithappens.run`.

### Known minor items (left as they are)

- **The host redirect's value is unescaped on purpose.** The old-host rule in `vercel.json` matches `htw-live-study.vercel.app` with its dots unescaped. As a regular expression an unescaped dot also matches a dot, so the rule works whether Vercel reads the value as a literal host or as a pattern; escaping it would only be right under one of the two readings.

### Decisions still open for the owner

- **A licence for the Dataset JSON-LD.** `/methodology` describes the story summaries as a schema.org `Dataset` without a `license`, because the repository states none. Google Dataset Search recommends one. Choose a licence first; then add it to the repository and to `storyDataset()` in `app/methodology/page.tsx`.
- **Search Console and Bing verification.** The Domain property, the TXT record and the sitemap submissions above are owner steps; nothing in the repository can do them.
- **The analyses card's label** (November 9, 2026). The card now counts the analyses the hub lists: "Analyses · the essential eleven" on a build of `master-20261103b` (`cardSpecs()` in `scripts/build-og-images.cjs`). The count was made true and the wording kept; whether the card states a count at all, and in which words, is the owner's choice.
- **"Elevation profile" in the course descriptions.** A course description says "elevation profile" where the page prints the route's climb (`courseDescription()` in `lib/course-page.ts`), and the hub's ends "with route and elevation for M" (`app/courses/page.tsx`), M being the rows that print a climb: 24 under `master-20261103b`, which has 26 supplied routes. The wording is the owner's.
- **Article markup on `/finish-times`, `/half` and `/slowdown`.** Stories and analyses carry an `Article` (November 9, 2026); these three pages do not. Whether they are articles is the owner's choice.
- **An `llms.txt`.** None is published (`public/` has no such file, November 10, 2026). Whether to publish one, and what it says, is the owner's choice.
- **A policy for AI crawlers.** robots.txt names no crawler ([above](#robotstxt-and-the-sitemap)); whether to name any is the owner's decision.

## History

### Until December 19, 2026: the page cards had a design of their own

A review of the built cards found two unrelated designs shipping: the share cards with a figure, and about sixty cards in the earlier template (the logo at the top left, a yellow kicker, a title, a rule whose colour changed per card, the byline and six coloured dots on dashed lines). The earlier template was retired and every card is drawn in the share cards' frame. Replaced in "Icons and manifest" and "Share cards (`public/og/`)", word for word:

> - `public/og/default.png` is the 1200×630 share card for pages without a more specific one: the brand mark, "Pace Notes", a tagline and the credit. It has no numbers (they would go stale) and no runner names. It was rendered with Playwright from an HTML card using the site's fonts and colour tokens. If you replace it, keep it 1200×630 and at most 120 KB, like the other cards. The other cards are described in [Share cards](#share-cards-publicog).

> | `/tools/<slug>` | `og/tools/<slug>.png` | "Runner tools" and the group, the heading or title (`lib/tools/registry.ts`) |

> | `/tools/marathon-pace-chart`, `/tools/half-marathon-pace-chart` | `og/tools/<slug>.png` | "Runner tools · Pace charts", the page's heading |

> | `/tools/marathon-pace/<goal>` | `og/tools/marathon-pace/<goal>.png` | "Runner tools · Marathon pace chart", "4:00 marathon pace" (one per `GOAL_PAGE_MINUTES` in `lib/tools/pace-chart.ts`) |

> | `/tools/qualifying/<race>` | `og/tools/qualifying/<race>.png` | "Runner tools · Qualifying times", the race name and the page's noun: "Boston Marathon qualifying times", London's "Good For Age times" (one per `STANDARDS` in `lib/tools/qualifying.ts`; no race year) |

> | `/courses/<slug>` | `og/courses/<slug>.png` | a full course page: the course's share card (below), its sustained-slowdown figure and sentence over the route and the profile. A page with no reading, a list-only page and a results page: the words-only card, "Courses · Course profile", the race name, and the supplied route outline when there is one |

> | everything else (home, about, methodology, slowdown, …) | `og/default.png` | |

> **Share cards with a figure** (December 19, 2026, the site-ten spec, section 6). A story, a chart and a full course page use a card that states the page's reading: the night ground, a kicker, the figure in orange, the sentence that completes it, a drawing with direct labels (the chart, counted squares, or the route over the profile) and a foot with the mark and the page's address. `lib/share-card.ts` builds each card's model from the page's own nugget or chart words, so every number comes from a data file and carries the guard: a card whose reading fails is withdrawn (AGENTS rule 13), its files are removed, and the page falls back to the words-only or section card. `node scripts/build-chart-cards.cjs` draws them (`--set charts`, `stories`, `courses`; [Top 100 charts](TOP_100_CHARTS.md#pages-cards-and-captions)), each stamped with a hash of its model, code and fonts; `--check` for the three sets runs in `npm run verify:data` and fails on a stale, missing or leftover card. A story and a chart also have a portrait card (1080 × 1350: `public/share/stories/<slug>.png`, `public/charts/cards/<number>.png`) that the page's "Save image" saves; a course saves its wide card. `scripts/build-og-images.cjs` leaves these files to that script and draws its words-only card for a story or a course only while the share card is withdrawn. `verify-seo` `share-card` fails when such a page's `og:image` or `twitter:image` is not its own card, when the page lacks the share row, when "Save image" links anything but the card it saves, or when a withdrawn card is still used. The rules below are the words-only cards'.

> **Rules for the cards:** words only (the brand, a section label, the title or race name, and "by Andrew Kam"); no data numbers, because they would go stale; no runner names; 1200×630; at most 120 KB each (63 cards, 32–81 KB, 3.2 MB in all on October 8, 2026). The race name follows the course page's rule: the supplied route's race name, else the course summary's, else the city plus " Marathon". "Washington Marathon" is shown as the data names it; if the owner renames that race, re-run the script.

> **Making them.** [`scripts/build-og-images.cjs`](../scripts/build-og-images.cjs) renders the cards with Playwright and headless Chromium from an HTML template in the default card's design: the site's fonts from `node_modules/@fontsource-variable`, the night background and accents from `app/styles/tokens.css` (`checkTokens()` stops the script if those tokens change; update `TOKENS` in the script with them), and each story's or tool's accent colour. It loads `playwright` from `node_modules` (a devDependency, for the browser privacy checks), else `/opt/node-tools/node_modules/playwright`; `npx playwright install chromium` installs the browser. No CI job runs `npm run og:check`: run it after a change to the tokens, the fonts, a registry name or a title.

> Re-run it, and commit the PNGs, when you add or rename a story, tool, goal page, qualifying race or course, change a title, kicker, tool heading, race name or accent, or change the card design. Delete the cards it reports as orphans. Then run `npm run build` so the pages pick up the new files.

> The card list comes from the registries in a fixed order (stories, tools, the pace charts, `GOAL_PAGE_MINUTES`, `STANDARDS`, courses, pages, sections), so runs are repeatable. Cards below a tool sit in a folder named after it (`og/tools/qualifying/boston.png`); `og:check` scans those folders for orphans too. Each PNG carries a `tEXt` chunk (`pace-notes-og`) with a hash of its HTML (text, layout, colours and the font package versions); that is how the script skips unchanged cards and how `og:check` spots stale ones without a browser. Pixels are identical between runs on the same machine; another Chromium or font build may anti-alias slightly differently, which only shows up as a binary change.

### Until December 19, 2026: stories and courses used words-only cards

Replaced in the table of "Share cards (`public/og/`)" by the share cards with a figure, word for word:

> | `/stories/<slug>` | `og/stories/<slug>.png` | "Data story" and the kicker, the story title (`lib/stories.ts`) |
>
> | `/courses/<slug>` | `og/courses/<slug>.png` | "Courses · Course profile", the race name, and the supplied route outline when there is one |

The lines the post-merge half review (branch `fix/half-followups`) rewrote are kept word for word, as `main` held them at `f8869591`, in [history](history/half-followups-2026-11.md) (moved November 4, 2026).

### The site review's lines (moved November 10, 2026)

The lines the site review of November 9, 2026 rewrote are kept here word for word, as `main` held them at `068b6c37`, each under the section it came from.

From [Where metadata comes from](#where-metadata-comes-from):

  - A fallback description that uses the build-time finish count.

From [robots.txt and the sitemap](#robotstxt-and-the-sitemap):

- **`lastmod` is honest.** It is the newest `as_of` date of the data the page shows (insights manifest, study, weather, personalized guide, fast-start, all-finisher, `pack_meta`, or `VERIFIED_AT` for qualifying and the qualifying race pages). Pages that are mostly written text use the hand-kept `CONTENT_DATES` map. When neither applies, `lastmod` is left out (`/privacy`, for example). The build never uses today's date or git dates. **When you change the visible text of a page in `CONTENT_DATES`, update its date.**

From [Course pages](#course-pages-october-2026):

- **Titles.** `courseTitle()` in `lib/course-page.ts`: `{race}: Elevation, Pacing and Finish Times`, or `{race}: Pacing and Finish Times by Year` for a course without a drawn route, with " | Pace Notes" only when the whole title fits 60 characters. The race name is the data's (the supplied route's race, else the course summary's): "Washington Marathon" stays until the owner decides ([below](#decisions-still-open-for-the-owner)).
- **Descriptions** come from the figures the page prints (`courseDescription()`): the race, the elevation profile where there is a route, finish times by year, the number of finishes, the editions that make them up and their span, and race-morning weather where the course has it, with clauses dropped until it fits 155 characters.

From [Share cards](#share-cards-publicog):

| Page | Card | Text on the card |
| --- | --- | --- |
| `/analyses` and every analysis page | `og/sections/analyses.png` | |

From [Automated checks: `verify-seo`](#automated-checks-verify-seo):

| Check | Fails when |
| --- | --- |
| `redirects` | `vercel.json`, matched the way Vercel matches it (in order, first match wins; `:name*` also matches nothing), does not 308 a moved address to `movedTo()` (the forward-only `/your-race` must not redirect), redirects a sitemap or indexable page, sends a rule to a page that is not built and indexable, or answers anything but 308 |
| `robots-txt` | the `Sitemap:` line is missing, a group disallows `/`, any group blocks the pages, `/_next/`, `/data/` (outside the two runner folders), `/og/` or `/icons/`, or the runner folders are not blocked |
| `json-ld` | a block does not parse, its `@context` is not schema.org, a `Person` is anyone but "Andrew Kam" or carries a URL, `/runners` has any, a `ProfilePage` appears, a site URL has a query, or breadcrumb positions are not 1..n or point off the host |
| `hub-counts` | a hub whose line counts its pages ("Ten stories, one finding each.") lists a different number, or its meta description and `og:description` do not open on the same count word (WP9 round 6, October 20, 2026) |

From [Redirects and headers](#redirects-and-headers-verceljson):

| Rule | Effect |
| --- | --- |
| Host `htw-live-study.vercel.app`, any path | 308 to `https://splithappens.run/<same path>` |

### The course page rule (moved November 14, 2026)

The paragraph the adoption of `pace-notes-marathon-half-20261113-1113` rewrote is kept here word for word, as it stood while the course pages were the courses of the course-profile pack.

From [Course pages](#course-pages-october-2026):

One page per course at `/courses/<slug>` (`getCourseNames()`, from the course-profile pack: 27 under `private-export-20261021-1050`), written for what runners search for a race: its pacing, its elevation, its finish times by year and its race-morning weather. Search demand for them is unmeasured (the pages' first record, with the October 2026 numbers, is in [history](history/seo-2026-10.md)). A course that leaves the data answers a 308 to `/courses` ([redirects](#redirects-and-headers-verceljson)): `/courses/melbourne` since release 1652 and `/courses/vienna` since release 1050 (no eligible edition; [1050 refresh](REFRESH_20261021_1050.md)).

### The hub's description and structured data (moved November 19, 2026)

Replaced by the race list and results pages (branch `claude/release-20261113-m6`), word for word:

- **The hub.** `generateMetadata()` in `app/courses/page.tsx` counts its rows: "Marathon Courses: Pacing for N Races, Elevation for M", M being the rows that print a climb ("Marathon Courses: Elevation and Pacing for N Races" when every row prints one), and its description ends "with route and elevation for M". Until November 9, 2026 M counted every supplied route: 26 under `master-20261103b`, where 24 of the 27 rows print a climb. `verify-seo` `course-elevation` recounts both from the built pages.
- **Structured data.** Each course page keeps its `BreadcrumbList` and has nothing else: no `FAQPage`, `SportsEvent` (the data has no future race dates) or `Dataset` (no licence yet). `/courses` has a `BreadcrumbList` and an `ItemList` of the course pages in alphabetical order, each `ListItem` with its position, the race name and the page URL.

### An edition table's key (moved November 20, 2026)

Replaced in "Review round (November 20, 2026 …)" by lead decision D53 (a label goes in the key only when the rows it is not true of number at most three; November 20, 2026, after the second review), word for word: "In an edition table, on course and results pages alike, a label true of more than half the rows (a tier, "Finish times only", "Gun times") is said once in a key above the table, with the years it is not true of ("…, except 2015.", or "…, every year."), and rows show it only where they differ; a table of fewer than three rows keeps every label on its rows (`components/course/EditionKey.tsx`; lead decision D48, review M5)."

### The course page's opening (moved December 19, 2026)

Replaced in [Course pages](#course-pages-october-2026) by the site-ten spec, section 7 (the owner's "full control" of December 18, 2026), word for word: "What a page shows, in order (`app/courses/[city]/page.tsx`): the night hero (the race name as H1, the course's reading and `#plan`, "Plan your {race}", the call to action), a contents row when four or more sections show, then one finding and one chart per section, each only where the course's data gives it something to show:"

### The course page before review round 1 (moved December 19, 2026)

Replaced in [Course pages](#course-pages-october-2026), word for word: "a row of tabs when four or more sections show (the section in view underlined), then one finding".

### Replaced on December 22, 2026 (fix round 2 of the site-ten programme: sharing, page ends, Copy link and folds)

In "Share cards (`public/og/`)", word for word:

> a chart in the fallback state uses `og/sections/charts.png` |

In "Share cards (`public/og/`)", word for word:

> a drawing with direct labels (the chart, counted squares, or the route over the profile)

In "Share cards (`public/og/`)", word for word:

> that the page's "Save image" saves, and the line under the share row says so.

In "Share cards (`public/og/`)", word for word:

> draws its page card for a story or a course only while the share card is withdrawn.

### Replaced on December 22, 2026 (the pages set)

Word for word, in "Share cards (`public/og/`)":

> | `/finish-times` | `og/pages/finish-times.png` | "Finish times · Median and distribution", "Marathon finish times" (`PAGE_CARDS` in the script; any top-level page outside the sections can have a card in `og/pages/`) |
>
> | `/research` | `og/pages/research.png` | "Research · Stories, analyses and open data", "Explore the research" (October 16, 2026) |
>
> | `/half` | `og/pages/half.png` | "Half marathon · Finish times", "The half marathon". The half story's card is the usual `og/stories/half-to-full.png`, made only when the story is published (`storyPublished`) |
>
> (`--set charts`, `stories`, `courses`;

### Replaced on December 23, 2026 (the page cards, review round 4)

In "Share cards (`public/og/`)", word for word:

> a text leaves the card or a row's label runs under its bar (`OVERLAPS` in `scripts/share/cards.cjs`)
>
> a drawing only where the page has one of its own (a course's route and profile, a goal's splits);

### Replaced on December 23, 2026 (the course pages, review round 5)

In "Review round 2 of the site-ten programme", word for word: "opens on the highest one from 14 to 24 where that stands 50 ft above the route's median height, else mile 13." and "Their share row shows no picture."

### Closed on December 24, 2026: the name of the marathon keyed "Washington"

The owner answered the first item of "Decisions still open for the owner": "yes rename it to Marine Corps Marathon" ([register](OWNER_DECISIONS.md)). The item, word for word:

> - **"Washington Marathon".** The course data (`course-geometry.json`, `courses.json`) names the race "Washington Marathon", and the course page, its title and its share card show that name. It may really be the Marine Corps Marathon. Only the owner can confirm; if it is renamed in the data, rebuild and re-run `npm run og:images`.

And the two sentences of this file that waited for the answer, word for word (Titles, then the rules for the page cards):

> The race name is the data's (the supplied route's race, else the course summary's): "Washington Marathon" stays until the owner decides (below).

> "Washington Marathon" is shown as the data names it; if the owner renames that race, re-run the script.

Changed on December 25, 2026 (#111, the units a visitor starts with), word for word: "| `units-links` | an internal `href` in the static HTML carries `units=mi`, the default unit |".
