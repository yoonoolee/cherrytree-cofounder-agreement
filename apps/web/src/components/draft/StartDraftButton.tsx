import { useState } from 'react';

import { DRAFT_STATUS_COPY, draftErrorMessage } from '../../constants/draft.ts';
import { AgentError, startDraft } from '../../lib/agent.ts';

/**
 * Starts Drafting + Review. On success the project's `draftStatus` changes and the page moves on
 * by itself, so the button only reports a failure. With a saved draft (`replaces`), it asks first;
 * `null` means that isn't known yet, so it waits.
 */
function StartDraftButton({
  projectId,
  label,
  replaces = false,
}: {
  projectId: string;
  label: string;
  replaces?: boolean | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setPending(true);
    setError(null);
    try {
      await startDraft(projectId);
    } catch (cause) {
      console.error('Starting the draft failed:', cause);
      setError(draftErrorMessage(cause instanceof AgentError ? cause.code : 'temporary'));
      setPending(false);
    }
  };

  return (
    <div className="mt-10 flex flex-col items-start gap-4">
      {confirming && (
        <p className="max-w-xl animate-fade text-sm">{DRAFT_STATUS_COPY.replace.body}</p>
      )}
      <div className="flex flex-wrap items-center gap-5">
        <button
          type="button"
          onClick={() => (replaces && !confirming ? setConfirming(true) : void start())}
          disabled={pending || replaces === null}
          aria-busy={pending}
          className="inline-flex items-center gap-2.5 rounded-full bg-ink px-6 py-2.5 text-sm text-paper transition-opacity hover:opacity-85 disabled:cursor-default disabled:opacity-80"
        >
          {pending && (
            <span
              aria-hidden
              className="size-3.5 animate-spin rounded-full border-2 border-paper/30 border-t-paper"
            />
          )}
          {pending
            ? DRAFT_STATUS_COPY.starting
            : confirming
              ? DRAFT_STATUS_COPY.replace.confirm
              : label}
        </button>
        {confirming && !pending && (
          <button type="button" onClick={() => setConfirming(false)} className="text-sm underline">
            {DRAFT_STATUS_COPY.replace.cancel}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="animate-fade text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export default StartDraftButton;
