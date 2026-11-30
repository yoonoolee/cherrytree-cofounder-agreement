import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import type { AdvisorMessage, AdvisorState, Highlight } from '@cherrytree/shared';

import AdvisorText from './AdvisorText.tsx';
import MarkedText, { NumberTag } from './MarkedText.tsx';
import { ADVISOR_COPY } from '../../constants/advisor.ts';
import {
  followupText,
  marksFor,
  type AdvisorScreen,
  type NumberedHighlight,
} from '../../utils/advisorScreen.ts';
import { glideScroll } from '../../utils/glideScroll.ts';
import { viewTransitionDone } from '../../utils/viewTransition.ts';

export interface SelectedText {
  quote: string;
  /** Where the popup opens, relative to the thread. */
  top: number;
  left: number;
}

interface Exchange {
  index: number;
  reply: string;
  greenHighlights: readonly Highlight[];
  /** The follow-up this reply answers, asked by the turn before it. */
  answers: AdvisorMessage | null;
  /** Its highlights are sweeping in. */
  sweep: boolean;
}

interface ScreenThreadProps {
  screen: AdvisorScreen;
  state: AdvisorState;
  /** The reply being sent from this screen, until it is saved. */
  live: { index: number; reply: string } | null;
  /** The turn whose highlights are sweeping in, with the green ones shown so far. */
  sweeping: { index: number; greenHighlights: readonly Highlight[] } | null;
  numbered: readonly NumberedHighlight[];
  numberOf: (followupId: string) => number | undefined;
  onSelect: (selection: SelectedText) => void;
  /** The btw popup, positioned inside the thread. */
  children?: ReactNode;
}

const ADVISOR_TEXT = 'text-[1.375rem] leading-[1.1] sm:text-[1.625rem]';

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
  /** Just answered: the answer and question rise into place from the bottom box (BottomBox). */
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
 * with its highlights, each later reply under the follow-up it answers. Selecting text in a reply
 * opens the btw popup.
 */
function ScreenThread({
  screen,
  state,
  live,
  sweeping,
  numbered,
  numberOf,
  onSelect,
  children,
}: ScreenThreadProps) {
  const threadRef = useRef<HTMLDivElement>(null);
  const latestRef = useRef<HTMLElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const shownIndex = useRef<number | null>(null);

  // The turn sweeping in shows only the green highlights let through so far.
  const exchangeOf = (index: number, text: string, greenHighlights: readonly Highlight[]) => {
    const sweep = index === sweeping?.index;
    return {
      index,
      reply: text,
      sweep,
      greenHighlights: sweep ? sweeping.greenHighlights : greenHighlights,
    };
  };
  const exchanges: Exchange[] = screen.turns.map((turn, i) => ({
    ...exchangeOf(turn.index, turn.reply, turn.greenHighlights),
    answers: i > 0 ? (screen.turns[i - 1]?.message ?? null) : null,
  }));
  if (live) {
    exchanges.push({
      ...exchangeOf(live.index, live.reply, []),
      answers: screen.turns.at(-1)?.message ?? null,
    });
  }

  // Like a chat: each new exchange after the first glides up to where the screen's question sits,
  // under the pinned header, and the earlier ones scroll on under it. Opening a screen jumps to
  // its latest exchange.
  const latest = exchanges.length > 1 ? (exchanges.at(-1)?.index ?? null) : null;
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
  // One step at a time: the reply's view transition (AdvisorView) first carries the exchange up
  // from the bottom box to its place under the one before, then the page glides it to the top.
  useLayoutEffect(() => {
    const section = latestRef.current;
    if (latest === null || latest === shownIndex.current || !section) return;
    const opening = shownIndex.current === null;
    shownIndex.current = latest;
    const target = () =>
      section.getBoundingClientRect().top +
      window.scrollY -
      parseFloat(getComputedStyle(section).scrollMarginTop);
    if (opening) {
      window.scrollTo({ top: target(), behavior: 'instant' });
      return;
    }
    void viewTransitionDone().then(() => glideScroll(target()));
  }, [latest]);

  const onMouseUp = () => {
    const selection = window.getSelection();
    const thread = threadRef.current;
    if (!selection || selection.rangeCount === 0 || !thread) return;
    const range = selection.getRangeAt(0);
    // The quote is the reply's own text, without the number tags inside its highlights.
    const selected = range.cloneContents();
    selected.querySelectorAll('[data-number-tag]').forEach((tag) => tag.remove());
    const quote = (selected.textContent ?? '').replace(/\s+/g, ' ').trim();
    const reply = (node: Node | null) =>
      (node instanceof Element ? node : node?.parentElement)?.closest('[data-reply]');
    const inReply = reply(range.startContainer);
    if (!quote || !inReply || inReply !== reply(range.endContainer)) return;
    const rect = range.getBoundingClientRect();
    const bounds = thread.getBoundingClientRect();
    onSelect({ quote, top: rect.bottom - bounds.top + 10, left: rect.left - bounds.left });
  };

  // The hint follows the pointer; CSS shows it only while the pointer is over a reply.
  const hintRef = useRef<HTMLSpanElement>(null);
  const onMouseMove = (event: MouseEvent) => {
    const hint = hintRef.current;
    const thread = threadRef.current;
    if (!hint || !thread) return;
    const bounds = thread.getBoundingClientRect();
    hint.style.transform = `translate(${event.clientX - bounds.left + 20}px, ${event.clientY - bounds.top + 28}px)`;
  };

  return (
    <div ref={threadRef} className={`group relative pb-8 ${GAP}`}>
      <AdvisorText
        text={screen.question}
        heading="h1"
        className="text-[1.5rem] leading-[1.1] sm:text-[1.875rem]"
        style={latest === null ? { viewTransitionName: 'advisor-question' } : undefined}
      />
      <div onMouseUp={onMouseUp} onMouseMove={onMouseMove} className={GAP}>
        {exchanges.map((exchange, i) => {
          const asked = exchange.answers?.followupId ?? null;
          const number = asked ? numberOf(asked) : undefined;
          const highlight = numbered.find((h) => h.number === number);
          const isLatest = exchange.index === latest;
          // The reply just sent; the first one on a screen arrives from AskView instead.
          const arriving = isLatest && exchange.index === live?.index;
          return (
            <section key={exchange.index} ref={isLatest ? latestRef : undefined} className={GAP}>
              {exchange.answers && (
                <AnsweredQuestion
                  message={exchange.answers}
                  text={asked ? followupText(state, asked) : null}
                  highlight={highlight}
                  arriving={arriving}
                />
              )}
              <p
                data-reply
                className="text-[1.1875rem] leading-[1.65] whitespace-pre-line"
                style={
                  arriving
                    ? { viewTransitionName: 'advisor-followup-reply' }
                    : i === 0 && latest === null
                      ? { viewTransitionName: 'advisor-reply' }
                      : undefined
                }
              >
                <MarkedText
                  text={exchange.reply}
                  marks={marksFor(
                    exchange.index,
                    exchange.greenHighlights,
                    numbered,
                    exchange.sweep,
                  )}
                />
              </p>
            </section>
          );
        })}
      </div>
      {latest !== null && <div ref={spacerRef} aria-hidden="true" />}
      {children ?? (
        <span
          ref={hintRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 rounded-md bg-[#f8f7f4] px-2.5 py-1 text-[0.8125rem] whitespace-nowrap text-ink-faint opacity-0 shadow-[0_1px_4px_rgb(45_42_34/8%)] transition-opacity duration-200 group-has-[[data-reply]:hover]:opacity-100"
        >
          {ADVISOR_COPY.selectHint}
        </span>
      )}
    </div>
  );
}

export default ScreenThread;
