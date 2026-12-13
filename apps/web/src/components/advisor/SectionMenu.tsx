import { useState } from 'react';

import type { AdvisorProgress, AskedQuestion } from '../../utils/advisorScreen.ts';

function Dot({ active, done }: { active?: boolean; done?: boolean }) {
  const fill = active ? 'border-ink bg-ink' : done ? 'border-accent bg-accent' : 'border-line';
  return <span className={`size-2.25 shrink-0 rounded-full border-[1.5px] ${fill}`} />;
}

/**
 * The current section; opens the interview's progress over every section, with the questions
 * asked in each: one opens to look back at it (`onOpen`), read only.
 */
function SectionMenu({
  sectionName,
  progress,
  questions,
  current,
  shown,
  onOpen,
}: {
  sectionName: string;
  progress: AdvisorProgress;
  questions: readonly AskedQuestion[];
  /** The screen the interview is on. */
  current: string;
  /** The screen on the page: `current`, or one looked back at. */
  shown: string;
  onOpen: (screenId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const percent = Math.round(progress.fraction * 100);
  const remaining = progress.sections.filter((section) => !section.done).length;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex items-center gap-2 px-1.5 py-1 text-sm"
      >
        <Dot active />
        {sectionName}
      </button>
      {open && (
        <div className="absolute top-full right-0 z-30 mt-3.5 max-h-[70vh] w-72 overflow-y-auto bg-paper pt-1 pb-2">
          <p className="mb-2.5">{percent}% complete</p>
          <div
            role="progressbar"
            aria-label="Interview progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-0.75 rounded-sm bg-line"
          >
            <div className="h-full rounded-sm bg-ink-muted" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-2.5 text-sm text-ink-muted">
            {remaining} {remaining === 1 ? 'section' : 'sections'} remaining
          </p>
          <p className="mt-5 mb-2 text-xs tracking-[0.034em] text-ink-muted uppercase">Sections</p>
          <ul className="flex flex-col gap-2.5">
            {progress.sections.map((section) => {
              const asked = questions.filter((q) => q.section === section.name);
              return (
                <li key={section.name}>
                  <span
                    className={`flex items-center gap-2 ${
                      section.active ? 'text-ink' : 'text-ink-muted'
                    }`}
                  >
                    <Dot active={section.active} done={section.done} />
                    {section.name}
                  </span>
                  {asked.length > 0 && (
                    <ul className="mt-1.5 ml-[0.28rem] flex flex-col gap-1 border-l border-line pl-3.5">
                      {asked.map((q) => (
                        <li key={q.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onOpen(q.id);
                            }}
                            aria-current={q.id === shown ? 'page' : undefined}
                            className={`line-clamp-2 text-left font-sans text-[0.8125rem] leading-snug transition-colors hover:text-ink ${
                              q.id === shown ? 'text-ink' : 'text-ink-muted'
                            }`}
                          >
                            {q.question}
                            {q.id === current && q.id !== shown && (
                              <span className="text-ink-faint"> · now</span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export default SectionMenu;
