import type { DraftStatus } from '@cherrytree/shared';

import type { ProjectWithId } from '../hooks/useProjects.ts';
import { formatTimeAgo } from '../utils/dateUtils.ts';

/** The agreement's journey, in order; the hero card marks where the project is. */
export const AGREEMENT_STEPS = ['Interview', 'Draft', 'Review', 'Finalize'] as const;

export interface AgreementStage {
  /** Index into `AGREEMENT_STEPS`. */
  step: number;
  /** Said beside the edit time only when the bar can't say it: a draft that failed. */
  note?: string;
}

/** Where a project stands, from its draft status (null: the Advisor interview is still open). */
export function agreementStage(draftStatus: DraftStatus | null): AgreementStage {
  switch (draftStatus) {
    case null:
      return { step: 0 };
    case 'queued':
    case 'drafting':
    case 'reviewing':
      return { step: 1 };
    case 'failed':
      return { step: 1, note: "Draft didn't finish" };
    case 'ready':
      return { step: 2 };
  }
}

/** What "Refer a friend" copies: the marketing site, with no referral tracking. */
export const SHARE_URL = 'https://cherrytree.app';
/** How long "Link copied" shows before the label returns. */
export const SHARE_COPIED_MS = 2000;
/** The Refer a friend popup's words. */
export const REFER_COPY = {
  title: 'Refer a friend',
  body: 'Know cofounders who need an agreement? Send them Cherrytree.',
} as const;

/** "Edited 3h ago", from when the project last changed (or was created). */
export function editedLabel(project: ProjectWithId): string {
  const edited = project.lastUpdated || project.createdAt;
  return edited ? `Edited ${formatTimeAgo(edited)}` : '';
}

/**
 * The interview's first section (`apps/agent/.../content/interview.json`), where a project starts
 * before its first session. Copied rather than imported: the file holds the Advisor's prompt
 * guides, which stay out of the browser bundle. A test keeps the two in step.
 */
export const FIRST_INTERVIEW_SECTION = 'The company';
