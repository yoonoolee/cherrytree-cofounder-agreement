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
      'Is it a one-time payment or a subscription?',
      'Do we pay again to edit later?',
      'Can we buy for a whole cohort or portfolio?',
    ]);
    expect(faq.mainEntity[2]?.acceptedAnswer.text).toMatch(/tim@cherrytree\.app/);

    unmount();
    expect(document.getElementById('faq-schema')).toBeNull();
  });

  it('renders the two plans with their prices, features and calls to action', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Vest assured.');

    const [standard, custom] = cards();
    expect(cards()).toHaveLength(2);
    expect(standard?.querySelector('.lp-pw-tier')).toHaveTextContent('Standard');
    expect(standard?.querySelector('.lp-pw-price')).toHaveTextContent('$49one-time');
    expect(standard?.querySelectorAll('.lp-pw-features li')).toHaveLength(5);

    expect(custom?.querySelector('.lp-pw-tier')).toHaveTextContent('Custom');
    expect(custom?.querySelector('.lp-pw-price')).toHaveTextContent(/^Let's Talk$/);
    expect(custom?.querySelector('.lp-pw-features li')).toHaveTextContent(
      'Everything included in Standard',
    );
    expect(custom?.querySelector('button')).toHaveTextContent('Contact sales');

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
    ).toEqual(['Feature', 'Standard', 'Custom']);
    const rows = Array.from(document.querySelectorAll('.lp-ppt-row'));
    expect(rows).toHaveLength(11);
    expect(rows[0]?.querySelectorAll('td')[1]).toHaveTextContent('$49, one-time');
    const marks = (column: number) =>
      rows.filter((row) => row.querySelectorAll('td')[column]?.textContent === '✓').length;
    expect(marks(1)).toBe(5); // Standard
    expect(marks(2)).toBe(8); // Custom
    expect(rows.at(-1)?.querySelectorAll('td')[1]).toHaveTextContent('Not included');
  });

  it('opens an FAQ on click and closes it again', () => {
    renderPage();
    const question = 'Is it a one-time payment or a subscription?';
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
