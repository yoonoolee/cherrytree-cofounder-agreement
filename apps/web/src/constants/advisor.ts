import type { AgentErrorCode } from '../lib/agent.ts';

/** The card under the Advisor's last answer once a big question is covered; its button opens the next. */
export const ADVISOR_MOVE_ON = {
  sectionDone: (section: string) => `${section} is covered`,
  questionDone: 'This question is covered',
  saved: 'Your answers are saved',
  button: 'Continue',
};

/** An earlier question opened from the section menu, read only. */
export const ADVISOR_LOOK_BACK = {
  note: 'An earlier question. You can read it, not change it.',
  back: 'Back to current question',
};

export const ADVISOR_COPY = {
  replyPlaceholder: 'The more you share, the better. Just brain dump.',
  followupPlaceholder: 'Reply',
  /** Read to screen readers while the Advisor works on a reply (the screen shows dots). */
  thinking: 'Working on your answer',
  /** Asked before leaving while the Advisor answers: leaving cancels the reply, unsaved. */
  leaveWhileAnswering:
    "The Advisor is still answering. If you leave now, what you just sent won't be saved. Leave anyway?",
  loadError: "We couldn't load your conversation.",
  loadErrorBody: 'Check your connection and try again. Your answers are saved.',
};

/** Shown once the Advisor ends the interview; `action` starts the draft. */
export const ADVISOR_COMPLETE = {
  title: 'That covers everything.',
  body: 'Your answers are saved. Next, Cherrytree writes the first draft of your cofounder agreement from them. You can come back and change your answers.',
  action: 'Write my draft',
};

/** What the user sees when a turn fails; their reply stays in the box. */
export function advisorErrorMessage(
  code: AgentErrorCode,
  retryAfterSeconds: number | null,
): string {
  switch (code) {
    case 'temporary':
      return 'Something went wrong. Your message is still here. Send it again.';
    case 'refusal':
      return "I couldn't respond to that. Try rephrasing your message.";
    case 'stale':
      return 'This conversation moved on in another tab. Your message is still here.';
    case 'rate_limited': {
      const minutes = retryAfterSeconds ? Math.ceil(retryAfterSeconds / 60) : null;
      return minutes
        ? `You've sent a lot of messages this hour. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`
        : "You've sent a lot of messages this hour. Try again later.";
    }
    case 'unauthenticated':
      return 'Your session has expired. Reload the page to continue.';
    case 'forbidden':
      return "You don't have access to this project.";
  }
}
