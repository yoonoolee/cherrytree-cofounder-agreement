import { renderHook, waitFor } from '@testing-library/react';
import { interviewSchema } from '@cherrytree/shared';

import interviewFile from '../../../agent/src/cherrytree_agent/content/interview.json?raw';
import { FIRST_INTERVIEW_SECTION } from '../constants/dashboard.ts';

import { nextSectionName, useNextSection } from './useNextSection.ts';
import { makeAdvisorState, withScreen } from '../test/fixtures/advisor.ts';

const mocks = vi.hoisted(() => ({ getDoc: vi.fn() }));

vi.mock('../lib/firebase.ts', () => ({
  advisorStateRef: (id: string) => `projects/${id}/advisor/state`,
}));
vi.mock('firebase/firestore', () => ({ getDoc: mocks.getDoc }));

const snapshot = (data: unknown) => ({ data: () => data });

beforeEach(() => {
  mocks.getDoc.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('nextSectionName', () => {
  it('names the section of the question on screen', () => {
    expect(nextSectionName(makeAdvisorState())).toBe('Background');
    expect(nextSectionName(withScreen(makeAdvisorState(), 'roles', 'Who owns what?'))).toBe(
      'Roles',
    );
  });

  it('is null once the interview is complete or the section is unknown', () => {
    expect(nextSectionName(makeAdvisorState({ complete: true }))).toBeNull();
    expect(nextSectionName(withScreen(makeAdvisorState(), 'gone', 'Q?'))).toBeNull();
  });
});

describe('useNextSection', () => {
  it("reads the project's Advisor state once", async () => {
    mocks.getDoc.mockResolvedValue(snapshot(makeAdvisorState()));
    const { result } = renderHook(() => useNextSection('org_1', true));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe('Background'));
    expect(mocks.getDoc).toHaveBeenCalledWith('projects/org_1/advisor/state');
  });

  it('reads nothing when disabled', () => {
    const { result } = renderHook(() => useNextSection('org_1', false));
    expect(result.current).toBeNull();
    expect(mocks.getDoc).not.toHaveBeenCalled();
  });

  it('starts at the first section before the first session', async () => {
    mocks.getDoc.mockResolvedValue(snapshot(undefined));
    const { result } = renderHook(() => useNextSection('org_1', true));
    await waitFor(() => expect(result.current).toBe(FIRST_INTERVIEW_SECTION));
  });

  it('is null when the read fails', async () => {
    mocks.getDoc.mockRejectedValue(new Error('denied'));
    const { result } = renderHook(() => useNextSection('org_1', true));
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(result.current).toBeNull();
  });
});

describe('FIRST_INTERVIEW_SECTION', () => {
  it("matches the first section of the agent's interview", () => {
    const interview = interviewSchema.parse(JSON.parse(interviewFile));
    expect(interview.sections[0]?.name).toBe(FIRST_INTERVIEW_SECTION);
  });
});
