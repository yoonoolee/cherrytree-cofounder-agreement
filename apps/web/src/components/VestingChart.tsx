import type { CSSProperties } from 'react';

const YEARS = ['Year 1', 'Year 2', 'Year 3', 'Year 4'] as const;

/** Four-year vesting with a one-year cliff. `vested` is the share kept (in %) at evenly spaced points
 *  over the four years; year 1's are 0, drawn as grey stubs, and the cliff line follows them. With
 *  `split` (the first cofounder's share of the equity, in %), each bar is divided between the two
 *  cofounders in the card's tones (`lp-tone-*`), and the last one is labelled. */
function VestingChart({ vested, split }: { vested: readonly number[]; split?: number }) {
  const cliff = vested.findIndex((pct) => pct > 0);
  return (
    <div className="lp-agv-vest">
      <div className="lp-agv-cols" style={{ gridTemplateColumns: `repeat(${vested.length}, 1fr)` }}>
        {vested.map((pct, i) => (
          <div
            key={i}
            className={`lp-agv-col${pct === 0 ? ' none' : ''}${i === cliff ? ' cliff' : ''}`}
            style={
              {
                height: `${Math.max(pct, 4)}%`,
                '--i': i,
                ...(split !== undefined &&
                  pct > 0 && {
                    background: `linear-gradient(to top, var(--tone-deep) ${split}%, var(--tone-soft) ${split}%)`,
                  }),
              } as CSSProperties
            }
          >
            {split !== undefined && i === vested.length - 1 && (
              <>
                <span className="lp-agv-share" style={{ bottom: `${split / 2}%` }}>
                  {split}%
                </span>
                <span className="lp-agv-share" style={{ bottom: `${(100 + split) / 2}%` }}>
                  {100 - split}%
                </span>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="lp-agv-axis">
        {YEARS.map((year) => (
          <span key={year}>{year}</span>
        ))}
      </div>
    </div>
  );
}

export default VestingChart;
