import FutureRouteLink from '../common/FutureRouteLink.jsx';

export default function ServicesPreview() {
  return (
    <section
      id="services"
      className="services-preview py-16 md:py-20 bg-[#060409] text-[#F5F2F8]"
      aria-labelledby="services-title"
    >
      <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
        <p data-text-reveal className="text-xs font-bold uppercase tracking-[0.2em] text-[#AE9ABB] mb-3">
          Scientific Services
        </p>
        <h2
          data-text-reveal
          id="services-title"
          className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-4"
        >
          Explore Our Scientific Services.
        </h2>
        <p data-text-reveal className="mb-8 max-w-3xl text-base leading-relaxed text-[#F5F2F8]/80">
          BIOVAULT focuses on microbial identification, molecular analysis, microbial profiling and preservation services to support research and institutional workflows.
        </p>
        <div data-text-reveal className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
          <div className="p-6 rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20">
            <h3 className="font-serif text-2xl font-semibold text-[#F5F2F8] mb-2">
              Microbial Identification
            </h3>
            <p className="text-sm text-[#F5F2F8]/80 leading-relaxed">
              Structured characterisation and strain verification workflows.
            </p>
          </div>
          <div className="p-6 rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20">
            <h3 className="font-serif text-2xl font-semibold text-[#F5F2F8] mb-2">
              Molecular Analysis &amp; Profiling
            </h3>
            <p className="text-sm text-[#F5F2F8]/80 leading-relaxed">
              Dedicated microbial profiling and molecular support categories.
            </p>
          </div>
          <div className="p-6 rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20">
            <h3 className="font-serif text-2xl font-semibold text-[#F5F2F8] mb-2">
              Culture Preservation
            </h3>
            <p className="text-sm text-[#F5F2F8]/80 leading-relaxed">
              Protected culture banking designed for long-term viability.
            </p>
          </div>
        </div>
        <div data-text-reveal>
          <FutureRouteLink
            routeKey="services"
            className="inline-flex items-center gap-2 text-sm font-bold text-[#AE9ABB] underline underline-offset-4 hover:text-[#F5F2F8]"
          >
            <span>Explore All Services</span>
            <span aria-hidden="true">↗</span>
          </FutureRouteLink>
        </div>
      </div>
    </section>
  );
}
