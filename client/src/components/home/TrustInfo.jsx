import { siteConfig } from '../../siteConfig.js';

export default function TrustInfo() {
  return (
    <section
      id="trust"
      className="py-14 bg-[#060409] text-[#F5F2F8] border-t border-[#AE9ABB]/15"
      aria-labelledby="trust-title"
    >
      <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
        <div className="max-w-3xl rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/25 p-6 md:p-8">
          <p data-text-reveal className="text-xs font-bold uppercase tracking-[0.2em] text-[#AE9ABB] mb-2">
            Company Credentials
          </p>
          <h2 data-text-reveal id="trust-title" className="font-serif text-2xl md:text-3xl font-semibold text-[#F5F2F8] mb-3">
            Registered &amp; Accountable Operations
          </h2>
          <p data-text-reveal className="text-sm md:text-base text-[#F5F2F8]/85 leading-relaxed">
            {siteConfig.trust.msmeNotice}
          </p>
        </div>
      </div>
    </section>
  );
}
