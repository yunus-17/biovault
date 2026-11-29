import { Link } from 'react-router-dom';
import { EMAIL, PHONE, siteConfig } from '../../siteConfig.js';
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
          <img
            src={siteConfig.brand.logoSrc}
            alt={siteConfig.brand.logoAlt}
            width="64"
            height="64"
            className="rounded-full border border-[#AE9ABB]/50 mb-3"
          />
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
            <p>
              WhatsApp:{' '}
              <a
                href="https://wa.me/919180251502"
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                {PHONE || '+91 91802 51502'}
              </a>
            </p>
          </div>
        </div>

        {/* Connect & Final CTA */}
        <div>
          <h3 className="font-serif text-xl font-semibold mb-3">Connect</h3>
          <div className="space-y-2 text-sm mb-5">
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
