/*
 * Text that moves between the bottom box (or AskView) and the thread looks the same in both, so a
 * sent reply and the Advisor's answer and follow-up move up unchanged (the `reply` transition,
 * index.css). The box shares the thread's column (BottomBox), so the text wraps the same too.
 */

/** What the Advisor says and asks, outside the screen's question. */
export const ADVISOR_TEXT = 'text-[1.375rem] leading-[1.1] sm:text-[1.625rem]';

/**
 * A reply, in the thread and in both reply inputs. The gutter on its right is where the follow-up
 * input's send button sits; every reply keeps it, so it wraps the same as it did in the input.
 */
export const REPLY_TEXT = 'pr-11.5 font-sans text-[1.1875rem] leading-[1.65] text-ink';

/**
 * A question to answer (AskView), and the same question over the reply sent from it: the two move
 * up together as one piece (the `reply` transition), so they look the same in both.
 */
export const ASK_QUESTION_TEXT = 'text-[1.9125rem] leading-[1.1] sm:text-[3.4875rem]';

/** A big question's follow-up number: small and raised, hanging left of the question so the
 * question lines up with the reply under it. */
export const ASK_NUMBER = 'absolute top-[0.2em] right-full mr-[0.3em] text-[0.42em] leading-none';

/** The card a question is asked on, on top of the stack of the topic's answered ones. */
export const QUESTION_CARD =
  'relative rounded-2xl border border-line bg-paper px-6 pt-7 pb-9 shadow-dash-card sm:px-12 sm:pt-9 sm:pb-12';

/** What the Advisor says before a follow-up, on the card that asks it: as it streams in, then over
 * the question. */
export const LEAD_TEXT = 'mb-6 max-w-3xl text-lg text-ink-muted';
