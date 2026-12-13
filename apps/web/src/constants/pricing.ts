import type { Plan } from '@cherrytree/shared';

/** A purchasable plan (`Plan`) or the contact-us tier shown alongside them. */
export interface PricingPlan {
  name: string;
  key: Plan | 'enterprise';
  /** Display price, e.g. `'$200'` or `'Custom'`. */
  price: string;
  /** Numeric price in dollars; `null` for a quote-based tier. */
  priceValue: number | null;
  description: string;
  features: string[];
  /** Highlighted in the pricing grid. */
  featured?: boolean;
}

export const PRICING_PLANS: readonly PricingPlan[] = [
  {
    name: 'Starter',
    key: 'starter',
    price: '$200',
    priceValue: 200,
    description: 'For individuals to get started',
    features: [
      'Expert-designed guided survey',
      'Comprehensive agreements',
      'Proprietary equity calculator',
      'Best practices and tips',
      'Up to 5 collaborators',
    ],
    featured: true,
  },
  {
    name: 'Pro',
    key: 'pro',
    price: '$2000',
    priceValue: 2000,
    description: 'Everything in Starter, plus',
    features: ['Attorney review', 'Cofounder coaching', 'Priority support'],
  },
  {
    name: 'Enterprise',
    key: 'enterprise',
    price: 'Custom',
    priceValue: null,
    description: 'For investors and schools',
    features: ['Bulk licensing', 'White label option', 'Priority support'],
  },
];

/**
 * A plan card on the marketing pages (LandingPage, PricingPage, `PlanCards`). Its copy differs from
 * `PRICING_PLANS` above (the in-app purchase/upgrade tiers): Standard/Custom vs Starter/Pro,
 * and the feature lists.
 */
export interface MarketingPlan {
  tier: string;
  /** `$…`, shown as a one-time price, or `Let's Talk` for the quote-based tier. */
  price: string;
  features: readonly string[];
  cta: string;
  /** The CTA opens the contact form instead of the dashboard. */
  contactSales?: boolean;
}

export const MARKETING_PLANS: readonly MarketingPlan[] = [
  {
    tier: 'Standard',
    price: '$49',
    features: [
      'Answer in your own words',
      'Smart follow-up questions',
      'Complete 10-section agreement',
      'Review and edit before you sign',
      'Covers all your cofounders',
    ],
    cta: 'Get started',
  },
  {
    tier: 'Custom',
    price: "Let's Talk",
    features: [
      'Everything included in Standard',
      'Volume pricing for your cohort or portfolio',
      'Dashboard to track each team’s progress',
      'Branded experience for your program',
      'Dedicated account support',
    ],
    cta: 'Contact sales',
    contactSales: true,
  },
];
