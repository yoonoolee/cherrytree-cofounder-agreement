import {
  useState,
  useEffect,
  useRef,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router';

import { usePageMeta } from '../hooks/usePageMeta.ts';
import MarketingNav, { HOW_IT_WORKS_ID } from '../components/MarketingNav.tsx';
import MarketingFooter from '../components/MarketingFooter.tsx';
import { goToDashboard } from '../utils/goToDashboard.ts';
import PlanCards from '../components/PlanCards.tsx';
import ScrollLitStatement from '../components/ScrollLitStatement.tsx';
import ProtectCta from '../components/ProtectCta.tsx';
import FaqList, { type Faq } from '../components/FaqList.tsx';
import ButtonArrow from '../components/ButtonArrow.tsx';
import AnnotatedAgreement from '../components/AnnotatedAgreement.tsx';
import AgreementPanels from '../components/AgreementPanels.tsx';
import VestingChart from '../components/VestingChart.tsx';
import LandingIntro from '../components/LandingIntro.tsx';
import LogoMark from '../components/LogoMark.tsx';
import { type IntroPhase, shouldPlayIntro, trackLandingScroll } from '../utils/landingIntro.ts';

type Timer = ReturnType<typeof setTimeout>;

// ── How it works: one looping demo per step, on a white card over the painting ──────────────────

function DemoCard({ center = false, children }: { center?: boolean; children: ReactNode }) {
  return (
    <div className="lp-fp">
      <div className="lp-fp-white">
        <div className={`lp-fp-content${center ? ' lp-fp-center' : ''}`}>{children}</div>
      </div>
    </div>
  );
}

const S1_QUESTION = 'What are you building?';
const S1_ANSWER =
  "We're building Cherrytree, an app that helps founders write their cofounder agreements. " +
  "Avery and I started it last spring. I'm CEO, Avery runs product as CTO, and we're both " +
  "full-time. We're thinking 60/40 since I put in the first $20k.";
const S1_ANSWER_MS = 900;
const S1_CHAR_MS = 28;
const S1_HOLD_MS = 2800;

// The question, then the founder's answer typing itself out on the right, line by line like a doc.
function PanelBrainDump() {
  const [typed, setTyped] = useState(0);
  useEffect(() => {
    const timers: Timer[] = [];
    const t = (fn: () => void, ms: number) => {
      timers.push(setTimeout(fn, ms));
    };
    const run = () => {
      setTyped(0);
      for (let i = 1; i <= S1_ANSWER.length; i++) {
        t(() => setTyped(i), S1_ANSWER_MS + i * S1_CHAR_MS);
      }
      t(run, S1_ANSWER_MS + S1_ANSWER.length * S1_CHAR_MS + S1_HOLD_MS);
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <DemoCard center>
      <div className="lp-s1-chat">
        <p className="lp-s1-q">{S1_QUESTION}</p>
        {/* The full answer, hidden, holds the space so the question stays put as it types. */}
        <p className="lp-s1-answer">
          <span className="lp-s1-ghost" aria-hidden="true">
            {S1_ANSWER}
          </span>
          <span className="lp-s1-typed">
            {S1_ANSWER.slice(0, typed)}
            <span className="lp-icursor lp-dark" />
          </span>
        </p>
      </div>
    </DemoCard>
  );
}

const S2_MSGS = [
  {
    text: 'You mentioned putting in the first $20k. Was that for equity, or a loan to the company?',
    bot: true,
  },
  { text: "For equity. It's part of why I'm at 60%.", bot: false },
  {
    text: 'Got it. If someone leaves in the first year, what happens to their unvested shares?',
    bot: true,
  },
  { text: 'They go back to the company.', bot: false },
];

// Cherrytree's follow-ups and the founder's replies come in one by one, each question after a
// typing indicator.
function PanelFollowUps() {
  const [shown, setShown] = useState(0);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const timers: Timer[] = [];
    const t = (fn: () => void, ms: number) => {
      timers.push(setTimeout(fn, ms));
    };
    const show = (i: number) => {
      if (i >= S2_MSGS.length) {
        t(() => {
          setShown(0);
          show(0);
        }, 2200);
        return;
      }
      if (S2_MSGS[i]!.bot) {
        setTyping(true);
        t(() => {
          setTyping(false);
          setShown(i + 1);
          t(() => show(i + 1), 1600);
        }, 1100);
      } else {
        setShown(i + 1);
        t(() => show(i + 1), 1200);
      }
    };
    t(() => show(0), 400);
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <DemoCard>
      <div className="lp-fu-card">
        <div className="lp-fu-head">
          <div className="lp-fu-avatar">C</div>
          <div>
            <div className="lp-fu-name">Cherrytree</div>
            <div className="lp-fu-role">Following up on your answers</div>
          </div>
        </div>
        <div className="lp-fu-msgs">
          {S2_MSGS.slice(0, shown).map((m, i) => (
            <div key={i} className={`lp-fu-msg${m.bot ? '' : ' user'}`}>
              {m.text}
            </div>
          ))}
          {typing && (
            <div className="lp-fu-typing">
              <div className="lp-fu-dot" />
              <div className="lp-fu-dot" />
              <div className="lp-fu-dot" />
            </div>
          )}
        </div>
      </div>
    </DemoCard>
  );
}

// The agreement types itself out: preamble, background, then two sections.
const S3_BLOCKS = [
  {
    kind: 'p',
    text: 'This Agreement is made between Steve Bobs and Avery Dates (the "Cofounders") of Cherrytree, Inc. (the "Company").',
  },
  { kind: 'h', text: 'Background' },
  {
    kind: 'p',
    text: 'Cherrytree, Inc. is a Delaware corporation that helps startup founders create cofounder agreements. The Cofounders want to record how ownership and decisions are shared between them.',
  },
  { kind: 'h', text: '1. Equity' },
  {
    kind: 'p',
    text: "The Company's shares are allocated 60% to Steve Bobs and 40% to Avery Dates.",
  },
  { kind: 'h', text: '2. Vesting' },
  {
    kind: 'p',
    text: 'Shares vest monthly over four years. Unvested shares return to the Company if a Cofounder leaves.',
  },
].reduce<{ kind: string; text: string; start: number }[]>((blocks, b) => {
  const prev = blocks[blocks.length - 1];
  blocks.push({ ...b, start: prev ? prev.start + prev.text.length : 0 });
  return blocks;
}, []);
const S3_TOTAL = S3_BLOCKS.reduce((n, b) => n + b.text.length, 0);
const S3_CHAR_MS = 14;
const S3_START_MS = 600; // pause on the title before the first character
const S3_CLASS: Record<string, string> = { h: 'lp-dr-h', p: 'lp-dr-p' };

function PanelDraft() {
  const [typed, setTyped] = useState(0);
  const [cycle, setCycle] = useState(0);
  useEffect(() => {
    const timers: Timer[] = [];
    const t = (fn: () => void, ms: number) => {
      timers.push(setTimeout(fn, ms));
    };
    const run = () => {
      setTyped(0);
      setCycle((c) => c + 1);
      for (let i = 1; i <= S3_TOTAL; i++) t(() => setTyped(i), S3_START_MS + i * S3_CHAR_MS);
      t(run, S3_START_MS + S3_TOTAL * S3_CHAR_MS + 2600);
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, []);

  const ready = typed === S3_TOTAL;
  const visible = S3_BLOCKS.filter((b) => typed > b.start);
  return (
    <DemoCard>
      <div className="lp-dr-paper">
        <div key={cycle} className="lp-dr-head">
          <div className="lp-dr-doc-title">Cofounder Agreement</div>
          <div className="lp-dr-doc-sub">Cherrytree, Inc.</div>
        </div>
        {visible.map((b, i) => {
          const Tag = b.kind === 'h' ? 'h4' : 'p';
          return (
            <Tag key={b.start} className={S3_CLASS[b.kind]}>
              {b.text.slice(0, typed - b.start)}
              {i === visible.length - 1 && !ready && <span className="lp-icursor lp-dark" />}
            </Tag>
          );
        })}
      </div>
    </DemoCard>
  );
}

const S4_SIGNERS = ['Steve Bobs', 'Avery Dates'];
// Abstract agreement: each group is a heading bar followed by text lines (widths in %).
const S4_DOC = [
  [92, 100, 84, 60],
  [100, 96, 72],
  [88, 100, 54],
];
const S4_EDITED = '1-1'; // group-line that gets edited before signing

// The agreement is reviewed (one line edited), then each cofounder's signature writes itself in.
function PanelSign() {
  // 0 draft, 1 edited, 2 first signature, 3 second signature
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const timers: Timer[] = [];
    const t = (fn: () => void, ms: number) => {
      timers.push(setTimeout(fn, ms));
    };
    const run = () => {
      setPhase(0);
      [700, 1900, 3000].forEach((ms, i) => t(() => setPhase(i + 1), ms));
      t(run, 6200);
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <DemoCard>
      <div className="lp-sg-card">
        <div className="lp-sg-title">Cofounder Agreement</div>
        <div className="lp-sg-doc" aria-hidden="true">
          {S4_DOC.map((lines, g) => (
            <div key={g} className="lp-sg-group">
              <div className="lp-sg-line h" />
              {lines.map((w, l) => (
                <div
                  key={l}
                  className={`lp-sg-line${phase >= 1 && `${g}-${l}` === S4_EDITED ? ' edited' : ''}`}
                  style={{ width: `${w}%` }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="lp-sg-sigs">
          {S4_SIGNERS.map((name, i) => {
            const signed = phase >= i + 2;
            return (
              <div key={name} className={`lp-sg-sig${signed ? ' signed' : ''}`}>
                {signed && <span className="lp-sg-ink">{name}</span>}
              </div>
            );
          })}
        </div>
      </div>
    </DemoCard>
  );
}

const STEPS: readonly { title: string; short: string; Panel: ComponentType }[] = [
  {
    title: 'Just brain dump',
    short: 'Answer in your own words. We pull out what matters.',
    Panel: PanelBrainDump,
  },
  {
    title: 'Smart follow-ups',
    short: 'Follow-up questions based on your answers, so nothing gets missed.',
    Panel: PanelFollowUps,
  },
  {
    title: 'We draft it',
    short: 'We turn your answers into a complete agreement. Every section covered.',
    Panel: PanelDraft,
  },
  {
    title: 'Review and sign',
    short: 'Change anything with a click and sign in minutes. No back-and-forth.',
    Panel: PanelSign,
  },
];

// ── What's in your agreement: a bento of tiles, each with a small example visual ────────────────

// The bento is hidden for now, in favor of the close-up of the agreement and its panels. Set to true
// to bring it back above them.
const SHOW_BENTO: boolean = false;

const AGREEMENT_SECTIONS = [
  {
    tab: 'coverage',
    title: 'Covers everything that matters.',
    desc: 'One complete agreement across 10 sections, from equity and roles to IP and non-competes.',
    wide: true,
  },
  {
    tab: 'conversations',
    title: 'No awkward convos later.',
    desc: 'The hard topics get settled now, while everyone still gets along.',
  },
  {
    tab: 'clarity',
    title: 'Clear from day one.',
    desc: 'Who owns what, who does what, who decides what, all in writing.',
  },
  {
    tab: 'protection',
    title: 'Ready for anything.',
    desc: 'If someone leaves, steps back or stops pulling their weight, you already know what happens.',
  },
  {
    tab: 'ease',
    title: 'Done in one sitting.',
    desc: 'Answer in your own words, review the draft and sign. No weeks of back-and-forth with a lawyer.',
  },
] as const;

const AG_COVERAGE = [
  'Formation & purpose',
  'Cofounders & roles',
  'Equity allocation',
  'Vesting',
  'Decision-making',
  'Intellectual property',
  'Compensation & expenses',
  'Performance expectations',
  'Non-compete & non-solicit',
  'General provisions',
];

// Panel color behind each section's example, in the same order as AGREEMENT_SECTIONS.
// The painting's tints (index.css), ordered so warm and cool tones alternate across the bento grid
// rather than splitting by row.
const AG_TINTS = [
  'var(--lp-tint-green)',
  'var(--lp-tint-pink)',
  'var(--lp-tint-beige)',
  'var(--lp-tint-blue)',
  'var(--lp-tint-meadow)',
] as const;

const agRow = (label: string, value: string) => (
  <div className="lp-agv-row">
    <span>{label}</span>
    <b>{value}</b>
  </div>
);

// Share kept per half-year over four years: nothing during year 1, 25% at the cliff, then up to 100%.
const AG_VEST = [0, 0, 25, 40, 55, 70, 85, 100];

// Calendar for "done in one sitting": signed on the day you start vs. weeks of lawyer back-and-forth.
const AG_CAL_DAYS = 28; // four Monday-start weeks
const AG_CAL_START = 3; // signed with Cherrytree the same day
const AG_CAL_LAWYER_END = 24; // where the lawyer route would land
const agCalClass = (day: number) => {
  const range = day >= AG_CAL_START && day <= AG_CAL_LAWYER_END;
  return [
    'lp-agv-cal-day',
    range && 'range',
    range && (day === AG_CAL_START || day % 7 === 1) && 'start',
    range && (day === AG_CAL_LAWYER_END || day % 7 === 0) && 'end',
    day === AG_CAL_START && 'signed',
    day === AG_CAL_LAWYER_END && 'lawyer',
  ]
    .filter(Boolean)
    .join(' ');
};

// One small example visual per agreement section, in the same order as AGREEMENT_SECTIONS.
const AG_VISUALS: readonly ReactNode[] = [
  <div className="lp-agv-list">
    {AG_COVERAGE.map((item, i) => (
      <span key={item} style={{ '--i': i } as CSSProperties}>
        <b className="lp-agv-check">✓</b> {item}
      </span>
    ))}
  </div>,
  <div className="lp-agv-stack" role="img" aria-label="The hard topics, settled">
    {['Who has the final say?', 'Who gets what?', 'What if someone leaves?'].map((topic, i) => (
      <div key={topic} className={`lp-agv-card c${i}`}>
        <span>{topic}</span>
        {i === 2 && <b className="lp-agv-stamp">Settled</b>}
      </div>
    ))}
  </div>,
  <>
    <div className="lp-agv-bar">
      <div className="lp-agv-seg dark" style={{ flex: 60 }}>
        <span>Steve Bobs</span>
        <b>60%</b>
      </div>
      <div className="lp-agv-seg light" style={{ flex: 40 }}>
        <span>Avery Dates</span>
        <b>40%</b>
      </div>
    </div>
    <div className="lp-agv-gap" />
    {agRow('Roles', 'CEO · CTO')}
    {agRow('Major decisions', 'Both cofounders')}
  </>,
  <VestingChart key="vesting" vested={AG_VEST} />,
  <div className="lp-agv-cal">
    <div className="lp-agv-cal-grid">
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
        <span key={i} className="lp-agv-cal-dow">
          {d}
        </span>
      ))}
      {Array.from({ length: AG_CAL_DAYS }, (_, i) => i + 1).map((day) => (
        <div
          key={day}
          className={agCalClass(day)}
          style={{ '--i': day - AG_CAL_START } as CSSProperties}
        >
          <span>{day}</span>
        </div>
      ))}
    </div>
    <div className="lp-agv-cal-key">
      <span>
        <i className="dot" /> Cherrytree: same day
      </span>
      <span>
        <i className="band" /> Lawyers: weeks
      </span>
    </div>
  </div>,
];

const FAQS: readonly Faq[] = [
  {
    q: "What's a cofounder agreement and why do I need one?",
    a: "It's basically a prenup for your startup. It spells out equity, roles, and expectations so you don't end up in a messy breakup later. Think of it as cheap insurance against expensive fights.",
  },
  {
    q: 'What does the agreement cover?',
    a: 'Formation, equity, vesting, decision-making, IP, compensation, performance, non-compete and general provisions. Everything a cofounder agreement should.',
  },
  {
    q: 'What do we get at the end?',
    a: 'A complete cofounder agreement as a PDF, ready for everyone to review and sign.',
  },
  {
    q: 'How long does it take?',
    a: 'Most teams finish in one sitting. You answer in your own words and we turn it into a complete draft.',
  },
  {
    q: 'Do all the cofounders need to fill it out?',
    a: 'No. One founder fills it out on behalf of the team, and the others review and approve the draft before it’s final.',
  },
  {
    q: 'Why not just ask an AI chatbot to write one?',
    a: "A chatbot writes whatever you ask for, but it doesn't know what to ask. Cherrytree walks you through the questions founders tend to skip, follows up where your answers are vague, and turns it all into a complete agreement that covers every section, not just the ones you thought of.",
  },
  {
    q: 'Will investors take it seriously?',
    a: 'Yes. You get a clean, standard-format agreement that holds up in due diligence.',
  },
  {
    q: "When's the right time to create one?",
    a: 'As early as possible. Day 1 is ideal, but day 100 is still better than never. The earlier you do it, the easier (and less awkward) it is.',
  },
];

// Section titles whose words light up one by one as they scroll up the screen.
const LIT_PRICING =
  "Templates can't ask the right questions and lawyers can't answer them for lunch money. " +
  'Cherrytree does both.';
const LIT_FAQ =
  '“Cofounders are for a startup what location is for real estate.” – Paul Graham, cofounder of Y Combinator.';
const LIT_LEGALESE =
  "You don't need to speak legalese to protect what you're building. You just tell your " +
  'story and we handle the rest.';

// ── Main component ─────────────────────────────────────────────────────────────

function LandingPage() {
  const navigate = useNavigate();
  usePageMeta({
    path: '/',
    title: 'Cherrytree — Build your cofounder agreement',
    description:
      'Answer guided questions and get a complete Cofounder Agreement. No sketchy templates or overpriced lawyers.',
  });

  const [step, setStep] = useState(0);
  // How it works: the scene and titles stay pinned while the page scrolls through a tall track;
  // how far through the pinned stretch you are picks the step.
  const trackRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  // Where the pinned stretch starts (page scroll position) and how long it lasts.
  const pinRange = () => {
    const track = trackRef.current;
    const sticky = stickyRef.current;
    if (!track || !sticky) return null;
    const stickyTop = parseFloat(getComputedStyle(sticky).top) || 0;
    const start = track.getBoundingClientRect().top + window.scrollY - stickyTop;
    return { start, length: track.offsetHeight - sticky.offsetHeight };
  };
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const range = pinRange();
      if (!range) return;
      const progress =
        range.length > 0
          ? Math.min(1, Math.max(0, (window.scrollY - range.start) / range.length))
          : 0;
      setStep(Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length)));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  // Clicking a step title scrolls to where that step shows.
  const scrollToStep = (i: number) => {
    const range = pinRange();
    if (!range) return;
    window.scrollTo({
      top: range.start + ((i + 0.5) / STEPS.length) * range.length,
      behavior: 'smooth',
    });
  };

  // Arriving at a section link (the nav's "How it works" from another page; the router scrolls to
  // it) skips the painting's slow entrance, which is for opening the page at the top; otherwise it
  // would sit blank for a moment.
  const { hash } = useLocation();
  const [arrivedAtSection] = useState(() => hash !== '');
  // The opening animation, on the first visit of a session (see LandingIntro).
  const [introPhase, setIntroPhase] = useState<IntroPhase>(() =>
    shouldPlayIntro() ? 'play' : 'none',
  );
  // Remembers how far down the page is, so a reload mid-page skips the intro.
  useEffect(trackLandingScroll, []);

  const goDash = () => goToDashboard(navigate);

  // Scroll reveal — fades/slides in each .lp-rv element once as it enters view.
  // Elements already in the viewport at observe() time can have their IntersectionObserver
  // callback fire before the browser has committed a style pass with the base (opacity:0)
  // styles, which causes the transition to opacity:1 to never run (position:sticky elements
  // are especially prone to this — a synchronous reflow read isn't enough to flush their
  // state). Deferring the class add to a fresh macrotask guarantees a real paint of the
  // "from" state happens first, regardless of the element's positioning scheme.
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>('.lp-rv');
    const timers: number[] = [];
    const obs = new IntersectionObserver(
      (entries) => {
        // Blocks that come into view together (a row of cards) go in one after another, in
        // reading order, 80ms apart.
        entries
          .filter((entry) => entry.isIntersecting && entry.target instanceof HTMLElement)
          .sort(
            (a, b) =>
              a.boundingClientRect.top - b.boundingClientRect.top ||
              a.boundingClientRect.left - b.boundingClientRect.left,
          )
          .forEach((entry, i) => {
            const target = entry.target as HTMLElement;
            obs.unobserve(target);
            void target.offsetHeight;
            timers.push(window.setTimeout(() => target.classList.add('lp-rv-in'), i * 80));
          });
      },
      // Fires once a block's top is 15% of the screen up from the bottom, so it plays where the
      // reader is looking rather than finishing while only its edge peeks in.
      { threshold: 0, rootMargin: '0px 0px -15% 0px' },
    );
    // The painting under the hero is the page's opening visual, so its entrance plays on load
    // rather than on scroll: on phones it starts at the bottom edge of the screen, too little of it
    // showing to pass the threshold, and it would stay blank until the reader scrolled.
    els.forEach((el) => {
      if (el.classList.contains('lp-feat-v2-scene')) {
        timers.push(window.setTimeout(() => el.classList.add('lp-rv-in'), 0));
      } else {
        obs.observe(el);
      }
    });
    return () => {
      obs.disconnect();
      timers.forEach(clearTimeout);
    };
  }, []);

  const StepPanel = STEPS[step]!.Panel;

  return (
    <div className={`lp lp-has-curtain lp-intro-${introPhase}`}>
      {introPhase !== 'none' && introPhase !== 'done' && <LandingIntro onPhase={setIntroPhase} />}
      <MarketingNav />

      {/* The page sits on a raised "curtain" with a rounded bottom that scrolls up to reveal the
          footer pinned behind it. */}
      <div className="lp-curtain">
        {/* ── Hero ── */}
        {/* The hero text stays put; the sheet below slides up over it. */}
        <section className="lp-hero lp-hero-pinned">
          {/* The brand mark heads the hero, as the page's first focal point (the intro lands here). */}
          <div className="lp-hero-mark" aria-hidden="true">
            <LogoMark size={52} />
          </div>
          <h1 className="lp-hero-headline">
            <span className="lp-hl-line">
              <span className="lp-hl-inner">Great companies start</span>
            </span>{' '}
            <span className="lp-hl-line">
              <span className="lp-hl-inner">with great company.</span>
            </span>
          </h1>
          <p className="lp-hero-sub">
            Apple almost failed before it started because of a bad cofounder agreement. Get yours
            right from the start.
          </p>
          <div className="lp-hero-actions">
            <button className="lp-btn-primary" onClick={goDash}>
              <span className="lp-btn-label">Get started</span>
              <ButtonArrow />
            </button>
          </div>
        </section>

        {/* Everything after the hero rides on one sheet that slides up over the hero text. */}
        <div className="lp-sheet">
          {/* ── How it works ── */}
          {/* The painting with its step demos sits right under the hero's button. */}
          <section className="lp-features lp-features-under-hero" id={HOW_IT_WORKS_ID}>
            <div className="lp-feat-scroll lp-feat-v2-track" ref={trackRef}>
              <div className="lp-feat-v2-sticky" ref={stickyRef}>
                <div className={`lp-feat-v2-scene${arrivedAtSection ? '' : ' lp-rv'}`}>
                  <div className="lp-feat-v2-grain" aria-hidden="true" />
                  <StepPanel key={step} />
                </div>
                <div className="lp-feat-v2-tabs" role="tablist">
                  {STEPS.map((s, i) => (
                    <button
                      key={s.title}
                      type="button"
                      role="tab"
                      aria-selected={step === i}
                      className={`lp-feat-v2-tab${step === i ? ' active' : ''}`}
                      onClick={() => scrollToStep(i)}
                    >
                      <span className="lp-feat-v2-tab-title">{s.title}</span>
                      {step === i && <span className="lp-feat-v2-tab-desc">{s.short}</span>}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* ── What's in your agreement ── */}
          <section className="lp-features" id="agreement">
            <div className="lp-feat-scroll">
              <div className="lp-feat-header lp-lit-header">
                <ScrollLitStatement text={LIT_LEGALESE} />
              </div>
              {SHOW_BENTO && (
                <div className="lp-bento">
                  {AGREEMENT_SECTIONS.map((item, i) => (
                    <article
                      key={item.tab}
                      className={`lp-bento-tile lp-rv${'wide' in item ? ' lp-bento-wide' : ''}`}
                    >
                      <div
                        className="lp-bento-vis"
                        style={{ '--ag-tint': AG_TINTS[i] } as CSSProperties}
                      >
                        <div className="lp-feat-v2-grain" aria-hidden="true" />
                        <div className="lp-bento-mini">{AG_VISUALS[i]}</div>
                      </div>
                      <div className="lp-bento-copy">
                        <h3>{item.title}</h3>
                        <p>{item.desc}</p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <div className="lp-closeup">
                <AnnotatedAgreement />
                <AgreementPanels />
              </div>
            </div>
          </section>

          {/* ── Pricing ── */}
          <section className="lp-features" id="pricing">
            <div className="lp-feat-scroll">
              <div className="lp-feat-header lp-lit-header">
                <ScrollLitStatement text={LIT_PRICING} />
              </div>
              <div className="lp-rv">
                <PlanCards onStart={goDash} />
              </div>
            </div>
          </section>

          {/* ── FAQ ── */}
          <section className="lp-faq">
            <div className="lp-faq-inner">
              <div className="lp-feat-header lp-lit-header">
                <ScrollLitStatement text={LIT_FAQ} />
              </div>
              <div className="lp-faq-center">
                <FaqList faqs={FAQS} />
              </div>
            </div>
          </section>

          <ProtectCta onStart={goDash} />
        </div>
      </div>

      <MarketingFooter />
    </div>
  );
}

export default LandingPage;
