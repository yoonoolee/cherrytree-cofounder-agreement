import { flushSync } from 'react-dom';

/**
 * Runs `update` as a view transition where the browser supports it (index.css): `reply` moves a
 * sent reply up into the Advisor's thread, the first from AskView, a follow-up's from the bottom
 * box; `next-screen` slides the screen out to the left. Resolves once the transition has finished,
 * or at once without one.
 */
export function withViewTransition(
  update: () => void,
  type: 'reply' | 'next-screen',
): Promise<void> {
  if (typeof document.startViewTransition !== 'function') {
    update();
    return Promise.resolve();
  }
  const transition = document.startViewTransition({
    update: () => flushSync(update),
    types: [type],
  });
  return transition.finished.then(
    () => undefined,
    () => undefined,
  );
}
