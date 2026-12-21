import '../../styles/pages/tools/course-chooser.css';
import type { ReactNode } from 'react';

// This tool's own sheet (app/styles/pages/tools/course-chooser.css), beside the tools' shared sheet the tools layout imports.
// Since December 19, 2026 every tool page has one shell: the full container, no chapter rail (the tool keeps its place
// in the chain through its closing stack).
export default function ToolLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
