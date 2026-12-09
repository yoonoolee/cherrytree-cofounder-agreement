import { useEffect, useState } from 'react';

/** The pace text streams in at when it is all there, in characters per second. */
const CHARS_PER_SECOND = 120;
/** Further behind than this pace allows, it speeds up to catch up within about this long. */
const CATCH_UP_SECONDS = 0.5;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Where `text` can be cut at or before `at` without splitting a word. */
function wordEnd(text: string, at: number): number {
  if (at >= text.length) return text.length;
  const space = text.lastIndexOf(' ', at);
  const line = text.lastIndexOf('\n', at);
  return Math.max(space, line, 0);
}

/**
 * Streams in a response word by word, at a steady pace that catches up when far behind, whether
 * its text arrives all at once or as it is written. `parts` stream in one after another (e.g. the
 * answer, then the question); text added to them later streams in too. With `key` null (nothing to
 * stream, e.g. a response loaded with the page) or reduced motion, everything shows at once.
 * `done`: every part is shown in full.
 */
export function useStreamIn(
  key: number | null,
  parts: readonly string[],
): { parts: string[]; done: boolean } {
  // A line between parts, so the last word of one part shows without waiting for the next.
  const text = parts.join('\n');
  const [shown, setShown] = useState<{ key: number | null; chars: number }>({ key, chars: 0 });
  const streaming = key !== null && !reducedMotion();
  const chars = !streaming ? text.length : shown.key === key ? shown.chars : 0;
  const behind = streaming && chars < text.length;

  useEffect(() => {
    if (!behind) return;
    let last: number | null = null;
    let frame = requestAnimationFrame(function step(now: number) {
      const seconds = last === null ? 0 : (now - last) / 1000;
      last = now;
      setShown((current) => {
        const from = current.key === key ? current.chars : 0;
        const pace = Math.max(CHARS_PER_SECOND, (text.length - from) / CATCH_UP_SECONDS);
        return { key, chars: Math.min(text.length, from + pace * seconds) };
      });
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [behind, key, text.length]);

  const end = wordEnd(text, Math.floor(chars));
  let start = 0;
  const cut = parts.map((part) => {
    const piece = part.slice(0, Math.max(0, end - start));
    start += part.length + 1;
    return piece;
  });
  return { parts: cut, done: chars >= text.length };
}
