import { Link } from 'react-router-dom';
import { EMAIL, siteConfig } from '../../siteConfig.js';
import FutureRouteLink from '../common/FutureRouteLink.jsx';

export default function Footer() {
  return (
    <footer
      id="contact"
      className="bg-[#5A3598] text-[#F5F2F8] py-12 pb-24 md:pb-14 border-t border-[#AE9ABB]/25"
    >
      <div className="w-[min(100%-2.5rem,1440px)] mx-auto grid grid-cols-1 md:grid-cols-4 gap-8">
        {/* Brand area */}
        <div>
          <picture>
            {siteConfig.brand.logoWebpSrc ? (
              <source srcSet={siteConfig.brand.logoWebpSrc} type="image/webp" />
            ) : null}
            <img
              src={siteConfig.brand.logoSrc}
              alt={siteConfig.brand.logoAlt}
              width="64"
              height="64"
              loading="lazy"
              decoding="async"
              className="rounded-full border border-[#AE9ABB]/50 mb-3"
            />
          </picture>
          <p className="font-serif text-xl font-semibold tracking-wide mb-2">
            {siteConfig.brand.name}
          </p>
          <p className="text-sm text-[#F5F2F8]/85 leading-relaxed">
            {siteConfig.brand.tagline}.
          </p>
          <p className="mt-3 text-xs text-[#F5F2F8]/75 leading-relaxed">
            {siteConfig.trust.msmeNotice}
          </p>
        </div>

        {/* Quick links */}
        <div>
          <h3 className="font-serif text-xl font-semibold mb-3">Quick Links</h3>
          <ul className="space-y-2 text-sm">
            <li><Link to="/" className="hover:underline">Home</Link></li>
            <li><FutureRouteLink routeKey="about" className="hover:underline">About</FutureRouteLink></li>
            <li><FutureRouteLink routeKey="services" className="hover:underline">Services</FutureRouteLink></li>
            <li><FutureRouteLink routeKey="gallery" className="hover:underline">Gallery</FutureRouteLink></li>
            <li><FutureRouteLink routeKey="contact" className="hover:underline">Contact</FutureRouteLink></li>
          </ul>
        </div>

        {/* Contact information */}
        <div>
          <h3 className="font-serif text-xl font-semibold mb-3">Contact</h3>
          <div className="space-y-2 text-sm text-[#F5F2F8]/90">
            <p>
              Email:{' '}
              <a href={`mailto:${EMAIL || 'biovault26@gmail.com'}`} className="underline break-all">
                {EMAIL || 'biovault26@gmail.com'}
              </a>
            </p>
            <p className="pt-1">
              <a
                href="https://www.google.com/maps/search/?api=1&query=K.+Narayanapura%2C+Kothanur%2C+Bengaluru%2C+Karnataka+560077"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open BIOVAULT business address in Google Maps: K. Narayanapura, Kothanur, Bengaluru, Karnataka – 560077, India."
                className="inline-flex items-start gap-2 hover:underline leading-relaxed"
              >
                <svg
                  className="w-4 h-4 flex-shrink-0 mt-1 text-[#AE9ABB]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span>K. Narayanapura, Kothanur, Bengaluru, Karnataka &ndash; 560077, India.</span>
              </a>
            </p>
          </div>
        </div>

        {/* Connect & Final CTA */}
        <div>
          <h3 className="font-serif text-xl font-semibold mb-3">Connect</h3>
          <div className="space-y-2 text-sm mb-4">
            <p>
              <a
                href="https://wa.me/919180251502"
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                Chat on WhatsApp
              </a>
            </p>
            <p>
              <a
                href={`mailto:${EMAIL || 'biovault26@gmail.com'}`}
                className="underline"
                onClick={() => {
                  window.location.href = `mailto:${EMAIL || 'biovault26@gmail.com'}`;
                }}
              >
                Connect via Email
              </a>
            </p>
          </div>
          <div className="flex items-center gap-3 mb-5">
            <a
              href="https://www.instagram.com/biovault_pvtltd?lqvp=eWFraWVkaHg4dzI4&utm_source=qr"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="BIOVAULT on Instagram"
              title="Instagram"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#AE9ABB]/45 bg-[#060409]/25 text-[#F5F2F8] hover:border-[#F5F2F8] hover:bg-[#F5F2F8]/15 transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
              </svg>
            </a>
            <a
              href="https://www.linkedin.com/in/biovault-pvtltd-808555453?utm_source=share_via&utm_content=profile&utm_medium=member_android"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="BIOVAULT on LinkedIn"
              title="LinkedIn"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#AE9ABB]/45 bg-[#060409]/25 text-[#F5F2F8] hover:border-[#F5F2F8] hover:bg-[#F5F2F8]/15 transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
              </svg>
            </a>
            <a
              href="https://wa.me/919180251502"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Chat with BIOVAULT on WhatsApp"
              title="WhatsApp"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#AE9ABB]/45 bg-[#060409]/25 text-[#F5F2F8] hover:border-[#F5F2F8] hover:bg-[#F5F2F8]/15 transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4.6 16.2A8.5 8.5 0 1 1 7.8 19.4L3.8 20.3Z"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  fill="currentColor"
                  d="M15.4 13.7c-.2-.1-1.3-.6-1.5-.7-.2-.1-.3-.1-.5.1-.1.2-.5.7-.7.8-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.5-1.4-1.8-.2-.2 0-.4.1-.5.1-.1.2-.3.4-.4.1-.1.2-.2.2-.4.1-.1 0-.3 0-.4-.1-.1-.5-1.2-.7-1.7-.2-.4-.4-.4-.5-.4h-.4c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 1.9 0 1.1.8 2.2.9 2.3.1.2 1.6 2.5 3.9 3.5.5.2 1 .4 1.3.5.5.2 1 .1 1.4.1.4-.1 1.3-.5 1.5-1.1.2-.5.2-1 .1-1.1-.1-.1-.2-.2-.5-.3Z"
                />
              </svg>
            </a>
            <a
              href={`mailto:${EMAIL || 'biovault26@gmail.com'}`}
              aria-label={`Email BIOVAULT at ${EMAIL || 'biovault26@gmail.com'}`}
              title={`Email (${EMAIL || 'biovault26@gmail.com'})`}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#AE9ABB]/45 bg-[#060409]/25 text-[#F5F2F8] hover:border-[#F5F2F8] hover:bg-[#F5F2F8]/15 transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3 7 9 6 9-6" />
              </svg>
            </a>
          </div>
          <FutureRouteLink
            routeKey="order"
            className="inline-flex items-center gap-2 rounded-full bg-[#768340] px-5 py-2.5 text-sm font-bold text-[#060409] transition hover:brightness-110"
          >
            <span>Order Now</span>
            <span aria-hidden="true">↗</span>
          </FutureRouteLink>
        </div>
      </div>

      <div className="w-[min(100%-2.5rem,1440px)] mx-auto mt-10 pt-6 border-t border-[#AE9ABB]/25 text-center">
        <p className="text-xs text-[#F5F2F8]/80">
          &copy; {new Date().getFullYear()} BIOVAULT. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
