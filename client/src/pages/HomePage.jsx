import { useEffect } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import HeroSection from '../components/home/HeroSection.jsx';
import HomeHeader from '../components/home/HomeHeader.jsx';
import AboutPreview from '../components/home/AboutPreview.jsx';
import ServicesPreview from '../components/home/ServicesPreview.jsx';
import GalleryPreview from '../components/home/GalleryPreview.jsx';
import TrustInfo from '../components/home/TrustInfo.jsx';
import FinalCTA from '../components/home/FinalCTA.jsx';
import Footer from '../components/home/Footer.jsx';

gsap.registerPlugin(ScrollTrigger);

export default function HomePage() {
  useEffect(() => {
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    if (reducedMotion) {
      return undefined;
    }

    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.4,
    });

    lenis.on('scroll', ScrollTrigger.update);

    const onTick = (time) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);

    const onAnchorClick = (event) => {
      const anchor = event.target.closest('a[href^="#"]');
      if (!anchor) return;
      const hash = anchor.getAttribute('href');
      if (!hash || hash === '#') return;
      const target = document.querySelector(hash);
      if (!target) return;

      event.preventDefault();
      lenis.scrollTo(target, {
        offset: hash === '#hero' ? -120 : -82,
        duration: 1.1,
      });
    };

    document.addEventListener('click', onAnchorClick);

    const ctx = gsap.context(() => {
      const sections = document.querySelectorAll(
        '.home-page > section:not(#hero)',
      );
      sections.forEach((section) => {
        gsap.from(section, {
          y: 22,
          opacity: 0,
          duration: 0.7,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: section,
            start: 'top 86%',
            once: true,
          },
        });
      });
    });

    return () => {
      ctx.revert();
      document.removeEventListener('click', onAnchorClick);
      gsap.ticker.remove(onTick);
      lenis.destroy();
    };
  }, []);

  return (
    <div className="home-page">
      <HomeHeader />
      <HeroSection />
      <AboutPreview />
      <ServicesPreview />
      <GalleryPreview />
      <TrustInfo />
      <FinalCTA />
      <Footer />
    </div>
  );
}
