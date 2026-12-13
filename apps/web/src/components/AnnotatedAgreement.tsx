// Example terms, in the order their sections appear in the agreement. `lines` are the widths (in %)
// of the abstract text under each section heading.
const TERMS = [
  {
    section: 'Formation & purpose',
    value: 'Delaware',
    label: 'State of registration',
    lines: [100, 92, 64],
  },
  {
    section: 'Decision-making',
    value: 'Both',
    label: 'Approve major decisions',
    lines: [96, 100, 48],
  },
  {
    section: 'Intellectual property',
    value: 'Company',
    label: 'Owns work made for it',
    lines: [100, 72],
  },
  {
    section: 'General provisions',
    value: '6 months',
    label: 'Between reviews',
    lines: [94, 100, 56],
  },
] as const;

const SIGNERS = ['Steve Bobs', 'Avery Dates'] as const;

/** One example agreement with its key terms called out: beside the page on wide screens (alternating
 *  left and right, each on a line from its section), under each section heading on narrow ones. */
function AnnotatedAgreement() {
  return (
    <figure className="lp-anno lp-rv" aria-label="Key terms in an example cofounder agreement">
      <div className="lp-anno-doc">
        <div className="lp-anno-title">Cofounder Agreement</div>
        <ul className="lp-anno-terms">
          {TERMS.map((term) => (
            <li key={term.section} className="lp-anno-term">
              <div className="lp-anno-section">{term.section}</div>
              <div className="lp-anno-note">
                <span className="lp-anno-value">{term.value}</span>
                <span className="lp-anno-label">{term.label}</span>
              </div>
              <div className="lp-anno-lines" aria-hidden="true">
                {term.lines.map((width, i) => (
                  <div key={i} className="lp-sg-line" style={{ width: `${width}%` }} />
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="lp-anno-sigs" aria-hidden="true">
          {SIGNERS.map((name) => (
            <div key={name} className="lp-anno-sig">
              <span>{name}</span>
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}

export default AnnotatedAgreement;
