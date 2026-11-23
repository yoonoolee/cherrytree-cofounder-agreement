import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { UserButton, useClerk } from '@clerk/react';

import { useUser } from '../hooks/useUser.ts';
import ArrowButton from '../components/ArrowButton.tsx';
import PaymentModal from '../components/PaymentModal.tsx';
import ErrorState from '../components/status/ErrorState.tsx';
import Skeleton from '../components/status/Skeleton.tsx';
import {
  AGREEMENT_STEPS,
  SHARE_COPIED_MS,
  SHARE_URL,
  agreementStage,
  editedLabel,
} from '../constants/dashboard.ts';
import { PROJECT_LOAD_ERROR } from '../constants/project.ts';
import { useNextSection } from '../hooks/useNextSection.ts';
import { useProjects, type ProjectWithId } from '../hooks/useProjects.ts';

/*
 * Layout after causal.so (a quiet top bar, a centred headline, one card), in the landing page's
 * fonts, card and button. Colours are the `dash-*` tokens in index.css.
 */

/** The landing nav's links. */
const NAV_LINK =
  'px-[11px] pt-2.5 pb-1.5 text-[15px] tracking-[0.01em] text-dash-muted transition-colors hover:text-dash-ink';
const TEXT_LINK = 'px-3.5 py-1.5 text-[13px] text-dash-body transition-colors hover:text-dash-ink';
const CARD_HEADING = 'font-dash-serif leading-[1.1] font-normal tracking-[0.01em]';

/** The one card on the page: the landing page's white card (9px corners, hairline border, soft lift). */
function Card({
  label,
  className = 'p-8',
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={`overflow-hidden rounded-dash border border-dash-line bg-dash-card shadow-dash-card ${className}`}
    >
      {children}
    </section>
  );
}

/**
 * The project being worked on: a tinted band with its name and status (like the landing page's
 * bento tiles), where it stands as a segmented bar, and the one next step.
 */
function AgreementCard({ project, onOpen }: { project: ProjectWithId; onOpen: () => void }) {
  const stage = agreementStage(project.draftStatus);
  const name = project.name || 'Untitled Project';
  // Only the interview has sections to resume at.
  const nextSection = useNextSection(project.id, stage.step === 0);
  return (
    <Card label={name} className="p-2">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 rounded-dash-inner bg-dash-surface px-7 pt-16 pb-6">
        <div>
          <h2 className={`${CARD_HEADING} text-[clamp(30px,3vw,40px)]`}>{name}</h2>
          {nextSection && (
            <p className="mt-2 text-[13px] text-dash-body">Next section: {nextSection}</p>
          )}
        </div>
        <p className="text-[13px] text-dash-muted">
          {stage.status} · <span>{editedLabel(project)}</span>
        </p>
      </div>

      <div className="px-7 pt-7 pb-6">
        {/* One segment per step: finished steps are filled, the current one half filled until the
            dashboard knows how far through it the user is. */}
        <ol className="grid grid-cols-4 gap-1.5">
          {AGREEMENT_STEPS.map((label, index) => {
            const state = index < stage.step ? 'done' : index === stage.step ? 'current' : 'todo';
            return (
              <li key={label} aria-current={state === 'current' ? 'step' : undefined}>
                <div className="h-1 overflow-hidden rounded-full bg-dash-surface">
                  <div
                    className={`h-full rounded-full bg-dash-accent ${state === 'done' ? 'w-full' : state === 'current' ? 'w-1/2' : 'w-0'}`}
                  />
                </div>
                <span
                  className={`mt-2.5 block text-[13px] ${state === 'todo' ? 'text-dash-muted' : 'text-dash-ink'}`}
                >
                  {label}
                </span>
              </li>
            );
          })}
        </ol>

        <div className="mt-8">
          <ArrowButton onClick={onOpen}>{stage.action}</ArrowButton>
        </div>
      </div>
    </Card>
  );
}

function DashboardPage() {
  const navigate = useNavigate();
  const {
    currentUser,
    loading: authLoading,
    authFailed,
    retryAuth,
    userMemberships,
    orgsLoaded,
  } = useUser();
  const { openUserProfile } = useClerk();
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  // "Link copied" reverts to the label after a moment.
  useEffect(() => {
    if (!linkCopied) return;
    const timer = setTimeout(() => setLinkCopied(false), SHARE_COPIED_MS);
    return () => clearTimeout(timer);
  }, [linkCopied]);

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(SHARE_URL);
      setLinkCopied(true);
    } catch {
      // Clipboard access denied (permissions, insecure context): the label stays as it is.
    }
  };

  const { projects, loading } = useProjects(currentUser, userMemberships, orgsLoaded, authLoading);
  const projectsLoading = authLoading || loading;
  // Projects come most recently opened first: the first is the one to continue.
  const [current, ...others] = projects;
  const openProject = (project: ProjectWithId) => void navigate(`/projects/${project.id}`);

  if (authFailed) {
    return (
      <div className="flex min-h-screen bg-paper px-6 font-ui text-ink sm:px-14">
        <ErrorState {...PROJECT_LOAD_ERROR.signIn} onRetry={retryAuth} />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-dash-canvas font-dash-sans font-light text-dash-ink">
      {/* Spaced like the landing nav, so the bar sits in the same place on both. */}
      <header className="flex w-full items-center justify-between px-dash-gutter py-3.5">
        {/* The landing nav's cherry mark. */}
        <svg viewBox="23 23 81 66" width={30} height={24} role="img" aria-label="Cherrytree">
          <path
            d="M44 62 Q46 38 62 28 M82 62 Q84 38 100 28"
            fill="none"
            stroke="currentColor"
            strokeWidth={7}
            strokeLinecap="round"
          />
          <circle cx={38} cy={74} r={14} fill="currentColor" />
          <circle cx={76} cy={74} r={14} fill="currentColor" />
        </svg>
        <nav aria-label="Main" className="flex items-center gap-1.5">
          <button onClick={() => openUserProfile()} className={NAV_LINK}>
            Billing
          </button>
          <button onClick={() => void copyShareLink()} className={NAV_LINK}>
            {linkCopied ? 'Link copied' : 'Refer a friend'}
          </button>
          <span role="status" className="sr-only">
            {linkCopied ? 'Link to Cherrytree copied' : ''}
          </span>
          <button
            onClick={() => window.Tally?.openPopup('2EEB99', { layout: 'modal', width: 700 })}
            className={NAV_LINK}
          >
            Contact
          </button>
          <div className="ml-2 flex">
            <UserButton appearance={{ elements: { avatarBox: 'w-8 h-8' } }} />
          </div>
        </nav>
      </header>

      {/* Fills the window below the header, content centred, so the page fits without scrolling. */}
      <main className="mx-auto flex w-full max-w-245 flex-1 flex-col justify-center px-6 py-14 sm:px-10">
        <div className="mb-10 animate-rise text-center">
          <h1 className={`${CARD_HEADING} text-[clamp(36px,5vw,60px)] leading-[1.05]`}>
            {current || projectsLoading
              ? 'Pick up where you left off.'
              : 'Start your cofounder agreement.'}
          </h1>
        </div>

        <div className="mx-auto w-full max-w-200 animate-rise [animation-delay:120ms]">
          {projectsLoading && (
            <div role="status">
              <span className="sr-only">Loading your agreement</span>
              <Skeleton className="h-80 rounded-dash" />
            </div>
          )}

          {!projectsLoading && current && (
            <>
              <AgreementCard project={current} onOpen={() => openProject(current)} />

              {others.length > 0 && (
                <ul
                  aria-label="Other agreements"
                  className="mt-6 flex flex-wrap justify-center gap-2"
                >
                  {others.map((project) => (
                    <li key={project.id}>
                      <button onClick={() => openProject(project)} className={TEXT_LINK}>
                        {project.name || 'Untitled Project'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-6 text-center">
                <button
                  onClick={() => setShowPaymentModal(true)}
                  className="text-[13px] text-dash-muted transition-colors hover:text-dash-ink"
                >
                  + Start another agreement
                </button>
              </div>
            </>
          )}

          {!projectsLoading && !current && (
            <Card label="New agreement">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className={`${CARD_HEADING} text-[clamp(24px,2.2vw,30px)]`}>New agreement</h2>
                  <p className="mt-1 text-[13px] text-dash-muted">
                    The Advisor interviews you, then drafts the agreement for you to review.
                  </p>
                </div>
                <ArrowButton onClick={() => setShowPaymentModal(true)}>
                  Create agreement
                </ArrowButton>
              </div>
            </Card>
          )}
        </div>
      </main>

      {showPaymentModal && <PaymentModal onClose={() => setShowPaymentModal(false)} />}
    </div>
  );
}

export default DashboardPage;
