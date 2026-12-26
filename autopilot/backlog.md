# Pace Notes autopilot: the queue

What to improve next, best first. A run takes the owner's requests and whatever is broken first. Then it chooses from here and from what it finds on the pages it looks at (`pages.json`). At its end it takes out what is done or no longer true, adds what it found, and ranks the list again. At most 15 items: what is worth doing sooner, not everything that could be done.

Numbers are reader visits over the 28 days to December 25, 2026 unless an item says otherwise ([what they mean](metrics.md)). They describe the site mostly as it was before the redesign of December 24, so look at the page first and at the number second.

## Next

1. **A link that asks for kilometers forgets them after a reload** (broken; `/tools/pace-band` and every page that reads `?units=`)
   - Someone in Europe who once chose miles opens `/tools/pace-band?units=km`. The page shows kilometers and tidies `units=km` out of the address, because kilometers are the usual units there. After a reload it shows miles. Found by the automatic review of #111 on `lib/unit-preference.ts`.
   - Likely repair: leave the units in the address unless they are what this visitor would see without them (the stored choice first, then the place's usual units). `lib/unit-preference.ts` is open; `components/UnitsProvider.tsx` is the owner's.
2. **Readers who arrive on an inner page leave with nothing** (`/tools/predictor`, `/tools/plan`, `/stories/half-to-full`, `/courses/*`)
   - 121 of 150 readers who arrived anywhere but the home page left with nothing. On the home page it was 66 of 260.
   - Look at each first phone screen as someone who followed a link and knows nothing about the site. Is the answer there? Is there one plain next step?
3. **People open the runner search and never search** (`/runners`)
   - 48 of 86. What does the first screen ask for, and is it clear what they will get?
4. **A search that finds nobody** (`/runners`)
   - 31 of 77 searches, in 14 visits. `searches.sql` says which kind of race they looked for since December 25. When the text is a race's name, that race's page could be offered, worked out in the browser alone: nothing typed may leave it.
5. **Turn a plan into something the reader keeps** (`/tools/plan`)
   - 141 visits saw a plan and one visit on the whole site kept anything. Is "Save pace card" found, and is the card worth keeping? `pressed.sql` shows what is pressed since December 25.
6. **The most opened story is the least finished** (`/stories/half-to-full`)
   - 75 visits in the 28 days to December 23. Over 90 days 37% read it to the end, against 76% to 88% on four other stories. Find where readers stop, and make that part shorter or better.
7. **Tools that are opened and not used** (`/tools/split-check`, `/tools/pace-band`)
   - Over 90 days: the split check opened in 33 visits and used in 5, the pace band 16 and 3. Change one when the reason is plain to see on a phone.
8. **Bring in readers who search** (`/tools/marathon-pace-chart`, `/tools/marathon-pace/*`, `/tools/qualifying/*`, `/finish-times`)
   - 14 of 410 readers came from a search engine. These pages exist to answer a search. Do their titles say what people type, does the first line answer it, and do other pages link to them?
9. **Something to share on every finding** (`/charts/*`, `/stories/*`)
   - Nearly half of the readers come from Instagram, and nobody shared a page. Is the share row seen, and is the picture one a runner would post?
10. **Parts of a page that did not load** (mostly Safari on iPhones: December 4, 18 and 21)
    - 4 of 410 readers met an error. `errors.sql` says since December 25 when each came and whose script it was. Repair the largest cause that is in page or component code.
11. **How heavy are the pages now?**
    - The page test gives the home page's speed on a slow phone (LCP 1.2 s, layout shift 0.001 on December 26). Nothing current says how much script the other pages run. Measure first, then act only on what it shows.

## Small things seen on the way
Too small to choose alone, good to take along when their page is open. One line each, with the page.
- None yet.

## Waiting for the owner
Told to the owner; do not ask twice. New questions go in issues labelled `autopilot:needs-owner`, at most three open.
- **Tag the links in Instagram posts** with `utm_source=instagram&utm_medium=social&utm_content=post` (or `bio`, `story`, `highlight`, `reel`) and point each at the page the post is about, so posts can be told apart.
- **Google Search Console and Bing Webmaster Tools:** verify the site and submit the sitemap. Without them nobody knows which searches show it.
- **Recordings of quick exits:** a recording starts three seconds or more after a page opens, so those who leave at once are never seen (`lib/replay-policy.ts`).

## Done lately
The last ten; older ones are in the ledger and in [docs/history](../docs/history/README.md).
- 2026-12-26: the autopilot itself, rebuilt (#114).
- 2026-12-24: the whole site redesigned (#110); 2026-12-25: what readers do is counted again from scratch (#111), and the results of December 23 are in (#112).
- 2026-12-03: `/courses` keeps the room for its list while it loads (#107).
- 2026-11-26: the home page's first phone screen no longer drops when its font arrives (#105).
- 2026-11-23: the keyboard focus ring on the line above a page's title shows whole (#104).
