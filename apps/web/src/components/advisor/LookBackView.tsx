import type { ReactNode } from 'react';
import type { AdvisorState } from '@cherrytree/shared';

import AdvisorText from './AdvisorText.tsx';
import ScreenThread from './ScreenThread.tsx';
import { ADVISOR_TEXT } from './typography.ts';
import ArrowButton from '../ArrowButton.tsx';
import ProjectLayout from '../ProjectLayout.tsx';
import { ADVISOR_LOOK_BACK } from '../../constants/advisor.ts';
import { numberHighlights, threadReplies, type AdvisorScreen } from '../../utils/advisorScreen.ts';

const STILL_PEN = { drawn: null, onDrawn: () => {} };

/**
 * An earlier question, opened from the section menu: its thread as it ended, with the Advisor's
 * last answer on it and the way back to the current question. Nothing on it can be changed.
 */
function LookBackView({
  screen,
  state,
  nav,
  onBack,
}: {
  screen: AdvisorScreen;
  state: AdvisorState;
  nav: ReactNode;
  onBack: () => void;
}) {
  const { highlights, numberOf } = numberHighlights(screen.followups);
  const replies = threadReplies(screen, null, highlights, null);
  const closing = screen.turns.at(-1)?.message.answer;
  return (
    <ProjectLayout
      pinHeader
      nav={nav}
      footer={
        <div className="animate-rise bg-paper py-5.5">
          {closing && <AdvisorText text={closing} className={`mb-5 ${ADVISOR_TEXT}`} />}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="font-sans text-[0.8125rem] text-ink-muted">{ADVISOR_LOOK_BACK.note}</p>
            <ArrowButton type="button" look="ink" onClick={onBack} className="font-sans">
              {ADVISOR_LOOK_BACK.back}
            </ArrowButton>
          </div>
        </div>
      }
    >
      <ScreenThread
        key={screen.id}
        screen={screen}
        state={state}
        replies={replies}
        sending={null}
        pen={STILL_PEN}
        numbered={highlights}
        numberOf={numberOf}
      />
    </ProjectLayout>
  );
}

export default LookBackView;
