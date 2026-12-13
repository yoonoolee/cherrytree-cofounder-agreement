import { Link } from 'react-router';

/** The footer the marketing pages' curtain scrolls up to reveal. */
function MarketingFooter() {
  return (
    <footer className="lp-footer">
      <div className="lp-footer-top">
        <span className="lp-footer-copy">© 2026 Cherrytree</span>
        <ul className="lp-footer-links">
          <li>
            <Link to="/privacy">Privacy</Link>
          </li>
          <li>
            <Link to="/terms">Terms</Link>
          </li>
          <li>
            <Link to="/contact">Contact</Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}

export default MarketingFooter;
