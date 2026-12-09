import FutureRouteLink from '../common/FutureRouteLink.jsx';

export default function FinalCTA() {
  return (
    <section
      className="py-16 md:py-20 bg-[#51375B] text-[#F5F2F8] border-t border-[#AE9ABB]/20"
      aria-labelledby="final-cta-title"
    >
      <div className="w-[min(100%-2.5rem,1440px)] mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div className="max-w-2xl">
          <p data-text-reveal className="text-xs font-bold uppercase tracking-[0.2em] text-[#AE9ABB] mb-2">
            Partner With BIOVAULT
          </p>
          <h2
            data-text-reveal
            id="final-cta-title"
            className="font-serif text-3xl md:text-5xl font-semibold leading-tight text-[#F5F2F8] mb-3"
          >
            Let&rsquo;s Build Something for Science.
          </h2>
          <p data-text-reveal className="text-sm md:text-base text-[#F5F2F8]/85 leading-relaxed">
            Connect with BIOVAULT for microbial culture banking, preservation, and research support.
          </p>
        </div>
        <div data-text-reveal className="flex-shrink-0">
          <FutureRouteLink
            routeKey="order"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#768340] px-7 py-3.5 text-sm font-bold text-[#060409] transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#AE9ABB]"
          >
            <span>Order Now</span>
            <span aria-hidden="true">↗</span>
          </FutureRouteLink>
        </div>
      </div>
    </section>
  );
}
