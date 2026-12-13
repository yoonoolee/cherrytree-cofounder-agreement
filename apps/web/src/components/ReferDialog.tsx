import { useEffect, useRef, useState } from 'react';

import { REFER_COPY, SHARE_COPIED_MS, SHARE_URL } from '../constants/dashboard.ts';

/**
 * The dashboard's "Refer a friend" popup: the site link and its Copy button in one pill; the button
 * shows a tick once copied. Closes on Escape, the backdrop or ×; the copy button takes focus when it opens.
 */
function ReferDialog({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copyRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    copyRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // "Link copied" reverts to the label after a moment.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), SHARE_COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SHARE_URL);
      setCopied(true);
    } catch {
      // Clipboard access denied (permissions, insecure context): the link stays selectable by hand.
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="refer-title"
        className="relative w-full max-w-100 rounded-dash border border-dash-line bg-dash-card p-7 font-dash-sans font-light text-dash-ink shadow-dash-card"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full text-[20px] text-dash-muted transition-colors hover:text-dash-ink"
        >
          ×
        </button>
        <h2
          id="refer-title"
          className="font-dash-serif text-[28px] leading-[1.1] font-normal tracking-[0.01em]"
        >
          {REFER_COPY.title}
        </h2>
        <p className="mt-2 text-[15px] text-dash-body">{REFER_COPY.body}</p>
        {/* The link and its Copy button in one pill; once copied, the label becomes a tick. */}
        <div className="mt-6 flex items-center justify-between gap-3 rounded-full bg-dash-surface py-1 pr-1 pl-4">
          <span className="truncate text-[15px] text-dash-body select-all">
            {SHARE_URL.replace(/^https:\/\//, '')}
          </span>
          <button
            ref={copyRef}
            onClick={() => void copy()}
            aria-label={copied ? 'Link copied' : 'Copy link'}
            className="flex h-9 w-20 shrink-0 items-center justify-center rounded-full bg-dash-accent text-[14px] font-thin tracking-[0.04em] text-white transition-opacity hover:opacity-90"
          >
            {copied ? (
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-4.5 w-4.5">
                <path
                  d="M5 12.5l4.5 4.5L19 7.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              'Copy'
            )}
          </button>
        </div>
        <span role="status" className="sr-only">
          {copied ? 'Link to Cherrytree copied' : ''}
        </span>
      </div>
    </div>
  );
}

export default ReferDialog;
