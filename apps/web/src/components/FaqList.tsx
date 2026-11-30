import { useState } from 'react';

export interface Faq {
  q: string;
  a: string;
}

/** The expandable question list of an `.lp-faq` section: one item opens at a time, on click. */
function FaqList({ faqs }: { faqs: readonly Faq[] }) {
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <div className="lp-faq-list">
      {faqs.map((f, i) => {
        const expanded = openFaq === i;
        return (
          <div key={i} className={`lp-faq-item${expanded ? ' open' : ''}`}>
            <button
              className="lp-faq-btn"
              aria-expanded={expanded}
              onClick={() => setOpenFaq(expanded ? null : i)}
            >
              <span className="lp-faq-q">{f.q}</span>
              <span className={`lp-faq-icon${expanded ? ' open' : ''}`} aria-hidden="true" />
            </button>
            <div className={`lp-faq-body${expanded ? ' open' : ''}`}>
              <div className="lp-faq-body-inner">
                <p className="lp-faq-a">{f.a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default FaqList;
