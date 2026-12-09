import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useStreamIn } from './useStreamIn.ts';

const ANSWER = 'Seed investors commonly expect a C-Corp, so many LLCs convert before a round.';
const QUESTION = 'Do you plan to raise money?';

describe('useStreamIn', () => {
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] }),
  );
  afterEach(() => vi.useRealTimers());

  it('streams the parts in one after another, whole words at a time', () => {
    const { result } = renderHook(() => useStreamIn(3, [ANSWER, QUESTION]));
    expect(result.current).toEqual({ parts: ['', ''], done: false });

    act(() => vi.advanceTimersByTime(80));
    const [answer = '', question] = result.current.parts;
    expect(answer.length).toBeGreaterThan(0);
    expect(ANSWER.startsWith(answer)).toBe(true);
    expect(ANSWER[answer.length]).toBe(' ');
    expect(question).toBe('');
    expect(result.current.done).toBe(false);

    act(() => vi.advanceTimersByTime(2000));
    expect(result.current).toEqual({ parts: [ANSWER, QUESTION], done: true });
  });

  it('streams in text added later, and starts over for another turn', () => {
    const { result, rerender } = renderHook(({ turn, parts }) => useStreamIn(turn, parts), {
      initialProps: { turn: 1, parts: ['Most founders'] },
    });
    act(() => vi.advanceTimersByTime(2000));
    rerender({ turn: 1, parts: ['Most founders vest over four years.'] });
    expect(result.current.parts[0]).toBe('Most founders');
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.parts[0]).toBe('Most founders vest over four years.');

    rerender({ turn: 2, parts: ['Next.'] });
    expect(result.current).toEqual({ parts: [''], done: false });
  });

  it('shows everything at once without a turn to stream', () => {
    const { result } = renderHook(() => useStreamIn(null, [ANSWER, QUESTION]));
    expect(result.current).toEqual({ parts: [ANSWER, QUESTION], done: true });
  });
});
