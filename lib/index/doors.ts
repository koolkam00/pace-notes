/**
 * The doors at the foot of the index pages (components/ui/Doors.tsx): each list's name and one short line of what is
 * behind it. Every count is read here from what the page lists; none is typed. The Courses door gives the menu's own words for it ("804 marathons", lib/menu.ts),
 * the number the search on /courses opens with, so one place has one size at every door and on arrival (December 23,
 * 2026, review round 5; "63 races", those with a page of their own, for a round before). The planner's door has no
 * count: its 28 courses beside those marathons read as a second size for one thing. scripts/verify-index.cjs recounts them.
 */
import { CHAPTERS, listedAnalyses, livePages } from '@/lib/chapters';
import { CATALOG } from '@/lib/charts-server';
import { THEME_NAMES } from '@/lib/charts/types';
import { menuHints } from '@/lib/menu';
import { countWord } from '@/lib/nuggets/format';

export type DoorKey = 'charts' | 'half' | 'stories' | 'analyses' | 'research' | 'plan' | 'runners' | 'courses' | 'chooser' | 'compare';
export type Door = { href: string; label: string; line: string };

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function door(key: DoorKey): Door {
  switch (key) {
    case 'charts': return { href: '/charts', label: `Top ${CATALOG.length} charts`, line: `One picture each, in ${countWord(Object.keys(THEME_NAMES).length)} topics` };
    case 'half': return { href: '/half', label: 'Half marathon', line: 'Finish times, who runs it and at what pace' };
    case 'stories': return { href: '/stories', label: 'All stories', line: `${capital(countWord(CHAPTERS.flatMap(livePages).filter((p) => p.kind === 'story' || p.kind === 'explainer').length))} data stories, in race order` };
    case 'analyses': return { href: '/analyses', label: 'All analyses', line: `${capital(countWord(listedAnalyses().length))} to set to your course and time` };
    case 'research': return { href: '/research', label: 'Research', line: `The race, start to finish, in ${countWord(CHAPTERS.length)} chapters` };
    case 'plan': return { href: '/tools/plan', label: 'Plan a race', line: 'Splits and a pace card for your course and goal' };
    case 'runners': return { href: '/runners', label: 'Find a runner', line: 'Look back at a race you ran' };
    case 'courses': return { href: '/courses', label: 'Courses', line: `${menuHints().courses}, year by year` };
    case 'chooser': return { href: '/tools/course-chooser', label: 'Course chooser', line: 'How your goal pace held up, course by course' };
    case 'compare': return { href: '/analyses/course-comparison', label: 'Compare the courses', line: 'Where finishes slowed, course beside course' };
  }
}
