import { useState } from 'react';

import { SWITCH_STAGE_COPY } from '../../constants/draft.ts';

/**
 * Moves between the interview and the draft. On success the project's `draftStatus` changes and
 * the page moves by itself; an interview that just reopens updates in place.
 */
function SwitchStageButton({
  label,
  onSwitch,
  disabled = false,
}: {
  label: string;
  onSwitch: () => Promise<void>;
  disabled?: boolean;
}) {
  const [state, setState] = useState<'idle' | 'working' | 'failed'>('idle');

  const go = async () => {
    setState('working');
    try {
      await onSwitch();
      setState('idle');
    } catch (error) {
      console.error('Switching between the interview and the draft failed:', error);
      setState('failed');
    }
  };

  return (
    <span className="inline-flex items-center gap-3 text-sm">
      {state === 'failed' && (
        <span role="alert" className="text-danger">
          {SWITCH_STAGE_COPY.failed}
        </span>
      )}
      <button
        type="button"
        onClick={() => void go()}
        disabled={disabled || state === 'working'}
        className="text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline disabled:opacity-50"
      >
        {state === 'working' ? SWITCH_STAGE_COPY.working : label}
      </button>
    </span>
  );
}

export default SwitchStageButton;
