import type { CityData, PersonalCohort, PersonalSummary } from './personalized-types';
import type { Profile } from './personalized-catalog';
import { MARATHON_SECTION_ENDS } from './section-labels';
import { bars, buildGuide, candidates, change, chooseCohort, clock, comparisonLabel, count, fmt, percentUnder, widening, type GuideAnswer, type RestOfGuide } from './personalized';

/**
 * The guide's answers that no explorer redraws in the browser (opening, downhill start, courses, weather, returning to a
 * course). Server only: buildGuide (lib/personalized.ts) ships with every analysis page, and these did too (December 24,
 * 2026).
 */
const rest: RestOfGuide = (answer, use, data, summary, profile) => {
  const target = profile.goal;
  if (answer.id === 'opening' || answer.id === 'downhill') {
    const cohort = chooseCohort(data, profile, c => Object.values(c.openings).filter(row => answer.id === 'downhill' || percentUnder(row, target) !== null).length >= 2);
    if (!cohort) return answer;
    const groups = ['Faster opening', 'Similar opening', 'Slower opening'].filter(g => cohort.openings[g] && (answer.id === 'downhill' || percentUnder(cohort.openings[g], target) !== null));
    const n = groups.reduce((sum, group) => sum + cohort.openings[group].n, 0);
    use(cohort); answer.sample = undefined;
    const rows = groups.map(label => ({ label, value: answer.id === 'opening' ? percentUnder(cohort.openings[label], target) : cohort.openings[label].late, n_value: cohort.openings[label].n }));
    if (answer.id === 'opening') {
      answer.answer = groups.map(group => `${group.replace(' opening', ' openings')}: ${fmt(percentUnder(cohort.openings[group], target))}% finished below ${clock(target * 60)}`).join('. ') + '.';
      answer.detail = `Opening pace is compared with each runner’s earlier recorded best, not a known declared goal. ${count(n)} finishes are represented across the displayed groups; each group has its own denominator.`;
      answer.charts = [bars('Finishes strictly below your threshold', '%', rows)];
    } else {
      const early = data.terrain.filter(t => t.end === 5 || t.end === 10);
      const descent = early.length === 2 && early.reduce((sum, t) => sum + t.net, 0) < 0;
      const late = `Median late pace change: ${groups.map(group => `${group.replace(' opening', ' openings').toLowerCase()} ${fmt(cohort.openings[group].late)}%`).join(', ')}.`;
      answer.answer = descent ? `The first 10 km has a net descent of ${fmt(-early.reduce((sum, t) => sum + t.net, 0))} m. ${late}` : `No downhill start is shown for this selection. ${late}`;
      answer.detail = groups.map(group => `${group}: ${fmt(cohort.openings[group].late)}% median late pace change`).join('; ') + '. Positive means slower over the final 12.195 km than the 5–20 km baseline. This does not establish a downhill effect.';
      answer.charts = [bars('Late pace change by opening group', '% pace', rows)];
    }
  } else if (answer.id === 'courses') {
    let rows: PersonalSummary['courses'] = [];
    for (const key of candidates(profile)) {
      const [age, gender, prior] = key.split('|');
      rows = summary.courses.filter(row => row.age === age && row.gender === gender && row.prior === prior);
      if (rows.length >= 2) break;
    }
    if (rows.length < 2) return answer;
    rows.sort((a, b) => a.values[1] - b.values[1]);
    answer.comparison = comparisonLabel('Each course', rows[0]); answer.widened = widening(profile, rows[0]);
    answer.answer = `${rows[0].city} has the lowest median finish-time change relative to earlier recorded bests among these ${rows.length} comparable course groups: ${fmt(rows[0].values[1])}%.`;
    answer.detail = 'Below zero means faster than the earlier benchmark. The 10th–90th percentile range describes outcome variation. Course, field selection, fitness changes and conditions remain mixed together.';
    answer.charts = [bars('Outcome and spread by course', '% change', rows.map(r => ({ label: r.city, low: r.values[0], value: r.values[1], high: r.values[2], n_low: r.n, n_value: r.n, n_high: r.n })), [{ key: 'low', label: '10th percentile' }, { key: 'value', label: 'Median' }, { key: 'high', label: '90th percentile' }])];
  } else if (answer.id === 'weather') {
    const cohort = chooseCohort(data, profile, c => c.weather.length >= 2) || chooseCohort(data, profile, c => c.weather.length > 0);
    if (!cohort) return answer;
    use(cohort); answer.sample = undefined;
    const bands = ['Below 10°C', '10–14.9°C', '15–19.9°C', '20°C or warmer'];
    const weather = [...cohort.weather].sort((a, b) => bands.indexOf(a.band) - bands.indexOf(b.band));
    const low = weather.reduce((a, b) => b.value < a.value ? b : a), high = weather.reduce((a, b) => b.value > a.value ? b : a);
    answer.answer = weather.length > 1 ? `Across ${weather.length} start-temperature bands, median finishes ranged from ${change(low.value)} (${low.band}) to ${change(high.value)} (${high.band}) than the same runners’ earlier bests.`
      : `The median finish was ${change(weather[0].value)} ${Math.abs(weather[0].value) < 0.05 ? 'as' : 'than'} the same runners’ earlier best.`;
    answer.detail = weather.map(w => `${w.band}: ${fmt(w.value)}% average of edition medians (${w.editions} editions)`).join('; ') + '. Values compare finishes with earlier recorded bests, not the visitor’s chosen target. Every edition has equal weight.';
    answer.charts = [bars('Performance relative to earlier best, by start-hour temperature', '% change', weather.map(w => ({ label: w.band, value: w.value, n_value: w.n })), undefined, 'At least three editions and 100 finishes per band. This does not isolate a temperature penalty.')];
  } else if (answer.id === 'return') {
    const cohort = chooseCohort(data, profile, c => !!c.repeat); if (!cohort) return answer;
    const row = cohort.repeat!; use(cohort, row);
    answer.answer = `Across ${count(row.n)} same-course pairs, the later finish averaged ${fmt(Math.abs(row.finish_change))} minutes ${row.finish_change < 0 ? 'faster' : 'slower'}.`;
    answer.detail = 'Both appearances are normalized to their own marathon average. These paired changes can reflect fitness, conditions and route changes as well as familiarity. They are not selected by the visitor’s target.';
    answer.charts = [{ title: 'How the same runners distributed their pace', unit: '% pace', xLabel: 'Section end (km)', xNumeric: true, kind: 'line', sectionEnds: MARATHON_SECTION_ENDS,
      rows: MARATHON_SECTION_ENDS.map((end, i) => ({ label: end, previous: row.previous[i], current: row.current[i], n_previous: row.n, n_current: row.n })), series: [{ key: 'previous', label: 'Earlier appearance' }, { key: 'current', label: 'Later appearance' }] }];
  }
  return answer;
};

/** Every question of the guide, answered for one course and profile. */
export const buildWholeGuide = (data: CityData, summary: PersonalSummary, profile: Profile): GuideAnswer[] => buildGuide(data, summary, profile, rest);
