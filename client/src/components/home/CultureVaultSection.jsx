import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const workflowStages = [
  {
    number: '01',
    id: 'source',
    heading: 'Source',
    subtitle: 'Every culture has a beginning.',
    explanation:
      'Microbial isolation begins with documented sampling, habitat provenance, and sterile handling—protecting biological integrity from the point of origin.',
    accentDot: 'moss',
    visualLabel: 'Illustrative schematic · Lab isolation photo pending',
    renderVisual: () => (
      <svg
        viewBox="0 0 240 130"
        className="culture-vault__svg"
        aria-hidden="true"
      >
        <circle
          cx="120"
          cy="65"
          r="46"
          fill="none"
          stroke="#51375B"
          strokeWidth="1.2"
          strokeDasharray="3 4"
        />
        <circle
          cx="120"
          cy="65"
          r="28"
          fill="none"
          stroke="#060409"
          strokeWidth="1.1"
        />
        <line
          x1="56"
          y1="65"
          x2="184"
          y2="65"
          stroke="#51375B"
          strokeWidth="0.9"
          opacity="0.55"
        />
        <line
          x1="120"
          y1="12"
          x2="120"
          y2="118"
          stroke="#51375B"
          strokeWidth="0.9"
          opacity="0.55"
        />
        <circle cx="120" cy="65" r="7" fill="#768340" />
        <circle cx="137" cy="51" r="3.5" fill="#51375B" />
        <circle cx="104" cy="79" r="3" fill="#060409" opacity="0.65" />
      </svg>
    ),
  },
  {
    number: '02',
    id: 'authenticate',
    heading: 'Authenticate',
    subtitle: 'Know what you preserve.',
    explanation:
      'Careful morphological examination, purity verification, and identification workflows help confirm strain identity before resources enter long-term banking.',
    accentDot: 'violet',
    visualLabel: 'Illustrative schematic · Microscopy photo pending',
    renderVisual: () => (
      <svg
        viewBox="0 0 240 130"
        className="culture-vault__svg"
        aria-hidden="true"
      >
        <rect
          x="48"
          y="20"
          width="144"
          height="90"
          rx="10"
          fill="none"
          stroke="#51375B"
          strokeWidth="1.1"
        />
        <circle
          cx="100"
          cy="65"
          r="26"
          fill="none"
          stroke="#060409"
          strokeWidth="1.2"
        />
        <circle
          cx="100"
          cy="65"
          r="14"
          fill="none"
          stroke="#768340"
          strokeWidth="1.5"
        />
        <line
          x1="142"
          y1="44"
          x2="174"
          y2="44"
          stroke="#060409"
          strokeWidth="1.3"
        />
        <line
          x1="142"
          y1="58"
          x2="168"
          y2="58"
          stroke="#51375B"
          strokeWidth="1.1"
        />
        <line
          x1="142"
          y1="72"
          x2="176"
          y2="72"
          stroke="#51375B"
          strokeWidth="1.1"
        />
        <line
          x1="142"
          y1="86"
          x2="162"
          y2="86"
          stroke="#768340"
          strokeWidth="1.4"
        />
      </svg>
    ),
  },
  {
    number: '03',
    id: 'preserve',
    heading: 'Preserve',
    subtitle: 'Preserving life for tomorrow.',
    explanation:
      'Structured cryopreservation and glycerol stocking protect strain viability, stability, and reproducibility for ongoing research and institutional use.',
    accentDot: 'magenta',
    visualLabel: 'Illustrative schematic · Preservation photo pending',
    renderVisual: () => (
      <svg
        viewBox="0 0 240 130"
        className="culture-vault__svg"
        aria-hidden="true"
      >
        <rect
          x="96"
          y="16"
          width="48"
          height="14"
          rx="3"
          fill="#51375B"
        />
        <path
          d="M99 30 H141 V94 C141 107 131 116 120 116 C109 116 99 107 99 94 Z"
          fill="none"
          stroke="#060409"
          strokeWidth="1.3"
        />
        <path
          d="M101 76 H139 V93 C139 104 130 113 120 113 C110 113 101 104 101 93 Z"
          fill="#768340"
          opacity="0.72"
        />
        <rect
          x="105"
          y="44"
          width="30"
          height="22"
          rx="2"
          fill="#F5F2F8"
          fillOpacity="0.55"
          stroke="#51375B"
          strokeWidth="0.9"
        />
        <line
          x1="110"
          y1="52"
          x2="130"
          y2="52"
          stroke="#060409"
          strokeWidth="1.1"
        />
        <line
          x1="110"
          y1="59"
          x2="124"
          y2="59"
          stroke="#51375B"
          strokeWidth="1"
        />
      </svg>
    ),
  },
];

export default function CultureVaultSection() {
  const sectionRef = useRef(null);

  useEffect(() => {
    const sectionElement = sectionRef.current;
    if (!sectionElement) {
      return undefined;
    }

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    if (reducedMotion) {
      return undefined;
    }

    const context = gsap.context(() => {
      const headerItems = sectionElement.querySelectorAll('[data-vault-reveal]');
      const cards = sectionElement.querySelectorAll('[data-vault-card]');

      gsap.from(headerItems, {
        y: 18,
        opacity: 0,
        duration: 0.6,
        stagger: 0.08,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: sectionElement,
          start: 'top 80%',
          once: true,
        },
      });

      gsap.from(cards, {
        y: 24,
        opacity: 0,
        duration: 0.65,
        stagger: 0.12,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: sectionElement.querySelector('.culture-vault__grid'),
          start: 'top 82%',
          once: true,
        },
      });
    }, sectionElement);

    return () => context.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      id="culture-vault"
      className="culture-vault"
      aria-labelledby="culture-vault-title"
    >
      <div className="culture-vault__container">
        <div className="culture-vault__header">
          <div className="culture-vault__heading-group">
            <p className="culture-vault__eyebrow" data-vault-reveal>
              Inside the Culture Vault
            </p>
            <h2 id="culture-vault-title" data-vault-reveal>
              Scientific Stewardship, <span>Step by Step</span>
            </h2>
          </div>
          <p className="culture-vault__intro" data-vault-reveal>
            An overview of BIOVAULT&rsquo;s core culture banking discipline—from
            initial sourcing to authentication and long-term preservation.
            Individual bookable services are detailed separately in the service
            catalogue.
          </p>
        </div>

        <div className="culture-vault__grid">
          {workflowStages.map(
            ({
              number,
              id,
              heading,
              subtitle,
              explanation,
              accentDot,
              visualLabel,
              renderVisual,
            }) => (
              <article
                key={id}
                className="culture-vault__card"
                data-vault-card
              >
                <div className="culture-vault__card-top">
                  <span className="culture-vault__stage-index">
                    {number} · {heading}
                  </span>
                  <span
                    className={`culture-vault__dot culture-vault__dot--${accentDot}`}
                    aria-hidden="true"
                  />
                </div>

                <div className="culture-vault__visual">
                  {renderVisual()}
                  <span className="culture-vault__visual-caption">
                    {visualLabel}
                  </span>
                </div>

                <div className="culture-vault__card-body">
                  <h3>{heading}</h3>
                  <p className="culture-vault__subtitle">{subtitle}</p>
                  <p className="culture-vault__explanation">{explanation}</p>
                </div>
              </article>
            ),
          )}
        </div>
      </div>
    </section>
  );
}
