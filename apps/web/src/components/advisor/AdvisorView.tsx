import { useState } from 'react';
import type { AdvisorMessage } from '@cherrytree/shared';

import AdvisorText from './AdvisorText.tsx';
import AskView from './AskView.tsx';
import BottomBox, { type BottomBoxContent } from './BottomBox.tsx';
import DevTools from './DevTools.tsx';
import LookBackView from './LookBackView.tsx';
import ScreenThread from './ScreenThread.tsx';
import SectionMenu from './SectionMenu.tsx';
import StartDraftButton from '../draft/StartDraftButton.tsx';
import SwitchStageButton from '../draft/SwitchStageButton.tsx';
import LeavePrompt from '../LeavePrompt.tsx';
import ProjectLayout from '../ProjectLayout.tsx';
import ErrorState from '../status/ErrorState.tsx';
import ProjectSkeleton from '../status/ProjectSkeleton.tsx';
import {
  ADVISOR_COMPLETE,
  ADVISOR_COPY,
  ADVISOR_MOVE_ON,
  advisorErrorMessage,
} from '../../constants/advisor.ts';
import { SWITCH_STAGE_COPY } from '../../constants/draft.ts';
import { useAdvisor } from '../../hooks/useAdvisor.ts';
import { useAdvisorTurn } from '../../hooks/useAdvisorTurn.ts';
import { useHasDraft } from '../../hooks/useHasDraft.ts';
import { AgentError, reopenDraft, reopenInterview } from '../../lib/agent.ts';
import { env } from '../../lib/env.ts';
import {
  advisorProgress,
  advisorView,
  askedQuestions,
  followupText,
  numberHighlights,
  screenFor,
  threadReplies,
} from '../../utils/advisorScreen.ts';
import { canViewTransition, withViewTransition } from '../../utils/viewTransition.ts';

/** How long a sent follow-up's exchange takes to fade in (index.css `--animate-arrive`). */
const FOLLOWUP_ARRIVE_MS = 600;

/**
 * The Advisor interview: one screen per question the Advisor asks. A blank screen asks it; once the
 * user replies, the replies stack on it with the Advisor's highlights, and the bottom box asks the
 * follow-ups, then moves on. Mount it keyed by project.
 */
function AdvisorView({ projectId }: { projectId: string }) {
  const advisor = useAdvisor(projectId);
  const { live, error, send, clear } = useAdvisorTurn(projectId);
  const hasDraft = useHasDraft(projectId);
  // The pen on turn `turn`, set once its reply has finished moving into the thread, with how many of
  // its highlights' strokes it has drawn. The turn runs meanwhile; its highlights and response wait
  // for the move, so it buys the Advisor time.
  const [pen, setPen] = useState<{ turn: number; drawn: number } | null>(null);
  const [reply, setReply] = useState('');
  const [movedOn, setMovedOn] = useState<number | null>(null);
  // An earlier screen opened from the section menu, read only.
  const [lookBack, setLookBack] = useState<string | null>(null);

  if (advisor.status === 'loading') return <ProjectSkeleton />;
  if (advisor.status === 'error') {
    return (
      <ProjectLayout>
        <ErrorState
          title={ADVISOR_COPY.loadError}
          body={
            advisor.error instanceof AgentError
              ? advisorErrorMessage(advisor.error.code, advisor.error.retryAfterSeconds)
              : ADVISOR_COPY.loadErrorBody
          }
          onRetry={advisor.retry}
        />
      </ProjectLayout>
    );
  }

  const { state, turns } = advisor;
  // A reply on its way isn't saved if the draft opens meanwhile.
  const sending = live !== null && !turns.some((t) => t.index === live.index);
  const toDraft = hasDraft && (
    <SwitchStageButton
      label={SWITCH_STAGE_COPY.toDraft}
      onSwitch={() => reopenDraft(projectId)}
      disabled={sending}
    />
  );
  const view = advisorView(state, turns, movedOn);
  if (!view || view.kind === 'complete') {
    return (
      <ProjectLayout
        nav={
          <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2">
            <SwitchStageButton
              label={SWITCH_STAGE_COPY.toInterview}
              onSwitch={() => reopenInterview(projectId)}
            />
            {toDraft}
          </div>
        }
      >
        {view?.answer && (
          <AdvisorText text={view.answer} className="mb-8 max-w-2xl animate-rise text-lg" />
        )}
        <h1 className="animate-rise font-ui text-4xl sm:text-5xl [animation-delay:80ms]">
          {ADVISOR_COMPLETE.title}
        </h1>
        <p className="mt-4 max-w-2xl animate-rise text-base text-ink-muted [animation-delay:140ms]">
          {ADVISOR_COMPLETE.body}
        </p>
        <div className="animate-rise [animation-delay:200ms]">
          <StartDraftButton
            projectId={projectId}
            label={ADVISOR_COMPLETE.action}
            replaces={hasDraft}
          />
        </div>
      </ProjectLayout>
    );
  }

  const { screen, moving } = view;
  const past =
    lookBack !== null && lookBack !== screen.id ? screenFor(state, turns, lookBack) : null;
  const openScreen = (screenId: string) => {
    setLookBack(screenId === screen.id ? null : screenId);
    window.scrollTo(0, 0);
  };
  const sectionMenu = (
    <SectionMenu
      sectionName={past?.sectionName ?? screen.sectionName}
      progress={advisorProgress(state, past?.sectionName ?? screen.sectionName)}
      questions={askedQuestions(state, screen.id)}
      current={screen.id}
      shown={past?.id ?? screen.id}
      onOpen={openScreen}
    />
  );
  if (past) {
    // A reply still on its way isn't saved if the page is left from here either.
    return (
      <>
        <LeavePrompt when={sending} message={ADVISOR_COPY.leaveWhileAnswering} />
        <LookBackView
          screen={past}
          state={state}
          nav={sectionMenu}
          onBack={() => openScreen(screen.id)}
        />
      </>
    );
  }
  // This tab's turn shows until Firestore has it.
  const liveTurn =
    live && live.screen === screen.id && !turns.some((t) => t.index === live.index) ? live : null;
  // This tab's latest turn on this screen, saved or not: the pen draws its highlights in.
  const sweeping = live?.screen === screen.id ? live : null;
  // The pen starts once every highlight is in, so it can draw them in reading order: the output
  // has them all before the message.
  const drawn =
    sweeping &&
    pen?.turn === sweeping.index &&
    (sweeping.answer || sweeping.message || sweeping.saved)
      ? pen.drawn
      : null;
  // Until then the red ones stay out, so their numbers don't shift the text as they stream in.
  const sweepingRed = sweeping && drawn !== null ? sweeping.redHighlights : [];
  const waitingRed = new Set(
    drawn === null ? sweeping?.redHighlights.map((r) => r.followupId) : undefined,
  );
  const { highlights, numberOf } = numberHighlights(
    screen.followups.filter((f) => !waitingRed.has(f.id)),
    sweepingRed,
  );
  const replies = threadReplies(screen, liveTurn, highlights, sweeping?.index ?? null);
  const strokes = replies.flatMap((r) => r.segments).filter((s) => s.stroke !== null).length;
  // Highlights come first: the response streams in once the last one is drawn.
  const highlightsIn = !sweeping || (drawn !== null && drawn >= strokes);
  // The follow-up this tab's turn asks, shown once written; it can be answered once saved.
  const liveMessage = liveTurn?.message;
  const liveFollowup =
    liveMessage?.type === 'followup' && liveMessage.followupId && liveTurn?.followupText
      ? { message: liveMessage, id: liveMessage.followupId, question: liveTurn.followupText }
      : null;

  // The input clears as the reply is sent, and gets it back if the turn fails.
  const submit = () => {
    const text = reply.trim();
    setReply('');
    void send(screen.id, text, state.turnCount).then((ok) => !ok && setReply(text));
  };
  // The first reply moves up into the thread; a follow-up's exchange lifts out of the bottom sheet
  // into a card on the thread, or without view transitions fades in there (ScreenThread). The pen
  // draws the highlights once it's in place.
  const submitWithTransition = () => {
    const index = state.turnCount;
    const startPen = () => setPen({ turn: index, drawn: 0 });
    if (screen.turns.length === 0) {
      void withViewTransition(submit, 'reply').then(startPen);
    } else if (canViewTransition()) {
      void withViewTransition(submit, 'followup').then(startPen);
    } else {
      submit();
      window.setTimeout(startPen, FOLLOWUP_ARRIVE_MS);
    }
  };

  const followupBox = (
    message: AdvisorMessage,
    followupId: string,
    question: string | null,
    canSend: boolean,
  ): BottomBoxContent => ({
    kind: 'followup',
    message,
    question,
    number: numberOf(followupId),
    value: reply,
    onChange: setReply,
    onSubmit: submitWithTransition,
    canSend,
  });

  const last = screen.turns.at(-1);
  let box: BottomBoxContent | null = null;
  if (!highlightsIn || (liveTurn && !liveFollowup)) {
    box = {
      kind: 'thinking',
      answer: highlightsIn ? (liveTurn?.answer ?? '') : '',
      replyMoving: live !== null && live.index !== pen?.turn,
      reply: screen.turns.length > 0,
    };
  } else if (liveFollowup) {
    box = followupBox(liveFollowup.message, liveFollowup.id, liveFollowup.question, false);
  } else if (moving && last) {
    // A move to the next section opens a screen of that section: the card says this one is done.
    const nextScreen = state.screens.at(-1);
    const nextSection =
      moving.type === 'next_section'
        ? state.sections.find((s) => s.id === nextScreen?.section)?.name
        : undefined;
    box = {
      kind: 'moving',
      message: moving,
      title: nextSection
        ? ADVISOR_MOVE_ON.sectionDone(screen.sectionName)
        : ADVISOR_MOVE_ON.questionDone,
      button: ADVISOR_MOVE_ON.button,
      onNext: () =>
        void withViewTransition(() => {
          setMovedOn(last.index);
          setReply('');
          window.scrollTo(0, 0);
        }, 'next-screen'),
    };
  } else if (last?.message.followupId) {
    const { followupId } = last.message;
    box = followupBox(last.message, followupId, followupText(state, followupId), true);
  }

  const errorAlert = error && (
    <p role="alert" className="mt-4 text-sm text-danger">
      {advisorErrorMessage(error.code, error.retryAfterSeconds)}
    </p>
  );

  return (
    <ProjectLayout
      pinHeader
      nav={
        <div className="flex items-center gap-4">
          {toDraft}
          {env.devTools && (
            <DevTools
              projectId={projectId}
              onReset={() => {
                clear();
                setPen(null);
                setReply('');
                setMovedOn(null);
              }}
            />
          )}
          {sectionMenu}
        </div>
      }
      footer={
        box && (
          <BottomBox content={box} streamTurn={sweeping?.index ?? null}>
            {errorAlert}
          </BottomBox>
        )
      }
    >
      <LeavePrompt when={liveTurn !== null} message={ADVISOR_COPY.leaveWhileAnswering} />
      {screen.turns.length === 0 && !liveTurn ? (
        <>
          <AskView
            question={screen.question}
            value={reply}
            onChange={setReply}
            onSubmit={submitWithTransition}
          />
          {errorAlert}
        </>
      ) : (
        <ScreenThread
          screen={screen}
          state={state}
          replies={replies}
          sending={liveTurn?.index ?? null}
          pen={{
            drawn,
            onDrawn: (stroke) =>
              setPen((current) =>
                current?.drawn === stroke ? { ...current, drawn: stroke + 1 } : current,
              ),
          }}
          numbered={highlights}
          numberOf={numberOf}
        />
      )}
    </ProjectLayout>
  );
}

export default AdvisorView;
