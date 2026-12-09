import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Subtle above-the-fold typography entrance animation (400-700ms).
 * Cleans up transforms/opacity on completion and honors prefers-reduced-motion.
 */
export function animateHeroTextEntrance(container, selector = '[data-hero-text]') {
  if (!container || prefersReducedMotion()) return () => {};

  const targets = container.querySelectorAll(selector);
  if (!targets || targets.length === 0) return () => {};

  const ctx = gsap.context(() => {
    gsap.from(targets, {
      y: 14,
      opacity: 0,
      duration: 0.56,
      stagger: 0.085,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
    });
  }, container);

  return () => ctx.revert();
}

/**
 * Viewport-triggered subtle staggered text reveals inside each matching section.
 * Plays at most once per scroll entry and respects prefers-reduced-motion.
 */
export function animateSectionTextReveals(
  container,
  { sectionSelector = 'section', itemSelector = '[data-text-reveal]', start = 'top 86%' } = {},
) {
  if (!container || prefersReducedMotion()) return () => {};

  const sections = container.querySelectorAll(sectionSelector);
  if (!sections || sections.length === 0) return () => {};

  const ctx = gsap.context(() => {
    sections.forEach((section) => {
      const items = section.querySelectorAll(itemSelector);
      if (!items || items.length === 0) return;

      gsap.from(items, {
        y: 14,
        opacity: 0,
        duration: 0.52,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: section,
          start,
          once: true,
        },
      });
    });
  }, container);

  return () => ctx.revert();
}

/**
 * Subtle viewport-batched card entrance without scale or large offset distortion.
 * Uses IntersectionObserver so filtering/resizing reveals cards automatically when
 * they move into view, and tracks revealed cards so animations never replay on scroll/typing.
 */
export function animateGridCardReveals(
  container,
  cardSelector = '[data-service-card]',
  { threshold = 0.05, rootMargin = '40px 0px', duration = 0.48, stagger = 0.055 } = {},
) {
  if (!container || prefersReducedMotion()) return () => {};

  const cards = Array.from(container.querySelectorAll(cardSelector));
  if (cards.length === 0) return () => {};

  // Fallback for environments without IntersectionObserver
  if (typeof IntersectionObserver === 'undefined') {
    cards.forEach((card) => {
      card.dataset.bvRevealed = '1';
    });
    return () => {};
  }

  const unrevealed = cards.filter((card) => card.dataset.bvRevealed !== '1');
  if (unrevealed.length === 0) return () => {};

  const ctx = gsap.context(() => {
    gsap.set(unrevealed, { opacity: 0, y: 12 });
  }, container);

  const observer = new IntersectionObserver(
    (entries) => {
      const entering = [];
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const target = entry.target;
        observer.unobserve(target);
        if (target.dataset.bvRevealed !== '1') {
          entering.push(target);
        }
      }
      if (entering.length === 0) return;

      ctx.add(() => {
        gsap.to(entering, {
          opacity: 1,
          y: 0,
          duration,
          stagger,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          onComplete() {
            entering.forEach((el) => {
              el.dataset.bvRevealed = '1';
            });
          },
        });
      });
    },
    { threshold, rootMargin },
  );

  unrevealed.forEach((card) => observer.observe(card));

  return () => {
    observer.disconnect();
    ctx.revert();
  };
}
