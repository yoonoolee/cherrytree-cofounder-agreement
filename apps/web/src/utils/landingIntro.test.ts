// The module remembers whether the intro has played this page load, so each test gets a fresh copy.
let intro: typeof import('./landingIntro.ts');

describe('shouldPlayIntro', () => {
  beforeEach(async () => {
    vi.resetModules();
    intro = await import('./landingIntro.ts');
  });
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it('plays on a page load of the landing page', () => {
    expect(intro.shouldPlayIntro()).toBe(true);
  });

  it('does not play again when the landing page is revisited within the app', () => {
    intro.markIntroPlayed();
    expect(intro.shouldPlayIntro()).toBe(false);
  });

  it('does not play for a deep link to a section', () => {
    window.history.replaceState(null, '', '/#features-v2');
    expect(intro.shouldPlayIntro()).toBe(false);
  });

  it('does not play for readers who ask for reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
    }));
    expect(intro.shouldPlayIntro()).toBe(false);
  });
});

describe('shouldPlayIntro on a reload', () => {
  let intro: typeof import('./landingIntro.ts');
  const loadAs = (type: NavigationTimingType) =>
    vi
      .spyOn(performance, 'getEntriesByType')
      .mockReturnValue([{ type } as PerformanceNavigationTiming]);
  /** Leaves the landing page (closing or reloading the tab) scrolled to `y`. */
  const leaveAt = (y: number) => {
    const stop = intro.trackLandingScroll();
    window.scrollY = y;
    window.dispatchEvent(new Event('pagehide'));
    return stop;
  };

  beforeEach(async () => {
    vi.resetModules();
    intro = await import('./landingIntro.ts');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    window.scrollY = 0;
  });

  it('plays when the page was left at the top', () => {
    leaveAt(0);
    loadAs('reload');
    expect(intro.shouldPlayIntro()).toBe(true);
  });

  it('skips it when the reload returns the reader further down the page', () => {
    leaveAt(1200);
    loadAs('reload');
    expect(intro.shouldPlayIntro()).toBe(false);
  });

  it('plays on a fresh visit, which starts at the top whatever came before', () => {
    leaveAt(1200);
    loadAs('navigate');
    expect(intro.shouldPlayIntro()).toBe(true);
  });

  it('forgets the position once the reader moves to another page of the app', () => {
    leaveAt(1200)();
    loadAs('reload');
    expect(intro.shouldPlayIntro()).toBe(true);
  });
});
