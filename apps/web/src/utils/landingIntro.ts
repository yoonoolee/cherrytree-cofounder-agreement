/**
 * The landing intro's steps, set as an `lp-intro-<phase>` class on the page root so the CSS can
 * hold back and then bring in the hero and nav:
 * - `play`: a blank page; one cherry, on its stem, grows in the middle, then the second grows out
 *   of it and its stem draws down to it.
 * - `fly`: the mark settles into its place above the hero headline as the page shows through and
 *   the hero rises in.
 * - `settle`: the mark has landed (the overlay is gone); the hero's last rows finish coming in.
 * - `done`: finished; only keeps the nav's own load animation from replaying.
 * - `none`: no intro this load.
 */
export type IntroPhase = 'none' | 'play' | 'fly' | 'settle' | 'done';

/** Set once the intro has run, so it plays once per page load: not again when the reader comes back
 *  to the landing page from another page of the app. */
let playedThisLoad = false;

export function markIntroPlayed(): void {
  playedThisLoad = true;
}

/** sessionStorage: how far down the landing page was when the reader last left it (reload, close,
 *  navigating off the site). */
const SCROLL_KEY = 'ct-landing-scroll-y';

/** Keeps SCROLL_KEY current while the landing page is open, so a reload knows whether the router's
 *  scroll restoration returns the reader mid-page. Returns the cleanup, which forgets it: leaving
 *  for another page of the app means the next landing load starts fresh. */
export function trackLandingScroll(): () => void {
  const save = () => {
    try {
      sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
    } catch {
      // Storage blocked: a reload just plays the intro.
    }
  };
  window.addEventListener('pagehide', save);
  return () => {
    window.removeEventListener('pagehide', save);
    try {
      sessionStorage.removeItem(SCROLL_KEY);
    } catch {
      // As above.
    }
  };
}

/** A reload (or back/forward) of a landing page the reader had scrolled down: the page opens where
 *  they were, so the intro stays out of the way. */
function resumesMidPage(): boolean {
  const [nav] = (performance.getEntriesByType?.('navigation') ??
    []) as PerformanceNavigationTiming[];
  if (nav?.type !== 'reload' && nav?.type !== 'back_forward') return false;
  try {
    return Number(sessionStorage.getItem(SCROLL_KEY)) > 0;
  } catch {
    return false;
  }
}

/** Whether the landing page opens with the intro: on a page load that starts at the top of the
 *  hero. Not when a reload returns the reader to further down the page, nor for a deep link to a
 *  section, nor for readers who ask for reduced motion. */
export function shouldPlayIntro(): boolean {
  if (playedThisLoad) return false;
  if (window.location.hash) return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false;
  if (resumesMidPage()) return false;
  return true;
}
