/*
 * Time entry: the one reader every time field uses (lib/tools/time.ts readTime, on parseDuration and lib/keypad.ts
 * digitsToClock), the one message and step, and the one field (components/tools/TimeField.tsx). Pure functions and a
 * static render; no data files.
 *
 *   node scripts/verify-time-input.cjs              the decision table, the tools' readers, the field's markup, the sources
 *   node scripts/verify-time-input.cjs --self-test  proves the table fails for the reader as it was before December 18, 2026
 *                                                   (digits alone as a count of minutes)
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
const ts = require('typescript');

for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolveFilename.call(this, request.startsWith('@/') ? path.join(__dirname, '..', request.slice(2)) : request, ...args);
};
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const time = require('../lib/tools/time.ts');
const keypad = require('../lib/keypad.ts');
const plan = require('../lib/tools/plan.ts');

const hms = (text) => text.split(':').map(Number).reduce((total, part) => total * 60 + part, 0);
const MARATHON = { context: 'marathon', min: 5400, max: 28800 };
const HALF = { context: 'half', min: 3300, max: 14400 };
const FIVE_K = { context: 'short', min: 750, max: 7500 };
const TEN_K = { context: 'short', min: 1500, max: 15000 };
const PACE = time.paceRange('mi');

/**
 * The decision table: [field, typed, the time taken ("h:mm:ss") or the problem]. A time is whole seconds inside the
 * field's range; 'range' is readable but outside it; 'unreadable' and 'empty' are what they say.
 */
const TABLE = [
  // A marathon goal, 1:30 to 8:00. Digits alone are the clock they stand for, never a count of minutes.
  [MARATHON, '4', '4:00:00'], [MARATHON, '345', '3:45:00'], [MARATHON, '400', '4:00:00'], [MARATHON, '130', '1:30:00'],
  [MARATHON, '800', '8:00:00'], [MARATHON, '210', '2:10:00'], [MARATHON, '0345', '3:45:00'], [MARATHON, '33000', '3:30:00'],
  [MARATHON, '34530', '3:45:30'], [MARATHON, '034530', '3:45:30'],
  // One or two digits are the first group; as hours "90" is no marathon, as minutes it is 1:30, the only reading in range.
  [MARATHON, '90', '1:30:00'], [MARATHON, '95', '1:35:00'],
  // Outside the range: the hours reading is what the field says it read.
  [MARATHON, '1030', 'range'], [MARATHON, '1', 'range'], [MARATHON, '9', 'range'], [MARATHON, '45', 'range'], [MARATHON, '120', 'range'],
  [MARATHON, '0:04', 'range'], [MARATHON, '9:00', 'range'], [MARATHON, '8:00:01', 'range'], [MARATHON, '1:29:59', 'range'],
  // No clock has 90 minutes or 75 seconds; seven digits are no time.
  [MARATHON, '390', 'unreadable'], [MARATHON, '34575', 'unreadable'], [MARATHON, '1234567', 'unreadable'], [MARATHON, 'abc', 'unreadable'],
  [MARATHON, '', 'empty'], [MARATHON, '  ', 'empty'],
  // The forms with punctuation read as they always did.
  [MARATHON, '3:45', '3:45:00'], [MARATHON, '3:45:30', '3:45:30'], [MARATHON, '3.45', '3:45:00'], [MARATHON, '3,45', '3:45:00'],
  [MARATHON, '3h45', '3:45:00'], [MARATHON, '3h 45m', '3:45:00'], [MARATHON, '3:5h', '3:30:00'], [MARATHON, '3.45.30', '3:45:30'],
  // A half marathon, here 0:55 to 4:00: hours first, minutes when only they are in range.
  [HALF, '130', '1:30:00'], [HALF, '2', '2:00:00'], [HALF, '90', '1:30:00'], [HALF, '15500', '1:55:00'], [HALF, '5930', '0:59:30'],
  [HALF, '59:30', '0:59:30'], [HALF, '1:55', '1:55:00'], [HALF, '45', 'range'], [HALF, '5', 'range'],
  // A short race: minutes first, hours when only they are in range.
  [FIVE_K, '25', '0:25:00'], [FIVE_K, '2230', '0:22:30'], [FIVE_K, '22:30', '0:22:30'], [FIVE_K, '100', '1:00:00'], [FIVE_K, '5', 'range'],
  [TEN_K, '45', '0:45:00'], [TEN_K, '4530', '0:45:30'], [TEN_K, '105', '1:05:00'], [TEN_K, '10530', '1:05:30'],
  // A pace per mile, 3:00 to 32:00: minutes and seconds, never hours.
  [PACE, '845', '0:08:45'], [PACE, '8', '0:08:00'], [PACE, '10', '0:10:00'], [PACE, '1030', '0:10:30'], [PACE, '8:45', '0:08:45'],
  [PACE, '8.5', '0:08:30'], [PACE, '8.05', '0:08:05'], [PACE, '90', 'range'], [PACE, '2', 'range'], [PACE, '34530', 'range'], [PACE, '875', 'unreadable'],
];

function runTable(readTime) {
  let checks = 0;
  for (const [field, typed, expected] of TABLE) {
    const reading = readTime(typed, field);
    const got = reading.problem ?? time.formatDuration(reading.seconds, true);
    assert.equal(got, expected, `${field.context} field, typed "${typed}"`);
    if (reading.problem === null) assert.ok(Number.isInteger(reading.seconds) && reading.seconds >= field.min && reading.seconds <= field.max && reading.read === reading.seconds);
    else assert.equal(reading.seconds, null, `"${typed}" gives no time`);
    if (expected !== 'range' && /^\d/.test(expected)) assert.equal(hms(expected), reading.seconds);
    checks += 1;
  }
  return checks;
}

if (process.argv.includes('--self-test')) {
  // The reader as it was: digits alone are minutes ("345" is 5:45, "4" is 0:04). The table must refuse it.
  const old = (text, field) => {
    const bare = /^\d+$/.test(text.trim()) ? Number(text) * 60 : null;
    if (bare === null) return time.readTime(text, field);
    return bare >= field.min && bare <= field.max ? { seconds: bare, read: bare, problem: null } : { seconds: null, read: bare, problem: 'range' };
  };
  assert.throws(() => runTable(old), /typed "(4|345)"/, 'the decision table fails for digits read as minutes');
  assert.deepEqual([old('345', MARATHON).seconds, old('400', MARATHON).seconds], [20700, 24000]);
  console.log('Time entry self-test: the decision table refuses digits read as minutes (345 as 5:45).');
  process.exit(0);
}

let checks = runTable(time.readTime);

// ---- digits alone, as the clock they stand for
assert.deepEqual(['4', '90', '345', '1030', '34530', '034530', '1234567', '3:45', '', 'abc'].map(keypad.digitsToClock),
  ['4:00', '90:00', '3:45', '10:30', '3:45:30', '03:45:30', null, null, null, null]); checks += 1;
assert.equal(time.digitsToClock, keypad.digitsToClock, 'lib/tools/time.ts re-exports the one helper'); checks += 1;
// The same reading as the clock typed with its colons, in both modes, for every digit string of the table.
for (const [, typed] of TABLE) {
  const clock = keypad.digitsToClock(typed);
  if (clock === null) continue;
  for (const mode of ['race', 'pace']) assert.equal(time.parseDuration(typed, mode), time.parseDuration(clock, mode), `${typed} reads as ${clock} (${mode})`);
  checks += 1;
}
assert.deepEqual([time.parseDuration('345'), time.parseDuration('4'), time.parseDuration('845', 'pace'), time.parseDuration('8', 'pace')], [13500, 14400, 525, 480]); checks += 1;
// A decimal is still minutes: only digits alone changed.
assert.deepEqual([time.parseDuration('8.5', 'pace'), time.parseDuration('45:5'), time.parseDuration('3:5')], [510, 2730, 210]); checks += 1;
// Time of day: three or four digits are the clock.
assert.deepEqual(['941', '0941', '9', '2005', '941 am'].map(time.parseClock), [34860, 34860, 32400, 72300, null]); checks += 1;

// ---- the planner's goal, the message and the step
assert.deepEqual(['345', '400', '4', '34530', '90', '3:45'].map((t) => plan.readPlanGoal(t).seconds), [13500, 14400, 14400, 13530, 5400, 13500]); checks += 1;
for (const bad of ['abc', '0:04', '9:00', '', '1030']) { const r = plan.readPlanGoal(bad); assert.equal(r.seconds, null); assert.equal(r.problem, 'Enter a time from 1:30 to 8:00.'); checks += 1; }
assert.deepEqual([plan.MARATHON_GOAL.min, plan.MARATHON_GOAL.max], [5400, 28800]); checks += 1;
const hm = (s) => time.formatHM(s);
assert.equal(time.timeProblem({ min: 5400, max: 28800, format: hm, result: 'plan', kept: true }), 'Enter a time from 1:30 to 8:00. Showing your last valid plan.');
assert.equal(time.timeProblem({ min: 5400, max: 28800, format: hm, kept: false }), 'Enter a time from 1:30 to 8:00.');
assert.equal(time.timeProblem({ what: 'pace', ...PACE, format: (s) => time.formatDuration(s), result: 'splits', kept: true }), 'Enter a pace from 3:00 to 32:00. Showing your last valid splits.'); checks += 3;
const at = { min: 5400, max: 28800, start: 14400 };
assert.deepEqual([time.stepTime(14400, 300, at), time.stepTime(14400, -300, at), time.stepTime(12750, 300, at), time.stepTime(12750, -300, at)], [14700, 14100, 12900, 12600]);
assert.deepEqual([time.stepTime(28800, 300, at), time.stepTime(5400, -300, at), time.stepTime(28700, 300, at), time.stepTime(null, 300, at), time.stepTime(null, -300, at)], [28800, 5400, 28800, 14400, 14400]); checks += 2;
// A tool's own reader keeps the field's emptiness and range.
assert.deepEqual([time.readWith(() => 100, '1:40', { min: 60, max: 200 }).seconds, time.readWith(() => 100, '1:40', { min: 120, max: 200 }).problem,
  time.readWith(() => null, 'x', { min: 0, max: 1 }).problem, time.readWith(() => 1, ' ', { min: 0, max: 1 }).problem], [100, 'range', 'unreadable', 'empty']); checks += 1;

// ---- the tools' own readers, all on parseDuration: digits read the same there
const splitTool = require('../components/tools/SplitCheck.tsx');
const predictorTool = require('../components/tools/Predictor.tsx');
const projectorTool = require('../components/tools/Projector.tsx');
const guide = require('../lib/personalized.ts');
const archetype = require('../lib/pacing-type.ts');
assert.deepEqual([splitTool.parseMatTime('2550', null, true), splitTool.parseMatTime('14554', 4746, true), splitTool.parseMatTime('40331', 13752, true), splitTool.parseMatTime('4', 13752, true)], [1550, 6354, 14611, 14400]); checks += 1;
assert.deepEqual([predictorTool.parseRaceTime('15500', 21.0975), predictorTool.parseRaceTime('155', 21.0975), predictorTool.parseRaceTime('2230', 5), predictorTool.parseRaceTime('345', 42.195),
  predictorTool.parseRaceTime('4', 42.195), predictorTool.parseRaceTime('545', 1.609344), predictorTool.parseRaceTime('45', 10)], [6900, 6900, 1350, 13500, 14400, 345, 2700]); checks += 1;
assert.deepEqual([projectorTool.parseElapsed('2453'), projectorTool.parseElapsed('22130'), projectorTool.parseElapsed('221')], [1493, 8490, 8460]); checks += 1;
assert.deepEqual([guide.parseMinutes('345'), guide.parseMinutes('4'), guide.parseElapsed('23000'), guide.parseElapsed('230'), guide.parseSection('2130')], [225, 240, 9000, 9000, 1290]); checks += 1;
assert.deepEqual([archetype.parseClock('2530'), archetype.parseClock('14554'), archetype.parseClock('40331')], [1530, 6354, 14611]); checks += 1;
// The ranges the tools give their fields.
assert.deepEqual(predictorTool.raceRange(5), { context: 'short', min: 750, max: 7500 });
assert.equal(predictorTool.raceRange(42.195).context, 'long');
assert.deepEqual(projectorTool.elapsedRange(25), { context: 'long', min: 3000, max: 30000 });
assert.deepEqual([time.paceRange('km'), time.paceRange('mi')], [{ context: 'pace', min: 120, max: 1200 }, { context: 'pace', min: 180, max: 1920 }]); checks += 4;

// ---- the field's markup (a static render: what the page holds before any key)
{
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const TimeField = require('../components/tools/TimeField.tsx').default;
  // 2026-12-22 (review round 2): one goal field on every goal tool (GoalField.tsx, the `big` form), stepping one minute;
  // the tools' second drawing of it (`.tool-goal`, five-minute steps, "Goal finish time") is gone.
  const GoalField = require('../components/tools/GoalField.tsx').default;
  const goal = renderToStaticMarkup(React.createElement(GoalField, { id: 'g', value: 14400, onChange() {}, className: 'plan-goal' }));
  assert.match(goal, /^<div class="goalfield plan-goal"><div class="goalfield-top"><label for="g">Goal time<\/label><span>hours : minutes<\/span><\/div>/, 'the label leads, with the figure\'s groups');
  assert.match(goal, /<button type="button" aria-label="One minute quicker"><span aria-hidden="true">−<\/span><\/button><input id="g" inputMode="decimal" autoComplete="off" spellCheck="false" enterKeyHint="done" placeholder="4:00" aria-describedby="g-hint" value="4:00"\/>/i, 'the − button, then a labelled input with a numeric keypad, described by its hint');
  assert.match(goal, /<button type="button" aria-label="One minute slower"><span aria-hidden="true">\+<\/span><\/button><\/div>/, 'the + button closes the row');
  // 2026-12-19: one hint wording on every goal field (the planner's); the range is in the message. 2026-12-23 (review
  // round 5): "Type a time like 3:45 or 345"; it was "Type 4, 345 or 3:59:30", which did not say what 4 or 345 stand for.
  assert.match(goal, /<p class="goalfield-hint" id="g-hint">Type a time like 3:45 or 345<\/p>/, 'the hint says what is taken');
  assert.match(goal, /<span class="sr-only" role="status"><\/span>/, 'the polite live region is in the page, empty');
  assert.doesNotMatch(goal, /aria-invalid/, 'a value from the parent is never flagged');
  // The ends of the range: the button that would leave it is aria-disabled, never removed.
  const atMax = renderToStaticMarkup(React.createElement(GoalField, { value: 28800, onChange() {} }));
  assert.match(atMax, /aria-label="One minute slower" aria-disabled="true"/); assert.doesNotMatch(atMax, /quicker" aria-disabled/);
  // Text from a link that the field cannot use shows in the field, flagged, with the range.
  const linked = renderToStaticMarkup(React.createElement(TimeField, { id: 'r', label: 'Goal', value: null, rejected: '9:00', onChange() {}, ...plan.MARATHON_GOAL, format: time.formatHM, result: 'plan' }));
  assert.match(linked, /aria-invalid="true" aria-describedby="r-hint" value="9:00"/); assert.match(linked, /<p class="tool-field-hint is-error" id="r-hint">Enter a time from 1:30 to 8:00\./);
  assert.doesNotMatch(linked, /last valid/, 'with no time in use there is no last valid result to name');
  // 2026-12-19 (review round 1): the goal field (`big`) shows the time in use as its placeholder, so an emptied field is not blank.
  const bigField = renderToStaticMarkup(React.createElement(TimeField, { id: 'b', big: true, label: 'Goal time', value: 14400, onChange() {}, ...plan.MARATHON_GOAL, format: time.formatHM, step: 60 }));
  assert.match(bigField, /placeholder="4:00"[^>]*value="4:00"/, 'the goal field keeps its time as a placeholder'); checks += 1;
  // 2026-12-23 (review round 4): emptied, it is not a wrong entry: no message, and its time comes back when it is left.
  { const source = read('components/tools/TimeField.tsx');
    assert.match(source, /const kept = \(problem: string \| null\) => big && !optional && value !== null && problem === 'empty';/, 'the goal field, emptied, keeps its time');
    assert.match(source, /\|\| kept\(reading\.problem\);/); assert.match(source, /else if \(kept\(r\.problem\) && value !== null\) \{ setText\(show\(value\)\); setOwn\(false\); \}/); checks += 1; }
  const paceField = renderToStaticMarkup(React.createElement(TimeField, { label: 'Pace per mile', value: 525, onChange() {}, ...PACE }));
  assert.match(paceField, /value="8:45"/); assert.doesNotMatch(paceField, /<button/, 'no step, no buttons');
  checks += 12;
}

// ---- the sources: one field, one reader
{
  const tools = fs.readdirSync(path.join(root, 'components/tools')).filter((f) => f.endsWith('.tsx'));
  for (const file of tools) {
    const source = read(`components/tools/${file}`);
    assert.doesNotMatch(source, /\bDurationField\b/, `${file}: the old field is gone`);
    // A tool's time inputs are TimeFields; the only bare time inputs left are the split check's nine boxes.
    if (file !== 'TimeField.tsx' && file !== 'SplitCheck.tsx') assert.doesNotMatch(source, /keypadInput\(/, `${file}: a time input outside TimeField`);
    checks += 1;
  }
  const field = read('components/tools/TimeField.tsx');
  assert.match(field, /readTime\(typed, range\)/); assert.match(field, /timeProblem\(/); assert.match(field, /stepTime\(/);
  assert.match(field, /inputMode="decimal"/); assert.match(field, /role="status"/);
  // The home form's range is the planner's (it does not load the planner's library), and its words are the planner's.
  const home = require('../lib/home.ts');
  // 2026-12-23 (site-ten review round 4): two messages, each led by its reason: the planner's limits for a time it read
  // outside them, the planner's hint for text that is no time. Until then one sentence held both.
  assert.deepEqual(home.HOME_GOAL_PROBLEMS, { range: 'Goals run from 1:30 to 8:00.', unread: 'Type a time like 3:45 or 345.' });
  // The two examples are one time, and the forms the hint no longer names are still read.
  assert.deepEqual(['3:45', '345', '4', '3:59:30'].map((t) => plan.readPlanGoal(t).seconds), [13500, 13500, 14400, 14370]);
  assert.equal(home.HOME_GOAL_PROBLEMS.unread, `${plan.GOAL_HINT}.`);
  assert.match(read('components/home/HomeDoors.tsx'), /problemWords=\{HOME_GOAL_PROBLEMS\}/);
  assert.match(read('components/home/PlanFormUnits.tsx'), /mark\(read === null \? 'unread' : 'range'\)/);
  for (const [text, why] of [['1:00', 'range'], ['100', 'range'], ['9:00', 'range'], ['abc', 'unread']]) {
    const r = plan.readPlanGoal(text);
    assert.equal(r.seconds, null, text); assert.equal(r.read === null ? 'unread' : 'range', why, text); checks += 1;
  }
  assert.match(read('components/home/PlanFormUnits.tsx'), new RegExp(`min: ${plan.PLAN_GOAL_MIN_S}, max: ${plan.PLAN_GOAL_MAX_S} `));
  // Every goal tool takes its goal through the one goal field, which holds the marathon range and steps one minute
  // (December 22, 2026: until then three tools drew their own, in five-minute steps). The course chooser alone passes its
  // own range and five-minute step, its data's grid.
  { const planner = read('components/tools/RacePlan.tsx'), field = read('components/tools/GoalField.tsx');
  // 2026-12-23 (review round 5): the planner's field says which distance it plans.
    assert.match(planner, /<GoalField className="plan-goal" label="Marathon goal time" value=\{goal\} onChange=\{setGoal\}/, 'RacePlan.tsx'); assert.match(field, /<TimeField big [^>]*\{\.\.\.MARATHON_GOAL\}/, 'GoalField.tsx');
    assert.match(field, /export const GOAL_FIELD_STEP_S = 60;/); assert.match(field, /step=\{GOAL_FIELD_STEP_S\}/); }
  for (const file of ['PaceBand.tsx', 'WeatherMatch.tsx', 'CourseChooser.tsx', 'CompareFinish.tsx']) { const source = read(`components/tools/${file}`); assert.match(source, /<GoalField [^>]*value=/, file); assert.doesNotMatch(source, /tool-goal"|<TimeField big/, file); }
  // Time fields are 16 px or more, so iOS does not zoom the page on focus.
  const css = read('app/styles/pages/tools/tools.css');
  assert.match(css, /\.tool-page \.tool-field input:not\(\[type='checkbox'\]\)[^{]*\{[^}]*font-size: (?:1rem|var\(--t-body\)|16px|1\.\d+rem)/, 'tool inputs are at least 16 px');
  assert.match(css, /\.tool-page \.tool-stepper > button \{ width: 44px; min-height: 44px; height: 44px;/, 'the − and + buttons are 44 px');
  checks += 10;
}

console.log(`Time entry verified: ${checks} checks (the decision table's ${TABLE.length} rows, the tools' readers, the field's markup).`);
