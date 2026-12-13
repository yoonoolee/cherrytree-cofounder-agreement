import { flushSync } from 'react-dom';

/** Whether this browser runs view transitions (`withViewTransition`); without them, it updates at once. */
export function canViewTransition(): boolean {
  return typeof document.startViewTransition === 'function';
}

/**
 * Runs `update` as a view transition where the browser supports it (index.css): `reply` moves a
 * screen's first reply up from AskView into the Advisor's thread; `followup` lifts a follow-up's
 * exchange out of the bottom sheet into a card on the thread; `next-screen` slides the screen out
 * to the left. Resolves once the transition has finished, or at once without one.
 */
export function withViewTransition(
  update: () => void,
  type: 'reply' | 'followup' | 'next-screen',
): Promise<void> {
  if (!canViewTransition()) {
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
