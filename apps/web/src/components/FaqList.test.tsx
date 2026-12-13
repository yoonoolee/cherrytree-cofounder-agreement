import { fireEvent, render, screen } from '@testing-library/react';

import FaqList from './FaqList.tsx';

const FAQS = [
  { q: 'One?', a: 'First answer' },
  { q: 'Two?', a: 'Second answer' },
];

const button = (q: string) => screen.getByRole('button', { name: q });
const body = (q: string) => button(q).parentElement!.querySelector('.lp-faq-body');

describe('FaqList', () => {
  it('renders every question with its answer collapsed', () => {
    render(<FaqList faqs={FAQS} />);
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.getByText('First answer')).toBeInTheDocument();
    expect(button('One?')).toHaveAttribute('aria-expanded', 'false');
    expect(body('One?')).not.toHaveClass('open');
  });

  it('opens one item at a time on click and toggles it closed on a second click', () => {
    render(<FaqList faqs={FAQS} />);
    fireEvent.click(button('One?'));
    expect(button('One?')).toHaveAttribute('aria-expanded', 'true');
    expect(body('One?')).toHaveClass('open');

    fireEvent.click(button('Two?'));
    expect(body('One?')).not.toHaveClass('open');
    expect(body('Two?')).toHaveClass('open');

    fireEvent.click(button('Two?'));
    expect(body('Two?')).not.toHaveClass('open');
  });
});
