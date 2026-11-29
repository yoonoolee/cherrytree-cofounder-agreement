import type { DraftStatus } from '@cherrytree/shared';

import { advisorErrorMessage } from './advisor.ts';
import type { AgentErrorCode } from '../lib/agent.ts';

/** The Drafting + Review job's steps, in order, as the status screen lists them. */
export const DRAFT_STEPS: { statuses: DraftStatus[]; label: string }[] = [
  { statuses: ['queued', 'drafting'], label: 'Writing the agreement from your answers' },
  { statuses: ['reviewing'], label: 'Checking it for consistency and open questions' },
];

export const DRAFT_STATUS_COPY = {
  working: {
    title: 'Writing your draft…',
    body: 'This takes a few minutes. You can close this page; your draft keeps going and will be here when you come back.',
  },
  failed: {
    title: "We couldn't write your draft.",
    body: 'Your answers are saved. Try again.',
    action: 'Try again',
  },
  /** On the button while the draft is being started. */
  starting: 'Starting…',
  /** Asked before writing a new draft while there is a saved one. */
  replace: {
    body: 'Your current draft, with its edits and comments, will be replaced once the new one is ready.',
    confirm: 'Replace my draft',
    cancel: 'Keep my draft',
  },
};

/** The buttons between the interview and the draft. */
export const SWITCH_STAGE_COPY = {
  toInterview: 'Back to interview',
  cancelToInterview: 'Cancel and go back to interview',
  toDraft: 'Back to draft',
  working: 'Opening…',
  failed: "That didn't work. Try again.",
};

/** What the user sees when starting the draft fails. */
export function draftErrorMessage(code: AgentErrorCode): string {
  return code === 'stale'
    ? 'Your draft has already started, or the interview has questions left.'
    : advisorErrorMessage(code, null);
}
