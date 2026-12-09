import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { animateHeroTextEntrance } from '../../utils/motionReveals.js';
import SceneFallback from '../animations/SceneFallback.jsx';

const MicroscopicScene = lazy(() => import('../animations/MicroscopicScene.jsx'));

const storytellingChapters = [
  {
    id: 'optics',
    code: '01 / Identification',
    title: 'Through the objective',
    detail: 'Optical verification and documented strain provenance.',
  },
  {
    id: 'characterise',
    code: '02 / Characterisation',
    title: 'Culture plate morphology',
    detail: 'Observing colony traits and growth behaviour.',
  },
  {
    id: 'preserve',
    code: '03 / Preservation',
    title: 'Cryo & glycerol banking',
    detail: 'Protecting viable microbial resources for long-term use.',
  },
  {
    id: 'research',
    code: '04 / Research Support',
    title: 'Enabling scientific discovery',
    detail: 'Reliable microbial resources for institutions and labs.',
  },
];

function readMediaQuery(query) {
  return typeof window !== 'undefined' && window.matchMedia(query).matches;
}

export default function HeroSection() {
  const heroRef = useRef(null);
  const [isMobile, setIsMobile] = useState(() => readMediaQuery('(max-width: 760px)'));
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    readMediaQuery('(prefers-reduced-motion: reduce)')
  );

  useEffect(() => {
    const mobileQuery = window.matchMedia('(max-width: 760px)');
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMobile = (e) => setIsMobile(e.matches);
    const updateMotion = (e) => setPrefersReducedMotion(e.matches);
    mobileQuery.addEventListener('change', updateMobile);
    motionQuery.addEventListener('change', updateMotion);
    return () => {
      mobileQuery.removeEventListener('change', updateMobile);
      motionQuery.removeEventListener('change', updateMotion);
    };
  }, []);

  useEffect(() => {
    return animateHeroTextEntrance(heroRef.current, '[data-hero-text]');
  }, []);

  return (
    <section ref={heroRef} id="hero" className="home-hero" aria-labelledby="hero-title">
      <div className="home-hero__scene" aria-hidden="true">
        <div className="home-hero__scene-base" />
        <div className="home-hero__media-slot" data-media-placeholder="pre-rendered-microscopy" />
        <Suspense fallback={<SceneFallback />}>
          <MicroscopicScene heroRef={heroRef} isMobile={isMobile} prefersReducedMotion={prefersReducedMotion} />
        </Suspense>
        <div className="home-hero__lab-light" data-lab-light />
        <div className="home-hero__scene-shade" />
      </div>

      <div className="home-hero__content-wrap">
        <div className="home-hero__main">
          <div className="home-hero__content">
            <p className="home-hero__brand" data-hero-text>BIOVAULT</p>
            <h1 id="hero-title" data-hero-text>
              <span>Preserving</span>
              <span className="home-hero__title-highlight">Microbial Life.</span>
              <span>Advancing Scientific</span>
              <span className="home-hero__title-finale">Discovery.</span>
            </h1>
            <p className="home-hero__description" data-hero-text>
              Your partner in microbial identification, culture preservation and research solutions—working with bacterial, fungal, yeast and other microbial resources.
            </p>
            <div className="home-hero__actions" data-hero-text>
              <a className="hero-button hero-button--primary" href="#services">
                Explore Our Services <span aria-hidden="true">↗</span>
              </a>
              <a className="hero-button hero-button--secondary" href="#about">
                About BIOVAULT
              </a>
            </div>
          </div>

          <aside className="home-hero__stage-panel" aria-label="Illustrative optical journey status">
            <div className="home-hero__stage-header">
              <span className="home-hero__stage-dot" aria-hidden="true" />
              <span>Optical Vault · Interactive Preview</span>
            </div>
            <p className="home-hero__stage-note">
              Illustrative 3D optical glass and vessel study. Pre-rendered microscopy footage slot pending client media.
            </p>
          </aside>
        </div>

        <div className="home-hero__bottom-rail">
          <div className="home-hero__scroll-note" aria-hidden="true">
            <span />
            <p>
              {prefersReducedMotion
                ? 'Static optical preview (reduced motion)'
                : isMobile
                ? 'Interactive optical stage'
                : 'Scroll to enter the culture vault'}
            </p>
          </div>
          <div className={`home-hero__chapter-rail${isMobile || prefersReducedMotion ? ' is-hidden' : ''}`} aria-hidden="true">
            <span className="home-hero__chapter-kicker">Visual journey · 01—04</span>
            <div className="home-hero__chapter-stack">
              {storytellingChapters.map(({ id, code, title, detail }) => (
                <div key={id} data-scene-chapter={id}>
                  <p className="home-hero__chapter-title">{code} · {title}</p>
                  <p className="home-hero__chapter-detail">{detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
