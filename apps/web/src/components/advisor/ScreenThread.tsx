import { useLayoutEffect, useRef } from 'react';
import type { AdvisorMessage, AdvisorState } from '@cherrytree/shared';

import AdvisorText from './AdvisorText.tsx';
import MarkedText, { NumberTag, type Pen } from './MarkedText.tsx';
import { ADVISOR_TEXT, REPLY_TEXT } from './typography.ts';
import { canViewTransition } from '../../utils/viewTransition.ts';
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

/** Where the page scrolls to so `section` sits at its scroll margin, under the pinned header. */
function latestTop(section: HTMLElement): number {
  return (
    section.getBoundingClientRect().top +
    window.scrollY -
    parseFloat(getComputedStyle(section).scrollMarginTop)
  );
}

const SCROLL_UP_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);

/** Every block in the thread (question, answers, follow-ups, replies) is this far apart. */
const GAP = 'flex flex-col gap-6';

const EXCHANGE_CARD =
  '-mx-4 rounded-dash border border-dash-line bg-dash-surface px-4 py-6 sm:-mx-9 sm:px-9 sm:py-7';

/** Above the latest exchange: hidden while the page is pinned to it, faded in on scrolling up. */
const EARLIER = 'transition-opacity duration-300 in-data-pinned:opacity-0';

/** What the Advisor said and asked before the reply below it, moved up from the bottom box. */
function AnsweredQuestion({
  message,
  text,
  highlight,
}: {
  message: AdvisorMessage;
  text: string | null;
  /** The numbered highlight the follow-up asks about; its number is green once it is settled. */
  highlight: NumberedHighlight | undefined;
}) {
  return (
    <>
      {message.answer && <AdvisorText text={message.answer} className={ADVISOR_TEXT} />}
      {text && (
        <div className={`flex items-start ${ADVISOR_TEXT}`}>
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
  // With view transitions the sent exchange travels into place itself (`followup`, index.css), so
  // the page jumps under it; without them the page glides there while the exchange fades in.
  const glide = latest !== null && latest === sending && !canViewTransition();
  // The latest exchange stops where the question sits at the top of the page (its scroll margin),
  // and the spacer under it adds the room the page below the thread (its padding and the bottom
  // box) doesn't fill, so the bottom of the page brings it exactly there. The page stays on it
  // while anything around it settles (fonts loading, the bottom box changing), until the user
  // scrolls up themselves. Until then the earlier exchanges (and the screen's question) are hidden
  // (`data-pinned`), so the gap between the header and the latest exchange is empty rather than
  // showing the answer before it; scrolling up fades them in.
  const pinned = useRef(true);
  const gliding = useRef(false);
  const pin = (on: boolean) => {
    pinned.current = on;
    threadRef.current?.toggleAttribute('data-pinned', on && latest !== null);
  };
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
    const settle = () => {
      fit();
      if (pinned.current && !gliding.current) {
        window.scrollTo({ top: latestTop(section), behavior: 'instant' });
      }
    };
    const release = () => pin(false);
    const releaseOnWheel = (event: WheelEvent) => {
      if (event.deltaY < 0) release();
    };
    // A finger moving down the screen scrolls the page up.
    let touchY = 0;
    const touchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY ?? 0;
    };
    const releaseOnTouch = (event: TouchEvent) => {
      if ((event.touches[0]?.clientY ?? 0) > touchY) release();
    };
    // Keys that scroll the page up, outside a text field (typing a reply keeps the page in place).
    const releaseOnKey = (event: KeyboardEvent) => {
      const field = event.target instanceof HTMLElement && event.target.closest('textarea, input');
      if (!field && SCROLL_UP_KEYS.has(event.key)) release();
    };
    fit();
    pin(pinned.current);
    window.addEventListener('resize', settle);
    window.addEventListener('keydown', releaseOnKey);
    window.addEventListener('wheel', releaseOnWheel, { passive: true });
    window.addEventListener('touchstart', touchStart, { passive: true });
    window.addEventListener('touchmove', releaseOnTouch, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(settle);
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('resize', settle);
      window.removeEventListener('keydown', releaseOnKey);
      window.removeEventListener('wheel', releaseOnWheel);
      window.removeEventListener('touchstart', touchStart);
      window.removeEventListener('touchmove', releaseOnTouch);
      observer?.disconnect();
    };
  });
  // The page goes there on opening a screen and when a follow-up is sent.
  useLayoutEffect(() => {
    const section = latestRef.current;
    if (latest === null || latest === shownIndex.current || !section) return;
    shownIndex.current = latest;
    pinned.current = true;
    threadRef.current?.toggleAttribute('data-pinned', true);
    // A follow-up just sent scrolls there gently while its exchange fades in; opening jumps.
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const smooth = glide && !reduce;
    window.scrollTo({ top: latestTop(section), behavior: smooth ? 'smooth' : 'instant' });
    if (!smooth) return;
    gliding.current = true;
    const done = () => {
      gliding.current = false;
    };
    window.addEventListener('scrollend', done, { once: true });
    const fallback = window.setTimeout(done, 1000);
    return () => {
      window.removeEventListener('scrollend', done);
      window.clearTimeout(fallback);
      done();
    };
  }, [latest, glide]);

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
        className={`w-fit text-[1.5rem] leading-[1.1] sm:text-[1.875rem] ${EARLIER}`}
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
          // The reply just sent: the first on a screen moves up from AskView (AdvisorView's `reply`
          // transition); a follow-up's exchange fades in where it belongs, with what it answers.
          const arriving = reply.index === sending;
          const fadesIn = arriving && reply.answers !== null && !canViewTransition();
          return (
            <section
              key={reply.index}
              ref={isLatest ? latestRef : undefined}
              // A follow-up's exchange is a gray card, reaching out of the column by its padding
              // like the bottom sheet, so its text lines up with the thread's.
              className={`${GAP} ${reply.answers ? EXCHANGE_CARD : ''} ${fadesIn ? 'animate-arrive' : ''} ${isLatest ? '' : EARLIER}`}
              // The sent exchange: what the bottom sheet's form becomes (`followup`, index.css).
              data-exchange={arriving && reply.answers ? '' : undefined}
            >
              {reply.answers && (
                <AnsweredQuestion
                  message={reply.answers}
                  text={asked ? followupText(state, asked) : null}
                  highlight={highlight}
                />
              )}
              <p
                className={`whitespace-pre-line ${REPLY_TEXT}`}
                style={
                  arriving && !reply.answers ? { viewTransitionName: 'advisor-reply' } : undefined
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
