import { useLayoutEffect, useRef } from 'react';
import type { AdvisorMessage, AdvisorState } from '@cherrytree/shared';

import AdvisorText from './AdvisorText.tsx';
import MarkedText, { NumberTag, type Pen } from './MarkedText.tsx';
import { ADVISOR_TEXT, REPLY_TEXT } from './typography.ts';
import {
  followupText,
  type AdvisorScreen,
  type NumberedHighlight,
  type ThreadReply,
} from '../../utils/advisorScreen.ts';

interface ScreenThreadProps {
  screen: AdvisorScreen;
  state: AdvisorState;
  /** Every reply on the screen, oldest first (`threadReplies`). */
  replies: readonly ThreadReply[];
  /** The reply being sent from this screen, until it is saved. */
  sending: number | null;
  pen: Pen;
  numbered: readonly NumberedHighlight[];
  numberOf: (followupId: string) => number | undefined;
}

/** Every block in the thread (question, answers, follow-ups, replies) is this far apart. */
const GAP = 'flex flex-col gap-6';

/** What the Advisor said and asked before the reply below it, moved up from the bottom box. */
function AnsweredQuestion({
  message,
  text,
  highlight,
  arriving,
}: {
  message: AdvisorMessage;
  text: string | null;
  /** The numbered highlight the follow-up asks about; its number is green once it is settled. */
  highlight: NumberedHighlight | undefined;
  /** Just answered: the answer and question move up into place from the bottom box (BottomBox). */
  arriving: boolean;
}) {
  return (
    <>
      {message.answer && (
        <AdvisorText
          text={message.answer}
          className={ADVISOR_TEXT}
          style={arriving ? { viewTransitionName: 'advisor-followup-answer' } : undefined}
        />
      )}
      {text && (
        <div
          className={`flex items-start ${ADVISOR_TEXT}`}
          style={arriving ? { viewTransitionName: 'advisor-followup' } : undefined}
        >
          {highlight && <NumberTag number={highlight.number} kept={!highlight.open} large />}
          <AdvisorText text={text} />
        </div>
      )}
    </>
  );
}

/**
 * A screen after the first reply: the question small at the top, then every reply
 * with its highlights, each later reply under the follow-up it answers.
 */
function ScreenThread({
  screen,
  state,
  replies,
  sending,
  pen,
  numbered,
  numberOf,
}: ScreenThreadProps) {
  const threadRef = useRef<HTMLDivElement>(null);
  const latestRef = useRef<HTMLElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const shownIndex = useRef<number | null>(null);

  // Like a chat: each new exchange after the first goes up to where the screen's question sits,
  // under the pinned header, and the earlier ones scroll on under it.
  const latest = replies.length > 1 ? (replies.at(-1)?.index ?? null) : null;
  // The latest exchange stops where the question sits at the top of the page (its scroll margin),
  // and the spacer under it adds the room the page below the thread (its padding and the bottom
  // box) doesn't fill, so the bottom of the page brings it exactly there.
  useLayoutEffect(() => {
    const thread = threadRef.current;
    const section = latestRef.current;
    const spacer = spacerRef.current;
    const question = thread?.firstElementChild;
    const main = thread?.closest('main');
    if (!thread || !section || !spacer || !question || !main) return;
    const fit = () => {
      section.style.scrollMarginTop = `${question.getBoundingClientRect().top + window.scrollY}px`;
      const pageEnd = document.documentElement.scrollHeight - window.scrollY;
      const belowThread =
        pageEnd -
        main.getBoundingClientRect().bottom +
        parseFloat(getComputedStyle(main).paddingBottom);
      const contentEnd = thread.getBoundingClientRect().bottom - spacer.offsetHeight + belowThread;
      const top =
        section.getBoundingClientRect().top - parseFloat(getComputedStyle(section).scrollMarginTop);
      spacer.style.height = `${Math.max(0, top + window.innerHeight - contentEnd)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });
  // The page jumps there: on opening a screen, and when a reply is sent, inside the reply's view
  // transition (AdvisorView), which turns the jump into the thread moving up.
  useLayoutEffect(() => {
    const section = latestRef.current;
    if (latest === null || latest === shownIndex.current || !section) return;
    shownIndex.current = latest;
    const top =
      section.getBoundingClientRect().top +
      window.scrollY -
      parseFloat(getComputedStyle(section).scrollMarginTop);
    window.scrollTo({ top, behavior: 'instant' });
  }, [latest]);

  return (
    <div
      ref={threadRef}
      className={`pb-8 ${GAP}`}
      // Moves up as one piece when a reply is sent (index.css).
      style={{ viewTransitionName: 'advisor-thread' }}
    >
      <AdvisorText
        text={screen.question}
        heading="h1"
        className="w-fit text-[1.5rem] leading-[1.1] sm:text-[1.875rem]"
        // Shrinks from AskView into the thread's title with the screen's first reply.
        style={
          replies[0]?.index === sending ? { viewTransitionName: 'advisor-question' } : undefined
        }
      />
      <div className={GAP}>
        {replies.map((reply) => {
          const asked = reply.answers?.followupId ?? null;
          const number = asked ? numberOf(asked) : undefined;
          const highlight = numbered.find((h) => h.number === number);
          const isLatest = reply.index === latest;
          // The reply just sent moves up into its place (AdvisorView's `reply` transition): the
          // first on a screen from AskView, a later one from the bottom box with what it answers.
          const arriving = reply.index === sending;
          return (
            <section key={reply.index} ref={isLatest ? latestRef : undefined} className={GAP}>
              {reply.answers && (
                <AnsweredQuestion
                  message={reply.answers}
                  text={asked ? followupText(state, asked) : null}
                  highlight={highlight}
                  arriving={arriving}
                />
              )}
              <p
                className={`whitespace-pre-line ${REPLY_TEXT}`}
                style={
                  arriving
                    ? {
                        viewTransitionName: reply.answers
                          ? 'advisor-followup-reply'
                          : 'advisor-reply',
                      }
                    : undefined
                }
              >
                <MarkedText segments={reply.segments} pen={pen} />
              </p>
            </section>
          );
        })}
      </div>
      {latest !== null && <div ref={spacerRef} aria-hidden="true" />}
    </div>
  );
}

export default ScreenThread;
