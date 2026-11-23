import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import type { ProjectWithId } from '../hooks/useProjects.ts';
import { makeProject, timestamp } from '../test/fixtures/project.ts';
import DashboardPage from './DashboardPage.tsx';

const mocks = vi.hoisted(() => ({
  user: {
    currentUser: { id: 'user_admin', firstName: 'Ada' } as {
      id: string;
      firstName: string | null;
    } | null,
    loading: false,
    authFailed: false,
    retryAuth: vi.fn(),
    userMemberships: undefined,
    orgsLoaded: true,
  },
  projects: { projects: [] as ProjectWithId[], loading: false },
  openUserProfile: vi.fn(),
  paymentModalProps: null as null | { onClose: () => void },
  nextSection: vi.fn<(projectId: string, enabled: boolean) => string | null>(),
}));

vi.mock('../hooks/useUser', () => ({ useUser: () => mocks.user }));
vi.mock('../hooks/useProjects', () => ({ useProjects: () => mocks.projects }));
vi.mock('../hooks/useNextSection', () => ({ useNextSection: mocks.nextSection }));
vi.mock('@clerk/react', () => ({
  UserButton: () => <div data-testid="user-button" />,
  useClerk: () => ({ openUserProfile: mocks.openUserProfile }),
}));
// PaymentModal has its own tests; the stub records its props.
vi.mock('../components/PaymentModal', () => ({
  default: (props: { onClose: () => void }) => {
    mocks.paymentModalProps = props;
    return <div data-testid="payment-modal" />;
  },
}));

const NOW = new Date('2026-03-10T12:00:00Z');

function project(overrides: Partial<ProjectWithId> = {}): ProjectWithId {
  return { id: 'org_1', ...makeProject(), ...overrides };
}

function Location() {
  const { pathname } = useLocation();
  return <p data-testid="path">{pathname}</p>;
}

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <DashboardPage />
      <Routes>
        <Route path="*" element={<Location />} />
      </Routes>
    </MemoryRouter>,
  );
}

const path = () => screen.getByTestId('path').textContent;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  mocks.user.currentUser = { id: 'user_admin', firstName: 'Ada' };
  mocks.user.loading = false;
  mocks.user.authFailed = false;
  mocks.user.retryAuth = vi.fn();
  mocks.projects = { projects: [], loading: false };
  mocks.openUserProfile = vi.fn();
  mocks.paymentModalProps = null;
  mocks.nextSection.mockReset().mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('DashboardPage', () => {
  it('shows a placeholder while the session or the projects load', () => {
    mocks.user.loading = true;
    const { unmount } = renderDashboard();
    expect(screen.getByText('Loading your agreement')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Pick up where you left off',
    );
    expect(screen.queryByRole('button', { name: 'Create agreement' })).toBeNull();
    unmount();

    mocks.user.loading = false;
    mocks.projects = { projects: [], loading: true };
    renderDashboard();
    expect(screen.getByText('Loading your agreement')).toBeInTheDocument();
  });

  it('offers a retry when signing in fails', () => {
    mocks.user.authFailed = true;
    renderDashboard();
    expect(screen.getByRole('heading', { name: "We couldn't sign you in." })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.user.retryAuth).toHaveBeenCalled();
  });

  it('heads the page with the next move: continue, or start the first agreement', () => {
    const { unmount } = renderDashboard();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Start your cofounder agreement',
    );
    expect(screen.getByTestId('user-button')).toBeInTheDocument();
    unmount();

    mocks.projects = { projects: [project()], loading: false };
    renderDashboard();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Pick up where you left off',
    );
  });

  describe('top bar', () => {
    it('opens the Clerk profile for Billing and has only the top links', () => {
      renderDashboard();
      const nav = within(screen.getByRole('navigation', { name: 'Main' }));
      expect(nav.getAllByRole('button').map((b) => b.textContent)).toEqual([
        'Billing',
        'Refer a friend',
        'Contact',
      ]);
      fireEvent.click(nav.getByRole('button', { name: 'Billing' }));
      expect(mocks.openUserProfile).toHaveBeenCalledTimes(1);
    });

    it('opens Contact in the Tally form and has no newsletter link', () => {
      const openPopup = vi.fn();
      window.Tally = { openPopup };
      renderDashboard();
      expect(screen.queryByRole('button', { name: 'Newsletter' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Contact' }));
      expect(openPopup).toHaveBeenCalledWith('2EEB99', { layout: 'modal', width: 700 });
      Reflect.deleteProperty(window, 'Tally');
    });
  });

  describe('Refer a friend', () => {
    it('copies the site link, says so, then returns to its label', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      renderDashboard();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Refer a friend' }));
      });
      expect(writeText).toHaveBeenCalledWith('https://cherrytree.app');
      expect(screen.getByRole('button', { name: 'Link copied' })).toBeInTheDocument();
      expect(screen.getByText('Link to Cherrytree copied')).toBeInTheDocument();

      act(() => vi.advanceTimersByTime(2000));
      expect(screen.getByRole('button', { name: 'Refer a friend' })).toBeInTheDocument();
    });

    it('keeps its label when the clipboard is unavailable', async () => {
      vi.stubGlobal('navigator', {
        clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      });
      renderDashboard();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Refer a friend' }));
      });
      expect(screen.getByRole('button', { name: 'Refer a friend' })).toBeInTheDocument();
    });
  });

  describe('with no agreement', () => {
    it('invites the user to create one through the payment modal', () => {
      renderDashboard();
      expect(screen.getByRole('heading', { name: 'New agreement' })).toBeVisible();
      expect(screen.queryByRole('button', { name: /Start another agreement/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Create agreement' }));
      expect(screen.getByTestId('payment-modal')).toBeInTheDocument();
      act(() => mocks.paymentModalProps!.onClose());
      expect(screen.queryByTestId('payment-modal')).toBeNull();
    });
  });

  describe('hero card', () => {
    const hero = (name: string) => within(screen.getByRole('region', { name }));

    it('shows the most recent project, its step and when it was edited', () => {
      mocks.projects = {
        projects: [
          project({
            id: 'org_1',
            name: 'Acme',
            lastUpdated: timestamp(new Date(NOW.getTime() - 3 * 3_600_000)),
          }),
        ],
        loading: false,
      };
      renderDashboard();
      const card = hero('Acme');
      expect(card.getByRole('heading', { name: 'Acme' })).toBeVisible();
      expect(card.getByText('Interview').closest('li')).toHaveAttribute('aria-current', 'step');
      expect(card.getByText('Edited 3h ago').parentElement).toHaveTextContent(
        'Interview · Edited 3h ago',
      );
    });

    it('falls back to "Untitled Project" and to createdAt', () => {
      mocks.projects = {
        projects: [
          project({
            name: '',
            lastUpdated: undefined as never,
            createdAt: timestamp(new Date(NOW.getTime() - 10 * 60_000)),
          }),
        ],
        loading: false,
      };
      renderDashboard();
      expect(hero('Untitled Project').getByText('Edited 10m ago')).toBeVisible();
    });

    it.each([
      ['queued', 'Draft', 'View progress', 'Drafting'],
      ['drafting', 'Draft', 'View progress', 'Drafting'],
      ['reviewing', 'Draft', 'View progress', 'Drafting'],
      ['failed', 'Draft', 'Open', "Draft didn't finish"],
      ['ready', 'Review', 'Open draft', 'Ready to review'],
    ] as const)(
      'marks a %s draft at the %s step with "%s"',
      (draftStatus, step, action, status) => {
        mocks.projects = { projects: [project({ draftStatus })], loading: false };
        renderDashboard();
        const card = hero('Acme');
        expect(card.getByText(step).closest('li')).toHaveAttribute('aria-current', 'step');
        expect(card.getByRole('button', { name: action })).toBeVisible();
        expect(card.getByText(new RegExp(`^${status} ·`))).toBeVisible();
      },
    );

    it('names the next interview section under the name, and reads it only during the interview', () => {
      mocks.nextSection.mockReturnValue('Equity vesting');
      mocks.projects = { projects: [project({ id: 'org_7' })], loading: false };
      const { unmount } = renderDashboard();
      expect(hero('Acme').getByText('Next section: Equity vesting')).toBeVisible();
      expect(mocks.nextSection).toHaveBeenLastCalledWith('org_7', true);
      unmount();

      mocks.projects = {
        projects: [project({ id: 'org_7', draftStatus: 'ready' })],
        loading: false,
      };
      renderDashboard();
      expect(mocks.nextSection).toHaveBeenLastCalledWith('org_7', false);
    });

    it('opens the project from its action', () => {
      mocks.projects = { projects: [project({ id: 'org_42' })], loading: false };
      renderDashboard();
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      expect(path()).toBe('/projects/org_42');
    });

    it('lists other agreements below it, each opening its project', () => {
      mocks.projects = {
        projects: [project({ id: 'org_1', name: 'Acme' }), project({ id: 'org_2', name: 'Beta' })],
        loading: false,
      };
      renderDashboard();
      const others = within(screen.getByRole('list', { name: 'Other agreements' }));
      expect(others.queryByText('Acme')).toBeNull();
      fireEvent.click(others.getByRole('button', { name: /Beta/ }));
      expect(path()).toBe('/projects/org_2');
    });

    it('hides the other agreements list when there is only one', () => {
      mocks.projects = { projects: [project()], loading: false };
      renderDashboard();
      expect(screen.queryByRole('list', { name: 'Other agreements' })).toBeNull();
    });

    it('starts another agreement through the payment modal', () => {
      mocks.projects = { projects: [project()], loading: false };
      renderDashboard();
      fireEvent.click(screen.getByRole('button', { name: /Start another agreement/ }));
      expect(screen.getByTestId('payment-modal')).toBeInTheDocument();
    });
  });
});
