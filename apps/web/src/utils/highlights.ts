/**
 * - `kept`: a fact the Advisor noted (green).
 * - `needs`: the part a follow-up still open asks about (red, numbered).
 * - `resolved`: a red highlight whose follow-ups are all done or skipped (green, keeps its number).
 */
type MarkKind = 'kept' | 'needs' | 'resolved';

/** A highlight on one reply, by character positions the server found. */
export interface Mark {
  start: number;
  end: number;
  kind: MarkKind;
  number?: number;
  /** Fills in from the left as it appears: a highlight on the reply being answered now. */
  sweep?: boolean;
}

export interface TextSegment {
  text: string;
  /** Where it starts in the text: with its mark, a key that stays put as other marks arrive. */
  start: number;
  mark: Mark | null;
  /** The last segment of a numbered mark, where its number shows. */
  tagged: boolean;
}

const PRIORITY: Record<MarkKind, number> = { kept: 1, resolved: 2, needs: 3 };

/**
 * Splits `text` into plain and marked segments. Where marks overlap, a red one wins over a
 * resolved one, which wins over a green one. Marks outside the text are clipped.
 */
export function markSegments(text: string, marks: readonly Mark[]): TextSegment[] {
  const owner: (Mark | null)[] = Array.from({ length: text.length }, () => null);
  for (const mark of marks) {
    for (let i = Math.max(0, mark.start); i < Math.min(text.length, mark.end); i++) {
      const current = owner[i];
      if (!current || PRIORITY[mark.kind] > PRIORITY[current.kind]) owner[i] = mark;
    }
  }

  const segments: TextSegment[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i < text.length && owner[i] === owner[start]) continue;
    segments.push({ text: text.slice(start, i), start, mark: owner[start] ?? null, tagged: false });
    start = i;
  }
  const tagged = new Set<Mark>();
  for (const segment of segments.toReversed()) {
    const { mark } = segment;
    if (mark?.number === undefined || tagged.has(mark)) continue;
    tagged.add(mark);
    segment.tagged = true;
  }
  return segments;
}
