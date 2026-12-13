import type { CSSProperties } from 'react';

import type { ReplySegment } from '../../utils/advisorScreen.ts';

/** Each highlight's pen stroke (index.css), drawn as a background image under a cover that sweeps off. */
const PEN_CLASS = {
  kept: 'pen-kept',
  resolved: 'pen-kept',
  needs: 'pen-needs',
} as const;

/**
 * A follow-up's number, handwritten after its underline and `large` beside the follow-up question:
 * red while the follow-up is open, green (`kept`) once it is settled.
 */
export function NumberTag({
  number,
  kept = false,
  large = false,
  className = '',
}: {
  number: number;
  kept?: boolean;
  large?: boolean;
  className?: string;
}) {
  const size = large ? 'mr-3 text-[2rem] leading-[0.9]' : 'ml-1 text-[1.5rem] leading-0';
  const color = kept ? 'text-kept-ink' : 'text-needs-ink';
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 font-hand font-semibold select-none ${size} ${color} ${className}`}
    >
      {number}
    </span>
  );
}

/**
 * The pen drawing a turn's highlights in, one stroke at a time in reading order (`threadReplies`):
 * strokes before `drawn` are drawn, stroke `drawn` is being drawn, the rest wait. `drawn` is null
 * until the pen starts. `onDrawn` moves it on once a stroke has finished.
 */
export interface Pen {
  drawn: number | null;
  onDrawn: (stroke: number) => void;
}

type StrokeState = 'waiting' | 'drawing' | 'drawn';

function strokeState(stroke: number | null, drawn: number | null): StrokeState {
  if (stroke === null || (drawn !== null && stroke < drawn)) return 'drawn';
  return stroke === drawn ? 'drawing' : 'waiting';
}

/** A waiting stroke holds its draw at the start, under a full cover (index.css). */
const COVER_CLASS: Record<StrokeState, string> = {
  waiting: 'pen-sweep pen-waiting',
  drawing: 'pen-sweep',
  drawn: '',
};

/**
 * A reply with the Advisor's highlights: green for facts, numbered red for open follow-ups. A red
 * highlight's number keeps its place from the start, so the text doesn't move as the pen goes, and
 * shows once its stroke is drawn. It sits inside the cover, so the stroke under it waits too.
 */
function MarkedText({ segments, pen }: { segments: readonly ReplySegment[]; pen: Pen }) {
  return segments.map(({ text, start, mark, tagged, stroke }) => {
    if (!mark) return text;
    const state = strokeState(stroke, pen.drawn);
    return (
      // Keyed by place and mark, so a highlight already drawn is not redrawn when another arrives.
      <mark
        key={`${start}:${mark.kind}:${mark.start}`}
        className={`pen-stroke bg-transparent pb-1 text-inherit box-decoration-clone ${PEN_CLASS[mark.kind]}`}
      >
        <span
          className={`pen-cover ${COVER_CLASS[state]}`}
          // The pen moves at one speed, so a stroke takes as long as it is long (index.css).
          style={
            stroke === null ? undefined : ({ '--stroke-length': text.length } as CSSProperties)
          }
          onAnimationEnd={(event) => {
            // Only the cover's own sweep moves the pen, not its number fading in.
            if (event.target === event.currentTarget && stroke !== null && state === 'drawing') {
              pen.onDrawn(stroke);
            }
          }}
        >
          {text}
          {tagged && mark.number !== undefined && (
            <NumberTag
              number={mark.number}
              kept={mark.kind !== 'needs'}
              className={state !== 'drawn' ? 'invisible' : stroke !== null ? 'animate-fade' : ''}
            />
          )}
        </span>
      </mark>
    );
  });
}

export default MarkedText;
