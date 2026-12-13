import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { DISCLAIMER } from '../constants/project.ts';
import BackToDashboard from './BackToDashboard.tsx';
import BrandMark from './BrandMark.tsx';

interface ProjectLayoutProps {
  children: ReactNode;
  /** Shown at the right of the header. */
  nav?: ReactNode;
  /** Pinned at the bottom, above the disclaimer. */
  footer?: ReactNode;
  /** The header stays at the top as the page scrolls, and the content fades out under it. */
  pinHeader?: boolean;
}

/** The page's column: the header, the content and the bottom panel line up in it. */
const COLUMN = 'mx-auto w-full max-w-310 px-6 sm:px-14';

/**
 * Every project screen: the way back to the dashboard over the logo, the content, and the bottom panel
 * floating over it with the disclaimer under it.
 */
function ProjectLayout({ children, nav, footer, pinHeader = false }: ProjectLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-paper font-ui text-ink">
      <div
        className={
          pinHeader
            ? "sticky top-0 z-20 bg-paper after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-8 after:bg-linear-to-b after:from-paper after:from-50% after:to-transparent after:content-['']"
            : undefined
        }
        // Its own layer in view transitions, so content moving up passes under it (index.css).
        style={pinHeader ? { viewTransitionName: 'project-header' } : undefined}
      >
        <header className={`${COLUMN} flex items-center justify-between gap-4 pt-10 sm:pt-16`}>
          <div className="flex flex-col items-start gap-3">
            <BackToDashboard />
            <Link
              to="/dashboard"
              aria-label="Cherrytree dashboard"
              className="transition-opacity hover:opacity-75"
            >
              <BrandMark />
            </Link>
          </div>
          {nav}
        </header>
      </div>
      <main className={`${COLUMN} flex flex-1 flex-col pt-8 pb-16`}>{children}</main>
      <footer className="pointer-events-none sticky bottom-0">
        {footer && <div className={`pointer-events-auto ${COLUMN}`}>{footer}</div>}
        <p
          className={`pointer-events-auto ${COLUMN} bg-paper py-2 text-center text-[0.6875rem] text-ink-faint`}
        >
          {DISCLAIMER}
        </p>
      </footer>
    </div>
  );
}

export default ProjectLayout;
