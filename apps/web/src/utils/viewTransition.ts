import { flushSync } from 'react-dom';

/** The page's view transition while one runs (a document has at most one at a time). */
let running: ViewTransition | null = null;

/**
 * Runs `update` as a view transition where the browser supports it (index.css): `reply` moves a
 * sent reply up into the Advisor's thread, the first from AskView, a follow-up's from the bottom
 * box; `next-screen` slides the screen out to the left.
 */
export function withViewTransition(update: () => void, type: 'reply' | 'next-screen'): void {
  if (typeof document.startViewTransition !== 'function') {
    update();
    return;
  }
  const transition = document.startViewTransition({
    update: () => flushSync(update),
    types: [type],
  });
  running = transition;
  void transition.finished.finally(() => {
    if (running === transition) running = null;
  });
}

/** Resolves once the view transition running now, if any, has finished. */
export function viewTransitionDone(): Promise<void> {
  return running
    ? running.finished.then(
        () => undefined,
        () => undefined,
      )
    : Promise.resolve();
}
