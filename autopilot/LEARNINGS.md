# What the autopilot has learned

Read this before choosing work. Each line is one thing that is true now, with the date and the number it rests on. Add what a run learned, change a line that has become wrong, and take out what no longer helps: the file stays short enough to read in two minutes. The log it replaced, with the full story behind each older line, is in [docs/history](../docs/history/autopilot-learnings-2026-12-26.md).

## Who comes, and what they do
- **Almost everyone is on a phone:** 358 of 410 reader visits in the 28 days to December 25, 2026. Judge every page there first.
- **Instagram is the front door:** 194 of 410 came from it and nearly all of them landed on the home page. One post can bring a week's readers in two days (167 visits on December 1 and 2). Without it the site has about 200 reader visits in four weeks.
- **A page that does not answer at once is left at once.** Readers who came to `/runners` from another page and never searched stayed a median of 8 s (90 days to December 23).
- **The race planner is what they use:** 141 of 410 saw a plan and it is the most used tool by far. Runner search is second: 86 opened it, 38 searched, 29 found someone.
- **Arriving on an inner page usually ends there:** 123 of 150 left with nothing, against 66 of 260 on the home page.
- **Nobody keeps anything:** 1 of 410 saved, printed, copied or shared.
- **Nearly three visits in four are robots** (1,094 of 1,504 from November 28 to December 25). Nearly every odd figure for computers turned out to be them. Use reader visits only.
- **Hardly anybody answers a question:** 2 answers in four weeks. Do not wait for feedback to decide.

## What makes a page better here
- **The owner's direction:** simple is beautiful; take away what is cluttered, old or does not help. It must never look like it was made by a machine.
- **A first screen must give something.** When the home page stopped offering "how do runners like me pace?" directly, the use of that answer fell from 31.9% to 12.5% of visits (October 2026).
- **What moves while it loads is felt as broken.** Reserve the room for text that waits for its font (#105) and for a list that arrives late (#107).
- **The maker is a poor judge.** In December's redesign every round of review by someone else found something real that the maker had passed.

## What to watch out for in this code
- **A control belongs beside the answer it changes.** On the predictor, two optional forms were moved under the chart; a second Claude that was not told which was new preferred the old order, and the estimate was off the screen while the forms were used (December 31).
- **Try a search with what people really type.** The list of half marathons found none of its 4,434 races when "half marathon" followed the name, and the first repair buried exact names under loose matches (December 28), and a year after the name still found none of 1,109 (December 31). The phrase as typed comes first; looser ways only when it finds nothing.
- **Old iPhones:** Safari before 16.4 crashes on some regular expressions (`npm run verify:compat` finds them). It took down 79 of 115 pages once.
- **`overflow: hidden` cuts focus rings** and `clip` does so only where one axis can be clipped alone (#104).
- **A number typed into a page goes stale.** Take it from the data file through `lib/nuggets/`, with its guard and its fallback.
- **Many sentences are held word for word by a check.** When a check fails after a copy change, read what it protects before changing the copy again; the check itself is the owner's.
- **Importing a tool's library into a page's client code** makes every page heavier. Pass the words as props from the server page.
- **A course page counts only the editions it can compare**, so its years can be fewer than the race's (Boston: 2014 to 2026 of 2012 to 2026). Never print a race's years from `public/data/races` beside a link to it.
- **Units have two sources:** the address first, then the stored choice. A page that tidies `units=` out of its address changes what a reload shows.
- **A page opened from this machine is not the live site.** The live site refuses it; use a local build, or the "Autopilot watch" workflow for the live one.
