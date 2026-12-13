import { useEffect } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import HeroSection from '../components/home/HeroSection.jsx';
import HomeHeader from '../components/home/HomeHeader.jsx';
import MsmeTicker from '../components/home/MsmeTicker.jsx';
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
      lerp: 0.1,
      smoothWheel: true,
      wheelMultiplier: 1,
      syncTouch: false,
      anchors: false,
    });

    lenis.on('scroll', ScrollTrigger.update);

    const onTick = (time) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);

    let active = true;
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
        duration: 0.85,
      });
    };

    document.addEventListener('click', onAnchorClick);

    const ctx = gsap.context(() => {
      const sections = document.querySelectorAll(
        '.home-page > section:not(#hero)',
      );
      sections.forEach((section) => {
        const items = section.querySelectorAll('[data-text-reveal]');
        const target = items.length > 0 ? items : section;
        gsap.from(target, {
          y: 14,
          opacity: 0,
          duration: 0.54,
          stagger: items.length > 0 ? 0.08 : 0,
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

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready
        .then(() => {
          if (active) ScrollTrigger.refresh();
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      ctx.revert();
      document.removeEventListener('click', onAnchorClick);
      lenis.off('scroll', ScrollTrigger.update);
      gsap.ticker.remove(onTick);
      gsap.ticker.lagSmoothing(500, 33);
      lenis.destroy();
    };
  }, []);

  return (
    <div className="home-page">
      <HomeHeader />
      <MsmeTicker />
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
