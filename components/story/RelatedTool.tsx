import { UnitLink as Link } from '@/components/UnitsProvider';
import Arrow from '@/components/ui/Arrow';
import { getInsightsManifest } from '@/lib/insights-server';
import { TOOLS, toolHref } from '@/lib/tools/registry';

/**
 * The tool each story leads to (the site-ten programme, December 19, 2026: a story ended on the next page of its
 * chapter alone; a reader who wants to do something with what they read had no way on). One per story, the tool that
 * takes the reader's own race for the story's subject. A registered tool's name and line are the registry's
 * (lib/tools/registry.ts), so the row never words a tool differently from /tools; the two pages outside the registry
 * carry the home page's words for them.
 */
const OTHER: Record<string, { href: string; title: string; line: string }> = {
  compare: { href: '/tools/compare', title: 'Compare your finish', line: 'See where a time sits among every recorded finish' },
  runners: { href: '/runners', title: 'Find a runner', line: 'Search recorded finishes by name, then read the race back' },
};
export const STORY_TOOL: Readonly<Record<string, string>> = {
  'pacing-types': 'split-check',
  'round-numbers': 'plan',
  'race-replay': 'runners',
  places: 'compare',
  'final-kick': 'split-check',
  'who-holds-pace': 'compare',
  courses: 'course-chooser',
  'race-morning': 'weather-match',
  'fast-and-slow-years': 'runners',
  'race-to-race': 'course-chooser',
  'recorded-bests': 'predictor',
  'getting-older': 'qualifying',
  'half-to-full': 'predictor',
};

/** The story's tool as a link's parts, or null: no tool named, or its data file is not in this build. */
export function storyTool(slug: string): { href: string; title: string; line: string } | null {
  const key = STORY_TOOL[slug];
  if (!key) return null;
  if (OTHER[key]) return OTHER[key];
  const tool = TOOLS.find((t) => t.slug === key);
  if (!tool || (tool.file && !getInsightsManifest().files[tool.file])) return null;
  return { href: toolHref(tool), title: tool.title, line: tool.short };
}

/** One ruled row under a story's numbers: "With your race", the tool's name, its line, an arrow. */
export default function RelatedTool({ slug }: { slug: string }) {
  const tool = storyTool(slug);
  if (!tool) return null;
  return (
    <nav className="story-tool" aria-label="A tool for this story">
      <Link href={tool.href} className="story-tool-link">
        <span className="story-tool-text">
          <span className="t-kicker story-tool-kicker">With your race</span>
          <span className="story-tool-title">{tool.title}</span>
          <span className="story-tool-line">{tool.line}</span>
        </span>
        <Arrow />
      </Link>
    </nav>
  );
}
