# Pace Notes: design specification for the nine surfaces

Reference mockups: `docs/design/site-ten/mock/` (static HTML, one `tokens.css`, `lib.js`, `data.js`; screenshots in `shots/`). The mockups are the visual source of truth; this file is the written contract. Where the two differ, this file wins on copy and behaviour, the mockup wins on appearance.

The mockups load fonts from `/home/user/pace-notes/node_modules/@fontsource-variable/…` by file path, so they render correctly only on this machine. Every number in them is read from `data.js`, which was extracted from the repository's `public/data` files, except the strings listed under "Counts the build must supply" at the end.

## 0. Global rules

### 0.1 Identity (kept from the live site)

| Role | Family | Weight | Notes |
|---|---|---|---|
| Findings, titles, sentences | Fraunces Variable | 440 | `font-optical-sizing: auto` (never a forced `opsz`), `text-wrap: balance`. One italic phrase per headline, coloured `--signal-ink`. |
| Text, labels, controls | Inter Variable | 400 / 500 / 600 / 620 | |
| Figures (any number that is the answer) | Bricolage Grotesque Variable | 660 | `tabular-nums lining-nums`, letter-spacing −.03em, line-height .95 |

Type scale (all in `tokens.css`):

| Token | Size | Line-height | Used for |
|---|---|---|---|
| `--t-display` | clamp(2.125rem, 8.6vw + .2rem, 5.25rem) | 1.04 | Home H1 only |
| `--t-title` | clamp(2rem, 6.8vw + .2rem, 4.25rem) | 1.06 | Page H1 |
| `--t-h2` | clamp(1.625rem, 5.4vw + .2rem, 2.625rem) | 1.12 | Chart sentence headline, section heading |
| `--t-sentence` | clamp(1.25rem, 4.4vw + .1rem, 1.625rem) | 1.28 | Serif sentence completing a figure |
| `--t-figure-xl` / `-l` / `-m` | clamp(4.5rem, 24vw, 9rem) / clamp(3rem, 14vw, 5.5rem) / clamp(2.25rem, 9vw, 3.5rem) | .86–.95 | The one answer on a screen / secondary / in-row |
| Readout figure | 2.5rem | .95 | Chart and course readouts |
| `--t-body` | 1.0625rem | 1.5 | Text |
| `--t-small` / `--t-label` | .875rem / .8125rem | 1.4 | Notes, field labels, axis titles |
| `--t-kicker` / `--t-tick` | .75rem, 600, .09em caps / .75rem | 1.3 | Kickers / axis ticks (SVG text 12–13px) |

Spacing: 4, 8, 12, 16, 24, 32, 48, 64, 96. Phone gutter 16px (clamp to 48px), container 1200px, text measure 36rem. Radii: 6, 10, 16, 24, pill. Header 56px.

Colour roles (light / dark; dark follows `prefers-color-scheme` and the live `data-theme` switch):

| Role | Light | Dark | Measured contrast on page ground |
|---|---|---|---|
| Ground `--paper` / raised / sunk | #F5F0E6 / #FFFDF8 / #EDE6D8 | #0E1116 / #171B22 / #171B22 | |
| `--ink` / `--ink-2` / `--ink-3` | #15171C / #3C3F47 / #66625A | #F5F0E6 / #B9B3A6 / #8E897E | 15.8, 9.3, 5.3 / 16.7, 9.1, 5.4 |
| `--rule` / `--rule-strong` | #DCD3C2 / #C9BFAB | #252B36 / #3A414D | |
| `--signal` (marks) / `--signal-ink` (text) | #E5461A / #B4380D | #FF6A3D / #FF7A50 | marks 3.5 / 6.7; text 5.3 / 7.3 |
| `--accent` button / text on it | #FF5B2E / #15171C | same | 5.8 |
| `--mark-quiet` / `--fill-quiet` (context marks) | #857F73 / #C9BFAB | #6B7180 / #2A303B | 3.5 / 3.9 (graphics only) |
| `--focus` | #2346E6 | #F4B23E | 6.0 / 10.2 |

`--ink-3` on the dark raised ground measures 4.96:1; use it there only at 13px or larger regular text, never smaller.

### 0.2 The colour rule

**Orange is the reading. An open ink ring is you, or what you selected.** This keeps the documented rule in `docs/DESIGN_SYSTEM.md` ("Orange is the reading; a ring is you") and extends the ring to cover selection.

- `--signal` marks exactly one thing per figure: the mark the headline sentence is about (the 2:59 bar, Boston's dot, the 30–35K point, the first finisher). Its text twin `--signal-ink` colours the one italic phrase of the headline, the number in a readout's comparison line, the Finish clock on the pace card and the "Link copied" confirmation.
- A typed time, a scrubbed position and a stepped-to bar are shown by an open ring (paper fill, 2.5px ink stroke, r 6) and, where it helps, a 1.5px ink needle. Never orange.
- `--accent` fills one primary button per screen. The header has no orange.
- Everything else is ink, the two greys and rules. No second hue, no gradients, no tinted backgrounds apart from `--signal-wash` on a pressed state.

### 0.3 One H1

Each page has exactly one `<h1>`, Fraunces 440, `--t-title` (home: `--t-display`), colour `--ink`, at most two lines at 390px, no full stop unless it is a sentence. It names the page in the words the menu uses ("Plan a race", "Compare your finish", "Boston Marathon"). Chart sentence headlines are `<h2>`.

### 0.4 Numbers

- Every figure a page prints comes from a data file and is recounted by a verifier; none is typed into copy.
- Tabular lining numerals on every number that can change or sits in a column. Times drop the leading zero ("27:40", "1:24:34"). Shares are whole percentages; ratios two decimals with "×".
- Two numbers on one screen must add up (41% faster + 59% slower; 18,450 = 1.73 × 10,679 as displayed).
- Timing points are named "5K … 40K", "Half", "Finish". Never "3.1 mi" as a name. Mile rows are "Mile 1 … Mile 26".
- One rule for a figure's unit (December 22, 2026): a sign (%, ×, °F) is half the figure's size in its own face, weight and ink; a word (ft, min, "slower") is Inter 500 at 1 rem in `--ink-2`, 8 px on. No unit is under 16 px.

### 0.5 Chart grammar

Every chart is built in this order, top to bottom:

1. **Kicker row**: section and position ("Chart 1 of 100 · Finish times") on the left; one evidence badge on the right, linking to `/methodology#evidence`.
2. **Sentence headline** (`<h2>`, `--t-h2`): states the finding, with one italic-orange phrase. Where the chart has a subject choice, the choice is a word in the sentence (`.pick`: underlined 2px, a chevron, opens a native `<select>` on phones, a listbox on desktop).
3. **Readout**: label (what is selected), figure (2.5rem) with its unit, and one comparison line whose leading number is `--signal-ink`. On the right, two 48px round steppers, previous and next mark. `aria-live="polite"` on the readout.
4. **Axis title** in words with the unit ("Finishes in each minute"), `--t-label`, above the plot, left-aligned. Never rotated.
5. **Plot**: y axis from zero for counts; labelled gridlines (3 to 5) at 1px `--rule`; tick labels 12px `--ink-3`; x labels at readable steps only. **Direct labels on the marks, no legend.** One orange mark; context in `--mark-quiet` / `--fill-quiet`; the comparison series in ink. The selection ring sits on the axis under the selected mark.
6. **Actions**: text only, no icons: "Table N rows" (opens the data table), "Save image", "Share" at the right. Each at least 48×44.

The plot is also a slider: `role="slider"`, `aria-valuetext` equal to the readout, Left/Right step one mark, Home/End jump to the ends; dragging on touch moves the ring (with `touch-action: pan-y` so the page still scrolls). The steppers do the same job for people who do not drag.

### 0.6 Motion

- Durations: 120ms (press), 180ms (readout, ring, picker), 280ms (sheet, panel). Easing `cubic-bezier(.16, 1, .3, 1)`.
- Figures change by a 120ms cross-fade, never a count-up. The ring moves in 180ms.
- `prefers-reduced-motion: reduce`: all transitions become 0ms, the home replay shows its still frame with the control reading "Play", sheets appear without sliding.

### 0.7 Accessibility floor

Targets at least 44×44 on phones (the audit in `shoot.cjs` reports none smaller on any of the nine pages). Inputs at least 16px. No horizontal scroll from 360 to 430px (measured at 360 and 390). Focus: 2px `--focus` outline, 2px offset, on every interactive element. Every chart has a text alternative that states the reading and a data table behind "Table". Visible text is never an image.

### 0.8 Copy rules that apply everywhere

No advice and no causal claim (rule 12). Observed shares are "of finishes", never the reader's odds; "Not a prediction" stays where a share sits next to a goal (rule 16). The banned words of rule 17 never appear, and no release tag or date. Methods, sources and coverage live only on `/methodology`; other pages carry badges that link there (rule 15). "sustained slowdown" is a link to `/methodology#sustained-slowdown`. Typed times never enter a URL sent to analytics or an event (rule 18); "Copy link" on the plan may carry goal and course in the page URL, which the analytics policy already strips.

---

## 1. Home (`s1-home.html`)

**Purpose.** Say what Pace Notes is and let the visitor start a plan without leaving the first screen.

**Five-second message.** "This is marathon pacing research from 4.1 million finishes, and I can plan my race right here."

**Layout, phone (390).** Night hero, full bleed, 16px gutter.

| Block | Measure |
|---|---|
| H1 | `--t-display` (2.25rem at 390), two lines, 18px below header |
| Dek | Inter 1.0625rem/1.5, `--night-ink-2`, the count in ink 600; 10px below H1 |
| Replay header | kicker; clock figure 1.75rem + "since the gun"; 44px round pause button at right; 24px above |
| Replay plot | 220px high; hairline verticals at Start, 10K, 20K, 30K, Finish with labels below; 1,500 dots r 1.25 in night ink; direct labels "First finisher" (orange dot r 5, label above) and "Back of the field / mile N" (open ring) |
| Course + Goal | one 16px-radius field split 58/42 by a hairline; labels `--t-label`; values 1.0625rem 600 / Bricolage 1.375rem; 64px high |
| Primary button | full width, 56px, "Plan this race · 9:09 /mi" (pace recomputed on input) |
| Doors | two text links with arrows, 44px, space-between |

The primary button ends at about 655px, inside an 844px viewport with browser chrome.

Second screen, paper ground: H2 "What do you want to do?" (`--t-h2`), then five ruled rows (72–96px): serif title 1.375rem, one grey line, and at the right one figure from data in Bricolage 1.375rem with a two-word caption. Third: the finding frame (kickers, figure `--t-figure-xl`, serif sentence, 30-bar strip, badge + "See the chart"). Last: one trust line.

**Desktop (≥900).** Hero is two columns, 5fr / 7fr, 88px gap: H1, dek, form and doors left; replay right, 420px high. The five rows become a two-column list (title/line left, figure right, 1200 container). Finding frame: figure and sentence left, bars right.

**Copy.**
- H1: "The same 26.2 miles, run *4.1 million* ways."
- Dek: "Free pacing research from the recorded splits of {n} marathon finishes."
- Replay: "{Race} {year} · race clock", "{h:mm:ss}", "since the gun", "First finisher", "Back of the field", "mile {x.x}" (or "{x.x} km"). Button label "Pause replay" / "Play replay".
- Form: "Course" (default "Any course"), "Goal time", button "Plan this race · {pace} /mi".
- Doors: "Find a runner" (the menu's name for `/runners`; "Find my result" until the review of December 19, 2026), "Explore the research".
- Rows: "Plan a race / Splits and a lock-screen pace card for your course and goal / {9:09} per mile for 4:00"; "Find a runner / Search recorded finishes by name, then read the race back / {n} finishes"; "Compare your finish / See where a time sits among every recorded finish / {59%} finish after 4:00"; "Courses / Hills, weather and pacing, race by race / {28} courses"; "Research / The race from start to finish, chart by chart / {12} chapters".
- Finding: "Chart 1 of 100", "Finish times", "{1.73}×", "as many finishes in *the minute before 3:00* as in the minute after.", "See the chart".
- Trust line: "Free, nothing to sign up for, and the code and data are public. Not a training plan or a promise of a result."

**Components and states.** Replay: playing, paused, reduced-motion still, loading (axis and labels drawn, dots absent, clock "0:00:00"), failed (the plot is removed; H1, dek and form stand alone). Goal input: see 2. Course select: native select; default, focus, open. Button: default, hover (`--accent-press`), active (scale .98, 120ms), focus.

**Interaction.** Replay runs the race clock over 40s, loops after a 2s hold, pauses when off-screen or on the button. Editing Goal updates the button's pace in place. Submitting goes to `/tools/plan` with course and goal.

**Built differently (review round 1, December 19, 2026).** The replay runs the clock to the moment 90% of the sample has finished, not to the last finish, and holds on the first-finish still; a key line over the plot reads "Each dot is one finish, the first to finish at the top."; the orange mark reads "Finishes first" until it reaches the finish. The "Plan a race" row's figure is the count of courses with terrain splits ("{10} courses, hill by hill") and the Courses row reads "{63} race pages", the menu's count and noun (the header round made the noun "race pages" in both, so it says what is counted beside /courses's 804 marathons). Row titles end in an arrow. The title is capped at 3rem on one column and is 3rem to 3.75rem on two. `docs/DESIGN_SYSTEM.md` has the detail.

**Built differently (review round 2, December 22, 2026).** The key line reads "Each dot is a runner, first to finish at the top."; the ring's label carries no distance, and the ring waits whenever its name has no room. "Plan a race" gives the number of courses the form offers ("{28} courses to plan"), "Find a runner" the year of the earliest race in the name search ("{1972} earliest race"), so no row repeats a count the page has given and the planner does not seem to cover 10 races. The finding's bars have the axis title "Finishes in each minute" and the two minutes' counts over the pair; from 900px the finding is as tall as the rows.

**Built differently (review round 5, December 23, 2026).** "Find a runner" gives the year over "first year of results". The /tools door to the planner has no course count. The goal hint is "Type a time like 3:45 or 345" on every goal field, and the home form's message stands in two short lines under the goal, in line with its label. /research, "The first 5K": "Runners with the fastest first 5K finished {4 min 50 s} behind others with the same pace from 5K to 20K".

**Accessibility.** Order: H1, replay control, course, goal, button, doors. Replay SVG `role="img"` with a label stating the still's reading; its animation is not announced. Row links are whole-row targets.

---

## 2. Plan a race (`s2-plan.html`)

**Purpose.** Turn a goal time and a course into splits and a pace card.

**Five-second message.** "Type my time, pick my course, and my pace is right there."

**Layout, phone.**

| Block | Measure |
|---|---|
| H1 "Plan a race" | `--t-title`, 16px above, 12px below |
| Goal field | label row (label left 600, "hours : minutes" right), 52px round steppers either side, input 84px high, Bricolage 4.5rem, 2px ink underline, hint line `--t-label` centred |
| Course select | 60px, 16px radius, raised ground, 40×24 route outline at left, name 1.0625rem 600, chevron |
| Answer card | night, 16px radius, 20px padding: kicker row ("BOSTON · 4:00" / "AVERAGE PACE"), figure `--t-figure-l` "9:09" with "per mile" 600 and "5:41 per km" beside it, hairline, four clocks (5K, Half, 30K, Finish) in Bricolage 1.125rem |
| Basis row | evidence badge left, text toggle right ("Use even pace" / "Use course terrain"), one sentence below |
| Splits header | serif "Your splits" 1.375rem + segmented "Timing mats / Every mile" (50px) |
| Table | columns Mat (600) · Ground (86×22 sliver of that stretch on one shared scale, plus net ft) · Pace /mi · Clock (Bricolage 1.125rem, right); rows 52px, hairlines; Half row shows the clock only; Finish row ruled above and below in ink, clock 1.375rem |
| Actions | "Save pace card" primary 56px; "Print wristband" outlined 56px; note + "Copy link" |
| Data panel | ink rule, badge "Pace Notes data", figure `--t-figure-l` + serif sentence, dot strip 0–30% (this course orange, the rest quiet rings, a tick for the other courses' share), closing line |

The pace figure is visible at about 640px without scrolling.

**Desktop.** Two columns 5fr / 7fr: inputs, answer card, actions and data panel left (sticky under the header); splits table right, with the Ground sliver 140px wide.

**Copy.**
- "Goal time", "hours : minutes", hint "Type 4, 345 or 3:59:30", invalid "Enter a time between 1:30 and 8:00".
- Stepper labels: "One minute quicker", "One minute slower".
- Card: "{COURSE} · {goal}", "Average pace", "per mile", "{m:ss} per km".
- Basis, terrain: badge "Published research"; "Use even pace"; "Paces follow {Boston}’s hills. The finish stays {4:00:00}." Basis, even: no badge; "Use course terrain"; "Every mile at the same pace." On a course without a terrain band the toggle and sentence are absent.
- "Your splits", "Timing mats", "Every mile"; headers "Mat" / "Mile", "Ground", "Pace /mi", "Clock".
- "Save pace card", "Print wristband", "The pace card is an image for your lock screen.", "Copy link" → "Link copied".
- Data panel: "{9}% of {14,799} {Boston} finishes on {4:00} pace through 20K made {4:00}."; strip labels "{Boston} {9}%", "{highest course} {27}%", "{14}% on the other courses"; "{31}% of them had a sustained slowdown. **Not a prediction.**" Under the 100-finish floor the panel is omitted whole.

**Goal field states.** Default; focus (underline and a 2px shadow in `--focus`, text selected); typing (free text, parsed on blur or Enter: "4" → 4:00, "345" → 3:45, "3:59:30" kept); invalid (underline `--signal-ink`, hint replaced by the message, `aria-invalid`, results keep the last valid value); stepper pressed (sunk ground), stepper disabled at the 1:30 and 8:00 limits (40% opacity, `aria-disabled`). Up/Down arrows step one minute; with Shift, five.

**Motion.** Card figures and table cross-fade 120ms on change; the table never reflows in height when switching basis.

**Accessibility.** Order: goal, steppers, course, basis toggle, view switch, table, actions. Input `inputmode="numeric"`, `aria-describedby` the hint. The table is a real `<table>` with a caption ("Splits for a 4:00 marathon in Boston"); each sliver is `aria-hidden` with the net figure as text. The answer card is an `aria-live="polite"` region.

---

## 3. Pace card (`s3-pacecard.html`, exports `shots/pacecard-1080x1920-{night,paper}.png`)

**Purpose.** A lock-screen image a runner can read at a glance mid-race.

**Five-second message.** "The next mat, and the clock I should see there."

**The image (1080×1920).** Content lives between y 540 and y 1700, clear of the lock-screen clock above and the two buttons below.

| Element | Measure |
|---|---|
| Header, y 540 | left: kicker "PACE CARD", serif "Boston · 4:00" 76px; right: kicker "AVERAGE", Bricolage 68px "9:09" + "/mi" 32px |
| Column heads, y 708 | "MAT", "PACE /MI", "CLOCK"; 28px caps, 2px rule below |
| Rows, from y 756, 88px each | dashed course line at x 86 with a tick per mat, open ring at Half, filled dot at Finish; mat name Inter 46px 650; pace Inter 40px `ink-2`; clock Bricolage 82px right-aligned; 1px hairlines |
| Finish row | clock in `--signal` (night) / `--signal-ink` (paper) |
| Foot, y 1668 | mark + "splithappens.run", centred, 34px |

Ten rows: 5K to 40K, Half, Finish. Half shows no pace. With kilometres chosen the pace column is "/km". Night is the default; Paper is the daylight variant.

**The page.** Kicker "Plan a race · Boston · 4:00"; H1 "Your pace card"; dek "An image for your lock screen. Raise the phone, find the mat you are coming to, read the clock time beside it."; preview captions "Night, on a lock screen" / "Paper, on a lock screen"; "Look" segmented Night / Paper; preview in a phone outline (max 300px wide); three numbered steps; a "Save image" bar fixed to the bottom on phones (64px + safe area), static beside the preview on desktop (two previews side by side).

**Copy.** Steps: "Save the image to Photos.", "Open it, tap Share, then Use as Wallpaper.", "Choose Lock Screen. The phone’s clock sits in the clear space at the top." (the wording for Android is not written yet) Button "Save image" → "Saved" for 2s; failure "Could not save. Press and hold the picture instead."

**States.** Preview: rendering (outline with rows as hairlines), ready, failed. Save: default, busy, saved, failed.

**Accessibility.** The preview image's alt text reads every row ("5K, 8:54 per mile, 27:40 …"). The segmented control is a radio group.

---

## 4. Chart frame (`s4-chart.html`)

**Purpose.** One finding, one picture, readable without a legend.

**Five-second message.** The headline sentence, which is the finding.

**Layout.** As global 0.5. Phone: kicker row 44px; headline 3 lines maximum, `min-height: 2.4em` so a picker change never moves the plot; readout block 96px with steppers bottom-right; hairline; axis title; plot 320px high with 76px left gutter for y labels; hairline; actions 56px. Desktop: frame max 760px wide inside the article column, plot 400px.

**Copy (the two reference charts).**
- Chart 1: kicker "Chart 1 of 100 · Finish times"; "The minute before [3:00 ▾] holds *{1.73}×* the finishes of the minute after."; readout "Finished in {2:59}" / "{18,450} finishes" / "{1.73}× the {10,679} of the next minute"; axis "Finishes in each minute"; direct labels "minute before", "minute after".
- Chart 2: kicker "Pacing · {10} editions"; "In [Boston ▾] the slowest 5K is *{30–35K}*."; readout "{30–35K}" / "{+7}% slower than average pace" / "{+6}% across every course"; axis "Slower (+) or quicker (−) than the race’s average pace, in each 5K to the mat named"; direct labels "Boston", "Every course".
- Actions: "Table {30} rows", "Save image", "Share".
- Stepper labels: "Previous minute" / "Next minute" (or "Previous 5K" / "Next 5K").

**States.** Stepper at an end: disabled. Picker: closed, open, focus. Plot: loading (axes and gridlines, no marks), empty (under a floor the chart and its beat are omitted; the frame is never shown empty), fallback (when the guard fails the headline is a neutral count, no italic phrase, no orange mark). Table open: the frame grows downward; "Table" becomes "Hide table".

**Built differently (review round 2, December 22, 2026).** Where 0.2, 0.5, this section and the list differ, the list is what is built.
- *Readout.* The comparison line is a phrase after the number ("7.3% at the 90th percentile"), and its number is `--signal-ink` only where it is the reading the headline states: an orange 18.4% beside the orange 8.7% bar told two readings. A chart with six bars or fewer, each with its name and value drawn on it, has no readout and no steppers: they repeated what was printed.
- *Actions.* Share and Save image stand once, in the frame's own row under the plot; the panel with a second, smaller copy of the chart is gone from chart pages.
- *Marks.* The open ring is only a selection. A comparison mark is a filled quiet dot, bars that are not the reading are quiet, and the pacing types are ink shapes, not six hues.
- *Desktop.* From 1180px the frame uses the window: headline and readout left, plot and actions right. Between 600 and 1180px it is one column.
- *Picker.* Chart 1's five marks (3:00, 3:30, 4:00, 4:30, 5:00) each have their own guard and their own neutral sentence.

**Built differently (review round 3, December 22, 2026).** The reviewers read the built pages as first-time visitors; where the list and this section differ, the list is what is built.
- *Chart 1's words.* "The minute before 4:00 has *{ratio}×* as many finishes as the minute after." is one line shape for every mark, so the readout stands still when the mark changes. The comparison line reads "{10,679} in the next minute", the count itself, not a second ratio. The kicker says "Marathon chart 1 of 100": nothing on the page said which race the times were for.
- *Widths.* A chart is drawn at 384, 560 or 800 px, whichever its own column fits, so its type is its size on a phone, on a tablet and on a desktop. The words and the plot stand side by side from 900px, not 1180px; there the kicker leaves the topic out.
- *Save image.* Every mark of chart 1 has its own picture, so the verb is there whichever mark is open.

---

## 5. Index rows (`s5-index.html`)

**Purpose.** One row shape for every list of tools, chapters and charts.

**Five-second message.** "Each line is a thing I can open, and its picture shows what is inside."

**Row.** Grid: optional lead (mat chip 56px wide for chapters, or chart number 30px) · text · glyph 96×48 at right. Serif title 1.375rem/1.15 (1.25rem in three-column desktop); one line of Inter .9375rem `--ink-2` with the row's figure in ink 600; hairline above; padding 18px 0; whole row is the link. The glyph is drawn from the row's own data with one orange mark at most, `aria-hidden`.

**Phone.** Sections stack: H2 `--t-h2`, one-line dek, rows, a door ("All 11 tools"). **Desktop.** Three columns, 56px gap.

**Copy.** Sections: "Tools / For one race: pick it, plan it, pace it, then read it back."; "Research / The race, start to finish, in twelve chapters."; "Top 100 charts / One hundred findings, one picture each." Tool names are plain: "Plan a race", "Compare your finish", "Course chooser", "Pace band", "Split check". Row lines state a figure from data ("4:00 is faster than **59%** of finishes. And yours?", "**71%** of sustained slowdowns began at 30K or later"). Doors: "All {11} tools", "All twelve chapters", "All {100} charts".

**As built, December 22, 2026 (review round 2).** The dek of /tools is "Choose a race, set your splits, and see how your finish compares." and a tool's line says what the tool does in a reader's words ("Type your 5K splits and see where you slowed", "A wristband to print with every 5K time"); bold is for a finding from the results (59%, 6% to 27%, 46%), never for a count of what a tool offers. Every chart's row has a line with its figure. /charts lists its hundred under six topic headings, and /research runs in two columns with a 144 × 72 picture. The section labels are serif h2s.

**States.** Default; hover (title underlined 1px); active (`--paper-sunk`); focus (outline on the row); visited is not styled.

---

## 6. Share (`s6-share.html`, exports `shots/sharecard-*.png`)

**Purpose.** Let a finding leave the site as a link or a picture that still reads on its own.

**Five-second message (of the card).** The figure and the sentence that completes it.

**The row.** Three equal text buttons in one ruled strip, 56px high, hairlines top, bottom and between: "Share" (system share sheet; hidden where the browser has none, leaving two), "Copy link", "Save image". No icons.

**States.** Default; pressed (`--paper-sunk`); "Copy link" → "Link copied" in `--signal-ink` for 2s, announced through `role="status"`; "Save image" → "Saving" → "Saved"; failure "Could not copy" / "Could not save".

**The cards** (night ground in both themes).
- Wide 1200×630 (link preview): kicker "{Section} · No. {1} of 100"; figure in `--night-signal`, 150px; serif sentence 40px in three short lines; plot at right with direct labels and its two axis ends; foot: mark + "Pace Notes" left, page URL right.
- Portrait 1080×1350 (Save image): the same content stacked, figure 220px, plot full width.
- Course 1200×630: "{RACE}", "{23}%", "of finishes in an average year had a sustained slowdown.", the route outline above its elevation profile, "Hopkinton" and "Boston, 26.2 mi" at the ends.

A card whose takeaway fails its guard is withdrawn (rule 13): the row then offers "Share" and "Copy link" only.

**Copy.** Note under the first use: "The picture is what a link to this page shows in a message."

**Built differently (review round 2, December 22, 2026).** Where this section and the list differ, the list is what is built.
- The card is not drawn on the page, so there is no note: under a chart it was a smaller second copy of the same picture. It is the link's image and what "Save image" hands over. On a chart page the row sits in the chart's actions, directly under the plot, with "Table N rows".
- One verb alone is a 48 px text button at the left edge, with no rules. There is no "Share this ..." kicker.
- The sentence is written for the card and begins where the figure stops; `scripts/verify-share.cjs` fails one that says the figure again. A story's card draws the story's own chart.
- The course card opens on the race's name in the serif (54 px; 80 px on the portrait card), not on a kicker: in a message a reader must know which race before the figure means anything. The profile's ends read "Start" and "Finish, 26.2 mi" on every course.
- The wide card's plot is cut to what reads at a phone's width; the portrait card keeps the full axes.
- A withdrawn chart's link shows a title-only card (theme, number, neutral title) in place of the section's card.
- **Round 3, the same day.** Every page shows the row in one form: the ruled strip, Share | Copy link | Save image. In a chart's actions "Table N rows" has its own ruled row and the strip stands directly under it. On a phone the cells are equal and fill the column; from 900 px they are at most 180 px each and start where the text starts.
- A portrait card's sentence is 60 px, one step down to 52 px only where it would run past four lines; the plot and then the figure give way, never the sentence.
- Every page that holds a guarded figure has a figure card: `/half`, `/finish-times`, `/research`, five tools and the races with finish times alone too (`lib/share-pages.ts`). A course with no route draws its slowdown share by year in the route's place.
- No label stands on a dot or a line: the generator refuses to write such a card (`OVERLAPS` in `scripts/share/cards.cjs`).
- **Round 4, December 23, 2026.** From 900 px the actions are one ruled row across the column: "Table N rows +" at the left, the verbs as plain words at the right. A lone verb has no rules. The jump to a page's tables counts them and points down. A course page has its row directly under the first screen. On a portrait card the drawing always runs from margin to margin and the figure keeps one size: a sentence is shortened before either gives way. No card has a legend or a pill. A tall route stands beside the words. The page cards draw something real.
- **Round 5, December 23, 2026.** A lone verb no longer drops its rules or stands at the left: the row has one form with one verb or three. On a phone it is a ruled strip across the column, after the table's row; from 900 px plain words at the right end. A tool's Copy link is the same row under its panel. A course page's row stands in the night panel on the way back's line (between the panel and the tabs it read as a second row of tabs). Compare your finish saves the same portrait card as every other page.
- On a portrait course card the route runs the card's width under the words; only a tall thin one stands beside them. Every course card with a profile prints its climb. A wide card with up to three bars uses the portrait card's large bars.

**Built differently (review round 3, December 22, 2026).** The row under the opening figure is the page's one share row on every research page (the stories, /finish-times, /slowdown, /half and the analyses): "Table", "Save image", and "Copy link" (or "Share") at the right end. It had stood after the last beat on some and nowhere on others. "Table" opens the tables at the foot. An analysis page has no "Table" there: its table is under its own chart.

---

## 7. Course page top (`s7-course.html`)

**Purpose.** Show one course at a glance: how often its finishes slowed, and its shape.

**Five-second message.** "Boston: 23% slowed, and here is where the hills are."

**Layout, phone (one screen, night).** Back link "Courses" (44px), the share words at its right (December 23, 2026); H1 `--t-title`; meta line; figure `--t-figure-l` with the sentence beside it; hairline; route outline 150px high with start and finish named; readout (label "Mile {20.5}", figure, unit and grade) with two 48px steppers; elevation profile 170px high with y labels (0, 250, 500 ft) and x labels (Start, 5, 10, 15, 26.2 mi); a thumb pill under the axis; "Climbs {817} ft" left, "Descends {1,281} ft" right; primary button; then the section tabs on the page ground.

**Desktop.** Two columns 5fr / 7fr on night: title, meta, figure, button left; route and profile right; tabs below, the first tab's words on the page's left edge over a full-width hairline (review round 2, December 22, 2026; until then "tabs centred below"). The title stands at the top, level with the route, and the button on the line of "Climbs" and "Descends".

**Copy** (revised December 22, 2026, review round 2; it read "{10} counted editions, {2014}–{2026} · {257,269} finishes" and "Mile {x.x}", "{33.0} km"). "{257,269} finishes, {10} editions, {2014}–{2026}"; "{23}% of finishes in an average year had a sustained slowdown"; under it "Lower than {16} of {19} other courses we compare."; readout "Mile {21}" / "{211} ft · climbing {2.8}%" (or "dropping", or "level" under 0.5%); "Climbs", "Descends"; button "Plan your {Boston}"; tabs "At a glance", "Finish times", "Elevation", "Pacing", "Slowdowns", "Goals", "Weather". In kilometres: "Km {33}", metres. The elevation is context, read from the supplied route profile; it adjusts nothing.

**Interaction.** One selection drives three things: the ring on the route, the ring and needle on the profile, and the readout. Drag the profile or the pill; steppers move one mile (one kilometre in km); Left/Right the same; Home/End to start and finish. Every place is a whole mile or kilometre. Starts at the highest whole mile from 14 to 24 where it stands 50 ft or more above the route's median height and is not level, else at the end of the steepest mile from 2 to 24, else (every mile level) at the start (December 23, 2026, review round 5; from December 22 a flatter course started at mile 13, which mostly read "level", and before that at the course's highest late point).

**States.** Profile absent for a course: its median finish by edition takes the place of the route and readout block (December 23, 2026, review round 5; until then the figure spanned the width and the panel's right side was empty); with no such line either, the figure spans the width. Steppers disabled at the ends. Loading: axes drawn, line absent.

**Accessibility.** The profile is `role="slider"` with `aria-valuetext` "Mile 21, 211 feet, climbing 1.3%". The pill has a 44×44 hit area. Route SVG `aria-hidden`; tabs are a `nav` with `aria-current`.

---

## 8. Compare your finish (`s8-compare.html`)

**Purpose.** Place one finish time among every recorded marathon finish.

**Five-second message.** "A 4:00 marathon is faster than 59% of them."

**Layout, phone.** H1; goal field (as in 2, label "Marathon finish time"); "Compared with" row (56px, value 600, "Change" link); answer: kicker "A {4:00} MARATHON IS FASTER THAN", figure `--t-figure-xl`, serif sentence; the crowd (232px high: per-minute step area from 2:00 to 7:00, faster side `--fill-quiet`, slower side ink, needle and ring at the typed time with "{41}% faster" left and "{59}% slower" right in 600, two labelled gridlines, hour ticks, a bracket under the axis for the middle half); one caption; two neighbours in a ruled pair; the course sentence and a door; badge and "Not a prediction"; share row.

**Desktop.** 5fr / 7fr: title, field, filter, course sentence and door left; answer right under a 1.5px ink rule, figure 9.5rem with the sentence beside it, crowd 300px high.

**Copy.** "Compare your finish"; "Marathon finish time"; "Compared with" / "All races · everyone · all ages" / "Change"; "A {4:00} marathon is faster than"; "{59}%"; "of {4,124,026} recorded marathon finishes."; "{41}% faster", "{59}% slower"; "{40,000} finishes a minute"; "Middle half, {3:41} to {4:52}"; "The {28,913} finishes after 7:00 are counted, not drawn."; "5 minutes quicker, {3:55}" / "faster than {64}%"; "5 minutes slower, {4:05}" / "faster than {56}%"; "The same 4:00 is ahead of {81}% of Washington’s finishes and {29}% of Valencia’s." (shown only for times the data file carries per course; otherwise absent); "Plan a race at {4:00}"; badge "Pace Notes data"; "Not a prediction".

**States.** Field as in 2. Filter sheet: race, sex, age band; a group under 100 finishes cannot be chosen and reads "Fewer than 100 finishes". Time faster than the first drawn minute or slower than 7:00: the ring pins to the edge and the nearer label is dropped. The answer block is `aria-live="polite"`, `aria-atomic`.

**Privacy.** The typed time stays on the page: not in an analytics event, not in a recorded URL.

---

## 9. Header and menu (`s9-header.html`)

**Purpose.** Say where you are and reach the five places.

**Five-second message.** "Five things I can do here."

**Header (56px, page ground, hairline below).** Mark 28px + "Pace Notes" in Fraunces 1.25rem. From 1000px: "by Andrew Kam" (`--t-label`, `--ink-3`) beside the wordmark and five nav words, Inter .9375rem 500, 44px high, 12px side padding: "Plan a race", "Find a runner", "Courses", "Research", "Tools". The current page is ink with a 2px ink underline at the header's bottom edge (`aria-current="page"`). At the right the MI / KM switch (50px pill, 44px thumbs). Under 1000px the nav words are replaced by a "Menu" word button with a two-line glyph (min 88×44).

**Menu (phones).** A bottom sheet over a scrim (`--scrim`), radius 24px top corners, raised ground: grab bar 40×4; "MENU" kicker and "Close" (44px); five rows (64px, hairlines): serif name 1.625rem left, grey hint right: "Splits and a pace card", "Search results by name" ("{4,124,026} finishes" until December 23, 2026: a count of the marathon analyses, where the page searches every result), "{804} marathons" ("{63} race pages" until December 23, 2026: a count no list on `/courses` shows), "{12} chapters, {100} charts", "{12} tools" (each count is what its page lists, in the page's noun: the races `/courses` links to and the rows of `/tools`; "{28} races" and "{11} calculators" until the review of December 19, 2026); "Distances in" with "Miles / Kilometers" (50px); six small links in two columns (44px each): "Compare your finish", "Half marathon", "About", "How we know" (the methods page's one name: its H1, the footer and every door to it; "Methods & sources" until the review of December 19, 2026), "Open data", "Privacy"; one line: "Pace Notes, by Andrew Kam. Free, nothing to sign up for."

**States.** Nav word: default `--ink-2`, hover ink, current, focus (outline, radius 10). Menu button: `aria-expanded`. Sheet: closed, opening (280ms slide from below, scrim fades 180ms), open, dragging down (follows the finger; past 30% it closes). Units: pressed state on the thumb.

**Accessibility.** The sheet is `role="dialog"`, `aria-modal`, labelled "Menu"; focus moves to "Close", is trapped, and returns to the Menu button; Escape and a scrim tap close it; the page behind is `inert`. Units switch is a group labelled "Distances in" with `aria-pressed`.

---

## 10. Changes to `docs/DESIGN_SYSTEM.md`

These are deliberate departures from the documented system and need the owner's agreement before the document is edited:

1. **Header.** The filled orange "Plan your race" button and the "Chapters" drawer are removed. Five words, current page underlined in ink, no orange. The nav appears from 1000px (documented: 1180px for the drawer breakpoint).
2. **Menu.** A bottom sheet with a hint per row, the units switch and the secondary links, replacing the documented drawer.
3. **Time entry.** One goal field (52px steppers, 4.5rem figure, forgiving parse) replaces the 44px `TimeField` steppers wherever a finish time is typed.
4. **Tools open on their inputs.** The document says no page opens on a form; Plan a race and Compare your finish now do, with the answer visible on the same screen.
5. **Selection is a ring.** The rule "Orange is the reading; a ring is you" is kept and widened: a scrubbed or stepped selection is also an ink ring. Orange never means "selected".
6. **Chart frame.** Adds the readout comparison line, the steppers, the in-sentence picker and text-only actions with the table's row count.
7. **Index row.** One shape (lead, serif title, figure line, data glyph) for tools, chapters and charts.
8. **Share.** A ruled three-verb row replaces icon buttons; cards gain a portrait size.
9. **New surfaces.** The pace-card image and its page; the Compare your finish page; the course hero as a scrubbable instrument on night; the home page's "What do you want to do?" rows and single finding frame.
10. **Home hero.** Course and Goal fields and the primary button sit in the hero under the replay.

Unchanged: tokens, the three families and their weights, dark mode, evidence badges, chapters, the replay itself.

## 11. Anti-slop checklist (for reviewers; any "no" fails the page)

1. Cover everything but the first phone screen. Can a stranger say what the page is for and what to do?
2. Is there exactly one largest thing on each phone screen, and is it the answer?
3. Count the orange. One reading per figure, one filled button per screen, none in the header?
4. Is every "you / selected" mark an open ink ring?
5. Could each number be traced to a data file? Is any figure typed into copy?
6. Does every chart have an axis title with a unit, labelled gridlines, direct labels, no legend, and a sentence for a headline?
7. Do two numbers on the same screen add up?
8. Any emoji, gradient, glow, glass, drop-shadowed card, illustration, or icon that carries no meaning? (Allowed marks: chevrons, arrows on doors, the pause control, the two-line menu glyph.)
9. Any hero-plus-three-cards layout, any row of equal boxes that are not data?
10. Any sentence that could sit on another product's site? Any advice, promise or cause? Any word from the banned list, or a release tag or date?
11. Any methods, source or coverage text outside `/methodology`?
12. Phone: every target 44×44 or larger, every input 16px or larger, no sideways scroll at 360, 390 and 430?
13. Light and dark both read, with no text under 4.5:1?
14. Does the page work with the keyboard alone, and read sensibly with the charts replaced by their text alternatives?
15. With reduced motion on, is anything still moving?
16. Is every serif headline Fraunces at optical size auto, with at most one italic phrase?

## 12. Counts the build must supply

The mockups type these strings; the build must read them from data: "12 chapters" / "twelve chapters", "11 tools" / "11 calculators", "Chart 1 of 100" / "100 charts", the chapter positions in index rows, and "Hopkinton" as Boston's start name. The pace card's safe area (y 540 to 1700) is an estimate from common lock-screen layouts and has not been tried on a device. The home replay in the mockup is a still frame.

## 13. Departures

Dated notes of where the built page differs from the sections above, which stay as written.

**December 22, 2026 (review round 2, sections 2 and 3).** Each was found by reviewers reading the built page as a first-time visitor.

- *Course select:* no route outline at its left. At 40 × 24 px it read as a scribble.
- *Actions:* directly under the card and its basis at every width, not after the table on a phone, so the pace card is found before ten rows of splits. "An image for your lock screen" sits under its button; "Wristband options" and "Copy link" share one row.
- *Table at even pace:* no Pace column. Ten equal paces said nothing; "9:09 every mile" stands over the table. The pace card's image does the same, with larger clocks.
- *Slowest miles:* a sentence over the table names them.
- *Data panel:* "9% of 14,799 Boston finishes that were on 4:00 pace through 20K went on to make 4:00." and, under the strip, what a ring is.
- *Pace card page:* the kicker ("Plan a race · Boston · 4:00") and the caption under the phone are gone, since the picture carries both; the dek is one line, "For your lock screen: find the next mat, read the clock." On desktop it is a centred dialog with both looks whole, not a drawer that cut the card.

**December 22, 2026 (review round 3, section 8).** Compare your finish on desktop.

- *No ink rule* over the answer column, or under the title: the page starts as its sibling, the planner, does.
- *The door* stands at the foot of the left column and names a chosen race; the course sentence's place holds the same time in the wider group when the comparison is narrowed.
- *Under the picture:* "Also counted: {28,913} finishes outside 2:00 to 7:00."
- *Near an edge* both shares stand on the ring's open side.

**December 22, 2026 (review round 3, section 9 and the information pages).**

- *Menu from 600 to 999 px:* not a sheet. A 420 px panel hangs from the header at the right gutter, Close stands where the Menu button was, there is no grab bar, and the header stays clear of the scrim. On a phone on its side the rows are 48 px and the panel scrolls inside.
- *Menu under 360 px:* a row's hint under its name, "Distances in" over its switch.
- *Footer:* the menu's six small links and "Request an analysis", all seven from 1000 px (there is no menu there); four under it. The current page is underlined. (December 26, 2026: over the brand line, the row to @run_with_kam on Instagram; [website architecture](../../WEBSITE_ARCHITECTURE.md#the-follow-row-december-26-2026).)
- *Way back:* always the page's parent, never the page before it in the chain. A place the menu names has none, except the planner, which is also a row of Tools.
- *Information pages* end on their last section, with no "Read the research" under a rule. `/about` uses both columns on desktop.

**December 22, 2026 (review round 3, sections 2 and 3).** Where a line here and one of round 2's disagree, this is what is built.

- *Table:* one table at every basis and course, so the Pace column is back at even pace and "9:09 every mile" is gone. The words are a runner's: "Every 5K / Every mile", "Distance".
- *Ground, every mile:* a bar up or down from a centre line on one scale, beside the signed feet. A mile's sliver was all but flat.
- *Slowest miles:* "Mile 21 is the slowest, at 9:42. Then 17 and 18 at 9:28.", over the every-mile list alone.
- *Actions:* on a phone, Save pace card, then "Print wristband" and "Copy link" as text on one line; on desktop the two buttons over one line, what the card is for and Copy link. "Wristband options" stands under the table.
- *Course:* its label is in the box, as on the home form, with one line under "Any course" that counts the courses with hills.
- *Strip:* what it plots is its title, courses are filled quiet dots (an open ring is the reader's own mark, 0.2), the average's tick runs down to its label, and "Not a prediction." stands alone under it.
- *Pace card:* clocks in proportional figures, the first column "Distance", and a save button that names the look.
- *Foot:* the shared one, two ruled rows and the end strip.

### Built differently: charts, stories and /half (review round 4, December 23, 2026)

- *Chart page headlines:* one claim, one figure, 72 characters at most (`HEAD_MAX` in `lib/charts/text/page-heads.ts`), so three lines at the narrow column's size; the second figure is a line under it. The full takeaway stays on the card, the caption, the description and the figure's label. `verify-charts` checks the length, the figure and the words.
- *Labelled bars:* up to 12 bars print their values and have no readout or steppers (this widens the six-bar rule for bars; columns keep six). A ranked scale names its ends in words ("Front of the field", "Back of the field").
- *Bars:* square everywhere, and opaque over the gridlines.
- *Tablet:* the chart page's headline follows `--t-h2` from 600 to 900 px, then 28 to 34 px in the narrow left column, whichever keeps three lines.
- *Tables:* one row under the figure, "Tables" and their count, or a lone table with its rows ("Table 9 rows"), and a down arrow; the first click opens the fold, scrolls to it and focuses it (e2e s1).
- *Openers:* a story's figure and words stand left and its small chart right from 900 px, as on /slowdown; only a plot with its own readout runs full width. /finish-times opens on its 99 dots, those past 4:00 orange with their share.
- *Rail and beats:* one 2 px bar marks the current row, the page's own until its first beat (no opener is a beat of its own, /half aside, which has no page row); beats stand 64 to 96 px apart (`--beat-gap`) on every page.
- *Numbers:* every figure in the figure face is tabular and lining, with a half-size sign (%, ×) from 28 px up.

**December 23, 2026 (review round 4, section 8).** Compare your finish. Where a line here and one above disagree, this is what is built.

- *The door* follows the last line of the left column (24 px), and spare height falls under it; at the foot of the column it stood alone under a hole.
- *A time faster than every recorded finish* has a sentence in place of the share ("No recorded marathon is this fast.") and a door to `/half`.
- *At an end of the scale* one counted sentence stands where the course line does ("{n} recorded finishes took 6:30 or longer.").
- *The course sentence* keeps each share on one line with its course: "The same 4:00 is ahead of / 86% of finishes in Los Angeles / and 29% in Valencia."
- *The bracket* is "Middle 50% of finishes, {3:41} to {4:52}", with no tick for the median.
- *The goal field*, emptied and left, takes its last time back with no message.

**December 23, 2026 (review round 4, section 9 and the information pages).**

- *Units switch:* the chosen side is a flat pill in a 1 px edge, with no shadow, in the header, the menu and every segmented control.
- *Find a runner* in the menu and on the 404 says what the page does, "Search results by name".
- *Door rows:* one look on every page, a serif name, one grey line, one grey arrow.

**December 23, 2026 (review round 5, section 9, home and the information pages).** Where a line here and one above disagree, this is what is built.

- *Find a runner*'s hint is "Search by name", so the menu's five rows keep to one line, 64 px each, from 360 px (60 px where the window is 660 px high or less, so the last line shows).
- *Courses* has one count at every door (menu, home, 404, the doors at the foot of the index pages): the marathons of the race list, "{804} marathons", the number its search opens with. The home row's line is "Each race year by year, some with hills, weather and pacing".
- *About*'s rows say what is behind each link, never its title again.
- *The first line* stands 12 px under the H1 on every page (`--title-gap`), line height 1.5.
- *How we know*: fold titles in plain words; Data opens on "Where the data comes from" and "How many races and finishes".
- *Spelling* is American in visible copy; a source's own words and data field names stay as they are.

**December 23, 2026 (review round 5, the index pages, the stories and the analyses).**

- *Chapters:* one number, 1 to 12, in plain grey, on `/research` and over a chapter's page ("Chapter 5 · After 30K"). The mat plates of section 5 and its mockup (START, 5K, 20K, 30K, 40K, FINISH) are gone: beside "Chapter 05" a first-time reader met two counts for one list. `/stories` and `/analyses` rows carry no chapter number.
- *Chart titles* are at most 40 characters or so, two lines, never one word alone on the second; the 96 px glyph stays.
- *Pacing types:* the H1 names the two commonest types and says what they are in plain words ("Most finishes were *Gentle faders or Metronomes*, the pacing types that slowed least."; December 24, 2026: until then "Most finishes held an *even pace or slowed gently*.", a second meaning of "even pace" beside chart 34's), the figure is the sum of the two shares as the list prints them, and each type says under its name what it looks like.
- *Analyses* open as a story does, on paper; the night ground is the Next card's alone. A chart across the column has no rule over it, on a story or an analysis.
- *"Seen again"* is two dots on one 0 to 50% line; *the replay's* first finisher is Home's orange dot and words.
- */half/races* opens on one row from 1000 px: the search, "Show all", the table; its group headings are the index pages' 26 px.
