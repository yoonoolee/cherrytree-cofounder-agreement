import '@testing-library/jest-dom/vitest';

// jsdom lays nothing out, so it has no scrolling; tests that care spy on it.
Element.prototype.scrollIntoView ??= () => {};

// jsdom has no AnimationEvent, so React would listen for `webkitAnimationEnd` instead of the
// `animationend` browsers send (and `fireEvent.animationEnd` fires).
globalThis.AnimationEvent ??= class AnimationEvent extends Event {
  readonly animationName: string;
  readonly elapsedTime: number;
  readonly pseudoElement: string;

  constructor(type: string, init: AnimationEventInit = {}) {
    super(type, init);
    this.animationName = init.animationName ?? '';
    this.elapsedTime = init.elapsedTime ?? 0;
    this.pseudoElement = init.pseudoElement ?? '';
  }
};

// The URL tags index.html ships with; usePageMeta rewrites them per page.
beforeEach(() => {
  document.head.innerHTML = `
    <link rel="canonical" href="https://cherrytree.app/" />
    <meta property="og:url" content="https://cherrytree.app/" />
    <meta property="twitter:url" content="https://cherrytree.app/" />
  `;
});
