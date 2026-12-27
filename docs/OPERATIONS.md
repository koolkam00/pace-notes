# Operations runbook

This is the one runbook: which checks a change needs, how a commit is pushed, merged and deployed, how a new release is taken in, how anonymous access is proved, and the refresh sequence for each data family. The standing rules are in [AGENTS.md](../AGENTS.md) and the owner's decisions in [OWNER_DECISIONS.md](OWNER_DECISIONS.md). The current state (main, production, the pins, open pull requests, the autopilot) belongs in the [project handoff](PROJECT_HANDOFF.md), and the autopilot's machinery is in [AUTOPILOT.md](AUTOPILOT.md).

Repository state, merged state and deployed state are three different facts. Write "live" only after reading `/version.json` ([after a merge](#pull-requests-merging-and-deploying)).

Sections: [checks by change type](#checks-by-change-type) · [before you push](#before-you-push) · [pull requests, merging and deploying](#pull-requests-merging-and-deploying) · [release intake](#release-intake) · [access checks](#access-checks) · [CI workflow map](#ci-workflow-map) · [agent environment notes](#agent-environment-notes) · [statuses](#report-statuses-separately). Refresh sequences: [source and audit](#verify-access-and-source-state) · [calculation](#calculate-all-owned-outputs) · [import](#validate-import-and-publish) · [runner context](#runner-context-refresh) · [all-finisher context](#all-finisher-context-refresh) · [fast start](#fast-start-analysis-refresh) · [stories](#data-story-refresh) · [terrain splits](#terrain-splits-refresh) · [Top 100 charts](#top-100-charts-refresh) · [half](#half-refresh) · [producer](#producer-operations-and-missing-information).

## Checks by change type

Two workflows run on every pull request, whatever it touches. **Website data validation** (`.github/workflows/site-validation.yml`, Node 20) also runs on every push to `main`. **Autopilot guard** passes at once for a branch that does not start with `autopilot/`. Since December 26, 2026 Website data validation does its work in jobs that run at the same time (5 to 8 minutes instead of 33, with every check it had), and two short jobs at the end carry the names a merge looks for:

- **`verify`** passes when `data (search)`, `data (charts)`, `data (families)` and `build` passed. The three `data` jobs together run `npm run verify:data`. `build` runs, in this order: `npm run verify:analytics`, `npm run verify:compat`, `npm run verify:autopilot`, `npm run build`, `npm run verify:compat -- --build`, `npm run verify:seo`, `node scripts/verify-data.cjs --built`.
- **`privacy-e2e`** passes when `browser (1/4)` to `browser (4/4)` passed. Each makes a build with the dummy analytics key (`NEXT_PUBLIC_POSTHOG_KEY=phc_test_dummy`, `NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com`) and runs a quarter of the browser scenarios S1–S8 in `scripts/e2e/scenarios/` (`npm run verify:replay-e2e -- --shard=1/4 --keep e2e-failures`); S8 is the [first-load budget](#first-load-budgets-s8). `npm run autopilot:privacy` runs the same build and all of the scenarios locally.

`verify:data` (`scripts/verify-data.cjs`, 52 checks on December 26, 2026) runs the checks of its list side by side on the processors of the machine, each whole and in a process of its own, so one failure does not hide the next. `node scripts/verify-data.cjs --list` names them, `--group charts` runs one of CI's three groups, `--only charts,half` the checks whose name holds one of the words, `--quick` those that take seconds and can run beside a build, and `--built`, after a build, the eight that also read the finished pages in `out/` (the menu, the chapters, the half, the tools, compare, finish times and linked records; until December 26, 2026 no CI job read those pages, because the `data` jobs have no build). It fails before it starts when a `scripts/verify-*.cjs` is neither in its list nor named there as running elsewhere, or reads the finished pages and runs nowhere after a build, so a new verifier cannot be forgotten, and a check that ends without a word has failed. Among them are the five card checks (`build-chart-cards.cjs --check`, alone and with each `--set`); `verify-half`, which also requires a current half receipt; `verify-menu`, which recounts the header menu's links and the counts in its hints, and reads every built page's menu when `out/` exists; and `verify-race-names`, which `verify:seo` also ends with, over the built pages. The whole list took 481 s on a machine with four processors on December 26, 2026, `--quick` about 50 seconds and `--built` ten; one after the other it took 1,312 s on November 20. The data-family workflows run as well when a pull request touches their paths ([CI workflow map](#ci-workflow-map)).

| Change | Run before pushing | CI that runs |
| --- | --- | --- |
| Documentation only (Markdown outside `analysis/`) | The [link and anchor check](#the-link-and-anchor-check) and `git diff --check origin/main` (no trailing spaces, no blank line at the end of a file). Run `npm run verify:analytics` if `docs/ANALYTICS.md`, `autopilot/metrics.md` or `autopilot/queries/` changed, because it parses the first one's event table and checks the autopilot's queries (only the owner edits those two). Never edit `docs/CHARTS_INSTAGRAM.md` by hand: `node scripts/build-chart-cards.cjs --captions` writes it. No full-data calculation is needed ([AGENTS.md](../AGENTS.md)). | Website data validation and Autopilot guard; Half marathon if `docs/evidence/half/**` changed |
| Site code or copy (`app/`, `components/`, `lib/`, styles) | `npx tsc --noEmit -p .`, then `npm run verify:data`, the `build` job's commands in their order and `npm run autopilot:privacy`. For a visual change, build, capture the changed pages and look at them ([design system](DESIGN_SYSTEM.md)). | Website data validation. Also Top 100 charts for `lib/charts/**` and `components/charts/**`; Half marathon for `lib/half*`, `lib/tools/half-to-full.ts`, `lib/nuggets/half.ts`, `lib/charts/text/half.ts`, `components/half/**` and `app/half/**`; Runner context and peers for `lib/runner-context.ts` |
| Anything a share card is stamped with: the chart drawing code, `app/styles/tokens.css`, `app/styles/fonts.css`, `app/styles/pages/charts.css`, `lib/units.ts`, `lib/nuggets/format.ts`, the three card fonts, and for the half cards also `lib/tools/half-to-full.ts`, `lib/nuggets/half.ts` and `lib/charts/text/half.ts` (the exact list is `CODE` in `scripts/share/cards.cjs`). A new helper never goes into one of these files (November 20, 2026: one added to `lib/nuggets/format.ts` made all 94 Top 100 cards stale) | The row above, plus `node scripts/build-chart-cards.cjs` and the same with `--set stories`, `--set courses`, `--set half` and `--set pages` (since December 19, 2026 the share cards are sets of one generator, five since December 22, 2026,, `scripts/share/cards.cjs`, whose `CODE` list also holds `lib/share-card.ts`, `components/share/ShareCard.tsx` and `scripts/share/card.css`). Each redraws the cards whose stamp changed and needs Chromium. Open the changed PNGs, then run the five `--check` commands. Any such change also needs `npm run og:images` and `npm run og:check`: since December 19, 2026 the page cards in `public/og/` are drawn in the share cards' frame and carry the same stamp. | `verify:data` runs the five card checks; Top 100 charts and Half marathon repeat their own |
| Published data (`public/data/**`) | That family's sequence below: build into a fresh folder, run its verifier with `--input`, copy, then `npm run verify:data` and `npm run build`. | Website data validation and the family's workflow |
| Calculation (`analysis/*.py`) | `python -m unittest discover -s analysis -p 'test_*.py'` (Python 3.12, as in CI), then the family's builder and verifier | Marathon pacing analysis on any `analysis/**` path (every Python test, a FULL download and the whole calculation, up to 60 minutes), so a documentation edit under `analysis/` starts it too; and the family's workflow |
| Half files (pin, policy, builders, recount, half pages) | `python3 -I -m unittest discover -s analysis -p 'test_half.py'`, `node scripts/verify-half.cjs` and `node scripts/build-chart-cards.cjs --check --set half`. After any rebuild, also `npm run verify:half-source`, which writes the receipt, and after a build `node scripts/verify-half.cjs --html` ([half refresh](#half-refresh)). | Half marathon: `check` on every half pull request, and `source` when the pin, the policy, a builder, the downloader or the recount changes |
| Analytics, replay or privacy code | `npm run verify:analytics` and `npm run autopilot:privacy` | Website data validation (`privacy-e2e`) |
| Autopilot machinery (`scripts/autopilot-*.cjs`, `scripts/lib/autopilot-*.cjs`, its workflows and `.github/actions/`) | `npm run verify:autopilot` | Website data validation (`build`) |
| A new page route or tool | The site-code row. A new route needs an S8 figure ([below](#first-load-budgets-s8)). A new tool also needs its typed-value case in S2 (`scripts/e2e/scenarios/s2-differential.cjs`) and its entry in `COMPONENT` in `scripts/verify-tools.cjs`, which checks the badges its component renders against `lib/tools/registry.ts` ([AUTOPILOT.md](AUTOPILOT.md#what-a-pull-request-may-change)). | Website data validation |
| The adapter, the policy, the registry, the identity or the cohort (`analysis/adapt_combined.py`, `analysis/edition-policy-*.json`, `analysis/race-registry.json`, `analysis/build_identity.py`, `analysis/build_cohort.py`) | The calculation row; then re-adapt, rebuild the policy, the identity file and the cohort in that order, and every family that binds them (the cohort manifest names their digests; each family's verifier fails on a stale binding), then `npm run verify:data` (the order as last run: [`pipeline.sh`](evidence/2026-12-25/release-20261223-1812/pipeline.sh), [refresh record](REFRESH_20261223_1812.md)) | Marathon pacing analysis, and every family workflow |
| Linked records, the race directory or the tier words (`analysis/build_linked.py`, `analysis/build_races.py`, `lib/tiers.ts`) | `python3 -I -m unittest discover -s analysis -p 'test_linked*.py'` or `-p 'test_races*.py'`, the builder into a fresh folder, then `node scripts/verify-linked.cjs` (and `--self-test`), `node scripts/verify-races.cjs` (and `--self-test`) or `node scripts/verify-tiers.cjs` ([linked records](LINKED_RECORDS.md), [races](RACES.md)) | Website data validation (all three are in `verify:data`) |
| Compare your finish (`analysis/build_compare.py`, `public/data/compare/`, `lib/tools/compare.ts`) | `python3 -I -m unittest discover -s analysis -p 'test_compare.py'`, the builder (`python3 -I analysis/build_compare.py`), then `node scripts/verify-compare.cjs`, and again after a build to read the page back ([tools](TOOLS.md#compare-your-finish-december-19-2026)) | Website data validation (in `verify:data`) |
| The runner lookup (`analysis/build_runner_lookup.py`, `public/data/runners/`) | The lookup's build, audit and `node scripts/verify-lookup.cjs`, then `npm run autopilot:privacy` (S3 types names) ([runners and the report](RUNNERS_AND_REPORT.md#build-verify-import)) | Website data validation |
| A new release | [Release intake](#release-intake), then the refresh sequences below | All of the above |

**Everything at once.** `npm run autopilot:check` runs `verify:data`, the `build` job's commands and `npm run autopilot:privacy`, then the autopilot guard against `origin/main`. Commit first, because the guard reads commits. `npm run autopilot:quick` does the short ones side by side: the guard, analytics, old browsers, the build with its search checks, and `verify:data` without its five longest checks. With the build of the version before in `/tmp/autopilot/before` it also lists every word that changed on the site (`scripts/autopilot-words.cjs`). It leaves out those five, the autopilot's own tests and the browser scenarios ([AUTOPILOT.md](AUTOPILOT.md#commands)).

**Checks that no CI job runs.** Run these yourself when they apply:

- `npm run og:check`: the page cards in `public/og/` (they are stamped with what the share cards are stamped with, so a change to the tokens, the fonts, the card sheet or the chart drawing code makes them stale too; `npm run og:images` redraws them).
- `npm run verify:css`: `verify-css.cjs --self-test` and `copy-fonts.cjs --check`. `verify:data` runs only the plain `verify-css.cjs`.
- `node scripts/font-fallbacks.cjs --check`, after a build, with the Liberation fonts installed.
- `npm run design:lint` and `npm run design:shoot`, each with `--routes=` ([design system](DESIGN_SYSTEM.md)).
- `npm run verify:half-source` writes the receipt locally. CI repeats the recount, with `--no-write`, only in the Half marathon `source` job.
- `npm run verify:seo:live` reads the live site. The autopilot's page test runs it: before and after each of its merges, and in its daily watch when something was deployed. Nothing runs it at the moment an owner's merge goes live.

Types are not on this list: `next build` checks them in the `build` job.
`npx tsc --noEmit -p .` gives the same answer locally without a build (there is no `typecheck` script).

### First-load budgets (S8)

S8 measures the gzipped bytes of every script a page's exported HTML names, for each page type (each `app/**/page.tsx`). It compares them with that page's figure in `scripts/e2e/budget.json` and fails a page more than 1,536 B over. A route with no figure of its own is held to the largest figure in its section plus 1.5 KB (`scripts/e2e/scenarios/s8-budget.cjs`).

- **When a page goes over, look for an accidental import first.** There were two cases on October 30, 2026, in #85. Importing one string constant from `lib/tools/half-to-full.ts` into a client component put the whole module in every story page's first-load script, which left the story route 27 B over. Drawing a server-drawn chart in a client component instead cost about 7.7 KB on every story page. Both were fixed the same way: the server page builds the values and the words and passes them in as props (`components/half/PredictorLink.client.tsx` explains this).
- **Raise a figure only for an intended feature, and record why.** Rebuild with the dummy key as CI does, then run `npm run verify:replay-e2e -- --only=S8 --write-budget`. This re-measures every page's figure (and adds any route that has none), not only the page that grew, so read the whole diff. Then add a dated entry at the top of the file's `measured` text, by hand, naming the pages that moved, by how much, and why. For example, on October 30, 2026 `/tools/predictor` grew by 1,657 B for the half panel's loader. Never raise a figure to absorb an accidental import, and never change the tolerance.
- **Two thresholds that move every page at once (December 24, 2026).** The browser build has about 500 modules that
  webpack numbers; one more shared module takes the numbers from four digits to five and adds about 250 B to every page.
  And a group of modules several pages share splits into its own chunk once its source passes 20,000 B, comments counted,
  which cost `/tools/plan` about 700 B. Before raising a figure, look for a small shared module to fold in or shorten.
- **The figures remeasured on November 11, 2026.** Three figures were remeasured on a dummy-key build and every other was kept: `/analyses/pacing-pattern` 197,983 B, `/runners` 179,491 B and `/tools/predictor` 168,764 B. On `de9f8c6ff` they stood 40 B, 3 B and 0 B under their limits, from drift. The review fixes add 199 B to `/runners` (the smallest-shard search and the loader wording), 136 B to `/tools/predictor` and 132 B to `/analyses/pacing-pattern` (`lib/error-text.ts` and the next card's kilometre twin). The deleted chart stack moved no figure, since nothing shipped imported it. The reason is in `scripts/e2e/budget.json` (`measured`).
- **`/half/races` measured on November 19, 2026.** The race list is a new route of the combined release, so it had no figure and was held to `/half`'s plus 1.5 KB, 1,203 B over. Its 2,630 B over `/half` on the same build is the page's own island (the on-demand list with the tier labels and the digest-checked loader). Two decouplings were tried first and reverted (the half's name constants out of `HalfPage.tsx`: no change; `StoryHero` out of `StoryPage.tsx`: 2.9 KB more, from chunk regrouping). Its figure, 152,437 B, was added alone; every other figure was kept.
- **`/stories/pacing-types` re-measured on November 20, 2026** (branch `claude/release-20261113-polish`, accepted by the lead). The story route's figure stood 28 B over its limit at `9aa61af43`; it is 162,607 B (was 161,043 B), changed alone. Against `origin/main` `fbe410786` built the same way the route grew 553 B, all intended: +303 B in the shared analytics chunk (the page list in `lib/analytics-policy.ts`: the four stories of the chapter Over the years, the results pages and `/half/races`) and +242 B in the story route's own chunk (the new chapter's race picker, `components/linked/RacePicker.client.tsx`, with its props from the server page); no accidental import was found. The reason is in `scripts/e2e/budget.json` (`measured`).
- **Eight tool pages re-measured on December 18, 2026** (branch `claude/site-ten`, time entry; for the lead to accept). The tool pages that take a time through the shared field `components/tools/TimeField.tsx` were re-measured on a dummy-key build and changed alone, every other figure kept: `/tools/pace-calculator` 160,765 B, `/tools/projector` 169,554 B, `/tools/course-chooser` 162,313 B, `/tools/pace-band` 174,466 B, `/tools/qualifying` 171,031 B, `/tools/weather-match` 172,017 B, `/tools/plan` 171,867 B and `/tools/predictor` 170,240 B. Against `8ee2a4931` built the same way they grew by 1,138 B to 2,904 B, all intended (the shared field and the reader in `lib/tools/time.ts`); no accidental import was found. The reason and the old figures are in `budget.json`'s `measured`.
- **Three pages re-measured on December 22, 2026** (branch `claude/site-ten`, the gate of review round 2): `/methodology` 147,915 B (the course page's tabs in place of its chips), `/tools/qualifying/boston` 151,869 B and `/stories/half-to-full` 163,696 B (the stepped chart's readout), each 23 to 154 B over its limit and changed alone. A fourth page over its limit, `/tools/half-marathon-pace-chart`, was an accidental import: it draws one curve from `components/half/HalfCharts.tsx`, which also held the "Save image" and "Share" row, so the page loaded the share script. The row is now a file of its own (`components/half/HalfActions.tsx`) and the figure is unchanged. The reason is in `budget.json`'s `measured`.
- Autopilot pull requests cannot edit `scripts/`. A page that grows past its tolerance there needs the owner ([constitution](../autopilot/CONSTITUTION.md) §6).

### The half receipt

`docs/evidence/half/source-recount.json` is the receipt of the local source recount. Run `npm run verify:half-source` (about 2 minutes and 1.8 GB on `half-dataset-20261030-1904` with the v4 links extract, October 31, 2026) after any half rebuild, then commit the receipt with the data and the cards. `verify-half`, which runs in `verify:data` and in the Half marathon `check` job, fails while the receipt is stale. The `source` job repeats the recount from the public assets without writing a receipt.

### The link and anchor check

No script or CI job checks the documents' links yet (a CI check awaits the owner: [handoff](PROJECT_HANDOFF.md#open-for-the-owner), the tooling item). Run this from the repository root; it reads every tracked Markdown file, resolves each relative link and each `#anchor` the way GitHub writes heading anchors, skips fenced code, and exits 1 on any broken link:

```bash
python3 -I - $(git ls-files '*.md') <<'EOF'
import os, re, sys, unicodedata
def slug(h):  # GitHub's heading anchors
    h = re.sub(r'<[^>]+>|`', '', h.strip().lower())
    return ''.join(c for c in h if c in '-_ ' or unicodedata.category(c)[0] in 'LN').replace(' ', '-')
def lines(path):  # skips fenced code blocks
    fence = False
    for n, line in enumerate(open(path, encoding='utf8'), 1):
        if re.match(r'\s*```[\w+-]*\s*$', line): fence = not fence
        elif not fence: yield n, line
seen = {}
def anchors(path):
    if path not in seen:
        found, count = set(), {}
        for _, line in lines(path):
            m = re.match(r'(#{1,6})\s+(.*?)\s*#*\s*$', line)
            if m:
                b = slug(m.group(2)); k = count.get(b, 0); count[b] = k + 1
                found.add(b if k == 0 else f'{b}-{k}')
            found.update(re.findall(r'<a (?:name|id)="([^"]+)"', line))
        seen[path] = found
    return seen[path]
bad = 0
for f in sys.argv[1:]:
    for n, line in lines(f):
        for url in re.findall(r'\]\(([^)\s]+)', line):
            if re.match(r'[a-z]+:', url): continue
            target, _, frag = url.partition('#')
            t = os.path.normpath(os.path.join(os.path.dirname(f), target)) if target else f
            if not os.path.exists(t) or (frag and t.endswith('.md') and frag not in anchors(t)):
                print(f'{f}:{n}: broken link {url}'); bad += 1
print('broken links:', bad); sys.exit(1 if bad else 0)
EOF
```

### Writing in the documents

For new paragraphs, write one sentence per line.
Markdown joins the lines when it renders, and a one-word change then shows as a one-line diff.
Table rows and list items keep their present form.
Do not reflow old text: that would touch every line of a contract and hide the real changes.

Say what is not merged yet, and what production serves, only in the handoff's [Current state](PROJECT_HANDOFF.md#current-state).
In a contract, "on branch X, not merged" becomes false when the branch merges; a dated fact such as "on `main` since #89" stays true.
A contract names the adopted release from `analysis/release.json` and links the refresh record for its counts; a count that a contract must keep carries its release tag (rule 21).
A dated History section that outgrows its file moves whole to [docs/history](history/README.md), leaving a one-line pointer under the heading so `#history` links still resolve.

## Before you push

1. **Commit only your own files.** Use `git add <paths>`. When other agents share the worktree, never use `git add -A` or a bare `git stash`. Never commit another agent's unfinished edits to satisfy a hook that asks you to commit: wait until their step has finished.
2. **Check the exact commit you will push, in a clean checkout.** The working tree can hold files that make a check pass or fail. Run the checks for your change type in a detached worktree of that commit:

   ```bash
   SHA=$(git rev-parse HEAD)
   git worktree add --detach "/tmp/check-$SHA" "$SHA"
   ln -s "$PWD/node_modules" "/tmp/check-$SHA/node_modules"
   (cd "/tmp/check-$SHA" && npm run verify:data)   # and the other checks for the change type
   git worktree remove --force "/tmp/check-$SHA"
   ```

   For half data, run `npx tsc --noEmit -p .`, `node scripts/verify-half.cjs` (it also compares the receipt's `manifest_sha256` with `public/data/half/manifest.json`), both card checks and `test_half.py`, and scan `public/data/half` for record-level keys, since pages publish aggregates only.
3. **Push by commit when someone else may still be committing in the worktree:** `git push origin <sha>:refs/heads/<branch>`.
4. **Read the remote before saying what is pushed.** `git ls-remote origin <branch>` is read-only, dated evidence of the remote head. Pull request checks belong to a head commit, so read them again after every push: `gh api repos/koolkam00/pace-notes/commits/<sha>/check-runs --jq '.check_runs[] | [.name, .conclusion] | @tsv'`.
5. **Never weaken a check to make it pass.** Find the cause. If a number legitimately moved, change the expectation with a dated comment saying why.

## Pull requests, merging and deploying

- **Who merges.** Merge an owner or agent pull request only when the owner has asked for that pull request to merge, and quote and date the request in it (for example "Can you also add options for paces per mile for each 5k and mile time then merge it", October 29, 2026, and "publish everything and full merge", October 30, 2026; [register](OWNER_DECISIONS.md)). Autopilot pull requests are merged only by the merge workflow ([constitution](../autopilot/CONSTITUTION.md) §4.3).
- **Open and merge through REST.** `gh pr …` is refused here ([agent environment notes](#agent-environment-notes)), so use `gh api`:

  ```bash
  gh api repos/koolkam00/pace-notes/pulls -f title='<title>' -f head=<branch> -f base=main -F draft=true -F body=@<body file>
  gh api repos/koolkam00/pace-notes/pulls/<n> --jq '{state, draft, mergeable_state, head: .head.sha}'
  gh api -X PUT repos/koolkam00/pace-notes/pulls/<n>/merge -f merge_method=squash -f sha=<head sha>   # only on the owner's request
  ```

  Passing `sha` makes GitHub refuse the merge if the head moved after you checked it.
- **Branch from current `main`:** `git fetch origin`, then `git worktree add -b <branch> <dir> origin/main`. An agent reads `AGENTS.md` from the commit it has checked out, so a stale clone gives it stale rules. Do not start an owner branch with `autopilot/`: the merge workflow treats every such branch as an autopilot pull request ([AUTOPILOT.md](AUTOPILOT.md#merge-gates)).
- **The repository squash-merges.** Every first-parent commit on `main` since #57 is `Title (#N)` (22 of 22 on October 30, 2026). Merge commits and rebasing are also allowed, and branches are kept after a merge (`delete_branch_on_merge` is false).
- **A pull request whose commits were merged into a feature branch is not marked merged when the feature branch squash-merges.** Merge it into `main` first, then bring `main` into the feature branch. On October 30, 2026, #84 was merged at 20:27:06 UTC, before #85 at 20:49:11 UTC.
- **Set the merge-day fields on the day the pull request merges, not the day it was written.** These are `published` in `lib/stories.ts` (a story's JSON-LD `datePublished`), and `CONTENT_DATES`, `COURSE_PAGES_WRITTEN` and `HALF_TEXT_WRITTEN` in `lib/seo-routes.ts` (sitemap `lastmod`). `REDESIGN_MERGED` there is the floor of every page's date since the redesign (#110, December 24, 2026). `verify-seo` refuses a `lastmod` after today (UTC; `--today YYYY-MM-DD` overrides it), so a date set ahead fails CI until that day.
- **The pull request's CI is the gate.** Vercel builds a preview for every pull request and deploys `main` on merge, before `main`'s own CI finishes. For #85: merged 20:49:11 UTC, production `builtAt` 20:50:31, the Vercel status success at 20:52:20, and `main`'s Website data validation finished at 21:09:03 (October 30, 2026). Check `main`'s run afterwards anyway.
- **After a merge, check what is deployed before writing "live":**

  ```bash
  curl -s https://splithappens.run/version.json        # sha, ref and builtAt: must name the merge commit
  curl -s https://splithappens.run/data/live.json      # release_tag of the marathon data
  npm run autopilot:smoke -- --base https://splithappens.run --quick --expect-sha <merge sha>
  npm run verify:seo:live
  ```

  Behind a proxy, run the smoke test with `NODE_USE_ENV_PROXY=1`. The live site can turn away the browser of a Claude session (it did on December 26, 2026). Then start the workflow "Autopilot watch" by hand, which opens every page from GitHub, and read its run (on GitHub under Actions; a Claude session was refused this on December 27, 2026, HTTP 403 "Resource not accessible by integration"): `gh api -X POST repos/koolkam00/pace-notes/actions/workflows/autopilot-watch.yml/dispatches -f ref=main`. `scripts/write-version.cjs` writes `version.json` at build time from `VERCEL_GIT_COMMIT_SHA`. Then, for a merge that changes a page, data, a contract or a workflow, record it in the [project handoff](PROJECT_HANDOFF.md#current-state)'s Current state in the next pull request, with the time in UTC ([AGENTS.md](../AGENTS.md) rule 19). A documentation-only or record-only merge changes no page: read `version.json` and record nothing more.

## Release intake

Releases come from two repositories:

- `koolkam00/pace-notes` (public): the marathon exports (`private-export-*`, `htw-db-*`), the combined master releases (`master-*`, both distances in one table; first `master-20261103b`, read through `analysis/adapt_master.py`), the half datasets (`half-dataset-*`) and, since November 13, 2026, the combined releases (`pace-notes-marathon-half-*`: one CORE archive for both distances with edition tiers and the person links v5.1; first `pace-notes-marathon-half-20261113-1113`, read through `analysis/adapt_combined.py`; then `…-20261130-0925`, which was read and never adopted because the next one replaced it, and `…-20261223-1812`, adopted on December 25, 2026).
- `koolkam00/pace-notes-db-backup` (private): backups, half snapshots (`half-snapshot-*`), link builds (`runner-links-*`) and person-id builds (`person-ids-*`). Reading it needs an account with access.

1. **Before any data pull request merges, and at every adoption,** list both repositories' releases and read every release newer than each pin: `analysis/release.json`, `analysis/weather-release.json` and `analysis/half-release.json`, including its stamp reference (`stamps.reference`).

   ```bash
   gh api 'repos/koolkam00/pace-notes/releases?per_page=20' --jq '.[] | [.tag_name, .published_at] | @tsv'
   gh api 'repos/koolkam00/pace-notes-db-backup/releases?per_page=20' --jq '.[] | [.tag_name, .published_at] | @tsv'
   gh api repos/koolkam00/pace-notes/releases/tags/<tag> --jq .body
   ```

2. **A correction release supersedes the metadata it names.** `half-dataset-20261029-2157` said "243 verified (stamped) editions — supersedes half-dataset-20261029-1202, which said 314". It was published hours before the half pages merged and withdrew the verified label from 72 editions (869,551 finishes on the 1133 snapshot); the first pin applied it as an overlay, "verified = stamped in both". Later snapshots carry the correction natively: `half-dataset-20261030-1904` has the same 243 stamps and a `never_stamp` table listing each withdrawal, so its pin keeps the 2157 `csv-edition_meta.csv.zst` as `stamps.reference`, and the build fails if a withdrawn stamp returns ([half marathons](HALF_MARATHON.md#verified-stamped-in-the-snapshot-cross-checked)). Check a new snapshot's stamps, `never_stamp` table and statuses against the reference before anything else.
3. **Pin the public release when there is one,** and name each source's identity as its `key` (what the policy, the extract and the reviewed counts are keyed by); keep a private tag in `private_tag` only as provenance, where a private twin's digests match the public assets (the half pin's `provenance` records the comparison; the 19:04 snapshot had no twin, so its `private_tag` is null).
4. **Before joining corrected metadata to an older snapshot, check that the join key is stable between them.** Count the edition ids whose city or year differ. Never assume they match. **A person-ID build has a coverage boundary of its own:** measure it (the largest half record id it covers, its half and marathon rows) and compare it with the producer's `build_info`, which understated it for v4; list the editions with usable rows on both sides of it and those re-timed after the build (the policy's `link_editions`; both supply no linked half); and check both join keys row by row (half rows: id, city, year, race, age, finish except the re-timed editions, sex; marathon rows: city, year, finish within 0.5 s, sex), as `analysis/half_links_extract.py` does with each exception frozen. Compare a private twin's digests before naming it. **A link file inside a combined release needs the same suspicion** (December 25, 2026): join it to the release before by (`source_db`, `record_id`) and count, for results whose recorded name, age and age text did not change, how many lost their `name_norm`, their `age_key` or their link, and which `unlinked_reason` they have now. Unexplained growth of set B or of one reason (`no_name` went from 4,409 to 29,914) is a fault to trace, never a count to accept: the file of December 23 had lost 572,592 age readings and 25,728 names. The answer is a repair written in words and frozen ([`analysis/link_repairs.py`](../analysis/link_repairs.py), [the contract](../analysis/README.md#combined-release-adapted-input-identity-record-status-and-cohort)), and a message to the producer. **A repair may put back a reading; a link it may give back only where nothing in the new file speaks against it.** That day's first repair gave 44,338 results November's runner whatever the new file said, and about 2,900 of those links had no support (some stood under another runner's id, some rested on a year of birth read as an age). The repair ends by itself when a file with another sha256 is adopted; compare that file with the repaired one before it is.
5. **For a new marathon export,** nothing is calculated until its edition policy is reviewed (`REVIEWED_POLICIES` in `analysis/source_quality.py`). Download, inspect and audit it as in [reproduce and audit](#reproduce-and-audit-the-current-input), with `export TAG=<new tag>` first (those commands read the pin's tag only when `TAG` is unset, and the pins change at step 8) and `--previous` set to the previously adopted release's input folder.
6. **Check every new asset URL anonymously and date the result** ([access checks](#access-checks)). Then rewrite the top of [analysis/ACCESS.md](../analysis/ACCESS.md) (step 5 of [verify access and source state](#verify-access-and-source-state)).
7. **The half binds the marathon release.** `lib/half-server.ts` stops the site build ("Half data must use the adopted marathon release.") until the half pin's `marathon_release` names the adopted tag and the half data are rebuilt, and the person-ID build must be redone for the new release, because its marathon record ids are the marathon release's canonical ids (v4 keys them to `private-export-20261021-1050`) ([half refresh](#half-refresh)). Ask the producer for a person-ID build on the new release before adoption; then follow the half refresh (the half pin, `EXPECTED` in `analysis/half_marathon.py`, `REVIEWED_MARATHON` in `scripts/verify-half-source.cjs`, a new receipt). Whether an adoption waits for that link build or the half is withdrawn meanwhile is for the owner; no decision is recorded ([handoff](PROJECT_HANDOFF.md#open-for-the-owner)).
   **A combined release** (since `pace-notes-marathon-half-20261113-1113`, November 2026) carries the half rows, the tiers and the person links with the marathon, so no separate link build is needed: the half pin (schema 4) names the same tag as `key`, the half reads the pipeline's identity file and binds the marathon cohort of the same release, and the order is adapter → identity → cohort → marathon families → half ([refresh record](REFRESH_20261113_1113.md), [half refresh](#half-refresh)).
   **Read the race list for races that stand in it twice.** A release names one race by its place and title, so a new sponsor, spelling or edition number makes a second race of it. Read every new key, and every pair of races whose names look alike and that have no year in common: join it in `analysis/race-registry.json` with its evidence, or write why it stays apart in the release's `races-left-apart.json`; the evidence folder's [`directory.py`](evidence/2026-12-25/release-20261223-1812/directory.py) stops on a pair with neither. On December 25, 2026, 89 races of November's list turned out to hold 244 of its 805 entries. An edition's label is part of every digest downstream, so settle the registry before the adapted input is written for good.
8. **Write `docs/REFRESH_<tag>.md`** (the [1050 record](REFRESH_20261021_1050.md) is the model), set `tag` in `analysis/release.json` and `analysis/weather-release.json` to the audited tag, update the code that names the adopted tag (below), and run the refresh sequences.
9. **Sweep the documents for the previous release.** Use `git grep -n -E "<previous tag>|<its headline counts>" -- '*.md' ':!docs/history' ':!docs/REFRESH_*' ':!docs/evidence'`, then update each hit or label it with its release. PR #78 (1050) updated eleven existing documents and added two refresh records. On October 30, 2026, six it did not touch (STORIES, TOOLS, TOP_TEN_ANALYSES, ANALYSIS_CATALOG, WEBSITE_ARCHITECTURE and SEO) still named the 1652 tag or its eligible count. Sweep for the release before the previous one too, and for the name of its refresh record: on December 25, 2026 the README's link, all of ANALYSIS_CATALOG and a line of FAST_START_ANALYSIS still named `master-20261103b`, which the adoption of November had passed over. Sweep for the branch as well (`git grep -n -E "<branch>|not merged|not deployed"` over the same paths): a sentence such as "on branch X, not merged" becomes false when the branch merges. On November 9, 2026, a review found 31 such lines in fifteen documents after #89, #90 and #91; they were swept on November 11, 2026 ([record](history/state-sweep-2026-11-11.md)). The branch of #101 was swept on November 20, 2026, after the owner asked for its merge ([record](history/state-sweep-2026-11-20-merge.md)).
10. **A published release starts Marathon pacing analysis. Read its steps, not its colour.** The half-dataset releases gave skipped runs, because the job accepts only `private-export-` and `htw-db-` tags. The 0829 and 1050 releases gave failed runs on October 21, 2026: both stopped at "Download verified FULL export" (runs 39601391082 and 39623893354).

**Code that names the adopted tag** (update it in the adoption pull request; each check fails until it is):

- For a combined release (November 14, 2026): the whole pin in `analysis/release.json` (`layout: combined`, the checksum file, the CORE archive and its inner checksums, the link files, `EDITION-TIERS.csv` and the documents by digest; `previous` names the earlier pin, kept as `analysis/release-<tag>.json`); `analysis/half-release.json` (schema 4); the adapter's reviewed constants (`ROW_RULE`, `HALF_ROW_RULE`, the reconciliation's reviewed mismatches) and `analysis/reviewed-row-exceptions.json`; `analysis/race-registry.json` and `analysis/race-notes.json`; `analysis/reviewed-race-dates.json`; the frozen policy file `analysis/edition-policy-<stamp>.json` (an edit to `adapt_combined.py` changes the input manifest's digest, on which the policy is frozen: re-adapt, rebuild the policy, update its pinned digest); then `build_identity.py`, `build_record_status.py` and `build_cohort.py`, whose digests every family binds ([refresh record](REFRESH_20261113_1113.md#how-it-was-adapted)).
- What the second combined release needed beyond that list (December 25, 2026; each stops a build or a check until it is done): the pins and `TIMING_CLASS` in `analysis/linked_universe.py`, `analysis/linked_common.py` and `analysis/build_races.py`; a new wording of a timing basis in `lib/tiers.ts` `TIMING_BASES`, `analysis/lookup-timing.json` and the digest in `scripts/verify-tiers.cjs`; the counts in `analysis/lookup-placeholders.json` and `analysis/lookup-half-records.json`; a duplicate edition's ruling in `analysis/race-notes.json` before the lookup and the races are built; `EXPECTED` in `analysis/half_pairs.py`; a race that gains a page in `COURSE_SLUGS` (`lib/analytics-policy.ts`); the typed example values in `scripts/verify-tools.cjs`, read again from the new files by a reader that first gives the old ones; and the sitemap dates of the pages whose text changed (`lib/seo-routes.ts`).
- For a `master-*` release (November 4, 2026): the whole pin in `analysis/release.json` (`layout: master`, every asset, the overlay release and the baseline by digest; `weather-release.json` names the same tag and its `race_conditions` overlay) and `REVIEWED` in `analysis/adapt_master.py` (the editions allowed to change against the baseline, the overlays reviewed to equal it, the editions out of CORE). `download_release.py` hands such a pin to the adapter, which downloads anonymously, reconciles and writes the input folder ([refresh record](REFRESH_20261103b.md)); the audit and runner context read its `layout`.
- `REVIEWED_POLICIES` (and a `RULES_<stamp>` entry) in `analysis/source_quality.py`; `CANONICAL_ID_RELEASES` in `analysis/build_extended.py`; the accepted `input_export_id` values in `analysis/calculation_provenance.py`, `scripts/verify-research.cjs` and `scripts/verify-personalized.cjs`.
- `lib/kept-holds.json` (the producer-held editions kept after review, by tag).
- The half: `EXPECTED` in `analysis/half_marathon.py`, `REVIEWED_MARATHON` in `scripts/verify-half-source.cjs` and `marathon_release` in `analysis/half-release.json` (step 7). A new half pin names its own identities: the `key` fields of `analysis/half-release.json`, the reviewed entry and its `*_<stamp>` lists in `analysis/half_quality.py` and `analysis/half_policy_lists.py`, `EXPECTED` in `analysis/half_links_extract.py` and `analysis/half_pairs.py` (keyed by the person-ID build), the frozen constants of `scripts/verify-half-source.cjs` and `scripts/half/policy.cjs`, and `RELEASE_LABEL` in `scripts/lib/words.cjs` and `analysis/half_common.py` (which ban the new tags and stamps in visible copy).
- The release dates kept out of visible copy: `RELEASE_LABEL` in `scripts/lib/words.cjs` and `analysis/half_common.py`, `BANNED` in `scripts/verify-courses.cjs`, and the label regexes in `scripts/verify-insights.cjs`, `scripts/verify-fast-start-client.cjs` and `scripts/verify-all-finisher-context-client.cjs` (`master-\d{8}` and `20261103` added for `master-20261103b`). For the combined release `pace-notes-marathon-half`, `pace-notes-CORE-`, `20261112` and `20261113` were added, and `verify-races`, `verify-linked`, `verify-lookup` and `verify-tiers` read the same list. `20261130` and `20261223` joined every one of these lists on December 25, 2026 (the release in between too: a label is banned whether or not it was adopted).
- The tag forms the weather checks accept: `scripts/verify-weather.cjs`, `.github/workflows/weather-analysis.yml` and the release condition of `.github/workflows/pacing-analysis.yml`.
- Owner-only: the release labels in `BANNED` in `scripts/autopilot-guard.cjs`, which follow `RELEASE_LABEL` in `scripts/lib/words.cjs`, with a self-test case each. They hold every release up to `pace-notes-marathon-half-20261223-1812` (#113, December 26, 2026). Without the owner's request, propose the change in the handoff's [Open for the owner](PROJECT_HANDOFF.md#open-for-the-owner). The constitution names no release any more (#114): it points at the pins and at that list.

## Access checks

- **api.github.com proves nothing about anonymous access here.** Requests to it from these sessions carry credentials injected by the proxy. On October 30, 2026 the private `koolkam00/pace-notes-db-backup` answered 200 there with no token in the command.
- **The anonymous test is a ranged GET of the github.com download URL, with no token:**

  ```bash
  env -u GH_TOKEN -u GITHUB_TOKEN curl -sS -L -r 0-0 -o /dev/null -w '%{http_code}\n' \
    https://github.com/<owner>/<repo>/releases/download/<tag>/<asset>
  ```

  206 (or 200) means anyone can download it; a private repository's asset answers 404. Measured on October 30, 2026 at 21:25 UTC: `pace-notes` `half-dataset-20261029-2157/csv-edition_meta.csv.zst` answered 206, and `pace-notes-db-backup` `half-snapshot-20261029-2157/half-20261029-2157.sqlite.zst.part00` answered 404.
- **A HEAD request is not a valid test.** `curl -I` answered 401 at the asset host through this proxy, even for that public asset.
- **DOIs.** A 302 from `https://doi.org/<doi>` shows that the DOI resolves. figshare's pages answer scripted clients with a 202 challenge, so they prove neither access nor absence (both measured October 30, 2026).
- **Stronger evidence** is a CI job with no token in its environment, or a signed-out browser. On October 30, 2026, the Half marathon `source` job downloaded every pinned half asset from github.com release URLs with no token (run 41126215052, on the #85 merge).
- **Record the date, time (UTC), method, URL and result.** The current result goes in the [project handoff](PROJECT_HANDOFF.md#current-state)'s Current state, and each release's result in [analysis/ACCESS.md](../analysis/ACCESS.md).

## CI workflow map

| Workflow (file) | Runs on | What it does |
| --- | --- | --- |
| Website data validation (`site-validation.yml`) | Every pull request; pushes to `main` | Three `data` jobs, `build` and four `browser` jobs at the same time, then `verify` and `privacy-e2e`, which pass when those did ([checks](#checks-by-change-type)). The autopilot merge gate requires both by name. The `browser` jobs run on `ubuntu-24.04` ([runner pin](#runner-pin-ubuntu-2404)). |
| Autopilot guard (`autopilot-guard.yml`) | Every pull request | The guard, run from the pull request's own copy, so it gives feedback but is not a control. Branches not starting `autopilot/` pass at once. |
| Autopilot merge (`autopilot-merge.yml`) | When Website data validation or Autopilot guard completes on `main` or an `autopilot/` branch; a timer set to every hour, which GitHub runs every 7 hours or so ([AUTOPILOT.md](AUTOPILOT.md#what-runs-when)); manually | The gates, the page tests, the merge, the live check and the undo ([AUTOPILOT.md](AUTOPILOT.md#from-a-pull-request-to-the-live-site)) |
| Autopilot watch (`autopilot-watch.yml`) | Once a day; manually | Opens the live site's pages in a browser and looks at what is live, `main`'s workflows, open incidents and pull requests, unanswered review comments and the last run's report; what it finds is one issue ([AUTOPILOT.md](AUTOPILOT.md#the-daily-watch)) |
| Marathon pacing analysis (`pacing-analysis.yml`) | Pull requests touching `analysis/**` or the workflow; published releases (tags starting `private-export-`, `htw-db-`, `master-` or `pace-notes-marathon-half-` pass its condition); manually with a tag | Every Python test (with Node and `npm ci`: the races and lookup tests run their Node verifiers), the anonymous download and adaptation of the pinned release (`download_release.py --bundle FULL`), for a combined release the identity file (`build_identity.py`, whose digest must be the one the marathon cohort manifest names), inspection, the release audit, the packs, the extended analyses (reading that identity file, with `PACE_NOTES_EXTENDED_MEMORY=10GB` and the 4 GB spill cap: at the default 6 GB the combined release ran out of memory, run 44621455222) and the findings, as artifacts. A tag with no reviewed policy is inspected only, then the run fails. 60 minutes. |
| Inspect complete marathon export (`inspect-full-export.yml`) | Pull requests touching the downloader, its test, `inspect_export.py` or `audit_expanded.py`; manually | Downloads FULL, inspects every table and audits linked histories; artifact `pacing-full-export-inspection` |
| Runner context and peers (`runner-context.yml`) | Pull requests touching the context builders, the pin, the runner manifest or `lib/runner-context.ts`; manually | Every Python test, then a FULL download, `build_runner_context.py` and `verify-runner-context.cjs`; artifact `runner-context` |
| All-finisher context analyses (`all-finisher-context.yml`) | Pull requests touching its builder, the cohort (`analysis/marathon-cohort/**`, `cohort.py`, `scripts/lib/cohort.cjs`) or context data or the pin; manually | Its tests, a rebuild, and the verifier |
| Fast-start analysis (`fast-start.yml`) | Pull requests touching the fast-start builders, the cohort or the pin; manually | Both builds and both verifiers |
| Weather evidence screen (`weather-analysis.yml`) | Pull requests touching the weather and pacing builders, the cohort, the policy or the weather pin; manually | Every Python test (with Node and `npm ci`, as above), then the anonymous download and adaptation of the pinned release and all three candidates on the marathon cohort; artifact `weather-evidence` |
| Story analyses (`insights.yml`) | Pull requests touching the story and terrain builders, `analysis/course_terrain/**`, the story, runner or context data, or the pin; manually | Tests, `verify-insights`, a CORE download, a rebuild of every family, a recount, and a byte comparison with the committed files |
| Top 100 charts (`charts.yml`) | Pull requests touching the chart builders, chart code, cards, the runner or weather data, or the pins; manually | Tests, `verify-charts`, the card check, a rebuild, a recount and a byte comparison |
| Half marathon (`half.yml`) | Pull requests and pushes to `main` touching the half files, a module the builders import, the adapter, the identity builder, the release pin or the cohort manifest; manually | `check`: `test_half.py`, `verify-half` and the half card check. `source`: when its scope step matches, a no-token check; the anonymous download and adaptation of the pinned combined release and a rebuild of the identity file, whose digest must equal the one the cohort manifest names; `download_half.py` (the half's CORE members and the two person-link files, each by its pinned sha256); the extract (`half_extract.py`; its content digest must equal the pin); a check that no non-empty `-wal` sits beside the extract; a rebuild into the runner's temp folder, a byte comparison with `public/data/half/` and the recount with `--no-write`. Runs for one ref cancel each other (`concurrency: half-<ref>`). |

**On the combined release (November 19, 2026).** Every data workflow that needs record-level input downloads the release `analysis/release.json` pins anonymously and adapts it (`download_release.py` calls `analysis/adapt_combined.py`; about 2.5 minutes and 5.3 GB at its peak, which a hosted runner holds); the release has no FULL archive, and `--bundle FULL` names the adapted folder with `features.parquet`. Workflows that read only the committed marathon cohort (`analysis/marathon-cohort/`: fast start, all-finisher views, charts, stories) download nothing but the stories' course profiles. **Public runner explorer** (`public-explorer.yml`) is retired, deleted on November 19, 2026 with its family (plan decision D26): the supporting study, the marathon cohort and the runner lookup have their own builders and verifiers (`build_study.py` and `verify-study`, `build_cohort.py` and `verify-cohort`, `build_runner_lookup.py` and `verify-lookup`), which `npm run verify:data` runs in **Website data validation** and whose Python tests run in every workflow that runs the whole suite. `verify-public-explorer.cjs` no longer exists. Its importer `analysis/import_public_explorer.py`, which called that verifier, is deleted with it (November 19, 2026); nothing imported it and no manifest binds it. `analysis/build_public_explorer.py` stays, not run: `public/data/linked/manifest.json` binds its digest (`build_linked.py` `SHARED_SCRIPTS`, `verify-linked` `SHARED`), and `linked_universe.py`, `lookup_v1_legacy.py` and the release evidence's `cohort.py` import its shared functions (the sustained-slowdown test, `normalize_name`, `encode`); `test_public_explorer.py` keeps those tested. `build_runner_lookup.py`'s version 1 `build_lookup` (through `lookup_v1_legacy.py`) stays for the same reason (its digest is in the lookup manifest). Remove them when a rebuild of the linked records and the lookup drops those bindings.

### The download of the code

GitHub's own download step (`actions/checkout`) takes about 25 seconds for the whole repository, and sometimes it does not end. From December 22 to 26, 2026, 3 of 138 downloads of Website data validation were still going after 2, 9 and 25 minutes, when they were cancelled, and one of Marathon pacing analysis took 44 minutes and then went on as if nothing had happened. Website data validation downloads the code eight times a run, so that is about one run in six. Git's own limits for a slow connection (`GIT_HTTP_LOW_SPEED_LIMIT` and `GIT_HTTP_LOW_SPEED_TIME`) did not end them.

So a job downloads the code in two steps: the first has two minutes and may fail, the second tries again with five. The second starts from an emptied folder; what is left of the first goes on beside it, and GitHub ends it with the job. The first real case: on December 26, 2026 at 23:13 UTC one job's first download ([run 52023302440](https://github.com/koolkam00/pace-notes/actions/runs/52023302440), `data (charts)`) was given up after two minutes, and its second took 23 seconds. A workflow writes the two steps once and names them in its other jobs (`&code`, `*code`: [YAML anchors](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations)). This holds for the autopilot's own workflows and for every workflow that a change of the autopilot can start, because a merge waits for all of them; `npm run verify:autopilot` fails when one of their jobs lacks it. The other six data workflows still have the one step: when a job stands still there, cancel its run and start it again.

### Runner pin (ubuntu-24.04)

Since November 19, 2026 (commit `37f7d9b67`) the browser jobs run on `ubuntu-24.04` instead of `ubuntu-latest`: `browser` in `site-validation.yml`, `preview`, `production` and `live` in `autopilot-merge.yml`, and `open` in `autopilot-watch.yml` (their names since December 26, 2026). `ubuntu-latest` now resolves to Ubuntu 26.04, where `npx playwright install --with-deps chromium` with Playwright 1.56.1 fails ("Playwright does not support chromium on ubuntu26.04-x64"). Since December 26, 2026 the browser comes without `--with-deps` (`.github/actions/packages`), because the 24.04 image already has the libraries it needs. Lift the pin (back to `ubuntu-latest`) in the pull request that upgrades Playwright to a version whose release notes list Ubuntu 26.04, after its `privacy-e2e` run passes there; GitHub retires an image about two years after its release, so check the pin again before `ubuntu-24.04` is announced for removal.

None of the data workflows imports data, changes a pin, merges or deploys. Their artifacts expire after 7 or 30 days. The data workflows use Python 3.12. Most use Node 22; Website data validation, the autopilot workflows and Runner context and peers use Node 20.

- **A skipped or no-op job is not a pass.** When a change touches none of the pin, the policy, the builders, the downloader or the recount, the Half marathon `source` job prints "skipped: this change touches no half pin, policy, builder, downloader or recount file" and succeeds. A release run for a half tag is skipped. Before relying on a run, read its steps: `gh api repos/koolkam00/pace-notes/actions/runs/<id>/jobs --jq '.jobs[] | {name, conclusion, steps: [.steps[] | .name + ": " + .conclusion]}'`. For example, the #85 merge push ran `source` in full (run 41126215052, 20:49:16 to 20:55:33 UTC, October 30, 2026).
- **The autopilot merge gate also needs every other check run on the head commit to finish with success, neutral or skipped.** So a data workflow started by an autopilot pull request's paths counts too ([AUTOPILOT.md](AUTOPILOT.md#merge-gates)).
- **The Actions list shows more than `main` has.** It also lists "Berlin 2026 intake" and "Berlin 2026 source probe", whose files are on branch `codex/berlin-2026-intake` (draft PR #49), not on `main`.

## Agent environment notes

What these sessions found about the environment. Re-check anything that matters, because the environment changes.

- **Rules load from the checked-out commit.** Run `git fetch origin` and work in a fresh worktree of `origin/main`. A long-lived clone can be many commits behind and carry an old `AGENTS.md`.
- **GitHub CLI.** `gh pr …` and `gh issue …` use GraphQL, which these sessions refuse: "HTTP 403: GitHub GraphQL is not available from Claude Code sessions; use the REST API" (October 30, 2026). The message also names the REST routes for review threads, auto-merge and ready-for-review. Use `gh api repos/koolkam00/pace-notes/…` (REST), `curl https://api.github.com/…`, or the GitHub MCP tools. GitHub's `search/*` endpoints answer 403 ("sessions are bound to their configured repositories"), so list through repository endpoints such as `repos/koolkam00/pace-notes/pulls?state=all` instead. In some sessions `GH_TOKEN` is invalid while git and the proxy still work; the October 29 autopilot run hit this.
- **The proxy.** Outbound HTTPS goes through an agent proxy. It adds credentials to api.github.com, and the release asset host answers HEAD with 401 ([access checks](#access-checks)). The smoke test needs `NODE_USE_ENV_PROXY=1` behind it.
- **One heavy command at a time.** This machine has 4 CPUs and 15 GB of memory, which fits one production build, `verify:data`, browser scenario run, capture run or source recount at a time. When several agents share a container, they share one lock for these.
- **Restarts.** A container restart stops background commands. On resume, read `git log`, `git status`, `git worktree list` and `git ls-remote origin <branch>` before repeating a step.
- **Downloads and scratch.** Keep downloaded data in a folder of its own, run Python that reads it with `python3 -I`, and delete large temporary files. Keep scratch files outside the checkout, where a hook may try to commit them.

## Report statuses separately

| Status | Required evidence |
| --- | --- |
| Backup saved | Immutable snapshot, timestamp, integrity and checksum |
| Export ready | Synchronized complete CORE/FULL, manifest and schema/ID audit |
| Access verified | Anonymous download of actual full-record bytes, with dated URLs/checksums |
| Analysis passed | Successful calculation and artifacts for exact tag/commit, with exclusions and methods |
| Repository updated | Validated import committed and reviewed |
| Merged | The pull request's squash commit on `main`, with its sha and merge time |
| Site updated | `https://splithappens.run/version.json` names that commit or a later one, `/data/live.json` names the expected source tag, and the [checks after a merge](#pull-requests-merging-and-deploying) pass, each with its UTC time |

Inspection artifacts retain seven days and main aggregate artifacts thirty days under the existing workflow contract. Preserve durable source files and essential audit reports with Releases; expiring CI artifacts are not a long-term specification.

## Verify access and source state

Use [analysis/README.md](../analysis/README.md) for the complete calculation and import contracts. The adopted source is the tag in `analysis/release.json` (repository `koolkam00/pace-notes`). It is **`pace-notes-marathon-half-20261223-1812`**, on `main` since #112 (`ef1274350`, merged December 25, 2026, at the owner's request); before it, `main` held **`pace-notes-marathon-half-20261113-1113`** (#101, merged November 20, 2026) and **`master-20261103b`** (#89, `b35789b8`, November 5, 2026). What production serves is recorded in the [project handoff](PROJECT_HANDOFF.md#current-state). The [record of this release](REFRESH_20261223_1812.md) holds its source, calculation and import evidence; the [combined refresh](REFRESH_20261113_1113.md), the [master refresh](REFRESH_20261103b.md), the [1050 refresh](REFRESH_20261021_1050.md) and the [1652 refresh](REFRESH_20261016_1652.md) keep their own; `private-export-20261021-0829` was reviewed and **not adopted** ([review](REFRESH_20261021_0829.md)).

1. Read AGENTS.md and PROJECT_HANDOFF.md; record the branch, commit, both analysis pins, relevant Releases/Actions and public `live.json.as_of` separately.
2. Fetch public repository metadata and full-record assets without a token, cookies or an account. Confirm actual bytes and checksums, not only a visible release page. The legacy word `private` in a tag is not an access control. Use the [access checks](#access-checks): a ranged GET of each github.com download URL, never api.github.com or a HEAD request.
3. Download immutable CORE and FULL from one exact tag; verify archive/member checksums, schema, units, record/feature alignment, raw counts, overlay dates and source completeness. A successful exporter is not analytical validation.
4. Keep operational credentials out of datasets and logs. Full research records are public and may be stored in or outside the checkout. Prefer durable Release assets for large files.
5. At each adoption, rewrite the top of [analysis/ACCESS.md](../analysis/ACCESS.md) for the adopted release: asset links and sizes, how to join split parts, the checksum steps and a dated anonymous-access check (since October 22, 2026 `/methodology#downloads` links to it as "how to open them"). Keep the previous release's section below as dated history.

## Reproduce and audit the current input

Run from the repository root with the Python the workflows pin (`3.12` or `3.13.16`; the six workflows that adapt a `master-*` release pin `3.13.16`) and fresh output directories. The commands here and in the next two sections use `TAG`, which defaults to the pin's tag. For a candidate release, `export TAG=<new tag>` first ([release intake](#release-intake) step 5): the pins change only when the release is adopted (step 8). `PREV` is the input folder of the previously adopted release, downloaded the same way (1050 was audited against `htw-db-2026-10-16-1652`). `LIVE_AS_OF` is the current compatibility-metadata timestamp, read from the live site as the pacing workflow does; it is context, not the source release.

```bash
python -m pip install -r analysis/requirements.txt
TAG=${TAG:-$(python -c 'import json; print(json.load(open("analysis/release.json"))["tag"])')}
IN=/path/to/$TAG-input; CORE=/path/to/$TAG-core; WORK=/path/to/$TAG-work; PREV=/path/to/<previous tag>-input
LIVE_AS_OF=$(curl -fsS https://splithappens.run/data/live.json | python -c 'import json, sys; print(json.load(sys.stdin)["as_of"])')
python analysis/download_release.py --bundle FULL --tag "$TAG" --output "$IN"
python analysis/download_release.py --bundle CORE --tag "$TAG" --output "$CORE"
python analysis/inspect_export.py --input "$IN" --output "$WORK/inspection"
python analysis/audit_expanded.py --input "$IN" --output "$WORK/inspection"
python analysis/audit_release.py --input "$IN" --core "$CORE" --previous "$PREV" --output "$WORK/inspection/release-contract.json"
python -m unittest discover -s analysis -p 'test_*.py'
```

`download_release.py` needs no token. If `GH_TOKEN` or `GITHUB_TOKEN` is set, it is sent only to `api.github.com`, including across that host's own redirects: both pins now name the renamed repository `koolkam00/pace-notes` (the old name `koolkam00/htw-live-study` still redirects, but its API answered 403 from this container on October 16, 2026), and an anonymous redirected request can hit GitHub's shared runner rate limit. Asset downloads, and redirects to any other host, never carry the token.

`--previous` takes an earlier release's input folder and reports the raw-record delta in total, by edition and by column (1652 against 0934: 569,263 added, 116,287 deleted, 242,649 changed; 1050 against 1652: 412,943 added, 794 deleted, none changed). A `private-export-*` CORE has eight allowed members and FULL adds `features.parquet`; an `htw-db-*` CORE also carries `EDITIONS.json`, `CHANGE-REPORT.md`, `SHA256SUMS.txt` and `ID-CONTRACT.md` (12 members) and FULL adds `features.parquet` and `FEATURE-FIELD-NOTES.md` (14). A `pace-notes-*` archive (first in `private-export-20261021-0829`; the layout follows the asset name, not the tag) has the eight base files plus `EDITIONS.json`, `EDITION-CHECKSUMS.csv`, `CHANGE-REPORT.md`, `SHA256SUMS.txt`, `ID-CONTRACT.md`, `FEATURE-FIELD-NOTES.md`, `edition_meta.parquet` and `record_flags.parquet` in CORE (16) and adds `features.parquet` in FULL (17); from `private-export-20261021-1050` both also carry `MATCHING.md` (17 and 18). A release may split an archive into numbered parts (`….tar.gz.part-00`, `-01`, …, first in 1050's FULL): the downloader joins them in order, checks each part's size and digest, and then requires the joined archive's digest in the release checksum file, so a split archive without one is refused. When the release publishes a `RELEASE-SHA256SUMS*.txt` asset, the downloader verifies it too and requires the archive's digest to be listed in it. For htw-db and pace-notes releases the audit also checks every `SHA256SUMS.txt` line, compares the shared documents between CORE and FULL and reconciles `EDITIONS.json` and `races_summary.json` edition by edition. Other producer audit notes belong in separate assets. The downloader validates size/SHA-256, rejects unsafe, duplicate or unexpected members and writes provenance. Do not bypass these checks because a prior release had a different archive layout.

Review the release-specific exclusions in `analysis/source_quality.py` before calculation. The policy follows explicit producer/audit evidence for invalid, incomplete, held or selected fields. Apply it after timing eligibility, include its edition counts and hashes in each output, and exclude those editions from earlier benchmarks as well as outcomes. Do not widen exclusions based on small sample size alone or remove usable records merely because age/gender is missing.

**The whole order as one list** is [`pipeline.sh`](evidence/2026-12-25/release-20261223-1812/pipeline.sh), every step of the adoption of December 25, 2026 as it was run. What that day taught, on 4 processors and 16 GB:

- **Prove the machine first.** Adapt, screen and build the cohort of the release the site already uses, and compare with what `main` holds, byte for byte; only then start on the new one.
- **One folder per builder.** DuckDB spills to `.tmp` in the current folder (to `$TMPDIR` for the half), so two builders started from one folder overwrite each other's temporary files. That is a crash, never a wrong number. Give each an empty working folder of its own, and the half its own `TMPDIR`.
- **`python3 -I`, or `-s` from an empty folder.** `-I` leaves the script's own folder out of the path, so it works only for scripts that set the path themselves: the adapter, the race registry, the linked records, the race directory, the lookup and the half. The others (the packs, the study, the cohort, the identity file, the weather, the runner context, the two audits and their importers) import their neighbours directly and need `-s`.
- **Memory at the peak:** packs and guide 8 to 10 GB, the stories' three processes together 11 GB, runner context 5 GB, one part of the charts 5.8 GB, the linked records 4.1 GB, the inspection 4 GB, the half 4 GB, the lookup build and its audit 3.4 and 3.6 GB, a site build 2.5 GB. Three parts of the charts beside the lookup build ran out of memory; built one at a time they pass.
- **What can run side by side:** the packs with the weather, the two fast-start files with the runner context, the stories' eleven families in three processes (`--only`), the card sets. Count everything against the same memory, a check started by hand included: one that ran beside the stories had the system stop one of their three processes, and every step that waits for it ran again.

## Calculate all owned outputs

```bash
python analysis/build_pacing.py --input "$IN" --output "$WORK/aggregates" --live-as-of "$LIVE_AS_OF"
python analysis/build_extended.py --input "$IN" --output "$WORK/aggregates" --personalized-output "$WORK/personalized" --live-as-of "$LIVE_AS_OF"
python analysis/write_findings.py --output "$WORK/aggregates"
python analysis/build_weather.py --input "$IN" --output "$WORK/weather/evidence.json"
```

The first two commands produce all 33 registered broad packs. `build_extended.py` caps DuckDB at 6 GB and spills the rest to `<input>/extended-temp`; under 1050 the history tables spilled past 4.9 GB of free disk at that cap, so the 1050 run set `PACE_NOTES_EXTENDED_MEMORY=10GB` on a 15 GB machine (results do not depend on the cap). Keep the downloaded `full.tar.gz` beside the extracted files: `build_runner_context.py` re-hashes it and every member it reads (an adapted `master-*` input has no archive; keep its `master-assets/master_results_FULL.parquet`, which is re-hashed instead, with each member checked against the adapted `MANIFEST.json`). `build_extended.py` also invokes the twelve-path personalized engine, retaining whole-minute targets 90–720. The weather screen is separate: rerun all three fixed candidates with the existing thresholds, retain every decision in its JSON, and let readiness determine which pages exist. A refresh must not freeze old conclusions or loosen the gate to publish a preferred result.

The main workflow produces `pacing-aggregate-packs`, `pacing-personalized-aggregates` and `pacing-export-inspection` for an exact source tag and code commit. The separate weather workflow produces `weather-evidence`. None of these workflows imports data or deploys the site. Inspect source tag, code revision, successful checks and artifacts; do not infer success from release publication. The historical September 10 failed run is not the status of any later calculation.

Until October 15, 2026, the main pacing workflow (`pacing-analysis.yml`) and the full-export inspection (`inspect-full-export.yml`) ran only when the repository was named `koolkam00/htw-live-study`. After the rename to `koolkam00/pace-notes` both were silently skipped on every pull request, and would have been on a new `private-export-*` release. The last successful pacing run was [35252504876](https://github.com/koolkam00/pace-notes/actions/runs/35252504876) on September 17 and the last successful inspection [34560014278](https://github.com/koolkam00/pace-notes/actions/runs/34560014278) on September 11. Both now check `koolkam00/pace-notes`, the same condition the Autopilot merge workflow uses. A skipped job is not a passing calculation: confirm the job actually ran before relying on its artifacts. Since October 16, 2026 a published `htw-db-*` release triggers it as well as a `private-export-*` one (the weather workflow accepts both tag forms too). Because a new release now triggers the pacing workflow again, a tag without a reviewed edition policy in `analysis/source_quality.py` (`REVIEWED_POLICIES`) is downloaded and inspected only: the workflow uploads `pacing-export-inspection`, calculates nothing, and fails with a message saying the policy and audit must be added first. Otherwise an unreviewed export would be calculated with no exclusions.

Runner context depends on the exact marathon cohort manifest (since November 14, 2026); follow the [dedicated sequence below](#runner-context-refresh) after rebuilding the cohort.

## Validate, import and publish

ZIP each output's contents with the registered pack folder at archive root. The broad archive must have all 33 registry entries; the personalized archive must have only `ext_personalized_guide`. Validate both before replacing their owned public folders. `--expected-export` takes the packs' `input_export_id`, which `build_pacing.py` makes from the tag by changing `private-export-` to `private-` (`private-20261021-1050` for 1050; an `htw-db-*` tag stays as it is):

```bash
EXPORT_ID=${TAG/private-export-/private-}
python analysis/import_packs.py --archive /path/to/pacing-aggregate-packs.zip --expected-export "$EXPORT_ID" --check-only
python analysis/import_personalized.py --archive /path/to/pacing-personalized-aggregates.zip --expected-export "$EXPORT_ID" --check-only
python analysis/import_packs.py --archive /path/to/pacing-aggregate-packs.zip --expected-export "$EXPORT_ID"
python analysis/import_personalized.py --archive /path/to/pacing-personalized-aggregates.zip --expected-export "$EXPORT_ID"
npm ci
python analysis/build_study.py --input "$IN" --identity "$IDENTITY" --output "$WORK/study-out"
python analysis/import_study.py --input "$WORK/study-out"
python analysis/build_runner_context.py --input "$IN" --output "$WORK/runner-context"
python analysis/import_runner_context.py --input "$WORK/runner-context"
npm run verify:data
npm run build
```

Review and copy the weather JSON to `public/data/weather/evidence.json` with its exact `analysis/weather-release.json` pin. Both pins hold only `repository` and `tag`; at adoption, set `tag` in both to the audited tag ([release intake](#release-intake) step 8). The weather file is outside the two ZIP importer contracts. Verify source/script/policy hashes, raw-to-eligible and weather-cohort reconciliation, all candidate gates, dynamic routes, exact source labels and display units. For the current audited release, `calculation_provenance.py` requires the exact reviewed builder and supporting-script hashes before either import; a valid-looking 64-character hash is insufficient. Website data validation repeats these checks on PRs and main. Review the full diff before committing or merging. Verify the deployed source tags and exact commit separately after publication.

Every active analysis must now use the same adopted release. The study importer (`import_study.py`, since November 19, 2026; decision D26) replaces only `public/data/study` and writes `public/data/live.json`, the only writer of that file: release tag, the two timestamps, corpus counts, the study file and the cohort manifest's digest. It runs `verify-study` on its input first, which recounts the headline count, the detected sustained-slowdown finishes, the onset sections and every course rate from the cohort. `build_study.py` takes `--identity`, the identity file of the combined release, and must reproduce the cohort's counts. The runner lookup and its importer are the lookup family's.

Forecast and validated course-adjustment outputs remain explicitly unavailable where the current inputs cannot support them. Historical outputs remain recoverable in Git history and are never relabeled as fresh. Weather publication follows the existing evidence rule. A previously published candidate can become withheld and vice versa; all three results remain in the downloadable audit. See [weather methods and decisions](WEATHER_ANALYSES.md).

## Runner context refresh

The context builder uses `analysis/release.json` and requires the verified adapted FULL directory (`MANIFEST.json`, `provenance.json` and its Parquet members) and the marathon cohort (`analysis/marathon-cohort`), whose manifest it checks against the pin and the checkout's scripts; the input must reproduce the cohort. Adopting a future tag requires reviewing the source/edition policy, rebuilding the cohort and updating the release-gated contracts together (November 14, 2026; it checked the source against the runner lookup before).

Install Python requirements and Node dependencies first. Refresh and import the runner lookup before this sequence when its source or calculation changes. Use a fresh output directory:

```bash
python analysis/build_runner_context.py --input "$IN" --output "$WORK/runner-context" --cohort analysis/marathon-cohort
python analysis/import_runner_context.py --input "$WORK/runner-context" --check-only
python analysis/import_runner_context.py --input "$WORK/runner-context"
npm run verify:data
npm run build
```

A change to `build_weather.py` or `runner_environment.py` (the start-hour check) requires rebuilding, in order: the weather screen; runner context (build, `--check-only`, import); the all-finisher context; then the stories and tool data with course geometry, the terrain splits (`build_course_terrain.py`, which binds the runner-context manifest) and their manifest, each with its verifier. The packs, the supporting study, the runner lookup and fast start read neither ([October 22, 2026 example](evidence/2026-10-22/chicago-2025-weather/pipeline.sh)).

`--cohort` defaults to the repository's `analysis/marathon-cohort`. The importer invokes the full Node verifier before any replacement. It stages only `manifest.json` and the listed edition files, then replaces only `public/data/runner-context`, restoring the prior directory if the swap fails. Its optional `--output` is the **parent** public-data directory, not the runner-context folder; validation still binds to this repository's cohort manifest. No other data folder or release pin is modified.

For a standalone calculation audit, run `node scripts/verify-runner-context.cjs --data-root "$WORK/runner-context"`. It verifies every context file, all group/CDF counts against the cohort's counted records, and 16 independently recomputed pacing-quartile samples. `npm run verify:data` also includes the context client and UI checks. A cohort rebuild changes its manifest hash and invalidates older context; rebuild rather than relabeling the context manifest.

The [Runner context and peers workflow](../.github/workflows/runner-context.yml) runs on relevant pull-request paths or manual dispatch. It downloads the pinned FULL, calculates against the checked-in runner manifest, runs the independent verifier and uploads **`runner-context`** for 30 days. It does not import, change the pin, merge or deploy. Download/extract the artifact into an input directory for the importer, inspect the exact source/code revision, and preserve durable verification evidence before CI artifacts expire. Check pending/local/publication status in [RUNNER_CONTEXT_AND_PEERS.md](RUNNER_CONTEXT_AND_PEERS.md).

## All-finisher context refresh

After rebuilding the marathon cohort and the runner context bound to it, build the additive context file against those exact manifests (it read the runner lookup until November 19, 2026):

```bash
python -m unittest discover -s analysis -p 'test_all_finisher_context.py'
python analysis/build_all_finisher_context.py --output /path/to/all-finisher-context/evidence.json
node scripts/verify-all-finisher-context.cjs --input /path/to/all-finisher-context/evidence.json
cp /path/to/all-finisher-context/evidence.json public/data/all-finisher-context/evidence.json
npm run verify:data
npm run build
```

The dedicated `all-finisher-context.yml` workflow recalculates and independently verifies without importing or deploying. Existing source and aggregate files remain unchanged when adding these views; source refreshes require rebuilding dependent context instead of relabeling hashes. Record local, CI and production evidence separately in [ALL_FINISHER_ANALYSES.md](ALL_FINISHER_ANALYSES.md).

## Fast-start analysis refresh

After any cohort rebuild, recalculate **both** independent fast-start outputs from the cohort (`--cohort`, default `analysis/marathon-cohort`; the published runner shards until November 19, 2026). This reuses the reviewed input pin and does not download or modify the ingestion database. The default all-finisher mode must include every counted record once; history must additionally reconcile the strictly-earlier-two-year benchmark count with the cohort manifest, and its high-links-only reading (decision D38) with `linkage.high_links`. Both verify every cohort file, the eligible count, the calculation hashes and the exact cohort-manifest hash.

```bash
python -m unittest discover -s analysis -p 'test_fast_start.py'
python analysis/build_fast_start.py --output /path/to/fast-start/evidence.json
node scripts/verify-fast-start.cjs --input /path/to/fast-start/evidence.json
python -m unittest discover -s analysis -p 'test_fast_start_all.py'
python analysis/build_fast_start_all.py --output /path/to/fast-start/all-finishers.json
node scripts/verify-fast-start-all.cjs --input /path/to/fast-start/all-finishers.json
cp /path/to/fast-start/evidence.json public/data/fast-start/evidence.json
cp /path/to/fast-start/all-finishers.json public/data/fast-start/all-finishers.json
npm run verify:data
npm run build
```

The history verifier checks every cell's count, edition coverage and onset, then independently recomputes every numeric metric for the complete unfiltered cohort and five filtered cohorts. The separate all-finisher verifier covers its full eligible population, exact opening boundaries, published and sparse-cell counts, onset denominators and new time outcomes. Preserve evidence of each verifier's actual checks; passing one mode does not validate the other. Each view uses its selected opening group except its clearly labeled cross-group time-distribution chart. Source pins, lookup hashes and calculation hashes cannot be relabeled to avoid rebuilding. The dedicated [workflow](../.github/workflows/fast-start.yml) recalculates and verifies evidence artifacts; it does not import or deploy. Record CI and anonymous production-payload checks separately. See [definitions and evidence](FAST_START_ANALYSIS.md).

## Data story refresh

Rebuild the stories after the runner or runner-context manifests change. The terrain splits bind the runner-context manifest (its bytes and `input_as_of`) and the release tag, so they are rebuilt in the same pass, before the manifest step:

```bash
python -m unittest discover -s analysis -p 'test_insights.py'
python analysis/build_insights.py
python analysis/build_course_geometry.py --profiles <CORE export>/course_profiles.parquet
python analysis/build_course_terrain.py --profiles <CORE export>/course_profiles.parquet \
    --corrections analysis/course_terrain/corrections.json \
    --output public/data/insights/tools/course-terrain.json
python analysis/build_insights.py --only manifest
node scripts/verify-insights.cjs
```

The **Story analyses** workflow repeats the build into a temporary directory and requires byte-identical family files. See [data stories](STORIES.md).

When the release changes, build into a fresh empty folder (`--output <dir>`), run the geometry, terrain-splits (`--output <dir>/tools/course-terrain.json`) and `--only manifest` steps against it, verify it with `node scripts/verify-insights.cjs --input <dir>`, and only then replace `public/data/insights` with it: the verifier's inventory check fails on leftover replay or tool shards from the previous release (1652: Boston's and Chicago's replay editions moved to 2014 and 2026, and Melbourne left the course data). `--only` keeps only files listed in the output folder's existing manifest, so it cannot finish a partly built fresh folder; rebuild it whole (about 15 minutes for 1652). Producer follow-ups found by the 1652 refresh are listed in its [record](REFRESH_20261016_1652.md#open-for-the-owner-and-the-producer).

## Terrain splits refresh

The planner's and the pace band's terrain splits (`tools/course-terrain.json`, owner decision of October 23, 2026) are built from the adopted release's `course_profiles.parquet` and the audited correction registry, never from finishes:

```bash
python -m unittest discover -s analysis -p 'test_course_terrain.py'   # COURSE_PROFILES=<release>/course_profiles.parquet runs the release checks too
python analysis/build_course_terrain.py --profiles <release>/course_profiles.parquet \
    --corrections analysis/course_terrain/corrections.json \
    --output public/data/insights/tools/course-terrain.json
python analysis/build_insights.py --only manifest
node scripts/verify-insights.cjs
node scripts/verify-tools.cjs
```

`node scripts/verify-goal-pages.cjs` (December 24, 2026; in `verify:data`, and with `--build` in `verify:seo`) recounts each goal page's pile-up from `finish-times.json`: its headline ratio, table, picture and the round numbers story must state the same finishes, expected count and ratio.

Rebuild whenever the runner-context manifest changes (its bytes, its `input_as_of` or its `course_profiles.parquet` hash; `verify-insights` binds all three), whenever the adopted release in `analysis/release.json` changes, and whenever `analysis/course_terrain/corrections.json` changes (bump its `version`); the [story refresh](#data-story-refresh) above runs it. On a new parquet hash the builder refuses until the registry's `input.sha256` and every correction's anchors are re-based on the new file; it also refuses a terrain course of class c, without `sources` or with a `why`, a smoothed grade above 8%, a feature outside its correction and a slug the pace band does not publish. The **Story analyses** workflow rebuilds the file after the release download and requires the committed bytes.

Clearing another course for terrain splits: add its cited corrections and `sources` to the registry, run the provenance scripts in `analysis/course_terrain/provenance/` (network; never in CI), re-run the steady-finisher check from `analysis/course_terrain/validation-2026-10-23/` on the adopted release, set `band: "terrain"`, add its deck guards to `checkCourseTerrain` in `scripts/verify-insights.cjs` (each window over the water alone, so the uncorrected supplied profile fails it; `test_course_terrain.py` checks that with `COURSE_PROFILES` set), rebuild, re-pin `scripts/verify-tools.cjs` and record the date and the evidence in [tools](TOOLS.md#terrain-splits-owner-decision-october-23-2026).

## Top 100 charts refresh

The charts bind the runner manifest, the weather evidence, the catalog and every chart script by hash, so rebuild them after any of those change (a new release, a weather refresh, an edit to `analysis/build_charts.py`, `analysis/charts_common.py` or an `analysis/charts_*.py` module):

```bash
python -m unittest discover -s analysis -p 'test_charts.py'
python analysis/build_charts.py --output public/data/charts
node scripts/verify-charts.cjs
node scripts/build-chart-cards.cjs              # redraws the cards whose stamp changed (needs Chromium)
node scripts/build-chart-cards.cjs --set stories && node scripts/build-chart-cards.cjs --set courses && node scripts/build-chart-cards.cjs --set pages   # the story, course and other page share cards; then npm run og:images
node scripts/build-chart-cards.cjs --captions   # docs/CHARTS_INSTAGRAM.md
npm run verify:data && npm run build
```

Read every headline that changed before publishing: a chart whose guard no longer holds shows its neutral fallback. The **Top 100 charts** workflow rebuilds the charts in CI and requires the committed bytes. See [Top 100 charts](TOP_100_CHARTS.md).

## Half refresh

The half aggregates (`public/data/half/`, [half marathons](HALF_MARATHON.md)) come from the owner's public CC BY 4.0 release `pace-notes-marathon-half-20261223-1812`: its half rows and edition tiers (CORE members) and the person links v5.1, read through the pipeline's identity file, with the marathon side from the cohort of the same release; all pinned in `analysis/half-release.json` (schema 4). The downloaded files live outside the checkout, in `PACE_HALF_DIR`; nothing below writes a half record into the repository or `public/`. Run the Python with `python3 -I`; DuckDB uses `PACE_HALF_DUCKDB_THREADS` (default 2), `PACE_HALF_DUCKDB_MEMORY` (default 4GB) and `PACE_HALF_DUCKDB_MAX_TEMP` (the spill cap, default 4GB). The sequence is the workflow's `source` job, which ran in full in 9 minutes on 2026-11-19:

```bash
export PACE_HALF_DIR=~/data/half-20261223-1812
# 1. The release, anonymously, adapted; the identity file, whose digest must equal the cohort manifest's inputs.identity.sha256:
python3 -I analysis/download_release.py --bundle FULL --output ~/data/in-20261223-1812
python3 -s analysis/build_identity.py --input ~/data/in-20261223-1812 --output "$PACE_HALF_DIR/identity.parquet"
# 2. The half's pinned CORE members and link files (each checked against the pin), then the extract the Node recount reads:
python3 -I analysis/download_half.py --out "$PACE_HALF_DIR"
python3 -I analysis/half_extract.py                               # its content digest must equal the pin; no -wal may remain
# 3. Tests, build and the local source recount (writes the receipt docs/evidence/half/source-recount.json):
python3 -I -m unittest discover -s analysis -p 'test_half.py'
python3 -I analysis/build_half.py
npm run verify:half-source
# 4. The checks, the cards and the site:
node scripts/verify-half.cjs
node scripts/build-chart-cards.cjs --set half                     # redraws the half cards whose stamp changed and removes withdrawn ones (needs Chromium)
node scripts/build-chart-cards.cjs --captions                     # docs/CHARTS_INSTAGRAM.md, both sections
npm run verify:data && npm run build
node scripts/verify-half.cjs --html
```

Build the half after the stories and the charts: it cites `insights/finish-times.json` and `charts/womens-share-by-finish-time.json` (November 19, 2026: a half built in parallel against the earlier charts file moved one cited value). The steps and disk figures for `half-dataset-20261030-1904` and the person IDs v4 are under [History](#superseded-on-november-20-2026-the-half-refresh-on-the-1904-snapshot).

Then capture and read every half surface (`/half`, `/stories/half-to-full`, the predictor with a half typed and each sex chip, the five marathon goal pages, the half pace chart, the `/methodology` half folds and downloads, each card image) at 390 and 1440 px in light and dark before committing the data, the receipt and the cards together. A moved number can turn a guard: read which readings fell back and which cards were withdrawn, re-judge each guard on its merits and record why in [half marathons](HALF_MARATHON.md#what-is-published); never loosen one to keep a headline. For each fallen guard, check every slot that can carry its reading: the heading, the dek, the hero figure and its key, captions, table reading rows, the card, the chapter rows on `/` and `/research`, next cards, the `/half` night card and the `/methodology` sentence about it. A builder floor that fails leaves its figure (and its beat) out; it is never lowered.

**When:** after a new half snapshot, person-ID build or stamp reference; after any change to `analysis/release.json` or the runner manifest (`lib/half-server.ts` throws at build until the half data is rebuilt, and a new marathon release also needs a new person-ID build from the producer); after a change to `analysis/weather-release.json` or the weather evidence; after a change to the cited `insights/finish-times.json` or `charts/womens-share-by-finish-time.json`; after any change to `analysis/half_*.py`, `analysis/build_half.py` or the policy. A change to `scripts/verify-half-source.cjs` or `scripts/half/{derive,policy,marathon,families}.cjs` needs only `npm run verify:half-source` and the new receipt. `verify-half` fails on a stale receipt, so never commit a rebuild without its recount. *(Note, 2026-11-20: on a combined release the person links come with the release, and "the runner manifest" here is the marathon cohort manifest.)*

**CI.** The **Half marathon** workflow's `check` job runs the tests, `verify-half` and the card check on every change to the half files. Its `source` job (since November 19, 2026, on the combined release) checks that no token is set, downloads and adapts the pinned release anonymously (`download_release.py --bundle FULL`), rebuilds the identity file (`build_identity.py`; its digest must be the one `analysis/marathon-cohort/manifest.json` names), fetches the half's CORE members and person-link files with `download_half.py`, cuts the extract (`half_extract.py`; its content digest must equal the pin), refuses a non-empty `-wal` beside the extract, rebuilds into the runner's temp folder, compares every file with `public/data/half/` byte for byte and runs the recount with `--no-write` (DuckDB's spill and the adapted input on `/mnt/half-work`). It runs on `workflow_dispatch` and on pushes to `main` and pull requests that touch the half pin, policy or registry, a builder or a module the builders import, the adapter, the identity builder, the downloaders, `analysis/release.json`, the race registry, the cohort manifest, `analysis/requirements.txt`, the recount scripts (`scripts/verify-half-source.cjs`, `scripts/half/*.cjs`) or the workflow; otherwise it prints "skipped" and succeeds, which is not a pass.

**A new snapshot or person-ID build:** pin the new tags, asset sums, each release's `SHA256SUMS` digest and `sqlite_sha256` in `analysis/half-release.json`, with `key` naming each source's identity (and `private_tag` only where a private twin carries the same digests); measure the person-ID build's coverage and pin it in `links.coverage`, the producer's own `build_info` string beside it ([release intake](#release-intake) step 4); cut the extract with `--pin` (it writes `extract_content_sha256`) and freeze its source counts and join exceptions in `EXPECTED` of `analysis/half_links_extract.py` after reading them; add a reviewed entry to `REVIEWED_HALF_POLICIES` in `analysis/half_quality.py`, keyed by the new `half.key` and holding its own rule constants (never edit an earlier entry: its frozen file is tested byte for byte), print the recomputed lists with `python3 -I analysis/half_quality.py --discover --half <snapshot> --key <key>` (local only; never commit its output), review every one (statuses, the stamps against `never_stamp` and the reference, weaker-source and off-road labels, label countries, R3, R4, E0–E8, partial loads, virtual events, the link editions), freeze the entry with `--write-policy` under a new policy file name, point the pin's `policy` at it and confirm it with `--check --half <snapshot> --stamp-reference <file> --edition-meta <file>` and `node scripts/verify-half-source.cjs --policy-only`; build, and set the reviewed `EXPECTED` counts (the policy's and set B's in `analysis/half_pairs.py`) from that run only after reading every count change it prints (`--accept-counts` never alone); rerun the source recount; check every new asset URL anonymously with a ranged GET and date it; rewrite the dated evidence, the readings and the owner questions in [half marathons](HALF_MARATHON.md). Battery members, leave-outs and every guard clause stay as they are unless the owner decides otherwise before the build. *(Note, 2026-11-20: this paragraph describes the 1904/v4 pin; for a combined release see [release intake](#release-intake) step 7 and the [refresh record](REFRESH_20261113_1113.md).)*

**New corrected metadata.** Since `half-dataset-20261030-1904` the producer's corrections arrive inside the snapshot (its `edition_meta` and `never_stamp`), so a correction now comes as a new snapshot and follows the steps above, and the pinned stamp reference stays the cross-check until a reviewed one replaces it. The overlay procedure the 1133 snapshot used for `half-dataset-20261029-2157` (`metadata_correction`, "stamped in both") is in [history](history/half-v4-docs-2026-10-31.md#docsoperationsmd).

## Producer operations and missing information

The live producer database, scheduled ingestion, retries and recovery scripts are external to this checkout. A consistent SQLite snapshot is made through SQLite's backup mechanism or an equivalent supported snapshot; do not blindly copy a changing database or replace ingestion with a downloaded backup. Publish checksummed full-record snapshots with anonymous opening instructions. Public snapshot access does not require exposing the live service or its credentials.

The open producer requests are listed once, in the project handoff's [remaining producer work](PROJECT_HANDOFF.md#remaining-producer-work), with each release's own list in its refresh record. See also [KNOWN_ISSUES.md](KNOWN_ISSUES.md) and [the September 10 producer request](history/INGESTION_HANDOFF_20260910.md). Never infer missing values to make a cohort larger.

## History

### Superseded on November 14, 2026 (runner context bound to the marathon cohort)

Moved word for word from "Validate, import and publish" and "Runner context refresh" as the branch held them at `99d760bed`.

The context builder uses `analysis/release.json` and requires the verified FULL directory containing `full.tar.gz`, `MANIFEST.json`, `provenance.json` and extracted inputs. It checks the source against the existing runner lookup. It explicitly supports the audited 1107, 0934, 1652 and 1050 policies; adopting a future tag requires reviewing the source/edition policy, rebuilding the lookup and updating the release-gated contracts together.

```bash
python analysis/build_runner_context.py --input "$IN" --output "$WORK/runner-context" --runners public/data/runners
```

`--runners` defaults to the repository's `public/data/runners`. The importer invokes the full Node verifier before any replacement. It stages only `manifest.json` and the listed edition shards, then replaces only `public/data/runner-context`, restoring the prior directory if the swap fails. Its optional `--output` is the **parent** public-data directory, not the runner-context folder; validation still binds to this repository's runner manifest. No other data folder or release pin is modified.

For a standalone calculation audit, run `node scripts/verify-runner-context.cjs --data-root "$WORK/runner-context"`. It verifies every context shard, all group/CDF counts against the published eligible runner records, and 16 independently recomputed pacing-quartile samples. `npm run verify:data` also includes the context client and UI checks. A same-tag lookup rebuild changes its manifest hash/timestamp and invalidates older context; rebuild rather than relabeling the context manifest.

Runner context has an additional dependency on the exact imported runner manifest; follow the [dedicated sequence below](#runner-context-refresh) after importing the supporting study and lookup.

### Superseded on November 19, 2026 (commands of the families moved to the marathon cohort)

Moved word for word: the import step of "Validate, import and publish" and the two build lines of "Fast-start analysis refresh".

```bash
python analysis/import_public_explorer.py --input "$WORK/explorer"
python analysis/build_fast_start.py --runners public/data/runners --output /path/to/fast-start/evidence.json
python analysis/build_fast_start_all.py --runners public/data/runners --output /path/to/fast-start/all-finishers.json
```

Moved word for word on November 19, 2026, when the explorer's importer was deleted (its builder is not run): the explorer's build line of "Calculate all owned outputs", the sentence of the paragraph after it that named its workflow's artifact, and its row of the workflow table.

```bash
python analysis/build_public_explorer.py --input "$IN" --output "$WORK/explorer"
```

The separate weather workflow produces `weather-evidence`; **Public runner explorer** produces `public-runner-explorer` (study plus name-search shards).

| Workflow (file) | Runs on | What it does |
| --- | --- | --- |
| Public runner explorer (`public-explorer.yml`) | Pull requests touching the explorer, lookup, pacing and policy builders, the pin or the downloader; manually | Every Python test, then a FULL download, `build_public_explorer.py` and `verify-public-explorer.cjs`; artifact `public-runner-explorer`. Its path filter also names `analysis/test_runner_lookup.py`, which does not exist. |

### Superseded on November 19, 2026 (study, fast start and all-finisher views on the cohort)

Moved word for word on November 19, 2026, when the study, fast start and the all-finisher views moved to the marathon cohort.

Every active analysis must now use the same adopted release. The supporting-study and runner importer replaces only `public/data/study`, `public/data/runners` and current `live.json` compatibility metadata. It validates every shard, every record and every eligible timing that the runner manifest counts (`raw_records` and `eligible_records` in `public/data/runners/manifest.json`), name-index membership and calculation/source hashes before import. Historical S/R/RN/P numerical files remain in Git history, outside deployed output. The source pin alone never certifies a refresh.

After refreshing and verifying both lookup and environmental context, build the additive context file against those exact manifests:

After any runner-lookup refresh, recalculate **both** independent fast-start outputs from those exact published shards. This reuses the reviewed input pin and does not download or modify the ingestion database. The default all-finisher mode must include every eligible record once; history must additionally reconcile the strictly-earlier-two-year benchmark count. Both verify all source shards, raw/eligible counts, source calculation hashes and the exact runner-manifest hash. Adding the all-finisher mode without a lookup refresh preserves the existing history output byte for byte.

| All-finisher context analyses (`all-finisher-context.yml`) | Pull requests touching its builder, the runner or context data or the pin; manually | Its tests, a rebuild, and the verifier on both the published and the rebuilt file |

| Fast-start analysis (`fast-start.yml`) | Pull requests touching the fast-start builders, the runner data or the pin; manually | Both builds and both verifiers |

### Superseded on December 25, 2026 (the release of December 23, 2026)

The lines as they stood on `main` at `f427c1314`, word for word, moved when the documents were brought up to date for `pace-notes-marathon-half-20261223-1812`:

| The adapter, the policy, the registry, the identity or the cohort (`analysis/adapt_combined.py`, `analysis/edition-policy-*.json`, `analysis/race-registry.json`, `analysis/build_identity.py`, `analysis/build_cohort.py`) | The calculation row; then re-adapt, rebuild the policy, the identity file and the cohort in that order, and every family that binds them (the cohort manifest names their digests; each family's verifier fails on a stale binding), then `npm run verify:data` ([refresh record](REFRESH_20261113_1113.md)) | Marathon pacing analysis, and every family workflow |

- `koolkam00/pace-notes` (public): the marathon exports (`private-export-*`, `htw-db-*`), the combined master releases (`master-*`, both distances in one table; first `master-20261103b`, read through `analysis/adapt_master.py`), the half datasets (`half-dataset-*`) and, since November 13, 2026, the combined releases (`pace-notes-marathon-half-*`: one CORE archive for both distances with edition tiers and the person links v5.1; first `pace-notes-marathon-half-20261113-1113`, read through `analysis/adapt_combined.py`).

- The release dates kept out of visible copy: `RELEASE_LABEL` in `scripts/lib/words.cjs` and `analysis/half_common.py`, `BANNED` in `scripts/verify-courses.cjs`, and the label regexes in `scripts/verify-insights.cjs`, `scripts/verify-fast-start-client.cjs` and `scripts/verify-all-finisher-context-client.cjs` (`master-\d{8}` and `20261103` added for `master-20261103b`). For the combined release `pace-notes-marathon-half`, `pace-notes-CORE-`, `20261112` and `20261113` were added, and `verify-races`, `verify-linked`, `verify-lookup` and `verify-tiers` read the same list.

- Owner-only: the adopted tags in `autopilot/CONSTITUTION.md` §2.1 and the release labels in §3.4, which name what `RELEASE_LABEL` in `scripts/lib/words.cjs` holds; the release labels in `BANNED` in `scripts/autopilot-guard.cjs` follow the same list, with a self-test case each. PR #78 edited the constitution for 1050, and the lines were corrected for `master-20261103b` on November 11, 2026 under the owner's request of that day, and for `pace-notes-marathon-half-20261113-1113` on November 20, 2026 under the owner's word of that day ([register](OWNER_DECISIONS.md)). Without such a request, propose the change in the handoff's [Open for the owner](PROJECT_HANDOFF.md#open-for-the-owner).

Use [analysis/README.md](../analysis/README.md) for the complete calculation and import contracts. The adopted source is the tag in `analysis/release.json` (repository `koolkam00/pace-notes`). Since pull request #101 (the adoption of the combined release; the owner asked for its merge on November 20, 2026) it is **`pace-notes-marathon-half-20261113-1113`**, adopted there on November 14–20, 2026; before it, `main` held **`master-20261103b`** (merged as #89, `b35789b8`, on November 5, 2026). What production serves is recorded in the [project handoff](PROJECT_HANDOFF.md#current-state). The [combined refresh](REFRESH_20261113_1113.md) records source, calculation and import evidence; the [master refresh](REFRESH_20261103b.md), the [1050 refresh](REFRESH_20261021_1050.md) and the [1652 refresh](REFRESH_20261016_1652.md) keep their own; `private-export-20261021-0829` was reviewed and **not adopted** ([review](REFRESH_20261021_0829.md)).

The half aggregates (`public/data/half/`, [half marathons](HALF_MARATHON.md)) come from the owner's public CC BY 4.0 release `pace-notes-marathon-half-20261113-1113` (on the branch of #101): its half rows and edition tiers (CORE members) and the person links v5.1, read through the pipeline's identity file, with the marathon side from the cohort of the same release; all pinned in `analysis/half-release.json` (schema 4). The downloaded files live outside the checkout, in `PACE_HALF_DIR`; nothing below writes a half record into the repository or `public/`. Run the Python with `python3 -I`; DuckDB uses `PACE_HALF_DUCKDB_THREADS` (default 2), `PACE_HALF_DUCKDB_MEMORY` (default 4GB) and `PACE_HALF_DUCKDB_MAX_TEMP` (the spill cap, default 4GB). The sequence is the workflow's `source` job, which ran in full in 9 minutes on 2026-11-19:

export PACE_HALF_DIR=~/data/half-20261113-1113

python3 -I analysis/download_release.py --bundle FULL --output ~/data/in-20261113-1113

python3 -s analysis/build_identity.py --input ~/data/in-20261113-1113 --output "$PACE_HALF_DIR/identity.parquet"

### Superseded on November 19, 2026 (CI workflows on the combined release)

Moved word for word from "CI workflow map" when the workflows moved to the combined release `pace-notes-marathon-half-20261113-1113`.

| Website data validation (`site-validation.yml`) | Every pull request; pushes to `main` | `verify` and `privacy-e2e` ([checks](#checks-by-change-type)). The autopilot merge gate requires both by name. |
| Marathon pacing analysis (`pacing-analysis.yml`) | Pull requests touching `analysis/**` or the workflow; published releases (only `private-export-*` and `htw-db-*` tags pass its condition); manually with a tag | Every Python test, the FULL download, inspection, the release audit, the packs, the extended analyses and the findings, as artifacts. A tag with no reviewed policy is inspected only, then the run fails. 60 minutes. |
| Weather evidence screen (`weather-analysis.yml`) | Pull requests touching the weather and pacing builders, the policy or the weather pin; manually | Every Python test, then a FULL download and all three candidates; artifact `weather-evidence` |
| Half marathon (`half.yml`) | Pull requests and pushes to `main` touching the half files or a module the builders import; manually | `check`: `test_half.py`, `verify-half` and the half card check. `source`: when its scope step matches, a no-token check, the anonymous download, reassembly and links extract (with its join checks; the digest must equal the pin), a check that no non-empty `-wal` sits beside the snapshot, a rebuild, a byte comparison and the recount with `--no-write`. Runs for one ref cancel each other (`concurrency: half-<ref>`). |

Moved word for word from "Half refresh" on November 19, 2026:

**CI.** The **Half marathon** workflow's `check` job runs the tests, `verify-half` and the card check on every change to the half files. Its `source` job repeats steps 1 and 2 anonymously from the public releases (a no-token check, the download, reassembly and links extract with its join checks, the `-wal` check, a rebuild into the runner's temp folder, the byte comparison with `public/data/half/` and the recount with `--no-write`; the parquet files and DuckDB's spill on the runner's second disk, `/mnt/half-work`) on `workflow_dispatch` and on pushes to `main` and pull requests that touch the pin, the policy JSON, a builder or one of the five non-half modules the builders import (`build_fast_start.py`, `insights_data.py`, `insights_stats.py`, `insights_round.py`, `charts_common.py`; since October 31, 2026), the anonymous downloader (`analysis/download_half.py`) or `analysis/requirements.txt`, the recount or the workflow; otherwise it prints "skipped: this change touches no half pin, policy, builder, downloader or recount file". Runs for one ref cancel each other. Before relying on a change to its steps, run them on a machine first (October 30, 2026: the first local run found the links SQLite's untyped columns, fixed in `half_links_extract.py`; October 31, 2026: the v4 steps ran locally with no credentials in 8 min 10 s, [evidence](HALF_MARATHON.md#evidence-measured-october-31-2026)). The push that merged #85 ran the job in full from the public assets (run 41126215052, October 30, 2026, 20:49 to 20:55 UTC).

### Superseded on November 20, 2026 (the half refresh on the 1904 snapshot)

Moved word for word on November 20, 2026, when the documents were brought up to date for `pace-notes-marathon-half-20261113-1113` on the branch of #101. Counts belong to the release they name.

The half aggregates (`public/data/half/`, [half marathons](HALF_MARATHON.md)) come from the owner's public CC BY 4.0 releases in `koolkam00/pace-notes`: the snapshot and the person IDs v4 from `half-dataset-20261030-1904`, and the stamp reference (the producer's earlier corrected edition metadata) from `half-dataset-20261029-2157`, all pinned in `analysis/half-release.json` (schema 3). The downloaded files live outside the checkout, in `PACE_HALF_DIR` (default `~/data/half-1904`, in Python and Node alike); nothing below writes a half record into the repository or `public/`. Run the Python with `python3 -I`; DuckDB uses `PACE_HALF_DUCKDB_THREADS` (default 2), `PACE_HALF_DUCKDB_MEMORY` (default 4GB) and `PACE_HALF_DUCKDB_MAX_TEMP` (the spill cap, default 4GB), spills to `TMPDIR` and leaves no temp file behind. The snapshot is a WAL-mode SQLite: the Python and Node readers open it with `mode=ro&immutable=1`; DuckDB, which cannot, attaches it read-only only after the builders have checked that no non-empty `-wal` sits beside it or beside the file a symlink to it resolves to (where SQLite reads it; verify round 2, October 31, 2026), and every builder refuses one.

```bash
export PACE_HALF_DIR=~/data/half-1904
# 1. The sources, anonymously (github.com release URLs, no token, never api.github.com). Each release's SHA256SUMS
#    must have its pinned sha256 and list every pinned asset with its pinned digest; platform_half.sqlite is reassembled
#    (integrity check, sha against the pin); the two v4 parquet files go to --work (default $PACE_HALF_DIR/v4) and are
#    cut at once into $PACE_HALF_DIR/links-v4.sqlite (every join check; its digest must equal the pin), then deleted
#    unless --keep-v4; the stamp reference lands in $PACE_HALF_DIR/half-dataset-20261029-2157/. About 1.3 GB to
#    download and about 5.5 GB of free disk at the peak (the 4.5 GB SQLite, the parquet files, the extract, the spill).
python3 -I analysis/download_half.py [--work DIR] [--only half|links|stamps] [--keep-v4] [--replace]
#    Folders already filled from the releases (gh release download <tag> -R koolkam00/pace-notes, or curl), with their
#    SHA256SUMS: python3 -I analysis/download_half.py --from-dir <folder> [--from-dir <folder>]
#    The extract alone, from a folder of the pinned v4 assets (its join checks read the snapshot and the runner shards):
#    python3 -I analysis/half_links_extract.py --v4-dir <folder> --half $PACE_HALF_DIR/platform_half.sqlite [--out FILE] [--pin]
# 2. Tests, build and the local source recount (writes the receipt docs/evidence/half/source-recount.json):
python3 -I -m unittest discover -s analysis -p 'test_half.py'    # PACE_HALF_SOURCE_TESTS=1 also recomputes the frozen lists, stamps and link editions
python3 -I analysis/build_half.py                                 # --half/--links/--stamp-reference/--edition-meta default to $PACE_HALF_DIR; about 2 min
npm run verify:half-source                                        # the same defaults; about 2 min and 1.8 GB
# 3. The checks, the cards and the site:
node scripts/verify-half.cjs
node scripts/build-chart-cards.cjs --set half                     # redraws the half cards whose stamp changed and removes withdrawn ones (needs Chromium)
node scripts/build-chart-cards.cjs --captions                     # docs/CHARTS_INSTAGRAM.md, both sections
npm run verify:data && npm run build
node scripts/verify-half.cjs --html
```

**Disk and memory** (measured October 31, 2026, on this project's machine). The extract took 142 s at a 5.5 GB peak with 3 threads and 6 GB, and 169 s at 4.6 GB with 521 MB of spill at CI's 2 threads and 4 GB; it writes 261 MB. The build peaks at about 4.7 GB without spilling, the recount at 1.8 GB. Keep one decompressed snapshot only (a second copy is another 4.5 GB), keep at least 1.5 GB free during any build, and delete DuckDB's spill folder afterwards. `python3 -I analysis/half_quality.py --check --half <snapshot> --stamp-reference <file> --edition-meta <file>` and `node scripts/verify-half-source.cjs --policy-only` review a snapshot's policy before any extract exists.

### Superseded on November 20, 2026 (lines the combined release replaced)

Moved word for word on the same day.

`verify:data` is a chain of verifiers in `package.json`, starting with `verify-css.cjs`. It ends with both card checks: `node scripts/build-chart-cards.cjs --check` (the Top 100 cards), then `node scripts/verify-half.cjs`, which also requires a current half receipt, then `node scripts/build-chart-cards.cjs --check --set half`. The data-family workflows run as well when a pull request touches their paths ([CI workflow map](#ci-workflow-map)).

- `koolkam00/pace-notes` (public): the marathon exports (`private-export-*`, `htw-db-*`), the combined master releases (`master-*`, both distances in one table; first `master-20261103b`, read through `analysis/adapt_master.py`) and the half datasets (`half-dataset-*`).

Use [analysis/README.md](../analysis/README.md) for the complete calculation and import contracts. The adopted source is the tag in `analysis/release.json` (repository `koolkam00/pace-notes`). It is **`master-20261103b`**, prepared on November 4–5, 2026 and merged as #89 (`b35789b8`) on November 5, 2026. What production serves is recorded in the [project handoff](PROJECT_HANDOFF.md#current-state). The [current refresh](REFRESH_20261103b.md) records source, calculation and import evidence; the [1050 refresh](REFRESH_20261021_1050.md) and the [1652 refresh](REFRESH_20261016_1652.md) keep their own. `private-export-20261021-0829`, published before 1050, was verified and reviewed but **not adopted** (its FULL file lacked the producer's runner identities; [review](REFRESH_20261021_0829.md)); the [0934 refresh](REFRESH_20260912_0934.md) keeps its own; earlier feature updates have their own dated records; a prior deployment does not certify a later change.

### Replaced on December 19, 2026 (the share cards became four sets)

In "Checks by change type", the row of what a share card is stamped with, word for word: "The row above, plus `node scripts/build-chart-cards.cjs` and `node scripts/build-chart-cards.cjs --set half`. Each redraws the cards whose stamp changed and needs Chromium. Open the changed PNGs, then run both `--check` commands." and "`verify:data` runs both card checks;"

### Replaced on December 19, 2026 (the page cards carry the share cards' stamp)

In "Checks by change type" and the list of checks, word for word:

> - `npm run og:check`: the share images and the colour tokens they copy.

> A colour-token change also needs `npm run og:check`, which checks the share images in `public/og/` (`npm run og:images` redraws them).

### Replaced on December 22, 2026 (the half cards joined the one share card generator, and the pages set)

Word for word, in "Checks by change type" and the card commands:

> node scripts/build-chart-cards.cjs --set stories && node scripts/build-chart-cards.cjs --set courses   # the story and course share cards
>
> (the exact lists are `CODE` in `scripts/build-chart-cards.cjs` and `scripts/half/card-images.cjs`)
>
> `--set stories`, `--set courses` and `--set half` (since
