import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { EMAIL, siteConfig } from '../../siteConfig.js';
import FutureRouteLink from '../common/FutureRouteLink.jsx';

export default function HomeHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const isHome = pathname === '/';

  function closeMenu() {
    setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  return (
      <header className="home-header">
        <div className="home-header__inner">
          <Link
            className="home-header__brand"
            to="/"
            onClick={closeMenu}
            aria-label="BIOVAULT home"
          >
            <picture>
              {siteConfig.brand.logoWebpSrc ? (
                <source srcSet={siteConfig.brand.logoWebpSrc} type="image/webp" />
              ) : null}
              <img
                src={siteConfig.brand.logoSrc}
                alt={siteConfig.brand.logoAlt}
                width="60"
                height="60"
                decoding="async"
              />
            </picture>
          </Link>
          <button
            className="home-header__menu-toggle"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="primary-navigation"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen((isOpen) => !isOpen)}
          >
            <span />
            <span />
            <span />
          </button>
          <nav
            id="primary-navigation"
            className={`home-header__navigation${menuOpen ? ' is-open' : ''}`}
            aria-label="Main navigation"
          >
            <div className="home-header__drawer-header">
              <span className="home-header__drawer-title">Menu</span>
              <button
                type="button"
                className="home-header__menu-close"
                aria-label="Close navigation menu"
                onClick={closeMenu}
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
            <Link to="/" onClick={closeMenu}>
              Home
            </Link>
            <FutureRouteLink routeKey="about" onClick={closeMenu}>
              About
            </FutureRouteLink>
            <FutureRouteLink routeKey="services" onClick={closeMenu}>
              Services
            </FutureRouteLink>
            {isHome ? (
              <a href="#gallery" onClick={closeMenu}>
                Gallery
              </a>
            ) : (
              <FutureRouteLink routeKey="gallery" onClick={closeMenu}>
                Gallery
              </FutureRouteLink>
            )}
            <FutureRouteLink routeKey="contact" onClick={closeMenu}>
              Contact
            </FutureRouteLink>
            <FutureRouteLink
              routeKey="order"
              className="home-header__cta"
              onClick={closeMenu}
            >
              Order Now <span aria-hidden="true">↗</span>
            </FutureRouteLink>
            <div className="home-header__drawer-contact">
              <a
                href={`mailto:${EMAIL || 'biovault26@gmail.com'}`}
                onClick={() => {
                  closeMenu();
                  window.location.href = `mailto:${EMAIL || 'biovault26@gmail.com'}`;
                }}
              >
                {EMAIL || 'biovault26@gmail.com'}
              </a>
            </div>
          </nav>
        </div>
      </header>
  );
}
