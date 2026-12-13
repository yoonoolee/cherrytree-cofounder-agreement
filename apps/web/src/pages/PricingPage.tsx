import { useEffect } from 'react';
import { useNavigate } from 'react-router';

import { usePageMeta } from '../hooks/usePageMeta.ts';
import MarketingNav from '../components/MarketingNav.tsx';
import MarketingFooter from '../components/MarketingFooter.tsx';
import PlanCards from '../components/PlanCards.tsx';
import ProtectCta from '../components/ProtectCta.tsx';
import ScrollLitStatement from '../components/ScrollLitStatement.tsx';
import FaqList, { type Faq } from '../components/FaqList.tsx';
import { goToDashboard } from '../utils/goToDashboard.ts';
import { MARKETING_PLANS } from '../constants/pricing.ts';

interface CompareRow {
  label: string;
  /** Whether each plan includes it, in `MARKETING_PLANS` order (Bootstrapped, Scale, Enterprise). */
  included: readonly boolean[];
}

const COMPARE_ROWS: readonly CompareRow[] = [
  { label: 'Equity & vesting schedules', included: [true, true, true] },
  { label: 'Roles & responsibilities', included: [true, true, true] },
  { label: 'Intellectual property', included: [true, true, true] },
  { label: 'Decision-making & voting', included: [true, true, true] },
  { label: 'Non-compete & exit clauses', included: [true, true, true] },
  { label: 'Email support', included: [true, true, true] },
  { label: 'Priority support', included: [false, true, true] },
  { label: 'Attorney review', included: [false, true, true] },
  { label: 'Cofounder coaching', included: [false, true, true] },
  { label: 'Dedicated account manager', included: [false, false, true] },
  { label: 'Bulk licensing', included: [false, false, true] },
  { label: 'Branded experience', included: [false, false, true] },
  { label: 'Cohort dashboard', included: [false, false, true] },
];

const FAQS: readonly Faq[] = [
  {
    q: 'Which plan is right for me?',
    a: "If your cofoundership is fairly simple, get the Bootstrapped plan. You fill out a survey and receive a ready-to-use cofounder agreement. If your cofoundership is more complex, or if you want extra peace of mind, get Scale — you'll get an attorney review and a cofounder coach.",
  },
  {
    q: 'Is the price per agreement or per person?',
    a: 'The price covers one agreement. You can add as many cofounders as you want, even on the Bootstrapped plan. Only one person pays; they invite everyone else. A new company later needs a separate purchase.',
  },
  {
    q: 'Do you offer discounts?',
    a: "If you're currently a student, reach out to tim@cherrytree.app with your .edu email and we'll get you a discount.",
  },
  {
    q: 'Can we upgrade anytime?',
    a: 'Yes. If you start with Bootstrapped but realize you want an attorney review, you can upgrade to Scale at any time.',
  },
  {
    q: 'Do we pay again to edit later?',
    a: 'No, edit all you want. The only repeat cost is if you create a brand-new agreement for a different company.',
  },
];

function Cell({ included }: { included: boolean }) {
  if (included)
    return (
      <span className="lp-ppt-check" aria-label="Included">
        ✓
      </span>
    );
  return (
    <>
      <span className="lp-ppt-none" aria-hidden="true">
        —
      </span>
      <span className="lp-sr-only">Not included</span>
    </>
  );
}

/** Every row of the compare table in one list, a column per plan. */
function CompareTable() {
  return (
    <div className="lp-ppt-card">
      <table className="lp-ppt-table">
        <thead>
          <tr>
            <th className="lp-ppt-feature-col">
              <span className="lp-sr-only">Feature</span>
            </th>
            {MARKETING_PLANS.map((plan) => (
              <th key={plan.tier}>{plan.tier}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {COMPARE_ROWS.map((row) => (
            <tr key={row.label} className="lp-ppt-row">
              <td className="lp-ppt-label">{row.label}</td>
              {row.included.map((included, i) => (
                <td key={MARKETING_PLANS[i]!.tier}>
                  <Cell included={included} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PricingPage() {
  const navigate = useNavigate();

  usePageMeta({
    path: '/pricing',
    title: 'Pricing — Cherrytree',
    description:
      'Affordable cofounder agreement pricing. Bootstrapped at $200, Scale at $2,000, Enterprise custom.',
    breadcrumbs: [{ name: 'Home', url: '/' }, { name: 'Pricing' }],
  });

  useEffect(() => {
    const faqSchema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    };
    const s = document.createElement('script');
    s.type = 'application/ld+json';
    s.text = JSON.stringify(faqSchema);
    s.id = 'faq-schema';
    document.head.appendChild(s);
    return () => {
      const el = document.getElementById('faq-schema');
      if (el) document.head.removeChild(el);
    };
  }, []);

  const goDash = () => goToDashboard(navigate);

  return (
    <div className="lp lp-has-curtain" style={{ minHeight: '100vh' }}>
      <MarketingNav />

      {/* Raised page layer with a rounded bottom that scrolls up to reveal the footer. */}
      <div className="lp-curtain">
        {/* Hero: the title stays put while the sheet below, led by the plan cards, slides up over it. */}
        <section className="lp-pricing-pg-hero lp-hero-pinned">
          <h1 className="lp-pricing-pg-h1">Vest assured.</h1>
        </section>

        <div className="lp-sheet">
          <section className="lp-pricing-pg-cards-wrap">
            <PlanCards onStart={goDash} />
          </section>

          <section className="lp-pricing-pg-compare">
            <div className="lp-ppt">
              <h2 className="lp-ppt-title">Compare plans</h2>
              <CompareTable />
            </div>
          </section>

          <section className="lp-faq lp-faq-ppt">
            <div className="lp-faq-inner">
              <div className="lp-faq-card">
                <div className="lp-faq-visual">
                  <ScrollLitStatement text="Questions." />
                </div>
                <div className="lp-faq-panel">
                  <FaqList faqs={FAQS} />
                </div>
              </div>
            </div>
          </section>

          <ProtectCta onStart={goDash} />
        </div>
      </div>

      <MarketingFooter />
    </div>
  );
}

export default PricingPage;
