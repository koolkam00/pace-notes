import CourseTabs from './CourseTabs.client';

/**
 * The page's own contents (nav.course-toc; the site-ten spec, section 7): the sections as a row of text tabs under the
 * hero, on the page ground, 48 px tall, the one in view underlined in ink (`aria-current`, kept by CourseTabs as the
 * reader scrolls). The row scrolls sideways on a phone and is centred from 900 px. It stays in the page's flow: the
 * reading bar carries the reader's progress. Links go through the router, so Back after any other link returns to the
 * course page.
 */
export default function CourseToc({ sections }: { sections: [string, string][] }) {
  return (
    <nav className="course-toc" aria-label="On this page">
      <CourseTabs sections={sections} />
    </nav>
  );
}
