import type { FormEvent, ReactNode } from 'react';
import { ADVISOR_REPLY_MAX_LENGTH, type AdvisorMessage } from '@cherrytree/shared';

import AdvisorText from './AdvisorText.tsx';
import { NumberTag } from './MarkedText.tsx';
import SourceLinks from './SourceLinks.tsx';
import { ADVISOR_TEXT, REPLY_TEXT } from './typography.ts';
import ArrowButton from '../ArrowButton.tsx';
import Working from '../status/Working.tsx';
import { ADVISOR_COPY, ADVISOR_MOVE_ON } from '../../constants/advisor.ts';
import { useStreamIn } from '../../hooks/useStreamIn.ts';
import { submitOnEnter } from '../../utils/submitOnEnter.ts';

/**
 * - `thinking`: the Advisor is working: dots until its answer starts, then the answer as it
 *   streams. Until the sent reply is in place in the thread (`replyMoving`), the dots wait
 *   in place, unseen, so they don't draw under it. After a follow-up the reply line stays under it.
 * - `followup`: the follow-up to answer, under the Advisor's answer, with the reply input. It shows
 *   while the turn that asks it is still being saved; the reply can be sent once it is (`canSend`).
 * - `moving`: the screen is covered: the Advisor's last answer, then a card that says so, with the
 *   button that opens the next screen.
 */
export type BottomBoxContent =
  | {
      kind: 'thinking';
      answer: string;
      replyMoving: boolean;
      /** Answering a follow-up: the reply line stays, empty, until the next one can be sent. */
      reply: boolean;
    }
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
  | {
      kind: 'moving';
      message: AdvisorMessage;
      title: string;
      button: string;
      onNext: () => void;
    };

function Answer({ text }: { text: string | null }) {
  return text ? <AdvisorText text={text} className="mb-2" /> : null;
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
    // Sent, it lifts out of the sheet into the exchange's card on the thread (`followup`, index.css),
    // or without view transitions the box clears and the exchange fades in there (ScreenThread).
    <form onSubmit={submit} data-exchange>
      <div className={`mb-8 ${ADVISOR_TEXT}`} aria-live="polite" aria-busy={!shown.done}>
        <Answer text={shown.answer} />
        {shown.question && (
          <div className="flex items-start">
            {content.number !== undefined && <NumberTag number={content.number} large />}
            <AdvisorText text={shown.question} heading="h2" />
          </div>
        )}
        {shown.done && <Sources message={content.message} />}
      </div>
      <ReplyInput value={content.value} onChange={content.onChange} canSend={canSend} />
    </form>
  );
}

/** The reply line. It stays while the Advisor answers (no `onChange`: it can't be typed in then). */
function ReplyInput({
  value,
  onChange,
  canSend,
}: {
  value: string;
  onChange?: (value: string) => void;
  canSend: boolean;
}) {
  return (
    <div className="relative rounded-[1.8rem] border border-line py-3 pr-2 pl-6 transition-colors focus-within:border-ink/25">
      <label htmlFor="advisor-followup-reply" className="sr-only">
        Your answer
      </label>
      <textarea
        id="advisor-followup-reply"
        rows={1}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        disabled={!onChange}
        onKeyDown={submitOnEnter}
        maxLength={ADVISOR_REPLY_MAX_LENGTH}
        placeholder={ADVISOR_COPY.followupPlaceholder}
        autoFocus={onChange !== undefined}
        autoComplete="off"
        className={`field-sizing-content block max-h-60 w-full resize-none border-0 bg-transparent p-0 outline-none placeholder:text-ink-faint ${REPLY_TEXT}`}
      />
      {/* A pill at one line (its radius is half its height); a rounded box as the reply grows. The
          button sits in the reply's gutter (REPLY_TEXT's right padding), on its last line, 13px in from
          the right and bottom: centred in a one-line pill (55px inside, 30px button). */}
      <button
        type="submit"
        disabled={!canSend}
        aria-label="Send"
        className="absolute right-[0.8rem] bottom-[0.8rem] flex size-7.5 items-center justify-center rounded-full bg-ink text-[0.9375rem] text-paper transition-opacity disabled:opacity-25"
      >
        ↑
      </button>
    </div>
  );
}

/**
 * What's covered: a check, how far along the interview is, and the button on, centered in a card
 * of the dashboard's look, so it reads as done rather than as an input.
 */
function DoneCard({
  title,
  button,
  onNext,
}: {
  title: string;
  button: string;
  onNext: () => void;
}) {
  return (
    <div className="mt-5 flex animate-rise flex-col items-center rounded-2xl border border-dash-line bg-dash-surface/50 px-6 py-8 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-dash-accent text-white">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
          <path
            d="M5 12.5l4.5 4.5L19 7.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <p className="mt-4 text-[1.75rem] leading-[1.15] text-ink">{title}</p>
      <p className="mt-2 font-sans text-[0.8125rem] text-dash-muted">{ADVISOR_MOVE_ON.saved}</p>
      <ArrowButton type="button" look="ink" onClick={onNext} className="mt-6 font-sans">
        {button}
      </ArrowButton>
    </div>
  );
}

/** The panel pinned at the bottom of a screen: what the Advisor says or asks next. */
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
    // In the page's bottom sheet (ProjectLayout), above the disclaimer.
    <div className="animate-rise pt-8 pb-3 sm:pt-10">
      {content.kind === 'thinking' && (
        <>
          <div className={`mb-8 ${ADVISOR_TEXT}`} aria-live="polite" aria-busy>
            {shown.answer ? (
              <AdvisorText text={shown.answer} />
            ) : (
              <Working
                label={ADVISOR_COPY.thinking}
                className={content.replyMoving ? 'invisible' : ''}
              />
            )}
          </div>
          {content.reply && <ReplyInput value="" canSend={false} />}
        </>
      )}
      {content.kind === 'followup' && <FollowupForm content={content} shown={shown} />}
      {content.kind === 'moving' && (
        <div aria-live="polite" aria-busy={!shown.done}>
          {shown.answer && (
            <div className={ADVISOR_TEXT}>
              <Answer text={shown.answer} />
              {shown.done && <SourceLinks sources={content.message.sources} />}
            </div>
          )}
          {shown.done && (
            <DoneCard title={content.title} button={content.button} onNext={content.onNext} />
          )}
        </div>
      )}
      {children}
    </div>
  );
}

export default BottomBox;
