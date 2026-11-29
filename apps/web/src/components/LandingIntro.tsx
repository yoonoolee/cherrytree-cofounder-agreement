import { useEffect, useRef } from 'react';

import LogoMark from './LogoMark.tsx';
import { lockScroll } from '../hooks/useSmoothScroll.ts';
import { type IntroPhase, markIntroPlayed } from '../utils/landingIntro.ts';

/** The finished mark holds this long before it flies. */
const HOLD_MS = 180;
/** Flies anyway if the CSS animation never reports its end (it was skipped, or never painted). */
const FLY_FALLBACK_MS = 4000;
/** The flight to the nav (matches `.lp-intro-mark`'s transition). */
const FLY_MS = 750;
/** The hero's last row ends its rise this long after the flight starts (matches the CSS delays). */
const SETTLE_MS = 1300;

/** Full-screen opening animation of the landing page; LandingPage renders it until `done` (the
 *  overlay itself is hidden from `settle` on, in CSS). */
function LandingIntro({ onPhase }: { onPhase: (phase: IntroPhase) => void }) {
  const markRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    markIntroPlayed();
    let unlock: (() => void) | null = lockScroll();
    const release = () => {
      unlock?.();
      unlock = null;
    };
    // The flight is keyed to the CSS animation's end rather than a fixed delay: a slow first paint
    // starts the keyframes late, and a timer alone would fly off a half-drawn mark.
    const timers: number[] = [];
    let flown = false;
    const fly = () => {
      if (flown) return;
      flown = true;
      // Fly the big mark onto the hero's (hidden) mark, so the swap at the end is invisible.
      const mark = markRef.current;
      const target = document.querySelector('.lp-hero-mark svg');
      if (mark && target) {
        const from = mark.getBoundingClientRect();
        const to = target.getBoundingClientRect();
        const dx = to.left + to.width / 2 - (from.left + from.width / 2);
        const dy = to.top + to.height / 2 - (from.top + from.height / 2);
        mark.style.transform = `translate(${dx}px, ${dy}px) scale(${to.width / from.width})`;
      }
      onPhase('fly');
      timers.push(
        window.setTimeout(() => {
          release();
          onPhase('settle');
        }, FLY_MS),
        window.setTimeout(() => onPhase('done'), SETTLE_MS),
      );
    };
    const mark = markRef.current;
    const onAnimationEnd = (e: AnimationEvent) => {
      if (e.animationName === 'lpIntroDraw') {
        timers.push(window.setTimeout(fly, HOLD_MS));
      }
    };
    mark?.addEventListener('animationend', onAnimationEnd);
    timers.push(window.setTimeout(fly, FLY_FALLBACK_MS));
    return () => {
      mark?.removeEventListener('animationend', onAnimationEnd);
      timers.forEach(clearTimeout);
      release();
    };
  }, [onPhase]);

  return (
    <div className="lp-intro" aria-hidden="true">
      <div className="lp-intro-mark" ref={markRef}>
        <LogoMark size={104} />
      </div>
    </div>
  );
}

export default LandingIntro;
