import type { CSSProperties, ReactNode } from 'react';

import VestingChart from './VestingChart.tsx';

/** Share kept by a cofounder who leaves just before the end of each year, in %: nothing in year 1,
 *  as the cliff hasn't been reached. */
const VESTED = [0, 50, 75, 100] as const;

/** Each stack's coins from the bottom up, as x offsets so they look hand-stacked. */
const COIN_STACKS = [
  { label: 'Pay', center: 41, className: 'lp-tall-deep', coins: [8, 12, 7, 10] },
  { label: 'Spending', center: 119, className: 'lp-tall-soft', coins: [88, 84, 89, 86] },
] as const;

const STEPS = [
  { label: 'Notice', className: 'lp-tall-deep' },
  { label: 'Time to fix it', className: 'lp-tall-soft' },
  { label: 'Next step', className: 'lp-tall-light' },
] as const;

/** When a piece comes in, on the 0–8 count its panel's graphic is built over (--lp-step). */
const order = (i: number) => ({ '--i': i }) as CSSProperties;

const PANELS: readonly {
  title: string;
  desc: string;
  tone: 'pink' | 'beige' | 'blue' | 'green';
  visual: ReactNode;
}[] = [
  {
    title: 'Equity and vesting.',
    desc: "Agree who gets what, and how it's earned over time.",
    tone: 'pink',
    visual: (
      <div className="lp-tall-bars">
        <VestingChart vested={VESTED} split={60} />
      </div>
    ),
  },
  {
    title: 'How money is handled.',
    desc: 'Agree on pay, and when spending needs a conversation.',
    tone: 'beige',
    visual: (
      <svg className="lp-tall-svg" viewBox="0 0 160 160">
        {COIN_STACKS.map((stack, s) => (
          <g key={stack.label}>
            {stack.coins.map((x, i) => (
              <rect
                key={x}
                className={`lp-tall-piece ${stack.className}`}
                style={order(s * stack.coins.length + i)}
                x={x}
                y={106 - i * 22}
                width={64}
                height={17}
                rx={8.5}
              />
            ))}
            <text x={stack.center} y={148} textAnchor="middle">
              {stack.label}
            </text>
          </g>
        ))}
      </svg>
    ),
  },
  {
    title: 'Who does what.',
    desc: 'Clear roles and responsibilities for every cofounder.',
    tone: 'blue',
    visual: (
      <svg className="lp-tall-svg" viewBox="0 0 160 160">
        {/* The gap is cut out of the back circle, as in the logo, so the card's grain shows in it. */}
        <mask id="lp-roles-gap" maskUnits="userSpaceOnUse" x={0} y={0} width={160} height={160}>
          <rect width={160} height={160} fill="#fff" />
          <circle className="lp-tall-apart" cx={114} cy={80} r={50} fill="#000" />
        </mask>
        <g>
          <circle className="lp-tall-deep" cx={46} cy={80} r={42} mask="url(#lp-roles-gap)" />
          <text
            className="lp-tall-role lp-tall-piece"
            style={order(4)}
            x={36}
            y={84.5}
            textAnchor="middle"
          >
            CTO
          </text>
        </g>
        <g className="lp-tall-apart">
          <circle className="lp-tall-soft" cx={114} cy={80} r={42} />
          <text
            className="lp-tall-role lp-tall-piece"
            style={order(5)}
            x={114}
            y={84.5}
            textAnchor="middle"
          >
            CEO
          </text>
        </g>
      </svg>
    ),
  },
  {
    title: 'When things slip.',
    desc: 'Agree how to handle serious problems fairly.',
    tone: 'green',
    visual: (
      <svg className="lp-tall-svg" viewBox="0 0 160 160">
        {/* Each step leads to the next: a line runs down to it, then it comes in. */}
        {[43, 95].map((y, i) => (
          <path
            key={y}
            className="lp-tall-link"
            style={order(2 + i * 3)}
            d={`M34 ${y}v22`}
            stroke="var(--tone-deep)"
            strokeWidth={1.5}
          />
        ))}
        {STEPS.map((step, i) => (
          <g key={step.label} className="lp-tall-piece" style={order(i * 3)}>
            <circle className={step.className} cx={34} cy={28 + i * 52} r={15} />
            <text x={60} y={31.5 + i * 52}>
              {step.label}
            </text>
          </g>
        ))}
      </svg>
    ),
  },
];

/** Four panels, together as wide as the agreement above them, each with one graphic over a title and
 *  a line of copy. */
function AgreementPanels() {
  return (
    <div className="lp-tall">
      {PANELS.map((panel) => (
        <article key={panel.title} className={`lp-tall-panel lp-tone-${panel.tone} lp-rv`}>
          <div className="lp-feat-v2-grain" aria-hidden="true" />
          <div className="lp-tall-vis" aria-hidden="true">
            {panel.visual}
          </div>
          <div className="lp-bento-copy">
            <h3>{panel.title}</h3>
            <p>{panel.desc}</p>
          </div>
        </article>
      ))}
    </div>
  );
}

export default AgreementPanels;
