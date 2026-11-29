import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import TechText from '../components/TechText.jsx';
import HomeHeader from '../components/home/HomeHeader.jsx';
import Footer from '../components/home/Footer.jsx';
import FutureRouteLink from '../components/common/FutureRouteLink.jsx';
import FounderCard from '../components/about/FounderCard.jsx';

gsap.registerPlugin(ScrollTrigger);

const whoWeArePillars = [
  'Sourcing',
  'Isolation',
  'Cultivation',
  'Identification & Authentication',
  'Characterization',
  'Preservation & Long-Term Storage',
];

const expertiseAreas = [
  {
    id: 'sourcing',
    title: 'Microbial Sourcing & Isolation',
    description:
      'Documented sampling and selective isolation workflows across bacterial, fungal, yeast, and environmental microbial sources.',
    icon: (
      <svg viewBox="0 0 32 32" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <circle cx="16" cy="16" r="11" />
        <circle cx="16" cy="16" r="4" stroke="#768340" />
        <path d="M16 2v4M16 26v4M2 16h4M26 16h4" />
      </svg>
    ),
  },
  {
    id: 'identification',
    title: 'Microbial Identification & Authentication',
    description:
      'Structured morphological and analytical verification to confirm strain identity and provenance prior to banking.',
    icon: (
      <svg viewBox="0 0 32 32" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <rect x="6" y="4" width="20" height="24" rx="3" />
        <circle cx="16" cy="13" r="4" stroke="#768340" />
        <path d="M10 22h12" />
      </svg>
    ),
  },
  {
    id: 'cultivation',
    title: 'Cultivation & Characterization',
    description:
      'Controlled growth profiling, colony morphology observation, and standardized media maintenance.',
    icon: (
      <svg viewBox="0 0 32 32" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <circle cx="16" cy="16" r="11" />
        <circle cx="12" cy="14" r="2.2" fill="#768340" stroke="none" />
        <circle cx="19" cy="13" r="1.6" fill="currentColor" stroke="none" />
        <circle cx="16" cy="20" r="2" fill="#768340" stroke="none" />
      </svg>
    ),
  },
  {
    id: 'preservation',
    title: 'Microbial Preservation',
    description:
      'Long-term culture storage protocols designed to protect viability, stability, and reproducibility.',
    icon: (
      <svg viewBox="0 0 32 32" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M11 5h10v4H11z" />
        <path d="M12 9h8v14a4 4 0 0 1-8 0V9z" />
        <path d="M12 18h8" stroke="#768340" />
      </svg>
    ),
  },
];

const futurePlans = [
  {
    title: 'Expanding the Microbial Repository',
    detail: 'Growing a broader, well-documented collection of bacterial, fungal, and yeast cultures.',
  },
  {
    title: 'Molecular Authentication',
    detail: 'Planned expansion of sequence-based verification workflows for strain confirmation.',
  },
  {
    title: 'Digital Strain Cataloguing',
    detail: 'Structured digital indexing to support transparent strain metadata and discovery.',
  },
  {
    title: 'Customized Culture Supply',
    detail: 'Tailored culture preparation pathways for academic and industrial research teams.',
  },
  {
    title: 'Research & Institutional Collaborations',
    detail: 'Building long-term partnerships with universities, laboratories, and biotech innovators.',
  },
  {
    title: 'Specialized Preservation Capabilities',
    detail: 'Advancing dedicated preservation methods for sensitive and high-value microbial strains.',
  },
];

const founders = [
  {
    key: 'ankitha',
    name: 'Ankitha M',
    designation: 'Co-Founder',
    initials: 'AM',
    imageSrc: '/brand/ankitha.JPG',
    staggerMs: 0,
    // Draft/sample biography — replace with verified founder bio
    draftBio:
      'Draft profile: Co-Founder guiding BIOVAULT’s scientific direction, microbial culture banking practices, and research quality standards.',
  },
  {
    key: 'janani',
    name: 'Janani',
    designation: 'Co-Founder',
    initials: 'J',
    imageSrc: '/brand/janani.JPG',
    staggerMs: 450,
    // Draft/sample biography — replace with verified founder bio
    draftBio:
      'Draft profile: Co-Founder leading BIOVAULT’s operational development, institutional outreach, and structured laboratory workflows.',
  },
];

export default function AboutPage() {
  const pageRef = useRef(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion || !pageRef.current) {
      return undefined;
    }

    const ctx = gsap.context(() => {
      gsap.from('[data-about-reveal]', {
        y: 20,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: pageRef.current,
          start: 'top 80%',
          once: true,
        },
      });
    }, pageRef);

    return () => ctx.revert();
  }, [prefersReducedMotion]);

  return (
    <div ref={pageRef} className="min-h-screen bg-[#060409] text-[#F5F2F8] overflow-x-clip">
      <HomeHeader />

      {/* SECTION 1: Animated About Hero */}
      <section
        className="relative bg-[#060409] text-[#F5F2F8] pt-12 pb-14 md:pt-16 md:pb-20 border-b border-[#AE9ABB]/15"
        aria-labelledby="about-hero-heading"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto text-center">
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#AE9ABB] mb-4">
            BIOVAULT / OUR STORY
          </p>
          <h1 id="about-hero-heading" className="sr-only">
            Know About Us
          </h1>
          <div
            className="w-full h-[210px] sm:h-[280px] md:h-[360px] lg:h-[420px] flex items-center justify-center"
            aria-hidden="true"
          >
            <TechText
              text="Know About Us"
              fontFamily='"Cormorant Garamond", Georgia, serif'
              fontWeight={600}
              fontSize={150}
              reveal="letter"
              dashLength={4}
              dashGap={2}
              specks={15}
              intro="none"
              introDuration={2}
              clickKick
              guides={false}
              color="#F5F2F8"
              accentColor="#768340"
              className="w-full h-full"
            />
          </div>
          <p className="max-w-2xl mx-auto text-sm md:text-base text-[#F5F2F8]/80 leading-relaxed mt-2">
            Inside BIOVAULT&rsquo;s commitment to microbial culture banking, authentication, and long-term preservation for scientific discovery.
          </p>
        </div>
      </section>

      {/* SECTION 2: Who We Are */}
      <section
        className="py-16 md:py-24 bg-[#AE9ABB] text-[#060409]"
        aria-labelledby="who-we-are-title"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7" data-about-reveal>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#51375B] mb-3">
              Who We Are
            </p>
            <h2
              id="who-we-are-title"
              className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-5"
            >
              A Focused Repository for Microbial Culture Banking &amp; Research Solutions.
            </h2>
            <p className="text-base leading-relaxed text-[#18101E] mb-6">
              BIOVAULT focuses on microbial culture banking, preservation, and research solutions. Working with bacterial, fungal, yeast, and other microbial resources, we support every stage of structured microbial stewardship:
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {whoWeArePillars.map((pillar) => (
                <li
                  key={pillar}
                  className="flex items-center gap-3 rounded-xl border border-[#51375B]/25 bg-[#F5F2F8]/35 px-4 py-3 text-sm font-semibold text-[#060409]"
                >
                  <span className="w-2 h-2 rounded-full bg-[#768340] flex-shrink-0" aria-hidden="true" />
                  <span>{pillar}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5" data-about-reveal>
            {/* TODO: replace with verified BIOVAULT laboratory photograph */}
            <div className="aspect-[4/3] rounded-2xl border border-dashed border-[#51375B]/45 bg-[#F5F2F8]/30 p-8 flex flex-col items-center justify-center text-center">
              <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#51375B] mb-2">
                Laboratory Imagery Placeholder
              </span>
              <p className="text-sm text-[#18101E]/85 max-w-xs">
                Verified BIOVAULT culture banking and laboratory photograph to be placed here once supplied.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: Our Expertise */}
      <section
        className="py-16 md:py-24 bg-[#060409] text-[#F5F2F8]"
        aria-labelledby="expertise-title"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
          <div className="max-w-3xl mb-10" data-about-reveal>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#AE9ABB] mb-3">
              Our Expertise
            </p>
            <h2
              id="expertise-title"
              className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-3"
            >
              Core Scientific Capability Areas
            </h2>
            <p className="text-sm md:text-base text-[#F5F2F8]/75 leading-relaxed">
              These capability areas describe BIOVAULT&rsquo;s broader scientific focus across culture handling and preservation; bookable service availability is detailed separately in our service catalogue.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {expertiseAreas.map(({ id, title, description, icon }) => (
              <article
                key={id}
                className="h-full flex flex-col rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20 p-6 shadow-lg transition duration-200 hover:-translate-y-1 hover:border-[#AE9ABB]/50"
              >
                <div className="w-12 h-12 rounded-xl border border-[#AE9ABB]/25 bg-[#060409]/60 flex items-center justify-center text-[#AE9ABB] mb-5">
                  {icon}
                </div>
                <h3 className="font-serif text-2xl font-semibold text-[#F5F2F8] mb-3">
                  {title}
                </h3>
                <p className="text-sm text-[#F5F2F8]/80 leading-relaxed mt-auto">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 4: Vision & Mission */}
      <section
        className="py-16 md:py-24 bg-[#AE9ABB] text-[#060409]"
        aria-labelledby="vision-mission-title"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#51375B] mb-3">
            Purpose &amp; Principles
          </p>
          <h2
            id="vision-mission-title"
            className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-10"
          >
            Vision &amp; Mission
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <article className="rounded-2xl border border-[#51375B]/30 bg-[#F5F2F8]/40 p-7 md:p-9">
              <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[#51375B] mb-3">
                Our Vision
              </span>
              <blockquote className="font-serif text-2xl md:text-3xl font-semibold leading-snug text-[#060409]">
                &ldquo;To establish a reliable and accessible microbial culture repository that supports scientific research, biotechnology innovation and industrial development.&rdquo;
              </blockquote>
            </article>

            <article className="rounded-2xl border border-[#51375B]/30 bg-[#51375B] text-[#F5F2F8] p-7 md:p-9">
              <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[#AE9ABB] mb-3">
                Our Mission
              </span>
              <blockquote className="font-serif text-2xl md:text-3xl font-semibold leading-snug text-[#F5F2F8]">
                &ldquo;To source, authenticate, preserve and supply diverse microbial cultures through standardized laboratory practices.&rdquo;
              </blockquote>
            </article>
          </div>
        </div>
      </section>

      {/* SECTION 5: Meet Our Co-Founders */}
      <section
        className="py-16 md:py-24 bg-[#060409] text-[#F5F2F8]"
        aria-labelledby="founders-title"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
          <div className="max-w-3xl mb-10">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#AE9ABB] mb-3">
              Leadership
            </p>
            <h2
              id="founders-title"
              className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-3"
            >
              Meet Our Co-Founders
            </h2>
            <p className="text-sm md:text-base text-[#F5F2F8]/75 leading-relaxed">
              The team establishing BIOVAULT&rsquo;s culture repository and scientific standards.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 max-w-4xl">
            {founders.map((founder) => (
              <FounderCard
                key={founder.key}
                founderKey={founder.key}
                name={founder.name}
                designation={founder.designation}
                draftBio={founder.draftBio}
                initials={founder.initials}
                imageSrc={founder.imageSrc}
                staggerMs={founder.staggerMs}
                prefersReducedMotion={prefersReducedMotion}
              />
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 6: Future Direction */}
      <section
        className="py-16 md:py-24 bg-[#AE9ABB] text-[#060409]"
        aria-labelledby="future-direction-title"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
          <div className="max-w-3xl mb-10">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#51375B] mb-3">
              Roadmap &amp; Growth
            </p>
            <h2
              id="future-direction-title"
              className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-3"
            >
              Future Direction
            </h2>
            <p className="text-base text-[#18101E] leading-relaxed">
              Planned development initiatives guiding BIOVAULT&rsquo;s next stages of scientific and repository growth:
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {futurePlans.map(({ title, detail }) => (
              <div
                key={title}
                className="rounded-2xl border border-[#51375B]/25 bg-[#F5F2F8]/35 p-6"
              >
                <span className="inline-block text-[11px] font-bold uppercase tracking-[0.16em] text-[#51375B] mb-2">
                  Planned Initiative
                </span>
                <h3 className="font-serif text-2xl font-semibold text-[#060409] mb-2">
                  {title}
                </h3>
                <p className="text-sm text-[#18101E]/85 leading-relaxed">{detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 7: Closing CTA */}
      <section
        className="py-16 md:py-20 bg-[#51375B] text-[#F5F2F8] border-t border-[#AE9ABB]/20"
        aria-labelledby="about-closing-cta"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#AE9ABB] mb-2">
              Continue Exploring
            </p>
            <h2
              id="about-closing-cta"
              className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-3"
            >
              Ready to Explore Our Services or Connect?
            </h2>
            <p className="text-sm md:text-base text-[#F5F2F8]/85 leading-relaxed">
              Review our scientific service categories or reach out to discuss microbial culture banking requirements.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <FutureRouteLink
              routeKey="services"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#768340] px-6 py-3 text-sm font-bold text-[#060409] transition hover:brightness-110"
            >
              <span>Explore Services</span>
              <span aria-hidden="true">↗</span>
            </FutureRouteLink>
            <FutureRouteLink
              routeKey="contact"
              className="inline-flex items-center justify-center rounded-full border border-[#AE9ABB]/50 px-6 py-3 text-sm font-semibold text-[#F5F2F8] transition hover:bg-[#F5F2F8]/10"
            >
              Contact BIOVAULT
            </FutureRouteLink>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
