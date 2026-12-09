import FutureRouteLink from '../common/FutureRouteLink.jsx';

export default function AboutPreview() {
  return (
    <section
      id="about"
      className="about-preview py-16 md:py-20 bg-[#AE9ABB] text-[#060409]"
      aria-labelledby="about-title"
    >
      <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
        <p data-text-reveal className="text-xs font-bold uppercase tracking-[0.2em] text-[#51375B] mb-3">
          About BIOVAULT
        </p>
        <h2
          data-text-reveal
          id="about-title"
          className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-4 max-w-3xl"
        >
          Science Begins with the Right Microbial Resources.
        </h2>
        <p data-text-reveal className="mb-6 max-w-3xl text-base leading-relaxed text-[#18101E]">
          BIOVAULT focuses on microbial sourcing, identification, authentication and preservation. We work with bacterial, fungal, yeast and other microbial resources to support reliable culture banking for research and industry.
        </p>
        <div data-text-reveal>
          <FutureRouteLink
            routeKey="about"
            className="inline-flex items-center gap-2 text-sm font-bold text-[#51375B] underline underline-offset-4 hover:text-[#060409]"
          >
            <span>Read More About Us</span>
            <span aria-hidden="true">↗</span>
          </FutureRouteLink>
        </div>
      </div>
    </section>
  );
}
