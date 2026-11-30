import { useState } from 'react';

import { resetProject, skipInterview, upgradeInterview } from '../../lib/agent.ts';

function DevButton({
  label,
  working,
  title,
  confirm,
  run,
}: {
  label: string;
  working: string;
  title: string;
  /** Asked before running, for an action that can't be undone. */
  confirm?: string;
  run: () => Promise<void>;
}) {
  const [state, setState] = useState<'idle' | 'working' | 'failed'>('idle');
  const click = async () => {
    if (confirm && !window.confirm(confirm)) return;
    setState('working');
    try {
      await run();
      setState('idle');
    } catch (error) {
      console.error(`${label} failed:`, error);
      setState('failed');
    }
  };
  return (
    <button
      type="button"
      onClick={() => void click()}
      disabled={state === 'working'}
      title={title}
      className="rounded-full border border-dashed border-ink-faint px-3 py-1 text-[0.75rem] text-ink-muted transition hover:border-ink hover:text-ink disabled:opacity-50"
    >
      {state === 'working' ? working : state === 'failed' ? `${label} failed, retry` : label}
    </button>
  );
}

/**
 * Test shortcuts for dev and local builds only (`env.devTools`); the agent refuses them unless
 * `DEV_TOOLS` is on. `onReset` drops what this tab holds of the interview that was deleted.
 */
function DevTools({ projectId, onReset }: { projectId: string; onReset: () => void }) {
  return (
    <>
      {/* Ad hoc, for writing the interview content (agent `devtools/upgrade_interview.py`). */}
      <DevButton
        label="Use latest interview"
        working="Updating…"
        title="Dev only: switch to the current interview.json, keeping the answers so far"
        run={() => upgradeInterview(projectId)}
      />
      <DevButton
        label="Skip to the end"
        working="Skipping…"
        title="Dev only: end the interview with the answers so far"
        run={() => skipInterview(projectId)}
      />
      <DevButton
        label="Reset"
        working="Resetting…"
        title="Dev only: delete the interview and draft and start the project over"
        confirm="Delete this project's interview and draft and start over? This can't be undone."
        run={async () => {
          await resetProject(projectId);
          onReset();
        }}
      />
    </>
  );
}

export default DevTools;
