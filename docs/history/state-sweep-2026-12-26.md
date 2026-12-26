# The state sweep of December 26, 2026, when the autopilot was rebuilt

The lines of the documents below that described the autopilot before #114, or the checks as they ran before it, word for word as `main` holds them at `9010e2219`. The branch `claude/autopilot-rebuild` replaced them. The autopilot's own files are kept whole, each in a file of its own ([the guide](autopilot-2026-12-26.md), [the constitution](autopilot-constitution-2026-12-26.md), [the playbook](autopilot-playbook-2026-12-26.md), [the metrics](autopilot-metrics-2026-12-26.md), [the backlog](autopilot-backlog-2026-12-26.md), [the lessons](autopilot-learnings-2026-12-26.md) and [the ledger](autopilot-ledger-2026-12-26.jsonl)), and the lines of the [project handoff](../PROJECT_HANDOFF.md) in [another](handoff-2026-12-26-before-the-autopilot-rebuild.md). Only the targets of relative links are re-pointed, so that they resolve from this folder. Lines whose links alone changed are left out.

## `AGENTS.md`

Line 10.

4. Scheduled autopilot runs, and any request to "run the autopilot", follow `autopilot/CONSTITUTION.md` (highest authority) and the playbook in `.claude/skills/pace-notes-autopilot/SKILL.md`. How merges, live checks and automatic reverts work is in `docs/AUTOPILOT.md`. Autopilot runs never edit the files the constitution protects (§6), this file and the handoff among them (`scripts/autopilot-guard.cjs` fails such a pull request); their record is `autopilot/ledger.jsonl`, `autopilot/LEARNINGS.md` and the log issue, so rule 19 does not apply to them.

Line 49.

23. **Checks.** Run the checks for your change type ([operations](../OPERATIONS.md#checks-by-change-type)); calculation changes need the Python tests; site and data changes need `npm run verify:data` and `npm run build`, and visitor-facing or privacy changes also `npm run autopilot:privacy` (the CI set). Use the existing analysis and import commands in operations. Documentation-only changes require checking links, mappings and factual consistency, not a new full-data calculation. Never weaken a check to make it pass: find the cause; if a number legitimately moved, change the expectation with a dated comment saying why.

## `CLAUDE.md`

Line 3.

Scheduled autopilot runs, and any request to "run the autopilot", follow `autopilot/CONSTITUTION.md` (highest authority) and the playbook in `.claude/skills/pace-notes-autopilot/SKILL.md`. How merges, live checks and automatic reverts work is in `docs/AUTOPILOT.md`.

## `README.md`

Line 53.

Start with [AGENTS.md](../../AGENTS.md) (the standing rules) and the [project handoff](../PROJECT_HANDOFF.md) (the current state, open owner questions and an index of every subsystem). The owner's decisions are quoted and dated in the [register](../OWNER_DECISIONS.md). A scheduled autopilot proposes small, measured changes under [its constitution](../../autopilot/CONSTITUTION.md); how it merges, checks and reverts is in [docs/AUTOPILOT.md](autopilot-2026-12-26.md). Keep missing measurements explicit, preserve source citations and make the full underlying data available alongside the chart aggregates. Existing repository names, file keys and compatibility URLs remain stable where required by the data contract.

## `docs/ANALYTICS.md`

Line 147.

`home_depth@v2` (`autopilot/metrics.md`; `@v3` is the same count over reader visits) still counts how many of `stakes`, `guide` and `cta` a home landing saw, but from December 19, 2026 those are other blocks, in another order, on a shorter page (on a desktop `guide` and `stakes` sit side by side), so readings from before and after the rebuild's deploy are not one series.

Line 156.

**The home page has no `chapter-*` sections** (since the StoryBrand home page, #65, October 16, 2026). `autopilot/metrics.md` defines `home_depth@v1` as the distinct `chapter-*` sections a home landing saw, and counts "at least 3 distinct home chapters" (`section_viewed` on `/` with a `chapter-*` id) as an answer signal in `answered_visit_rate@v1`, `one_page_no_action_rate@v1` and `home_continuation_rate@v1`. Since then `home_depth@v1` no longer applies to `/` (every home landing reads 0), and home landings can no longer earn that answer signal: `answered_visit_rate@v1` and `home_continuation_rate@v1` fall and `one_page_no_action_rate@v1` rises for that reason alone, against this change, never in its favour. The new ids are deliberately not `chapter-*`: three short sections would have made the signal nearly automatic. Only the owner edits `autopilot/metrics.md`. `@v2` definitions for these four metrics and for `quick_exit_rate` were proposed on November 9, 2026, in the pull request that repaired the autopilot (#92), and take effect when the owner merges it. `home_depth@v2` counts how many of the three home sections `stakes`, `guide` and `cta` a home landing saw (0 to 3). The `@v2` answer signals leave out the home chapters and add a race report (`report_exported`; `section_viewed` `report` on `/runners`; or on `/report` in a visit that did not land there) and a pace plan seen after choosing the planner (`section_viewed` `result` on `/tools/plan` in a visit that did not land there). New ledger entries use the newest name that exists, with `answered_visit_rate` as the north star; an entry registered on an older name is still judged with that name. `@v3` (proposed December 25, 2026, in effect once the owner merges it) counts reader visits only and adds a page, picture or link kept (`page_shared`) to the answer signals. The baseline measured that day is in [autopilot](autopilot-2026-12-26.md#measured-on-november-9-2026); the earlier measurement plan is in [the project handoff](handoff-2026-10-14-to-17.md#storybrand-home-page-navigation-and-research-hub-october-16-2026).

Lines 172 to 173.

- **Registry** (`lib/experiments.ts`, data only, the file the autopilot edits). The autopilot guard (`scripts/autopilot-guard.cjs`, autopilot/metrics.md §4 "Experiment registry and occupancy") reads it without running it, so it is exactly one `export const EXPERIMENTS = [ …literal entries… ] as const;`: comments, either quote, nested literal data and trailing commas are fine; imports, type declarations or annotations, spreads, expressions and later changes are not. Each entry has a unique `key` (3–40 characters, lowercase words joined by single hyphens), a `status` (`running`, or `paused` so everyone sees the control and nothing is reported), `pages` (where exposure counts: analytics paths such as `/` or `/tools`, each a page analytics keeps under its own path, or `['*']` for every page), an optional `area` (the part of those pages it changes, a lower-case hyphenated slug such as `hero`; left out, or `*`, it is the whole page), and this framework's own fields: `variants` (2–4, the first `control`), optional integer `weights` summing to 100 (default equal), the `started` date and a one-sentence `hypothesis`. At most two run at once, and two running experiments may share a page only in different areas (the guard's occupancy rule, which also counts experiments registered in the ledger). The `ExperimentDefinition` type, the checks (`experimentProblems`) and `EXPERIMENT_DEFINITIONS` (the registry typed as `readonly ExperimentDefinition[]`, so an entry of the wrong shape, or a registry without `as const`, fails `tsc` and the build) live in the framework, `lib/experiment-runtime.ts`.
  The build fails on a bad registry (`ExperimentHead` throws) and so does `verify-analytics`, which also reads the file with the guard's rules (a literal parser, never running it) and checks the result equals the module's value. Run with PR #57's guard, this file passed as an empty registry and with one running and one paused entry, and a registry with three running entries failed with "3 experiments would be active; at most 2 may be proposed, shipped or running" (October 15, 2026).

Line 178.

- **Judging a result.** Compare page views (not visitors) on the experiment's `pages` by `$feature/<key>`: section views, tool use, reading depth, feedback, and `site_error` and Web Vitals as guardrails.

Lines 184 to 185.

- **Readers, not robots.** The project's filter for internal and test traffic leaves out visits that look automated, by the reader rule of [autopilot/metrics.md](../../autopilot/metrics.md) (`@v3`), and it is on by default for new charts. Of the 2,059 visits from October 21 to December 24, 2026, 1,303 looked automated. Two kinds of number do not use it: SQL on `events` needs `AND {filters}` in its `WHERE` (and the filter ticked), and Live events shows everything. Keep the rule one SQL condition: with the bot flag (`$virt_is_bot`) as a filter of its own, PostHog answered "No data" to charts that both filter and split by a property of the visit, such as "Pages people land on from search engines". After a change to the filter, refresh each chart by force; an ordinary refresh can show the answer from before.
- **One table of visits.** `models.site_visits` has one row per visit: where it came from, its first, second and last page, what it did, whether it got something (`answered`, the `@v3` rule), its errors, and `is_reader` for the rule above. Start any new question there: `SELECT source, count() FROM models.site_visits WHERE is_reader AND started_at >= today() - 28 GROUP BY source`. Its query is kept in the [dated record](../evidence/2026-12-25/posthog/site_visits.sql). It already reads the events of December 25; `links_followed`, `touched_a_page`, `parts_used`, `buttons_that_did_nothing`, `pace_cards_opened` and `race_missed` are empty for visits before that deploy; `errors` and `errors_while_leaving` are told apart for those by how soon after the error the page was left.

Line 194.

  | Autopilot scorecard (2557071) | The `@v3` scorecard of `autopilot/metrics.md`, four weeks against the four before |

Line 207.

CI's `verify` job runs `npm run verify:data`, `verify:analytics`, `verify:compat`, `verify:autopilot`, `build`, `verify:compat -- --build` and `verify:seo`, and its `privacy-e2e` job runs the [browser privacy checks](../ANALYTICS.md#browser-privacy-checks) on a build with the dummy key (`.github/workflows/site-validation.yml`; [operations](../OPERATIONS.md#checks-by-change-type) lists them by change type). Locally, run `npx tsc --noEmit -p .` first, then those, then `npm run autopilot:privacy`. The analytics verifier (`scripts/verify-analytics.cjs`) covers URL/property redaction, undeclared event suppression, session IDs on events, the SDK configuration, the `$snapshot` field allowlist, clean page addresses and links inside snapshots, dropped snapshots on `/runners`, `/your-race` and runner handoff pages, recorder stop/start on navigation and on opt-out, DNT and GPC, production gating, duplicate pageviews and failures, per-file source guards (masked classes, `ph-no-capture`, handoff markers, no static import of `replay-policy.ts`), the visit signals and the experiments registry, and that every event the site can send is in the events table above and on `/privacy`; its closing line lists everything it checked. Its full description as written through October 2026 is in [history](analytics-2026-10.md).

## `docs/DESIGN_SYSTEM.md`

Line 198.

The scripts serve the static export in `out/` inside Playwright's routing (no port is opened and every other host is refused, so a capture never reaches analytics). They need Playwright's Chromium (`npx playwright install chromium`; `PLAYWRIGHT_CHROMIUM_PATH` points them at another binary) and, for the sheets, Python with Pillow. Run them one at a time on a small machine.

Line 204.

node scripts/design/shoot.cjs --routes=@routes.txt --profiles=all --ix --out=<dir>

Line 222.

`--ix` adds the interaction captures of `scripts/design/interactions.cjs` on the phone, desktop and zoom profiles (menu, sheet, scrubs to a detent, the guess before and after, segments, the replay at its flag, folds open); a page without the control records "n/a". For a before-and-after diff, capture both with `--mask=canvas,.replay-hud` so the replay's moving parts compare equal. The layout linter's thirteen checks are listed at the top of `lint-layout.cjs`; it lints each width at its own height (195 × 332, 320 × 640, 390 × 844, 1024 × 768, 1440 × 900).

Line 226.

The matrix has gaps: no real WebKit or iOS device (Playwright's WebKit is not installed; [older browsers](../WEBSITE_ARCHITECTURE.md#older-browsers-and-error-pages)), dark only at phone width, and no 320 px capture profile (the linter covers 320). Add what a change needs: a 320 × 568 phone and a 195 × 422 zoom found most of the half pages' collisions; scrubbers at their first, home and last points; a guess before, made and revealed; every state of a tool (empty, typed, too few, each chip).

## `docs/OPERATIONS.md`

Line 11.

Two workflows run on every pull request, whatever it touches. **Website data validation** (`.github/workflows/site-validation.yml`, Node 20) also runs on every push to `main`. **Autopilot guard** passes at once for a branch that does not start with `autopilot/`. Website data validation has two jobs:

Lines 13 to 14.

- **`verify`**, in this order: `npm ci`, `npm run verify:data`, `npm run verify:analytics`, `npm run verify:compat`, `npm run verify:autopilot`, `npm run build`, `npm run verify:compat -- --build`, `npm run verify:seo`.
- **`privacy-e2e`**: `npx playwright install --with-deps chromium`, a build with the dummy analytics key (`NEXT_PUBLIC_POSTHOG_KEY=phc_test_dummy`, `NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com`), then `npm run verify:replay-e2e -- --keep e2e-failures`. That runs the browser scenarios S1–S8 in `scripts/e2e/scenarios/`; S8 is the [first-load budget](../OPERATIONS.md#first-load-budgets-s8). `npm run autopilot:privacy` runs the same build and scenarios locally.

Line 16.

`verify:data` is a chain of verifiers in `package.json` (35 as of the combined release, November 2026; the last since December 24, 2026 is `verify-race-names.cjs`, which `verify:seo` also ends with, over the built pages), starting with `verify-css.cjs`; since December 18, 2026 `verify-menu.cjs` follows it (the header menu's links and the counts in its hints, recounted from the files, and every built page's menu when `out/` exists). After the family verifiers come both card checks: `node scripts/build-chart-cards.cjs --check` (the Top 100 cards), then `node scripts/verify-half.cjs`, which also requires a current half receipt, then `node scripts/build-chart-cards.cjs --check --set half`; the chain ends with `verify-races --self-test`, `verify-linked` and its `--self-test`, `verify-races` and `verify-tiers`. `verify-charts` runs with `--max-old-space-size=4096`. A full chain took 1,312 s on the project's machine on 2026-11-20. The data-family workflows run as well when a pull request touches their paths ([CI workflow map](../OPERATIONS.md#ci-workflow-map)).

Lines 20 to 21.

| Documentation only (Markdown outside `analysis/`) | The [link and anchor check](../OPERATIONS.md#the-link-and-anchor-check) and `git diff --check origin/main` (no trailing spaces, no blank line at the end of a file). Run `npm run verify:analytics` if `docs/ANALYTICS.md` changed, because it parses that file's event table. Run `npm run verify:autopilot` if `autopilot/metrics.md` changed, because the guard reads its `## 1. Definitions` table (only the owner edits that file). Never edit `docs/CHARTS_INSTAGRAM.md` by hand: `node scripts/build-chart-cards.cjs --captions` writes it. No full-data calculation is needed ([AGENTS.md](../../AGENTS.md)). | Website data validation and Autopilot guard; Half marathon if `docs/evidence/half/**` changed |
| Site code or copy (`app/`, `components/`, `lib/`, styles) | `npx tsc --noEmit -p .`, then the `verify` job's commands in its order, then `npm run autopilot:privacy`. For a visual change, build, capture the changed pages and look at them ([design system](../DESIGN_SYSTEM.md)). | Website data validation. Also Top 100 charts for `lib/charts/**` and `components/charts/**`; Half marathon for `lib/half*`, `lib/tools/half-to-full.ts`, `lib/nuggets/half.ts`, `lib/charts/text/half.ts`, `components/half/**` and `app/half/**`; Runner context and peers for `lib/runner-context.ts` |

Line 27.

| Autopilot machinery (`scripts/autopilot-*.cjs`, its workflows) | `npm run verify:autopilot` | Website data validation (`verify`) |

Line 35.

**Everything at once.** `npm run autopilot:check` runs the `verify` job's commands, then `npm run autopilot:privacy`, then the autopilot guard against `origin/main`. Commit first, because the guard reads commits. `npm run autopilot:quick` leaves out `verify:data` and the browser scenarios ([AUTOPILOT.md](autopilot-2026-12-26.md#tools)).

Line 42.

- `node scripts/verify-chapters.cjs --html`, `node scripts/verify-half.cjs --html` and `node scripts/verify-menu.cjs --html`, after a build.

Line 45.

- `npm run verify:seo:live` reads the live site. The autopilot merge workflow runs it; owner merges do not.

Line 47.

Types are not on this list: `next build` checks them in the `verify` job.

Line 167.

  Behind a proxy, run the smoke test with `NODE_USE_ENV_PROXY=1`. `scripts/write-version.cjs` writes `version.json` at build time from `VERCEL_GIT_COMMIT_SHA`. Then, for a merge that changes a page, data, a contract or a workflow, record it in the [project handoff](../PROJECT_HANDOFF.md#current-state)'s Current state in the next pull request, with the time in UTC ([AGENTS.md](../../AGENTS.md) rule 19). A documentation-only or record-only merge changes no page: read `version.json` and record nothing more.

Line 206.

- Owner-only: the adopted tags in `autopilot/CONSTITUTION.md` §2.1 and the release labels in §3.4, which name what `RELEASE_LABEL` in `scripts/lib/words.cjs` holds; the release labels in `BANNED` in `scripts/autopilot-guard.cjs` follow the same list, with a self-test case each. PR #78 edited the constitution for 1050, and the lines were corrected for `master-20261103b` on November 11, 2026 under the owner's request of that day, and for `pace-notes-marathon-half-20261113-1113` on November 20, 2026 under the owner's word of that day ([register](../OWNER_DECISIONS.md)). Without such a request, propose the change in the handoff's [Open for the owner](../PROJECT_HANDOFF.md#open-for-the-owner). For `pace-notes-marathon-half-20261223-1812` they are proposed there (December 25, 2026).

Line 228.

| Website data validation (`site-validation.yml`) | Every pull request; pushes to `main` | `verify` and `privacy-e2e` ([checks](../OPERATIONS.md#checks-by-change-type)). The autopilot merge gate requires both by name. `verify` has 60 minutes (25 until November 19, 2026: `verify:data` alone took 1,569 s on the combined release). `privacy-e2e` runs on `ubuntu-24.04` ([runner pin](../OPERATIONS.md#runner-pin-ubuntu-2404)). |

Line 230.

| Autopilot merge (`autopilot-merge.yml`) | When Website data validation completes; autopilot pull request events; a timer set to every 15 minutes, which GitHub runs hours apart ([measured November 9, 2026](autopilot-2026-12-26.md#measured-on-november-9-2026)); manually | Gates, preview checks, merge, live checks and automatic revert ([AUTOPILOT.md](autopilot-2026-12-26.md)) |

Line 245.

Since November 19, 2026 (commit `37f7d9b67`) the three browser jobs, `privacy-e2e` in `site-validation.yml` and `preview` and `live` in `autopilot-merge.yml`, run on `ubuntu-24.04` instead of `ubuntu-latest`: `ubuntu-latest` now resolves to Ubuntu 26.04, where `npx playwright install --with-deps chromium` with Playwright 1.56.1 fails ("Playwright does not support chromium on ubuntu26.04-x64"). Lift the pin (back to `ubuntu-latest`) in the pull request that upgrades Playwright to a version whose release notes list Ubuntu 26.04, after its `privacy-e2e` run passes there; GitHub retires an image about two years after its release, so check the pin again before `ubuntu-24.04` is announced for removal.

## `docs/OWNER_DECISIONS.md`

Line 53.

| 2026-12-26 | The autopilot, at 18:23 UTC, verbatim: "yes add the autopilot edits and merge it also can you remake the autopilot form the ground up sotis fully optimzed", in answer to "Do you want me to add the edits I listed earlier to the autopilot's rule file and its checking script in pull request #113, and then merge it?" Applied as: (1) the constitution's units rule (§3.3), its adopted release (§2.1) and its release labels (§3.4), and the guard's list of labels, in #113, merged at that request; (2) the autopilot rebuilt from the ground up, in a pull request of its own, whose merge is asked for separately | (1) answers item 2 of the handoff's list of December 25 | `autopilot/CONSTITUTION.md`, `scripts/autopilot-guard.cjs`; [AGENTS.md](../../AGENTS.md) rules 17 and 24 | pull request #113; [autopilot](autopilot-2026-12-26.md) |

Line 103.

| 2026-12-25 | The scorecard's `@v3` definitions, readers only: visits that look automated are left out, and an error that came only as the page was being left, which nobody sees, does not make an error visit | `autopilot/metrics.md` (in effect since the owner merged pull request #111 on December 25, 2026) | [analytics](../ANALYTICS.md); [autopilot](autopilot-2026-12-26.md) |

## `docs/SEO.md`

Line 295.

The old host's root check fails against production until a deploy carries the root rule (the root answered 200 there on November 10, 2026, 00:16 UTC), and `npm run verify:seo:live` exits 1 while it does. The autopilot's merge script runs this script against production just before it merges (`runProductionSeo()` in `scripts/autopilot-merge.cjs`), and its merges wait until the site passes.
