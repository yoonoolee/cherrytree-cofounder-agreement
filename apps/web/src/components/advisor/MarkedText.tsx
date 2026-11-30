import { markSegments, type Mark } from '../../utils/highlights.ts';

/** Each highlight's pen stroke (index.css), drawn as a background image so it can sweep in. */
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
      data-number-tag
      className={`shrink-0 font-hand font-semibold select-none ${size} ${color} ${className}`}
    >
      {number}
    </span>
  );
}

/** A reply with the Advisor's highlights: green for facts, numbered red for open follow-ups. */
function MarkedText({ text, marks }: { text: string; marks: readonly Mark[] }) {
  return markSegments(text, marks).map((segment) =>
    segment.mark ? (
      // Keyed by place and mark, so a highlight already drawn is not redrawn when another arrives.
      <mark
        key={`${segment.start}:${segment.mark.kind}:${segment.mark.start}`}
        className={`pen-stroke bg-transparent pb-1 text-inherit box-decoration-clone ${PEN_CLASS[segment.mark.kind]} ${segment.mark.sweep ? 'animate-sweep' : ''}`}
      >
        {segment.text}
        {segment.tagged && segment.mark.number !== undefined && (
          <NumberTag
            number={segment.mark.number}
            kept={segment.mark.kind !== 'needs'}
            className={segment.mark.sweep ? 'animate-fade [animation-delay:550ms]' : ''}
          />
        )}
      </mark>
    ) : (
      segment.text
    ),
  );
}

export default MarkedText;
