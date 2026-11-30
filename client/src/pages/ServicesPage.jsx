import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gsap } from 'gsap';
import HomeHeader from '../components/home/HomeHeader.jsx';
import Footer from '../components/home/Footer.jsx';
import StrokeText from '../components/animations/StrokeText.jsx';
import TextLoop from '../components/animations/TextLoop.jsx';
import ServiceCard from '../components/services/ServiceCard.jsx';
import ServiceDetailModal from '../components/services/ServiceDetailModal.jsx';
import GlareHover from '../components/common/GlareHover.jsx';
import { fetchServices } from '../services/servicesApi.js';

const SERVICE_CATEGORIES = [
  'All',
  'Microbial Identification Services',
  'Molecular & Genetic Analysis',
  'Microbial Characterization & Profiling',
  'Culture Media & Laboratory Supplies',
  'Culture Preservation Services',
];

const SHORT_TAB_LABELS = {
  'All': 'All Services',
  'Microbial Identification Services': 'Microbial Identification',
  'Molecular & Genetic Analysis': 'Molecular & Genetic',
  'Microbial Characterization & Profiling': 'Characterization & Profiling',
  'Culture Media & Laboratory Supplies': 'Media & Supplies',
  'Culture Preservation Services': 'Culture Preservation',
};

export default function ServicesPage() {
  const gridRef = useRef(null);
  const tabRefs = useRef([]);
  const heroRef = useRef(null);

  const [services, setServices] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [selectedService, setSelectedService] = useState(null);

  const loadServices = useCallback(async (signal) => {
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await fetchServices({ signal });
      setServices(Array.isArray(data?.services) ? data.services : []);
    } catch (error) {
      if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') return;
      const serverMsg = error?.response?.data?.error?.message;
      setErrorMessage(
        serverMsg ||
          'Unable to load services. Please ensure the BIOVAULT backend and MongoDB are connected.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadServices(controller.signal);
    return () => controller.abort();
  }, [loadServices]);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || !heroRef.current) return undefined;
    const ctx = gsap.context(() => {
      gsap.from('[data-hero-animate]', {
        y: 20,
        opacity: 0,
        duration: 0.6,
        stagger: 0.1,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    }, heroRef);
    return () => ctx.revert();
  }, []);

  const filteredServices = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return services.filter((service) => {
      const matchesCategory =
        selectedCategory === 'All' || service.category === selectedCategory;
      const matchesSearch =
        !term ||
        service.name.toLowerCase().includes(term) ||
        (service.shortDescription || '').toLowerCase().includes(term);
      return matchesCategory && matchesSearch;
    });
  }, [searchQuery, selectedCategory, services]);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || loading || !gridRef.current || filteredServices.length === 0) {
      return undefined;
    }
    const ctx = gsap.context(() => {
      gsap.from('[data-service-card]', {
        y: 16,
        opacity: 0,
        duration: 0.38,
        stagger: 0.045,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
    }, gridRef);
    return () => ctx.revert();
  }, [filteredServices, loading, selectedCategory]);

  const handleTabKeyDown = (event, index) => {
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % SERVICE_CATEGORIES.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + SERVICE_CATEGORIES.length) % SERVICE_CATEGORIES.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = SERVICE_CATEGORIES.length - 1;
    if (nextIndex !== null) {
      event.preventDefault();
      setSelectedCategory(SERVICE_CATEGORIES[nextIndex]);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="min-h-screen bg-[#AE9ABB] text-[#24212B] overflow-x-clip">
      <HomeHeader />

      {/* ── Introductory Section (StrokeText) ───────────────────────────────── */}
      <section
        ref={heroRef}
        className="relative bg-[#AE9ABB] pt-28 pb-12 sm:pt-32 sm:pb-16 md:pt-40 md:pb-20"
        aria-labelledby="services-hero-title"
      >
        <div className="w-[min(100%-2rem,1240px)] sm:w-[min(100%-2.5rem,1240px)] mx-auto text-center">
          <p
            data-hero-animate
            className="text-xs font-bold uppercase tracking-[0.26em] text-[#513758] mb-3 sm:mb-4"
          >
            BIOVAULT / Scientific Catalogue
          </p>

          <div data-hero-animate className="mb-4 sm:mb-6">
            <StrokeText
              id="services-hero-title"
              text="Services We Provide"
              strokeColor="#513758"
              fillColor="#201827"
              strokeWidth={1.4}
              drawDuration={1.6}
              fillDelay={0.2}
              stagger={0.05}
              ease="power2.out"
              trigger="mount"
              fillMode="wipe"
              wipeFrom="left"
              fontSize={88}
              fontWeight={700}
              letterSpacing={-2}
              hoverRedraw
              shadow={false}
              fontFamily="Cormorant Garamond"
            />
          </div>

          <p
            data-hero-animate
            className="max-w-2xl mx-auto text-sm sm:text-base md:text-lg text-[#24212B]/90 leading-relaxed font-medium"
          >
            Explore BIOVAULT&rsquo;s microbial identification, molecular analysis,
            characterization and preservation services. Discover reliable laboratory
            solutions designed to support research and scientific progress.
          </p>
        </div>
      </section>

      {/* ── Wavy TextLoop Band ──────────────────────────────────────────────── */}
      <TextLoop
        shape="wave"
        text="IDENTIFY • ANALYSE • CHARACTERIZE • PRESERVE • ADVANCE RESEARCH"
      />

      {/* ── Service Categories & Catalogue ──────────────────────────────────── */}
      <section className="py-12 sm:py-14 md:py-20 bg-[#AE9ABB]" aria-label="Service catalogue">
        <div className="w-[min(100%-2rem,1240px)] sm:w-[min(100%-2.5rem,1240px)] mx-auto">
          {/* Category Selection */}
          <div className="mb-7 sm:mb-8">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#513758] mb-3">
              Browse by Category
            </p>
            <div
              role="tablist"
              aria-label="Service categories"
              className="flex flex-wrap gap-2 sm:gap-2.5"
            >
              {SERVICE_CATEGORIES.map((category, index) => {
                const isSelected = selectedCategory === category;
                return (
                  <button
                    key={category}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    role="tab"
                    type="button"
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setSelectedCategory(category)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                    className={`min-h-[40px] rounded-full px-3.5 sm:px-4 py-2 text-xs font-bold tracking-wide transition-all duration-200 ${
                      isSelected
                        ? 'bg-[#513758] text-[#F5F2F8] shadow-md ring-2 ring-[#768340]/60'
                        : 'border border-[#513758]/30 bg-[#F5F2F8]/70 text-[#24212B] hover:bg-[#F5F2F8] hover:border-[#513758]/60'
                    }`}
                  >
                    {SHORT_TAB_LABELS[category] || category}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search + Count */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
            <div className="w-full md:max-w-sm">
              <label htmlFor="service-search" className="sr-only">
                Search services
              </label>
              <div className="relative">
                <svg
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#513758]/70"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.35-4.35" />
                </svg>
                <input
                  id="service-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter services by name..."
                  className="w-full rounded-xl border border-[#513758]/25 bg-[#F5F2F8]/85 pl-10 pr-4 py-2.5 text-sm text-[#24212B] placeholder:text-[#24212B]/50 focus:border-[#513758] focus:outline-none focus:ring-2 focus:ring-[#513758]/20"
                />
              </div>
            </div>

            {!loading && !errorMessage && (
              <p className="text-sm text-[#24212B]/85 font-medium">
                Showing <strong className="text-[#513758]">{filteredServices.length}</strong>{' '}
                {filteredServices.length === 1 ? 'service' : 'services'}
                {selectedCategory !== 'All' ? ` in ${selectedCategory}` : ''}
              </p>
            )}
          </div>

          {/* Loading */}
          {loading && (
            <div
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
              aria-busy="true"
            >
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="h-80 rounded-2xl border border-[#513758]/20 bg-[#5A3798]/30 animate-pulse"
                />
              ))}
            </div>
          )}

          {/* Error */}
          {!loading && errorMessage && (
            <div
              role="alert"
              className="rounded-2xl border border-[#EF5373]/40 bg-[#513758] p-10 text-center text-[#F5F2F8] max-w-2xl mx-auto my-8 shadow-lg"
            >
              <h2 className="font-serif text-2xl font-semibold mb-2">
                Service Catalogue Unavailable
              </h2>
              <p className="text-sm text-[#F5F2F8]/85 mb-6 leading-relaxed max-w-md mx-auto">
                {errorMessage}
              </p>
              <button
                type="button"
                onClick={() => loadServices()}
                className="rounded-full bg-[#768340] px-6 py-2.5 text-sm font-bold text-white transition hover:brightness-110"
              >
                Retry Connection
              </button>
            </div>
          )}

          {/* Empty */}
          {!loading && !errorMessage && filteredServices.length === 0 && (
            <div className="rounded-2xl border border-[#513758]/20 bg-[#F5F2F8]/80 p-12 text-center max-w-xl mx-auto my-8">
              <h2 className="font-serif text-2xl font-semibold text-[#24212B] mb-2">
                No Matching Services
              </h2>
              <p className="text-sm text-[#24212B]/75 mb-6">
                No services matched your current category or search filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setSearchQuery('');
                }}
                className="rounded-full bg-[#513758] px-5 py-2 text-xs font-semibold text-[#F5F2F8] hover:brightness-110"
              >
                Reset Filters
              </button>
            </div>
          )}

          {/* Service Grid */}
          {!loading && !errorMessage && filteredServices.length > 0 && (
            <div
              ref={gridRef}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {filteredServices.map((service) => (
                <GlareHover
                  key={service._id || service.slug}
                  duration={600}
                  className="h-full rounded-2xl transition-transform duration-300 hover:-translate-y-1"
                >
                  <ServiceCard
                    service={service}
                    onReadMore={setSelectedService}
                  />
                </GlareHover>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Pricing & Demo Content Notice ───────────────────────────────────── */}
      <section className="bg-[#513758] border-t border-[#F5F2F8]/15 py-10 text-[#F5F2F8]">
        <div className="w-[min(100%-2.5rem,1240px)] mx-auto text-center">
          <p className="text-xs text-[#F5F2F8]/85 max-w-3xl mx-auto leading-relaxed">
            <strong className="font-semibold text-[#AE9ABB]">Catalogue Notice:</strong>{' '}
            Confirmed prices are shown where verified; indicative prices are subject to
            confirmation and turnaround times are estimates rather than guarantees. Service
            overviews marked as temporary demo content are placeholders pending final client
            approval.
          </p>
        </div>
      </section>

      <ServiceDetailModal
        service={selectedService}
        onClose={() => setSelectedService(null)}
      />

      <Footer />
    </div>
  );
}
