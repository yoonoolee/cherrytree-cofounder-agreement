import { act, renderHook } from '@testing-library/react';

import { useHasDraft } from './useHasDraft.ts';

const mocks = vi.hoisted(() => ({ onSnapshot: vi.fn(), stop: vi.fn() }));

vi.mock('firebase/firestore', () => ({ onSnapshot: mocks.onSnapshot }));
vi.mock('../lib/firebase.ts', () => ({
  draftRef: (id: string) => ({ path: `projects/${id}/draft/current` }),
}));

type Listener = (snapshot: { exists: () => boolean }) => void;

describe('useHasDraft', () => {
  beforeEach(() => {
    mocks.onSnapshot.mockReset().mockReturnValue(mocks.stop);
  });

  it('is unknown, then follows the draft', () => {
    const { result, unmount } = renderHook(() => useHasDraft('org_1'));
    expect(result.current).toBeNull();
    const [ref, next] = mocks.onSnapshot.mock.calls[0] as [unknown, Listener];
    expect(ref).toEqual({ path: 'projects/org_1/draft/current' });
    act(() => next({ exists: () => false }));
    expect(result.current).toBe(false);
    act(() => next({ exists: () => true }));
    expect(result.current).toBe(true);
    unmount();
    expect(mocks.stop).toHaveBeenCalled();
  });

  it('assumes there is a draft when it cannot be read', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useHasDraft('org_1'));
    const fail = mocks.onSnapshot.mock.calls[0]![2] as (error: Error) => void;
    act(() => fail(new Error('denied')));
    expect(result.current).toBe(true);
  });
});
