import AnalysisRequest from '@/components/AnalysisRequest';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'Request an Analysis | Pace Notes',
  description: 'Have a marathon question? Suggest the next analysis for Pace Notes to explore.',
  path: '/request-analysis',
  noindex: true,
});

/**
 * Request an analysis (the redesign spec, section 7.15): the question, a little context, then an email draft; or, for a
 * reader with more to say about the page they were on, that page's name in the draft (December 25, 2026).
 */
export default function RequestAnalysisPage() {
  return <article className="info-page"><AnalysisRequest /></article>;
}
