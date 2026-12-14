import type { ReactNode } from 'react';
import { DISCLAIMER } from '../constants/project.ts';
import BackToDashboard from './BackToDashboard.tsx';

interface ProjectLayoutProps {
  children: ReactNode;
  /** Shown at the right of the header. */
  nav?: ReactNode;
  /** Pinned at the bottom in a card, with the disclaimer under it. */
  footer?: ReactNode;
  /** The header stays at the top as the page scrolls, and the content fades out under it. */
  pinHeader?: boolean;
}

/** The page's column: the header, the content and the bottom panel line up in it. */
const COLUMN = 'mx-auto w-full max-w-310 px-6 sm:px-14';

const DISCLAIMER_TEXT = 'text-center text-[0.6875rem] text-ink-faint';

/**
 * Every project screen: the way back to the dashboard, the content, and the bottom panel in a
 * white card floating over the page, with the disclaimer under it.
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
          <BackToDashboard />
          {nav}
        </header>
      </div>
      <main className={`${COLUMN} flex flex-1 flex-col pt-12 pb-16 sm:pt-20`}>{children}</main>
      {footer ? (
        // A white card floating over the bottom of the page, styled like the landing page's cards, as wide as the page's column: it
        // reaches out of the column by its own padding, so its text lines up with the thread's.
        // Opaque, so replies scrolling under it stay hidden; its shadow lifts it off the page.
        <footer className="pointer-events-none sticky bottom-0">
          <div className={COLUMN}>
            <div className="pointer-events-auto -mx-4 mb-3 rounded-dash border border-dash-line bg-dash-card px-4 pb-5 shadow-dash-card sm:-mx-9 sm:px-9">
              {footer}
            </div>
          </div>
          <p className={`pointer-events-auto ${COLUMN} bg-paper py-2 ${DISCLAIMER_TEXT}`}>
            {DISCLAIMER}
          </p>
        </footer>
      ) : (
        <footer className="sticky bottom-0 bg-paper">
          <p className={`${COLUMN} py-2 ${DISCLAIMER_TEXT}`}>{DISCLAIMER}</p>
        </footer>
      )}
    </div>
  );
}

export default ProjectLayout;
