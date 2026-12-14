import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { AdvisorState } from '@cherrytree/shared';

import AdvisorText from './AdvisorText.tsx';
import MarkedText, { NumberTag, type Pen } from './MarkedText.tsx';
import { ASK_NUMBER, QUESTION_CARD, REPLY_TEXT } from './typography.ts';
import {
  followupText,
  type AdvisorScreen,
  type NumberedHighlight,
  type ThreadReply,
} from '../../utils/advisorScreen.ts';

interface ScreenThreadProps {
  screen: AdvisorScreen;
  state: AdvisorState;
  /** Every reply on the screen, oldest first (`threadReplies`). */
  replies: readonly ThreadReply[];
  pen: Pen;
  numbered: readonly NumberedHighlight[];
  numberOf: (followupId: string) => number | undefined;
  /** The question to answer (AskView): the deck's front card, every reply answered behind it. */
  ask?: ReactNode;
  /** The Advisor working on the reply just sent: the next card, turned up as the reply is sent. */
  thinking?: ReactNode;
  /** The screen is covered: a card of its own at the front, with the button that moves on. */
  done?: ReactNode;
}

/** How far back the deck is flipped, for the step it was flipped on: a new step starts at 0. */
interface Flip {
  step: string;
  back: number;
}

/** A card or card edge as last drawn, where it sat in the deck, to move it from there. */
interface Seen {
  el: HTMLElement;
  /** A copy of it as it was, to animate in its place once it has moved or gone. */
  copy: HTMLElement;
  top: number;
  left: number;
  width: number;
  height: number;
  opacity: number;
  margin: string;
}

interface Shot {
  step: string;
  front: number;
  /** By position in the deck: the front card and the edges showing behind it. */
  cards: Map<number, Seen>;
}

/** How many cards show behind the front one, above it (answered) and below it (newer). */
const PEEKS_ABOVE = 2;
const PEEKS_BELOW = 1;
const PEEK_HEIGHT = 30;
/** The card's height to its width, capped by the window: an index card's, a little taller. */
const CARD_RATIO = 0.66;
const MIN_CARD_HEIGHT = 280;
/** A flip per this much wheel travel, and none again until the last one has played. */
const WHEEL_STEP = 40;
const FLIP_MS = 520;
const TURN_MS = 760;
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const CARD_RADIUS = 16;
const PEEK_RADIUS = 12;
/** An answered card's question, flipped back to: smaller than when it was asked. */
const ANSWERED_QUESTION_TEXT = 'text-[1.75rem] leading-[1.15] sm:text-[2.5rem]';
const FLIP_KEYS: Record<string, 1 | -1> = { ArrowUp: 1, PageUp: 1, ArrowDown: -1, PageDown: -1 };

const canAnimate = (element: HTMLElement) =>
  typeof element.animate === 'function' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Whether a card can still scroll its own text the way the wheel turns, before the deck flips. */
function scrollsWithin(target: EventTarget | null, deltaY: number) {
  const card = target instanceof Element ? target.closest<HTMLElement>('[data-card]') : null;
  if (!card || card.scrollHeight <= card.clientHeight) return false;
  return deltaY < 0 ? card.scrollTop > 0 : card.scrollTop + card.clientHeight < card.scrollHeight;
}

/** A lifeless copy of a card: what was typed in it, no ids, nothing to focus or find. */
function copyOf(element: HTMLElement) {
  const copy = element.cloneNode(true) as HTMLElement;
  const fields = element.querySelectorAll('textarea');
  copy.querySelectorAll('textarea').forEach((field, i) => {
    field.value = fields[i]?.value ?? '';
  });
  for (const node of [copy, ...copy.querySelectorAll('*')]) {
    for (const name of ['id', 'autofocus', 'data-pos', 'data-card', 'data-peek']) {
      node.removeAttribute(name);
    }
  }
  copy.inert = true;
  return copy;
}

/** Every card and edge in the deck, by position, measured against the deck. */
function measure(stage: HTMLElement) {
  const base = stage.getBoundingClientRect();
  const cards = new Map<number, Seen>();
  for (const el of stage.querySelectorAll<HTMLElement>('[data-pos]')) {
    const rect = el.getBoundingClientRect();
    cards.set(Number(el.dataset.pos), {
      el,
      copy: copyOf(el),
      top: rect.top - base.top,
      left: rect.left - base.left,
      width: rect.width,
      height: rect.height,
      opacity: Number(el.style.opacity || 1),
      margin: el.style.marginInline,
    });
  }
  return cards;
}

const px = (n: number) => `${Math.round(n)}px`;
/** A clip that shows only the part of `from` that `to` covers, `side` being the edge they share. */
function clipTo(from: Seen, to: Seen, side: 'top' | 'bottom') {
  const left = to.left - from.left;
  const right = from.left + from.width - (to.left + to.width);
  const cut = from.height - to.height;
  const r = px(PEEK_RADIUS);
  return side === 'top'
    ? `inset(0 ${px(right)} ${px(cut)} ${px(left)} round ${r} ${r} 0 0)`
    : `inset(${px(cut)} ${px(right)} 0 ${px(left)} round 0 0 ${r} ${r})`;
}
const WHOLE = `inset(-40px round ${px(CARD_RADIUS)})`;

/** The question a reply answers: the screen's for the first, the follow-up's after it. */
function askedFor(props: ScreenThreadProps, reply: ThreadReply) {
  const asked = reply.answers?.followupId ?? null;
  const number = asked ? props.numberOf(asked) : undefined;
  return {
    text: asked ? followupText(props.state, asked) : props.screen.question,
    highlight: props.numbered.find((h) => h.number === number),
  };
}

/** An answered card, flipped back to: its question, smaller than when asked, and the reply. */
function AnsweredCard({ props, reply }: { props: ScreenThreadProps; reply: ThreadReply }) {
  const { text, highlight } = askedFor(props, reply);
  return (
    <div data-card className={`${QUESTION_CARD} min-h-0 flex-1 overflow-y-auto`}>
      <div className={`relative mb-8 ${ANSWERED_QUESTION_TEXT}`}>
        {highlight && (
          <span className={`${ASK_NUMBER} ${highlight.open ? 'text-needs-ink' : 'text-kept-ink'}`}>
            {highlight.number}
          </span>
        )}
        <AdvisorText text={text ?? ''} heading="h1" className="w-fit" />
      </div>
      <p className={`whitespace-pre-line ${REPLY_TEXT}`}>
        <MarkedText segments={reply.segments} pen={props.pen} />
      </p>
    </div>
  );
}

/**
 * The edge of a card behind the front one: above it the answered cards, one line of question and
 * reply each; below it the newer ones, back to the card in hand. Clicking one flips to it.
 */
function Peek({
  props,
  reply,
  position,
  depth,
  side,
  onClick,
}: {
  props: ScreenThreadProps;
  reply: ThreadReply | undefined;
  position: number;
  depth: number;
  side: 'above' | 'below';
  onClick: () => void;
}) {
  const asked = reply && askedFor(props, reply);
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={onClick}
      data-pos={position}
      data-peek={`${side}-${depth}`}
      style={{
        height: PEEK_HEIGHT,
        marginInline: `${(depth + 1) * 14}px`,
        opacity: 1 - depth * 0.25,
      }}
      className={`flex shrink-0 cursor-pointer items-center gap-4 border border-dash-line bg-dash-surface px-5 text-left text-sm ${side === 'above' ? 'rounded-t-xl border-b-0' : 'rounded-b-xl border-t-0'}`}
    >
      {asked && reply && (
        <>
          <span className="min-w-0 flex-1 truncate font-serif text-ink-muted">
            {asked.highlight && (
              <NumberTag
                number={asked.highlight.number}
                kept={!asked.highlight.open}
                className="mr-1.5"
              />
            )}
            <span>{asked.text}</span>
          </span>
          <span className="max-w-[45%] min-w-0 truncate font-sans text-ink">
            <MarkedText segments={reply.segments} pen={props.pen} />
          </span>
        </>
      )}
    </button>
  );
}

/**
 * A screen as a deck of note cards that always fits the window: one card in front, the topic's
 * answered cards behind it, their edges showing above. The front card asks the question or a
 * follow-up (`ask`), has the Advisor working on the reply just sent (`thinking`), or says the
 * topic is covered (`done`). As a reply is sent its card turns over to the back of the deck,
 * revealing the next one under it. Scrolling, the arrow keys or a swipe flip back through the
 * deck and forward again; every card is the same size, so nothing jumps as they move.
 */
function ScreenThread(props: ScreenThreadProps) {
  const { replies, ask, thinking, done } = props;
  const latest = replies.at(-1);
  const next = ask || thinking || done;
  // Every card answered so far, oldest first; the card in hand comes after them.
  const answered = next ? replies : replies.slice(0, -1);
  const step = `${ask ? 'ask' : thinking ? 'thinking' : done ? 'done' : 'reply'}:${latest?.index ?? ''}`;
  const [flip, setFlip] = useState<Flip>({ step, back: 0 });
  const back = flip.step === step ? Math.min(flip.back, answered.length) : 0;
  const front = answered.length - back;

  const stageRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const shot = useRef<Shot | null>(null);
  const playing = useRef<{ animations: Animation[]; cleanup: (() => void)[] }>({
    animations: [],
    cleanup: [],
  });

  // The deck fills the page under the header, so the page itself never scrolls, and the cards
  // are as tall as fits, up to a note card's shape.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const main = stage?.closest('main');
    if (!stage || !main) return;
    const fit = () => {
      const style = getComputedStyle(main);
      const top = main.getBoundingClientRect().top + window.scrollY + parseFloat(style.paddingTop);
      const after =
        document.documentElement.scrollHeight -
        (main.getBoundingClientRect().bottom + window.scrollY) +
        parseFloat(style.paddingBottom);
      const height = Math.max(0, window.innerHeight - top - after);
      const room = height - (PEEKS_ABOVE + PEEKS_BELOW) * PEEK_HEIGHT;
      const width = stage.clientWidth;
      const card = width < 640 ? room : Math.min(room, width * CARD_RATIO);
      stage.style.height = `${height}px`;
      stage.style.setProperty('--card-h', `${Math.max(MIN_CARD_HEIGHT, card)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // Each card moves from where it was to where it is now: the card in hand turns over to the back
  // (or, flipping back, goes under the deck), the next one comes forward, the edges slide along.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const card = frontRef.current;
    const ghosts = ghostRef.current;
    if (!stage || !card || !ghosts || !canAnimate(card)) return;
    const before = shot.current;
    const moved = before && (before.step !== step || before.front !== front);
    const running = playing.current.animations.some((a) => a.playState === 'running');
    if (before && !moved && running) {
      // Mid-move the cards aren't where they rest: keep their places, refresh what they show.
      for (const [position, seen] of before.cards) {
        const el = stage.querySelector<HTMLElement>(`[data-pos="${position}"]`);
        if (el) Object.assign(seen, { el, copy: copyOf(el) });
      }
      return;
    }
    // A move cut short ends where it was going, so the deck is measured at rest.
    for (const animation of playing.current.animations) animation.cancel();
    for (const cleanup of playing.current.cleanup) cleanup();
    playing.current = { animations: [], cleanup: [] };
    const cards = measure(stage);
    shot.current = { step, front, cards };
    if (!before || !moved || before.front === front) return;

    const forward = front > before.front;
    const duration = before.step !== step ? TURN_MS : FLIP_MS;
    const play = (el: HTMLElement, keyframes: Keyframe[], options?: KeyframeAnimationOptions) => {
      const animation = el.animate(keyframes, { duration, easing: EASE, ...options });
      playing.current.animations.push(animation);
      return animation;
    };
    // A copy of a card as it was, laid over the deck where it was, gone once it has moved.
    const ghost = (
      seen: Seen,
      zIndex: number,
      keyframes: Keyframe[],
      options?: KeyframeAnimationOptions,
    ) => {
      const copy = seen.copy;
      Object.assign(copy.style, {
        position: 'absolute',
        top: px(seen.top),
        left: px(seen.left),
        width: px(seen.width),
        height: px(seen.height),
        margin: '0',
        zIndex: String(zIndex),
      });
      ghosts.append(copy);
      playing.current.cleanup.push(() => copy.remove());
      play(copy, keyframes, { fill: 'forwards', ...options }).onfinish = () => copy.remove();
    };

    for (const [position, was] of before.cards) {
      const now = cards.get(position);
      if (position === before.front) {
        // The card that was in front: up to the back of the deck, or down under it.
        const fade = { opacity: 0 };
        const keyframes: Keyframe[] = now
          ? [
              { transform: 'none', clipPath: WHOLE, opacity: 1 },
              { opacity: 1, offset: 0.9 },
              {
                transform: `translateY(${px(forward ? now.top - was.top : now.top + now.height - was.top - was.height)})`,
                clipPath: clipTo(was, now, forward ? 'top' : 'bottom'),
                ...fade,
              },
            ]
          : [
              { transform: 'none', opacity: 1 },
              { transform: `translateY(${px(forward ? -80 : 80)})`, ...fade },
            ];
        ghost(was, forward ? 20 : 5, keyframes);
        // Its edge shows once it's there.
        if (now) {
          play(now.el, [{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: now.opacity }]);
        }
      } else if (position === front) {
        // The card coming forward unfolds from its edge, which fades as it goes.
        const whole = cards.get(front);
        if (!whole) continue;
        const from = forward
          ? `translateY(${px(was.top + was.height - whole.top - whole.height)})`
          : `translateY(${px(was.top - whole.top)})`;
        play(card, [
          {
            transform: from,
            clipPath: clipTo(whole, was, forward ? 'bottom' : 'top'),
            opacity: 0.6,
          },
          { opacity: 1, offset: 0.35 },
          { transform: 'none', clipPath: WHOLE, opacity: 1 },
        ]);
        ghost(was, 30, [{ opacity: was.opacity }, { opacity: 0 }], { duration: duration * 0.35 });
      } else if (now) {
        // An edge behind: slides to its new place in the deck.
        if (now.top === was.top && now.margin === was.margin && now.opacity === was.opacity) {
          continue;
        }
        play(now.el, [
          {
            transform: `translateY(${px(was.top - now.top)})`,
            marginInline: was.margin,
            opacity: was.opacity,
          },
          { transform: 'none', marginInline: now.margin, opacity: now.opacity },
        ]);
      } else {
        // An edge that drops out of sight, deeper into the deck.
        ghost(was, 0, [
          { transform: 'none', opacity: was.opacity },
          { transform: `translateY(${px(forward ? -PEEK_HEIGHT : PEEK_HEIGHT)})`, opacity: 0 },
        ]);
      }
    }
    for (const [position, now] of cards) {
      if (before.cards.has(position)) continue;
      if (position === front) {
        // The next card, under the one turning over: it settles into place as it's revealed.
        play(card, [{ transform: 'translateY(14px) scale(0.97)' }, { transform: 'none' }]);
      } else {
        play(now.el, [
          {
            transform: `translateY(${px(forward ? PEEK_HEIGHT : -PEEK_HEIGHT)})`,
            opacity: 0,
          },
          { transform: 'none', opacity: now.opacity },
        ]);
      }
    }
  });

  // Scrolling, the arrow keys and a swipe flip through the deck instead of scrolling the page.
  useEffect(() => {
    let travel = 0;
    let until = 0;
    const turn = (by: 1 | -1) => {
      if (performance.now() < until) return;
      until = performance.now() + FLIP_MS;
      travel = 0;
      setFlip((current) => {
        const from = current.step === step ? current.back : 0;
        const to = Math.max(0, Math.min(answered.length, from + by));
        return to === from && current.step === step ? current : { step, back: to };
      });
    };
    const onWheel = (event: WheelEvent) => {
      if (scrollsWithin(event.target, event.deltaY)) return;
      event.preventDefault();
      travel += event.deltaY;
      if (Math.abs(travel) >= WHEEL_STEP) turn(travel < 0 ? 1 : -1);
    };
    const onKey = (event: KeyboardEvent) => {
      const by = FLIP_KEYS[event.key];
      const field = event.target instanceof Element && event.target.closest('textarea, input');
      if (!by || field) return;
      event.preventDefault();
      turn(by);
    };
    let touchY: number | null = null;
    const onTouchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY ?? null;
    };
    const onTouchEnd = (event: TouchEvent) => {
      const endY = event.changedTouches[0]?.clientY;
      if (touchY !== null && endY !== undefined && Math.abs(endY - touchY) > 50) {
        turn(endY > touchY ? 1 : -1);
      }
      touchY = null;
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [step, answered.length]);

  const flipTo = (position: number) => setFlip({ step, back: answered.length - position });
  const above = answered.slice(Math.max(0, front - PEEKS_ABOVE), front);
  const belowCount = Math.min(PEEKS_BELOW, answered.length - front);

  let card: ReactNode;
  const answeredReply = front < answered.length ? answered[front] : undefined;
  if (answeredReply) {
    card = <AnsweredCard props={props} reply={answeredReply} />;
  } else if (ask) {
    card = ask;
  } else if (thinking || done) {
    card = (
      <div
        data-card
        className={`${QUESTION_CARD} min-h-0 flex-1 overflow-y-auto ${done ? 'flex flex-col justify-center' : ''}`}
      >
        {thinking || done}
      </div>
    );
  } else if (latest) {
    card = <AnsweredCard props={props} reply={latest} />;
  }

  return (
    <div ref={stageRef} className="relative flex flex-col justify-center">
      <div ref={ghostRef} aria-hidden className="pointer-events-none absolute inset-0" />
      <div
        className="flex shrink-0 flex-col justify-end"
        style={{ height: PEEKS_ABOVE * PEEK_HEIGHT }}
      >
        {above.map((reply, i) => {
          const position = front - above.length + i;
          return (
            <Peek
              key={reply.index}
              props={props}
              reply={reply}
              position={position}
              depth={above.length - 1 - i}
              side="above"
              onClick={() => flipTo(position)}
            />
          );
        })}
      </div>
      <div
        ref={frontRef}
        data-pos={front}
        style={{ height: 'var(--card-h, auto)' }}
        className="relative z-10 flex shrink-0 flex-col [&>form]:min-h-0 [&>form]:flex-1"
      >
        {card}
      </div>
      <div className="flex shrink-0 flex-col" style={{ height: PEEKS_BELOW * PEEK_HEIGHT }}>
        {Array.from({ length: belowCount }, (_, i) => {
          const position = front + 1 + i;
          return (
            <Peek
              key={position}
              props={props}
              reply={answered[position]}
              position={position}
              depth={i}
              side="below"
              onClick={() => flipTo(position)}
            />
          );
        })}
      </div>
    </div>
  );
}

export default ScreenThread;
