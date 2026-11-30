import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';

import { goToDashboard } from '../utils/goToDashboard.ts';
import ButtonArrow from './ButtonArrow.tsx';
import LogoMark from './LogoMark.tsx';
import { lockScroll, smoothScrollTo, useSmoothScroll } from '../hooks/useSmoothScroll.ts';

/** The landing-page section the nav's "How it works" link scrolls to. */
export const HOW_IT_WORKS_ID = 'how-it-works';

/** How long the phone menu's closing animation runs (matches the CSS). */
export const MENU_CLOSE_MS = 500;

function MarketingNav() {
  // Every marketing page renders the nav, so it switches on smooth scrolling for all of them.
  useSmoothScroll();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const goDash = () => goToDashboard(navigate);
  // On phones the links collapse into a full-screen menu. Closing plays its opening animation in
  // reverse, so the menu stays on screen for MENU_CLOSE_MS in the "closing" state first.
  const [menu, setMenu] = useState<'closed' | 'open' | 'closing'>('closed');
  const menuOpen = menu === 'open';
  const closeTimer = useRef(0);
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // The open menu covers the screen, so the page behind it is frozen until it closes.
  const unlockRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!menuOpen) return;
    unlockRef.current = lockScroll();
    return () => {
      unlockRef.current?.();
      unlockRef.current = null;
    };
  }, [menuOpen]);
  // Releases the page right away (not after the re-render), so a scroll or navigation that
  // follows in the same handler works on the real page position.
  const closeMenu = () => {
    unlockRef.current?.();
    unlockRef.current = null;
    if (menu !== 'open') return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reducedMotion) {
      setMenu('closed');
      return;
    }
    setMenu('closing');
    closeTimer.current = window.setTimeout(() => setMenu('closed'), MENU_CLOSE_MS);
  };
  const toggleMenu = () => {
    if (menuOpen) {
      closeMenu();
      return;
    }
    // Opening again mid-close picks the menu straight back up.
    clearTimeout(closeTimer.current);
    setMenu('open');
  };

  // "How it works" is a section of the landing page: on it, glide there; from any other page, open
  // the landing page at that section.
  const goHowItWorks = () => {
    closeMenu();
    const section = pathname === '/' && document.getElementById(HOW_IT_WORKS_ID);
    if (section) smoothScrollTo(section);
    else void navigate(`/#${HOW_IT_WORKS_ID}`);
  };

  return (
    <nav
      className={`lp-nav${menu === 'closed' ? '' : ' open'}${menu === 'closing' ? ' closing' : ''}`}
    >
      <Link to="/" className="lp-nav-logo" aria-label="Cherrytree home" onClick={closeMenu}>
        <LogoMark size={36} className="lp-nav-logo-mark" />
      </Link>
      <ul className="lp-nav-links" id="lp-nav-menu">
        <li className="lp-nav-menu-only">
          <NavLink to="/" end onClick={closeMenu}>
            Home
          </NavLink>
        </li>
        <li>
          <button type="button" onClick={goHowItWorks}>
            How it works
          </button>
        </li>
        <li>
          <NavLink to="/pricing" onClick={closeMenu}>
            Pricing
          </NavLink>
        </li>
        <li>
          <NavLink to="/about" onClick={closeMenu}>
            About
          </NavLink>
        </li>
        {/* Sign in moves into the menu on phones, where the bar has no room for it. */}
        <li className="lp-nav-menu-only">
          <Link to="/login" onClick={closeMenu}>
            Sign in
          </Link>
        </li>
        <li className="lp-nav-menu-only lp-nav-menu-cta">
          <button
            type="button"
            className="lp-nav-cta"
            onClick={() => {
              closeMenu();
              goDash();
            }}
          >
            <span className="lp-btn-label">Get started</span>
            <ButtonArrow />
          </button>
        </li>
      </ul>
      <div className="lp-nav-right">
        <Link to="/login" className="lp-nav-signin">
          Sign in
        </Link>
        <button type="button" className="lp-nav-cta" onClick={goDash}>
          <span className="lp-btn-label">Get started</span>
          <ButtonArrow />
        </button>
        <button
          type="button"
          className="lp-nav-toggle"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="lp-nav-menu"
          onClick={toggleMenu}
        >
          <span />
          <span />
        </button>
      </div>
    </nav>
  );
}

export default MarketingNav;
