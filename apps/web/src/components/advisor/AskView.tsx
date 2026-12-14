import { useEffect, useRef, type FormEvent } from 'react';
import { ADVISOR_REPLY_MAX_LENGTH, type AdvisorMessage } from '@cherrytree/shared';

import AdvisorText from './AdvisorText.tsx';
import { Sources } from './BottomBox.tsx';
import {
  ASK_NUMBER,
  ASK_QUESTION_TEXT,
  LEAD_TEXT,
  QUESTION_CARD,
  REPLY_TEXT,
} from './typography.ts';
import { ADVISOR_COPY } from '../../constants/advisor.ts';
import { submitOnEnter } from '../../utils/submitOnEnter.ts';

interface AskViewProps {
  question: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  /** What the Advisor said before a follow-up, small above it, with the web pages it used. */
  lead?: AdvisorMessage;
  /** The follow-up's number: the red highlight it asks about. */
  number?: number;
  /** False while the turn that asks the follow-up is still being saved. */
  ready?: boolean;
}

/**
 * A question to answer, centered with the reply box under it: a new screen's question before its
 * first reply, and each follow-up after it.
 */
function AskView({
  question,
  value,
  onChange,
  onSubmit,
  lead,
  number,
  ready = true,
}: AskViewProps) {
  const hasText = value.trim().length > 0;
  // Sent before the follow-up is saved: it goes as soon as it is.
  const queued = useRef(false);
  useEffect(() => {
    if (ready && queued.current && hasText) {
      queued.current = false;
      onSubmit();
    }
  }, [ready, hasText, onSubmit]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!hasText) return;
    if (ready) onSubmit();
    else queued.current = true;
  };

  return (
    <form onSubmit={submit} className="flex flex-col">
      {/* The front card of the deck (ScreenThread): it turns over to the back once sent. */}
      <div data-card className={`${QUESTION_CARD} min-h-0 flex-1 overflow-y-auto`}>
        {lead?.answer && (
          // Already shown as it streamed in on the card, while the Advisor was working on it.
          <div className={LEAD_TEXT}>
            <AdvisorText text={lead.answer} />
            <Sources message={lead} />
          </div>
        )}
        <div className={`relative mb-12 animate-rise ${ASK_QUESTION_TEXT}`}>
          {number !== undefined && <span className={`${ASK_NUMBER} text-needs-ink`}>{number}</span>}
          <AdvisorText text={question} heading="h1" className="w-fit" />
        </div>
        <label htmlFor="advisor-reply" className="sr-only">
          Your answer
        </label>
        {/* The send button sits on the reply's last line, above the underline, in its gutter. */}
        <div className="relative animate-rise border-b border-line transition-colors [animation-delay:90ms] focus-within:border-ink">
          <textarea
            id="advisor-reply"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={submitOnEnter}
            maxLength={ADVISOR_REPLY_MAX_LENGTH}
            placeholder={ADVISOR_COPY.replyPlaceholder}
            autoFocus
            className={`field-sizing-content block min-h-9.5 w-full resize-none border-0 bg-transparent pt-0 pb-4 outline-none placeholder:text-ink-faint ${REPLY_TEXT}`}
          />
          {/* Black as soon as there's text, even while the follow-up is still being saved. */}
          <button
            type="submit"
            disabled={!hasText}
            aria-label="Send"
            className={`absolute right-0 bottom-3.5 flex size-7.5 items-center justify-center rounded-full bg-ink text-[0.9375rem] text-paper transition-opacity ${hasText ? '' : 'opacity-25'}`}
          >
            ↑
          </button>
        </div>
      </div>
    </form>
  );
}

export default AskView;
