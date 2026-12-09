import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { applyRouteSeo } from '../utils/seo.js';

export default function NotFound() {
  useEffect(() => {
    applyRouteSeo('/404');
  }, []);

  return (
    <main className="min-h-screen bg-[#060409] text-[#F5F2F8] flex items-center justify-center px-4 py-16">
      <section
        className="max-w-lg w-full rounded-2xl border border-[#AE9ABB]/25 bg-[#120B18] p-8 sm:p-10 text-center space-y-5 shadow-2xl"
        aria-labelledby="not-found-title"
      >
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#AE9ABB]">
          BIOVAULT · 404
        </p>
        <h1 id="not-found-title" className="font-serif text-3xl sm:text-4xl font-semibold text-[#F5F2F8]">
          Page Not Found
        </h1>
        <p className="text-sm text-[#AE9ABB] leading-relaxed">
          The requested page does not exist or may have moved.
        </p>
        <div className="pt-2">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-full bg-[#768340] px-6 py-2.5 text-sm font-bold text-[#060409] hover:brightness-110 transition no-underline"
          >
            Return to BIOVAULT Home
          </Link>
        </div>
      </section>
    </main>
  );
}
