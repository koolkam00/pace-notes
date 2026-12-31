# Pace Notes autopilot: the queue

What to improve next, best first. A run takes the owner's requests and whatever is broken first. Then it chooses from here and from what it finds on the pages it looks at (`pages.json`). At its end it takes out what is done or no longer true, adds what it found, and ranks the list again. At most 15 items: what is worth doing sooner, not everything that could be done.

Numbers are reader visits over the 28 days to December 25, 2026 unless an item says otherwise ([what they mean](metrics.md)). They describe the site mostly as it was before the redesign of December 24, so look at the page first and at the number second.

## Next

1. **Readers who arrive on an inner page leave with nothing** (`/tools/predictor`, `/tools/plan`, `/stories/half-to-full`, `/courses/*`)
   - 123 of 150 readers who arrived anywhere but the home page left with nothing. On the home page it was 66 of 260.
   - On the predictor (looked at again on December 31), nothing says which of its answers to plan for: 4:05–4:15, median 4:11, typical 4:15, 3:52 to 4:49. Moving what runners ran over the two optional forms was tried and dropped: the forms then stand too far from the estimate they change.
   - Look at each first phone screen as someone who followed a link and knows nothing about the site. Is the answer there? Is there one plain next step?
2. **People open the runner search and never search** (`/runners`)
   - 48 of 86. What does the first screen ask for, and is it clear what they will get?
3. **A search that finds nobody** (`/runners`)
   - 31 of 77 searches, in 14 visits. Since December 26 a marathon's name leads to its page. A half marathon's name leads to the list of half marathons since December 31, where the name must be typed again. A name with one wrong letter is only told to check its spelling. `searches.sql` says which kind of race was looked for since December 25.
4. **Turn a plan into something the reader keeps** (`/tools/plan`)
   - 141 visits saw a plan and one visit on the whole site kept anything. Is "Save pace card" found, and is the card worth keeping? `pressed.sql` shows what is pressed since December 25.
5. **The most opened story is the least finished** (`/stories/half-to-full`)
   - Looked at on December 28: the reader's own half is a full phone screen down, under two labels that stack with a gap and a row of buttons. "Find your half below." is plain text; it could lead there. The labels' words and the gap between them are held by checks.
   - 75 visits in the 28 days to December 23. Over 90 days 37% read it to the end, against 76% to 88% on four other stories. Find where readers stop, and make that part shorter or better.
6. **Tools that are opened and not used** (`/tools/split-check`, `/tools/pace-band`)
   - Over 90 days: the split check opened in 33 visits and used in 5, the pace band 16 and 3. Change one when the reason is plain to see on a phone.
7. **Bring in readers who search** (`/tools/marathon-pace-chart`, `/tools/marathon-pace/*`, `/tools/qualifying/*`, `/finish-times`)
   - 14 of 410 readers came from a search engine. These pages exist to answer a search. Do their titles say what people type, does the first line answer it, and do other pages link to them?
8. **Something to share on every finding** (`/charts/*`, `/stories/*`)
   - Nearly half of the readers come from Instagram, and nobody shared a page. Is the share row seen, and do its words invite? The pictures are drawn by `scripts/`, so a better one is a proposal to the owner.
9. **Parts of a page that did not load** (mostly Safari on iPhones: December 4, 18 and 21)
    - 4 of 410 readers met an error. `errors.sql` says since December 25 when each came and whose script it was. Repair the largest cause that is in page or component code.
10. **A first look at `/research` is a wall of words** (`/research`)
    - A reader who saw it cold on December 26 could not tell what the small charts show (2, 7 and 10 most of all), nor what "Gentle faders or Metronomes" and "Pacing shape alone named the right course" mean.
11. **How heavy are the pages now?**
    - The page test gives the home page's speed on a slow phone (LCP 1.2 s, layout shift 0.001 on December 26). Nothing current says how much script the other pages run. Measure first, then act only on what it shows.

12. **The list of half marathons speaks the site's own language** (`/half/races`)
    - A second Claude that saw it cold on December 28 could not use "Each race with its years, their results and their labels", nor "Weaker-source years count too"; the list opens on small races in name order (its order is a rule, `docs/HALF_MARATHON.md` R6), and it stays under what a search found.

## Small things seen on the way
Too small to choose alone, good to take along when their page is open. One line each, with the page.
- `/stories/who-holds-pace`: orange means women in the opener and the gap in the next chart; "4 min 19 s" stands twice in a row; the link to the half story is three lines of bold.
- `/stories/places`: its opener prints 42% twice, as who holds pace did (`SharePair.tsx` could draw it).
- `/courses/boston`: "Pace of 4:00 finishes against all courses, %. Plus is slower." is hard to read, and only the 4:00 row says what its black tick is.
- `/runners`: after "That looks like a race", the question "Which race did you expect to find?" still follows, though the reader just said it.
- `/tools/predictor`: the labels over the chart crowd each other around the typical time; the badge "Pace Notes data" (117 × 17 px) and, on a 320 px screen, the chip "Includes unverified half results" (213 × 24) are too small to tap.
- `/analyses/checkpoint` and `/analyses/starting-pace`: "87 not" (not what?), and "1–4% slower" in a heading over a readout of "2–3% slower" reads as two answers.
- `/half` and `/stories/half-to-full`: the Instagram row stands twice, once over the tables and once in the footer (the owner's choice, #116; leave it unless asked).
- `/tools/pace-band` on a computer: the left column is empty under the controls.

## Waiting for the owner
Told to the owner; do not ask twice. New questions go in issues labelled `autopilot:needs-owner`, at most three open.
- **Tag the links in Instagram posts** with `utm_source=instagram&utm_medium=social&utm_content=post` (or `bio`, `story`, `highlight`, `reel`) and point each at the page the post is about, so posts can be told apart.
- **Google Search Console and Bing Webmaster Tools:** verify the site and submit the sitemap. Without them nobody knows which searches show it.
- **Back brings back a link's units** (`components/UnitsProvider.tsx`, the owner's file): open a page with `?units=mi`, choose kilometers on the next page, press Back, and it is in miles again. Most pages always did this; since December 26 the pace band does it too for a link in the place's usual units. A later choice should win over an older address.
- **Recordings of quick exits:** a recording starts three seconds or more after a page opens, so those who leave at once are never seen (`lib/replay-policy.ts`).

## Done lately
The last ten; older ones are in the ledger and in [docs/history](../docs/history/README.md).
- 2026-12-31: a half marathon's name in the runner search leads to the list of half marathons, that list takes a year with the name, and the women and men story says each share once.
- 2026-12-28: a half marathon is found with "half marathon" typed after its name, "Make it yours" straight after the answer on two analyses, and the half pages' sitemap dates.
- 2026-12-26: a link's units outlive a reload, a race's name in the runner search leads to the race, shorter `/research`, the predictor's answer higher.
- 2026-12-26: the autopilot itself, rebuilt (#114).
- 2026-12-24: the whole site redesigned (#110); 2026-12-25: what readers do is counted again from scratch (#111), and the results of December 23 are in (#112).
- 2026-12-03: `/courses` keeps the room for its list while it loads (#107).
- 2026-11-26: the home page's first phone screen no longer drops when its font arrives (#105).
- 2026-11-23: the keyboard focus ring on the line above a page's title shows whole (#104).
