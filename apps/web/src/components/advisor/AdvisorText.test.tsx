import { render, screen } from '@testing-library/react';

import AdvisorText from './AdvisorText.tsx';

describe('AdvisorText', () => {
  it('opens a link in a new tab, so the interview stays open', () => {
    render(<AdvisorText text="Search on [bizfile Online](https://bizfileonline.sos.ca.gov/)." />);
    const link = screen.getByRole('link', { name: 'bizfile Online' });
    expect(link).toHaveAttribute('href', 'https://bizfileonline.sos.ca.gov/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it.each(['javascript:alert(1)', 'mailto:a@example.com', '/projects/org_1'])(
    'shows a link to %s as plain text',
    (href) => {
      render(<AdvisorText text={`See [this page](${href}).`} />);
      expect(screen.queryByRole('link')).toBeNull();
      expect(screen.getByText(/this page/)).toBeInTheDocument();
    },
  );

  it('shows steps as a numbered list', () => {
    render(<AdvisorText text={'1. Log in\n2. Open Orders'} />);
    const list = screen.getByRole('list');
    expect(list.tagName).toBe('OL');
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Log in',
      'Open Orders',
    ]);
  });
});
