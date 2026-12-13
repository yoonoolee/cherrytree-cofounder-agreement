import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import { breadcrumbs, pageUrl } from '../test/pageMeta.ts';
import PricingPage from './PricingPage.tsx';

// The marketing chrome has its own tests.
vi.mock('../components/MarketingNav', () => ({ default: () => <nav data-testid="nav" /> }));
vi.mock('../components/MarketingFooter', () => ({
  default: () => <footer data-testid="footer" />,
}));

function Location() {
  const { pathname } = useLocation();
  return <p data-testid="path">{pathname}</p>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/pricing']}>
      <PricingPage />
      <Routes>
        <Route path="*" element={<Location />} />
      </Routes>
    </MemoryRouter>,
  );
}

const path = () => screen.getByTestId('path').textContent;
const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.lp-pw-card'));
const faqBody = (question: string) =>
  screen.getByRole('button', { name: question }).parentElement?.querySelector('.lp-faq-body');

afterEach(() => {
  Reflect.deleteProperty(window, 'Tally');
});

describe('PricingPage', () => {
  it('sets the page meta and the FAQ JSON-LD, removed on unmount', () => {
    const { unmount } = renderPage();
    expect(document.title).toBe('Pricing — Cherrytree');
    expect(breadcrumbs()).toEqual(['Home', 'Pricing']);
    expect(pageUrl()).toBe('https://cherrytree.app/pricing');

    const faq = JSON.parse(document.getElementById('faq-schema')?.textContent ?? '') as {
      '@type': string;
      mainEntity: { name: string; acceptedAnswer: { text: string } }[];
    };
    expect(faq['@type']).toBe('FAQPage');
    expect(faq.mainEntity.map((q) => q.name)).toEqual([
      'Which plan is right for me?',
      'Is the price per agreement or per person?',
      'Do you offer discounts?',
      'Can we upgrade anytime?',
      'Do we pay again to edit later?',
    ]);
    expect(faq.mainEntity[2]?.acceptedAnswer.text).toMatch(/tim@cherrytree\.app/);

    unmount();
    expect(document.getElementById('faq-schema')).toBeNull();
  });

  it('renders the three plans with their prices, features and calls to action', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Vest assured.');

    const [bootstrapped, scale, enterprise] = cards();
    expect(cards()).toHaveLength(3);
    expect(bootstrapped?.querySelector('.lp-pw-tier')).toHaveTextContent('Bootstrapped');
    expect(bootstrapped?.querySelector('.lp-pw-price')).toHaveTextContent('$200one-time');
    expect(bootstrapped?.querySelectorAll('.lp-pw-features li')).toHaveLength(5);

    expect(scale?.querySelector('.lp-pw-price')).toHaveTextContent('$2,000one-time');
    expect(scale?.querySelector('.lp-pw-features li')).toHaveTextContent(
      'Everything in Bootstrapped',
    );

    expect(enterprise?.querySelector('.lp-pw-tier')).toHaveTextContent('Enterprise');
    expect(enterprise?.querySelector('.lp-pw-price')).toHaveTextContent(/^Custom$/);
    expect(enterprise?.querySelector('button')).toHaveTextContent('Contact sales');

    expect(screen.getByTestId('nav')).toBeInTheDocument();
    expect(screen.getByTestId('footer')).toBeInTheDocument();
  });

  it('sends every Get started to the dashboard and Contact sales to the Tally form', () => {
    const openPopup = vi.fn();
    window.Tally = { openPopup };
    renderPage();

    const [getStarted, bottomStarted] = screen.getAllByRole('button', { name: 'Get started' });
    expect(bottomStarted).toBeDefined();
    fireEvent.click(getStarted!);
    expect(path()).toBe('/dashboard');
    expect(openPopup).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Contact sales' }));
    expect(openPopup).toHaveBeenCalledTimes(1);
    expect(openPopup).toHaveBeenCalledWith('2EEB99', {
      layout: 'modal',
      width: 700,
      hideTitle: true,
    });
    expect(path()).toBe('/dashboard');
  });

  it('does nothing on Contact sales when the Tally embed has not loaded', () => {
    renderPage();
    expect(() =>
      fireEvent.click(screen.getByRole('button', { name: 'Contact sales' })),
    ).not.toThrow();
    expect(path()).toBe('/pricing');
  });

  it('marks the compare table per plan', () => {
    renderPage();
    expect(
      Array.from(document.querySelectorAll('.lp-ppt-table th'), (th) => th.textContent),
    ).toEqual(['Feature', 'Bootstrapped', 'Scale', 'Enterprise']);
    const rows = Array.from(document.querySelectorAll('.lp-ppt-row'));
    expect(rows).toHaveLength(13);
    const marks = (column: number) =>
      rows.filter((row) => row.querySelectorAll('td')[column]?.textContent === '✓').length;
    expect(marks(1)).toBe(6); // Bootstrapped
    expect(marks(2)).toBe(9); // Scale
    expect(marks(3)).toBe(13); // Enterprise
    expect(rows.at(-1)?.querySelectorAll('td')[1]).toHaveTextContent('Not included');
  });

  it('opens an FAQ on click and closes it again', () => {
    renderPage();
    const question = 'Can we upgrade anytime?';
    expect(faqBody(question)).not.toHaveClass('open');

    fireEvent.click(screen.getByRole('button', { name: question }));
    expect(faqBody(question)).toHaveClass('open');
    fireEvent.click(screen.getByRole('button', { name: question }));
    expect(faqBody(question)).not.toHaveClass('open');
  });

  it('ends with the closing headline', () => {
    renderPage();
    expect(document.querySelector('.lp-protect-cta h2')).toHaveTextContent(
      'Protect your piece of the pie and your peace of mind.',
    );
  });
});
