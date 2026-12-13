import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { AdvisorStreamEvent } from '@cherrytree/shared';

import AdvisorView from './AdvisorView.tsx';
import type { AdvisorData } from '../../hooks/useAdvisor.ts';
import { AgentError } from '../../lib/agent.ts';
import {
  REPLY,
  makeAdvisorState,
  makeFollowup,
  makeMessage,
  makeTurn,
  withDone,
  withFollowups,
  withScreen,
} from '../../test/fixtures/advisor.ts';

const mocks = vi.hoisted(() => ({
  advisor: { status: 'loading' } as AdvisorData,
  streamAdvisorTurn: vi.fn(),
  startDraft: vi.fn(),
  reopenDraft: vi.fn(),
  reopenInterview: vi.fn(),
  hasDraft: false as boolean | null,
}));

vi.mock('../../hooks/useAdvisor.ts', () => ({ useAdvisor: () => mocks.advisor }));
vi.mock('../../hooks/useHasDraft.ts', () => ({ useHasDraft: () => mocks.hasDraft }));
// Tested on its own (LeavePrompt.test.tsx); here, only whether it's on.
vi.mock('../LeavePrompt.tsx', () => ({
  default: ({ when }: { when: boolean }) => <div data-testid="leave-prompt" data-when={when} />,
}));

vi.mock('../../lib/firebase.ts', () => ({ auth: {}, appCheck: null }));
vi.mock('../../lib/agent.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/agent.ts')>()),
  streamAdvisorTurn: mocks.streamAdvisorTurn,
  startDraft: mocks.startDraft,
  reopenDraft: mocks.reopenDraft,
  reopenInterview: mocks.reopenInterview,
}));

/** A stream that yields `events`, pausing before the last one until `release` is called. */
function controlledStream(mock: typeof mocks.streamAdvisorTurn, events: AdvisorStreamEvent[]) {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  async function* stream() {
    for (const [i, event] of events.entries()) {
      if (i === events.length - 1) await gate;
      if (event.type === 'error') throw new AgentError(event.code);
      yield event;
    }
  }
  mock.mockImplementation(stream);
  return {
    release: () =>
      act(async () => {
        release();
        await gate;
      }),
  };
}

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

const ui = () => (
  <MemoryRouter>
    <AdvisorView projectId="org_1" />
  </MemoryRouter>
);

function setData(data: Partial<Extract<AdvisorData, { status: 'ready' }>> = {}) {
  mocks.advisor = { status: 'ready', state: makeAdvisorState(), turns: [], ...data };
}

/** The first screen after one reply, with a follow-up on "in 2023" being asked. */
function oneReplyIn() {
  const when = makeFollowup('f_when', 'What month in 2023?', 'in 2023', { status: 'current' });
  setData({
    state: withFollowups(makeAdvisorState({ turnCount: 1 }), 'screen_1', [when]),
    turns: [makeTurn(0, { message: makeMessage({ followupId: 'f_when', answer: 'Nice.' }) })],
  });
}

const replyBox = () => screen.getByLabelText<HTMLInputElement | HTMLTextAreaElement>('Your answer');

function sendReply(text: string) {
  fireEvent.change(replyBox(), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
}

const markText = (text: string) =>
  screen.getAllByText(
    (_, el) => el?.tagName === 'MARK' && el.textContent?.startsWith(text) === true,
  );

const cover = (text: string) => markText(text)[0]?.querySelector('.pen-cover') ?? null;

/** The pen is drawing this highlight's stroke: its cover is sweeping off. */
const isDrawing = (text: string) => cover(text)?.matches('.pen-sweep:not(.pen-waiting)') ?? false;

/** This highlight's stroke waits under its cover for the pen. */
const isWaiting = (text: string) => cover(text)?.matches('.pen-sweep.pen-waiting') ?? false;

/** The stroke the pen is drawing finishes. */
function finishStroke(text: string) {
  const element = cover(text);
  if (!element) throw new Error(`No highlight on "${text}"`);
  fireEvent.animationEnd(element);
}

/** The number written after a red highlight. */
const tagOf = (text: string) => markText(text)[0]?.querySelector('[aria-hidden="true"]') ?? null;

/** The number tag beside a follow-up question, if it has one. */
const numberBeside = (question: string) =>
  screen.getByText(question).parentElement?.previousElementSibling ?? null;

beforeEach(() => {
  mocks.streamAdvisorTurn.mockReset();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  setData();
});

describe('AdvisorView', () => {
  it('opens a blank screen on the first question, with the section and the disclaimer', () => {
    render(ui());
    expect(screen.getByRole('heading', { name: 'How did you two meet?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Background' })).toBeInTheDocument();
    expect(screen.getByText(/not a law firm/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(screen.getByTestId('leave-prompt')).toHaveAttribute('data-when', 'false');
  });

  it('shows progress over every section from the section menu', () => {
    setData({
      state: withScreen(
        withDone(makeAdvisorState(), 'background_1', 'background_2'),
        'roles',
        'What will each of you be responsible for?',
      ),
    });
    render(ui());
    fireEvent.click(screen.getByRole('button', { name: 'Roles' }));
    expect(screen.getByText('67% complete')).toBeInTheDocument();
    expect(screen.getByText('1 section remaining')).toBeInTheDocument();
  });

  it('opens an earlier question from the section menu, read only, and goes back', () => {
    const state = withScreen(
      withDone(makeAdvisorState({ turnCount: 2 }), 'background_1'),
      'background',
      'Whose idea was the company?',
    );
    setData({
      state,
      turns: [
        makeTurn(0, { message: makeMessage({ type: 'next_question', answer: 'Got it.' }) }),
        makeTurn(1, { screen: 'screen_2', reply: 'Mine.', message: makeMessage() }),
      ],
    });
    render(ui());
    expect(
      screen.getByRole('heading', { name: 'Whose idea was the company?' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Background' }));
    fireEvent.click(screen.getByRole('button', { name: 'How did you two meet?' }));

    expect(screen.getByRole('heading', { name: 'How did you two meet?' })).toBeInTheDocument();
    expect(screen.getByText('Got it.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your answer')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Back to current question' }));
    expect(
      screen.getByRole('heading', { name: 'Whose idea was the company?' }),
    ).toBeInTheDocument();
  });

  it('streams a reply in place: highlights drawn one at a time, then the answer and follow-up', async () => {
    const stream = controlledStream(mocks.streamAdvisorTurn, [
      { type: 'green_highlight', highlight: { text: 'Oakland', start: 28, end: 35 } },
      {
        type: 'red_highlight',
        followupId: 'f_when',
        highlight: { turn: 0, text: 'in 2023', start: 36, end: 43 },
      },
      { type: 'answer_delta', text: 'Nice.' },
      {
        type: 'message',
        message: makeMessage({ answer: 'Nice.' }),
        followupText: 'What month in 2023?',
      },
      { type: 'done', index: 0, message: makeMessage({ answer: 'Nice.' }) },
    ]);
    const { rerender } = render(ui());
    sendReply(REPLY);

    await waitFor(() => expect(isDrawing('Oakland')).toBe(true));
    expect(markText('Oakland')[0]).toHaveClass('pen-kept');
    // Both arrived together; the second waits for the pen to finish the first.
    expect(markText('in 2023')[0]).toHaveClass('pen-needs');
    expect(isWaiting('in 2023')).toBe(true);
    expect(tagOf('in 2023')).toHaveClass('invisible');
    finishStroke('Oakland');
    expect(isDrawing('Oakland')).toBe(false);
    expect(isDrawing('in 2023')).toBe(true);
    // The response waits until the last stroke is drawn, and the number shows once its stroke is.
    expect(screen.queryByText('Nice.')).toBeNull();
    finishStroke('in 2023');
    expect(tagOf('in 2023')).toHaveTextContent('1');
    expect(tagOf('in 2023')).not.toHaveClass('invisible');
    // Then it streams in: the answer, then the follow-up, which can be answered once saved.
    expect(await screen.findByText('Nice.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'What month in 2023?' })).toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText('Your answer'), { target: { value: 'March.' } });
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(mocks.streamAdvisorTurn).toHaveBeenCalledWith(
      'org_1',
      { reply: REPLY, expectedTurnIndex: 0, timeZone: TIME_ZONE },
      expect.any(AbortSignal),
    );

    await stream.release();
    // The saved turn and question list arrive through Firestore.
    oneReplyIn();
    rerender(ui());
    expect(screen.getByRole('heading', { name: 'What month in 2023?' })).toBeInTheDocument();
    expect(numberBeside('What month in 2023?')).toHaveTextContent('1');
    expect(screen.getAllByText('Nice.')).toHaveLength(1);
    expect(replyBox()).toHaveValue('March.');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('draws every highlight before the response, also when the turn is saved first', async () => {
    const stream = controlledStream(mocks.streamAdvisorTurn, [
      { type: 'green_highlight', highlight: { text: 'Oakland', start: 28, end: 35 } },
      {
        type: 'red_highlight',
        followupId: 'f_when',
        highlight: { turn: 0, text: 'in 2023', start: 36, end: 43 },
      },
      { type: 'done', index: 0, message: makeMessage({ answer: 'Nice.' }) },
    ]);
    const { rerender } = render(ui());
    sendReply(REPLY);
    await stream.release();
    // A fast turn: saved before the pen has drawn anything.
    oneReplyIn();
    rerender(ui());

    await waitFor(() => expect(isDrawing('Oakland')).toBe(true));
    expect(isWaiting('in 2023')).toBe(true);
    expect(screen.queryByText('What month in 2023?')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
    finishStroke('Oakland');
    finishStroke('in 2023');
    expect(await screen.findByText('What month in 2023?')).toBeInTheDocument();
  });

  it("draws a new reply's highlights in reading order, across the replies on the screen", async () => {
    oneReplyIn();
    const stream = controlledStream(mocks.streamAdvisorTurn, [
      { type: 'green_highlight', highlight: { text: 'March', start: 3, end: 8 } },
      {
        type: 'red_highlight',
        followupId: 'f_gym',
        highlight: { turn: 0, text: 'climbing gym', start: 12, end: 24 },
      },
      { type: 'answer_delta', text: 'Thanks.' },
      { type: 'done', index: 1, message: makeMessage({ answer: 'Thanks.' }) },
    ]);
    render(ui());
    sendReply('In March.');

    // The red one streamed second but sits on the earlier reply, so the pen draws it first.
    await waitFor(() => expect(isDrawing('climbing gym')).toBe(true));
    expect(isWaiting('March')).toBe(true);
    finishStroke('climbing gym');
    expect(isDrawing('March')).toBe(true);
    // A stroke ends once: the pen doesn't skip ahead.
    finishStroke('climbing gym');
    expect(isDrawing('March')).toBe(true);
    finishStroke('March');
    expect(await screen.findByText('Thanks.')).toBeInTheDocument();
    await stream.release();
  });

  it('shows working dots until the answer starts', async () => {
    const stream = controlledStream(mocks.streamAdvisorTurn, [
      { type: 'answer_delta', text: 'Nice.' },
      { type: 'done', index: 0, message: makeMessage({ answer: 'Nice.' }) },
    ]);
    render(ui());
    sendReply(REPLY);

    expect(screen.getByRole('status')).toHaveTextContent('Working on your answer');
    expect(screen.getByTestId('leave-prompt')).toHaveAttribute('data-when', 'true');
    expect(await screen.findByText('Nice.')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
    await stream.release();
  });

  it('moves an answered follow-up up under the reply, and settles its highlight green', () => {
    const when = makeFollowup('f_when', 'What month in 2023?', 'in 2023', { status: 'done' });
    const who = makeFollowup('f_who', 'Who suggested it?', 'climbing gym', { status: 'current' });
    setData({
      state: withFollowups(makeAdvisorState({ turnCount: 2 }), 'screen_1', [when, who]),
      turns: [
        makeTurn(0, { message: makeMessage({ followupId: 'f_when' }) }),
        makeTurn(1, {
          reply: 'March.',
          greenHighlights: [{ text: 'March', start: 0, end: 5 }],
          message: makeMessage({ followupId: 'f_who' }),
        }),
      ],
    });
    render(ui());

    expect(screen.getByText('What month in 2023?')).toBeInTheDocument();
    expect(markText('in 2023')[0]).toHaveClass('pen-kept');
    expect(markText('in 2023')[0]).toHaveTextContent('in 20232');
    expect(markText('climbing gym')[0]).toHaveClass('pen-needs');
    expect(markText('March')[0]).toHaveClass('pen-kept');
    expect(screen.getByRole('heading', { name: 'Who suggested it?' })).toBeInTheDocument();
    expect(numberBeside('Who suggested it?')).toHaveTextContent('1');
  });

  it('holds the highlights and the answer until the reply has moved into the thread', async () => {
    let finish: () => void = () => {};
    const finished = new Promise<void>((resolve) => (finish = resolve));
    document.startViewTransition = vi.fn((options: StartViewTransitionOptions) => {
      void options.update?.();
      return { finished } as ViewTransition;
    }) as typeof document.startViewTransition;
    // @ts-expect-error -- jsdom has no view transitions; this test added one.
    onTestFinished(() => delete document.startViewTransition);
    controlledStream(mocks.streamAdvisorTurn, [
      { type: 'green_highlight', highlight: { text: 'Oakland', start: 28, end: 35 } },
      { type: 'answer_delta', text: 'Nice.' },
      { type: 'done', index: 0, message: makeMessage({ answer: 'Nice.' }) },
    ]);
    render(ui());
    sendReply(REPLY);

    // The turn streams its highlight and answer, but the reply is still moving, so the dots wait
    // unseen and nothing the Advisor wrote shows yet.
    await expect(
      waitFor(() => expect(isDrawing('Oakland')).toBe(true), { timeout: 500 }),
    ).rejects.toThrow();
    expect(screen.queryByText('Nice.')).toBeNull();
    expect(screen.getByRole('status')).toHaveClass('invisible');

    await act(async () => finish());
    await waitFor(() => expect(isDrawing('Oakland')).toBe(true));
    expect(screen.getByRole('status')).not.toHaveClass('invisible');
  });

  it('names only the pieces of the reply moving into the thread', () => {
    const question = () => screen.getByRole('heading', { name: 'How did you two meet?' });
    const reply = () =>
      screen.getByText(
        (_, el) => el?.tagName === 'P' && el.textContent?.startsWith('We met') === true,
      );
    controlledStream(mocks.streamAdvisorTurn, [
      { type: 'done', index: 0, message: makeMessage({ answer: 'Nice.' }) },
    ]);
    const { rerender } = render(ui());
    sendReply(REPLY);
    // The first reply arrives with the screen's question.
    expect(question().parentElement?.style.viewTransitionName).toBe('advisor-question');
    expect(reply().style.viewTransitionName).toBe('advisor-reply');

    // Once saved, they are thread like any other, so the next reply moves them with the thread.
    oneReplyIn();
    rerender(ui());
    expect(question().parentElement?.style.viewTransitionName).toBe('');
    expect(reply().style.viewTransitionName).toBe('');
  });

  it('brings each new exchange up under the header, and the latest one on open', async () => {
    const jumps = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const when = makeFollowup('f_when', 'What month in 2023?', 'in 2023', { status: 'done' });
    const who = makeFollowup('f_who', 'Who suggested it?', null, { status: 'current' });
    setData({
      state: withFollowups(makeAdvisorState({ turnCount: 2 }), 'screen_1', [when, who]),
      turns: [
        makeTurn(0, { message: makeMessage({ followupId: 'f_when' }) }),
        makeTurn(1, { reply: 'March.', message: makeMessage({ followupId: 'f_who' }) }),
      ],
    });
    const stream = controlledStream(mocks.streamAdvisorTurn, [
      { type: 'answer_delta', text: 'Thanks.' },
      { type: 'done', index: 2, message: makeMessage({ answer: 'Thanks.' }) },
    ]);
    render(ui());
    expect(jumps).toHaveBeenCalledTimes(1);
    expect(jumps).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'instant' }));

    // A sent follow-up scrolls there gently while its exchange fades in.
    sendReply('Avery did.');
    expect(jumps).toHaveBeenCalledTimes(2);
    expect(jumps).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth' }));
    expect(screen.getByText('Avery did.', { selector: 'p' }).closest('section')).toHaveClass(
      'animate-arrive',
    );
    await stream.release();
    vi.restoreAllMocks();
  });

  it('asks a follow-up on something the replies left out without a number', () => {
    const when = makeFollowup('f_when', 'What month in 2023?', 'in 2023', { status: 'done' });
    const office = makeFollowup('f_office', 'Where is the office?', null, { status: 'current' });
    setData({
      state: withFollowups(makeAdvisorState({ turnCount: 2 }), 'screen_1', [when, office]),
      turns: [
        makeTurn(0, { message: makeMessage({ followupId: 'f_when' }) }),
        makeTurn(1, { reply: 'March.', message: makeMessage({ followupId: 'f_office' }) }),
      ],
    });
    render(ui());

    expect(numberBeside('What month in 2023?')).toHaveTextContent('1');
    // Answered, so its number is green like its highlight.
    expect(numberBeside('What month in 2023?')).toHaveClass('text-kept-ink');
    expect(screen.getByRole('heading', { name: 'Where is the office?' })).toBeInTheDocument();
    expect(numberBeside('Where is the office?')).toBeNull();
  });

  it('shows a question with bullets as a list under it, and Shift+Enter adds a line', () => {
    const facts = makeFollowup('f_facts', 'A few details:\n- Entity type\n- State', null, {
      status: 'current',
    });
    setData({
      state: withFollowups(makeAdvisorState({ turnCount: 1 }), 'screen_1', [facts]),
      turns: [makeTurn(0, { message: makeMessage({ followupId: 'f_facts' }) })],
    });
    render(ui());

    expect(screen.getByRole('heading', { name: 'A few details:' })).toBeInTheDocument();
    const list = screen.getByRole('list');
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Entity type', 'State']);

    fireEvent.change(replyBox(), { target: { value: 'C-corp' } });
    fireEvent.keyDown(replyBox(), { key: 'Enter', shiftKey: true });
    expect(mocks.streamAdvisorTurn).not.toHaveBeenCalled();
    fireEvent.keyDown(replyBox(), { key: 'Enter' });
    expect(mocks.streamAdvisorTurn).toHaveBeenCalled();
  });

  it('holds a move on the screen until Next, then opens the next question blank', () => {
    const move = makeMessage({
      type: 'next_question',
      question: 'Whose idea was the company?',
      followupId: null,
      answer: 'Co-workers often make strong cofounders.',
    });
    setData({
      state: withScreen(
        makeAdvisorState({ turnCount: 1 }),
        'background',
        'Whose idea was the company?',
      ),
      turns: [makeTurn(0, { message: move })],
    });
    render(ui());

    expect(screen.getByText('Co-workers often make strong cofounders.')).toBeInTheDocument();
    expect(screen.getByText('This question is covered')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your answer')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      screen.getByRole('heading', { name: 'Whose idea was the company?' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Co-workers often make strong cofounders.')).toBeNull();
  });

  it('names a covered section and the next one, without section progress', () => {
    const move = makeMessage({
      type: 'next_section',
      question: 'What does each of you own?',
      followupId: null,
      answer: null,
    });
    setData({
      state: withScreen(
        withDone(makeAdvisorState({ turnCount: 1 }), 'background_1', 'background_2'),
        'roles',
        'What does each of you own?',
      ),
      turns: [makeTurn(0, { message: move })],
    });
    render(ui());

    expect(screen.getByText('Background is covered')).toBeInTheDocument();
    expect(screen.getByText('Your answers are saved')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { name: 'What does each of you own?' })).toBeInTheDocument();
  });

  it('shows sources collapsed under the follow-up, only as http(s) links', () => {
    oneReplyIn();
    const turn = makeTurn(0, {
      message: makeMessage({
        answer: 'Vesting is common.',
        sources: [
          { title: 'Vesting guide', url: 'https://example.com/vesting' },
          { title: 'Bad', url: 'javascript:alert(1)' },
        ],
      }),
    });
    if (mocks.advisor.status === 'ready') mocks.advisor.turns = [turn];
    render(ui());

    expect(screen.getByText('› Sources').closest('details')).not.toHaveAttribute('open');
    const links = within(screen.getByRole('list', { name: 'Sources' })).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://example.com/vesting');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('keeps the reply after a temporary failure to send again', async () => {
    const failing = controlledStream(mocks.streamAdvisorTurn, [
      { type: 'error', code: 'temporary' },
    ]);
    render(ui());
    sendReply('We met in college.');
    await failing.release();

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
    expect(replyBox()).toHaveValue('We met in college.');

    const stream = controlledStream(mocks.streamAdvisorTurn, [
      { type: 'done', index: 0, message: makeMessage() },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await stream.release();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.streamAdvisorTurn).toHaveBeenLastCalledWith(
      'org_1',
      { reply: 'We met in college.', expectedTurnIndex: 0, timeZone: TIME_ZONE },
      expect.any(AbortSignal),
    );
  });

  it('asks to rephrase after a refusal', async () => {
    const refused = controlledStream(mocks.streamAdvisorTurn, [{ type: 'error', code: 'refusal' }]);
    render(ui());
    sendReply('Something odd');
    await refused.release();
    expect(await screen.findByRole('alert')).toHaveTextContent('Try rephrasing your message.');
    expect(replyBox()).toHaveValue('Something odd');
  });

  it('ends the interview with the last answer and the start of the draft', async () => {
    mocks.startDraft.mockResolvedValue({ draftStatus: 'queued' });
    const done = makeMessage({
      type: 'interview_complete',
      followupId: null,
      answer: 'All set.',
    });
    setData({
      state: makeAdvisorState({ turnCount: 1, complete: true }),
      turns: [makeTurn(0, { message: done })],
    });
    render(ui());
    expect(screen.getByText('All set.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'That covers everything.' })).toBeInTheDocument();

    const button = screen.getByRole('button', { name: 'Write my draft' });
    await act(async () => fireEvent.click(button));
    expect(mocks.startDraft).toHaveBeenCalledWith('org_1');
    expect(button).toBeDisabled();
  });

  describe('with the interview finished', () => {
    beforeEach(() => {
      mocks.startDraft.mockReset().mockResolvedValue({ draftStatus: 'queued' });
      mocks.reopenInterview.mockReset().mockResolvedValue(undefined);
      setData({ state: makeAdvisorState({ complete: true }) });
    });
    afterEach(() => {
      mocks.hasDraft = false;
    });

    it('goes back to the interview', async () => {
      render(ui());
      expect(screen.queryByRole('button', { name: 'Back to draft' })).toBeNull();
      const back = screen.getByRole('button', { name: 'Back to interview' });
      await act(async () => fireEvent.click(back));
      expect(mocks.reopenInterview).toHaveBeenCalledWith('org_1');
    });

    it('asks before replacing a saved draft', async () => {
      mocks.hasDraft = true;
      render(ui());
      fireEvent.click(screen.getByRole('button', { name: 'Write my draft' }));
      expect(screen.getByText(/Your current draft.*will be replaced/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Keep my draft' }));
      expect(mocks.startDraft).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Write my draft' }));
      const replace = screen.getByRole('button', { name: 'Replace my draft' });
      await act(async () => fireEvent.click(replace));
      expect(mocks.startDraft).toHaveBeenCalledWith('org_1');
    });

    it('waits to know whether there is a draft', () => {
      mocks.hasDraft = null;
      render(ui());
      expect(screen.getByRole('button', { name: 'Write my draft' })).toBeDisabled();
    });
  });

  it('returns to the saved draft, and reports a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.hasDraft = true;
    mocks.reopenDraft.mockRejectedValue(new AgentError('temporary'));
    setData();
    render(ui());
    const back = screen.getByRole('button', { name: 'Back to draft' });
    await act(async () => fireEvent.click(back));
    expect(mocks.reopenDraft).toHaveBeenCalledWith('org_1');
    expect(screen.getByRole('alert')).toHaveTextContent("That didn't work. Try again.");
    mocks.hasDraft = false;
  });

  it('shows a load failure with a retry', () => {
    const retry = vi.fn();
    mocks.advisor = { status: 'error', error: new AgentError('forbidden'), retry };
    render(ui());
    expect(screen.getByText("You don't have access to this project.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
});
