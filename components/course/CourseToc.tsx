import CourseTabs from './CourseTabs.client';

/**
 * The page's own contents, on a course page and on How we know (nav.course-toc; the site-ten spec, section 7): the sections as a row of text tabs under the
 * hero, on the page ground, 48 px tall, the one in view underlined in ink (`aria-current`, kept by CourseTabs as the
 * reader scrolls). The row scrolls sideways on a phone (its trailing edge fades while there is more) and
 * starts on the page's left edge at every width (centred from 900 px until December 22, 2026). It stays on screen under the header as the page scrolls, and at the top of the screen while the header
 * is away (section-tabs.css): on a reference page the sections are the navigation, so the course page has no reading bar
 * (until December 19, 2026 the row scrolled away and the bar took the top). Links go through the router, so Back
 * after any other link returns to the course page.
 */
export default function CourseToc({ sections }: { sections: [string, string][] }) {
  return (
    <nav className="course-toc" aria-label="On this page">
      <CourseTabs sections={sections} />
    </nav>
  );
}
