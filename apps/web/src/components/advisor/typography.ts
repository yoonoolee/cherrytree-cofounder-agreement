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
