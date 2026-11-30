/** How long the page takes to glide to a new position. */
const GLIDE_MS = 700;

/** The same curve as `--ease-glide` in index.css: a gentle start and a long, soft landing. */
const P1 = { x: 0.32, y: 0.72 };
const P2 = { x: 0, y: 1 };

/** The cubic Bézier through (0,0), P1, P2, (1,1) at progress `x`, solved for its y. */
function ease(x: number): number {
  const curve = (t: number, a: number, b: number) =>
    3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 20; i++) {
    const t = (low + high) / 2;
    if (curve(t, P1.x, P2.x) < x) low = t;
    else high = t;
  }
  return curve((low + high) / 2, P1.y, P2.y);
}

/**
 * Scrolls the page to `top` on the glide curve, so it moves like the rest of the Advisor's motion
 * (the browser's own smooth scroll has its own speed and curve). The user scrolling, or a key,
 * stops it where it is. With reduced motion it jumps.
 */
export function glideScroll(top: number): void {
  const from = window.scrollY;
  const distance = top - from;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (reduced || Math.abs(distance) < 1) {
    window.scrollTo({ top, behavior: 'instant' });
    return;
  }
  const interrupts = ['wheel', 'touchstart', 'keydown'] as const;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const type of interrupts) window.removeEventListener(type, stop);
  };
  for (const type of interrupts) window.addEventListener(type, stop, { passive: true });
  const start = performance.now();
  const step = (now: number) => {
    const progress = Math.min(1, (now - start) / GLIDE_MS);
    window.scrollTo({ top: from + distance * ease(progress), behavior: 'instant' });
    if (progress < 1) frame = requestAnimationFrame(step);
    else stop();
  };
  frame = requestAnimationFrame(step);
}
