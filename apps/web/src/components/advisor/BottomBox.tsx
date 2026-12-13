import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { ADVISOR_REPLY_MAX_LENGTH, type AdvisorMessage } from '@cherrytree/shared';

import AdvisorText from './AdvisorText.tsx';
import { NumberTag } from './MarkedText.tsx';
import SourceLinks from './SourceLinks.tsx';
import { ADVISOR_TEXT, REPLY_TEXT } from './typography.ts';
import Working from '../status/Working.tsx';
import { ADVISOR_COPY, ADVISOR_MOVE_ON } from '../../constants/advisor.ts';
import { useStreamIn } from '../../hooks/useStreamIn.ts';
import { submitOnEnter } from '../../utils/submitOnEnter.ts';

/**
 * - `thinking`: the Advisor is working: dots until its answer starts, then the answer as it
 *   streams. While the sent reply is still moving up out of the box (`replyMoving`), the dots wait
 *   in place, unseen, so they don't draw under it.
 * - `followup`: the follow-up to answer, under the Advisor's answer, with the reply input. It shows
 *   while the turn that asks it is still being saved; the reply can be sent once it is (`canSend`).
 * - `moving`: the screen is covered; Next opens the next one.
 */
export type BottomBoxContent =
  | { kind: 'thinking'; answer: string; replyMoving: boolean }
  | {
      kind: 'followup';
      message: AdvisorMessage;
      question: string | null;
      number: number | undefined;
      value: string;
      onChange: (value: string) => void;
      onSubmit: () => void;
      canSend: boolean;
    }
  | { kind: 'moving'; message: AdvisorMessage; onNext: () => void };

function Answer({ text, style }: { text: string | null; style?: CSSProperties }) {
  return text ? <AdvisorText text={text} className="mb-2" style={style} /> : null;
}

/** Collapsed under the question: the web pages the answer used. */
function Sources({ message }: { message: AdvisorMessage }) {
  if (message.sources.length === 0) return null;
  return (
    <details className="mt-2 text-sm text-ink-muted">
      <summary className="cursor-pointer list-none select-none">› Sources</summary>
      <SourceLinks sources={message.sources} />
    </details>
  );
}

/** What the box says: the Advisor's answer, then the follow-up it asks, if any. */
function responseText(content: BottomBoxContent): [answer: string, question: string] {
  if (content.kind === 'thinking') return [content.answer, ''];
  const question = content.kind === 'followup' ? (content.question ?? '') : '';
  return [content.message.answer ?? '', question];
}

/** As much of what the box says as has streamed in; `done` once all of it has. */
interface Shown {
  answer: string;
  question: string;
  done: boolean;
}

function FollowupForm({
  content,
  shown,
}: {
  content: Extract<BottomBoxContent, { kind: 'followup' }>;
  shown: Shown;
}) {
  const canSend = content.canSend && content.value.trim().length > 0;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSend) content.onSubmit();
  };
  return (
    <form onSubmit={submit}>
      {/* Sent, the answer, question and reply move up into the thread (ScreenThread's `arriving`). */}
      <div className={`mb-4 ${ADVISOR_TEXT}`} aria-live="polite" aria-busy={!shown.done}>
        <Answer text={shown.answer} style={{ viewTransitionName: 'advisor-followup-answer' }} />
        {shown.question && (
          <div className="flex items-start" style={{ viewTransitionName: 'advisor-followup' }}>
            {content.number !== undefined && <NumberTag number={content.number} large />}
            <AdvisorText text={shown.question} heading="h2" />
          </div>
        )}
        {shown.done && <Sources message={content.message} />}
      </div>
      {shown.done && <ReplyInput content={content} canSend={canSend} />}
    </form>
  );
}

function ReplyInput({
  content,
  canSend,
}: {
  content: Extract<BottomBoxContent, { kind: 'followup' }>;
  canSend: boolean;
}) {
  return (
    <div className="relative animate-rise border-b border-line pb-2.5 transition-colors [animation-delay:120ms] focus-within:border-ink">
      <label htmlFor="advisor-followup-reply" className="sr-only">
        Your answer
      </label>
      <textarea
        id="advisor-followup-reply"
        rows={1}
        value={content.value}
        onChange={(event) => content.onChange(event.target.value)}
        onKeyDown={submitOnEnter}
        maxLength={ADVISOR_REPLY_MAX_LENGTH}
        placeholder={ADVISOR_COPY.followupPlaceholder}
        autoFocus
        autoComplete="off"
        style={{ viewTransitionName: 'advisor-followup-reply' }}
        className={`field-sizing-content block max-h-60 w-full resize-none border-0 bg-transparent p-0 outline-none placeholder:text-ink-faint ${REPLY_TEXT}`}
      />
      {/* In the reply's gutter, so the reply wraps as it will in the thread. */}
      <button
        type="submit"
        disabled={!canSend}
        aria-label="Send"
        className="absolute right-0 bottom-2.5 flex size-7.5 items-center justify-center rounded-md bg-ink text-[0.9375rem] text-paper transition-opacity disabled:opacity-25"
      >
        ↑
      </button>
    </div>
  );
}

/**
 * The panel pinned at the bottom of a screen: what the Advisor says or asks next. It reaches out of
 * the page's column by its own padding, so its text lines up with the thread's.
 */
function BottomBox({
  content,
  streamTurn,
  children,
}: {
  content: BottomBoxContent;
  /** The turn whose response streams in (this tab's latest); null shows the response whole. */
  streamTurn: number | null;
  children?: ReactNode;
}) {
  const {
    parts: [answer = '', question = ''],
    done,
  } = useStreamIn(streamTurn, responseText(content));
  const shown: Shown = { answer, question, done };
  return (
    <div className="-mx-4 animate-rise rounded-2xl bg-paper px-4 py-5.5 shadow-[0_12px_40px_rgb(45_42_34/12%)] sm:-mx-7 sm:px-7">
      {content.kind === 'thinking' && (
        <div className={ADVISOR_TEXT} aria-live="polite" aria-busy>
          {shown.answer ? (
            <AdvisorText text={shown.answer} />
          ) : (
            <Working
              label={ADVISOR_COPY.thinking}
              className={content.replyMoving ? 'invisible' : ''}
            />
          )}
        </div>
      )}
      {content.kind === 'followup' && <FollowupForm content={content} shown={shown} />}
      {content.kind === 'moving' && (
        <div className="flex flex-col gap-4 py-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
          <div className={`min-w-0 ${ADVISOR_TEXT}`} aria-live="polite" aria-busy={!shown.done}>
            <Answer text={shown.answer} />
            {shown.done && (
              <>
                <SourceLinks sources={content.message.sources} />
                <p className="animate-rise [animation-delay:60ms]">{ADVISOR_MOVE_ON.text}</p>
              </>
            )}
          </div>
          {/*
            On hover the button lengthens as an arrow slides in from past its right edge. An
            invisible copy at the full length holds the space, so the button grows into it (toward
            the text beside it on wide screens) and the text never reflows, also while the answer
            streams in before the button shows.
          */}
          <div className="grid shrink-0 self-start *:[grid-area:1/1] sm:self-auto">
            <span
              aria-hidden="true"
              className="invisible flex px-6 py-2.5 text-[0.84375rem] after:w-6 after:content-['']"
            >
              {ADVISOR_MOVE_ON.button}
            </span>
            {shown.done && (
              <button
                type="button"
                onClick={content.onNext}
                className="group inline-flex animate-rise items-center justify-self-start overflow-hidden rounded-lg bg-ink px-6 py-2.5 text-[0.84375rem] text-white transition hover:opacity-90 sm:justify-self-end"
              >
                {ADVISOR_MOVE_ON.button}
                <span
                  aria-hidden="true"
                  className="flex w-0 shrink-0 transition-[width] duration-300 group-hover:w-6 group-focus-visible:w-6 motion-reduce:transition-none"
                >
                  <svg
                    viewBox="0 0 30 24"
                    fill="none"
                    className="ml-2 h-3 w-4 shrink-0 translate-x-6 transition-transform duration-300 group-hover:translate-x-0 group-focus-visible:translate-x-0 motion-reduce:transition-none"
                  >
                    <path
                      d="M3 12h24M21 6l6 6-6 6"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </button>
            )}
          </div>
        </div>
      )}
      {children}
    </div>
  );
}

export default BottomBox;
