import { useEffect, useState } from 'react';
import FutureRouteLink from '../common/FutureRouteLink.jsx';
import { getServiceVisualMeta } from '../../config/serviceImages.js';
import { DEFAULT_SERVICE_IMAGE } from '../../data/serviceImages.js';

function getPriceDisplay(service) {
  const { price, priceUnit, priceStatus, currency } = service;
  if (priceStatus === 'quote_only' || price === null || price === undefined) {
    return { text: 'Request a Quote', isQuoteOnly: true };
  }
  const symbol = currency === 'INR' ? '₹' : currency || '₹';
  const formatted = `${symbol}${Number(price).toLocaleString('en-IN')}${priceUnit ? ` ${priceUnit}` : ''}`;
  if (priceStatus === 'indicative') {
    return { text: formatted, isIndicative: true };
  }
  return { text: formatted, isConfirmed: true };
}

export default function ServiceCard({ service, onReadMore }) {
  const visual = getServiceVisualMeta(service);
  const [imgSrc, setImgSrc] = useState(visual.imageUrl);
  const priceDisplay = getPriceDisplay(service);
  const hasShortDesc = Boolean(service.shortDescription?.trim());

  useEffect(() => {
    setImgSrc(visual.imageUrl);
  }, [visual.imageUrl]);

  return (
    <article
      data-service-card
      className="group h-full flex flex-col rounded-2xl border border-[#F5F2F8]/18 bg-[#5A3798] text-[#F5F2F8] shadow-md transition-all duration-300 hover:shadow-xl hover:border-[#AE9ABB]/60 overflow-hidden"
    >
      {/* Service Image */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#513758] border-b border-[#F5F2F8]/12">
        <img
          src={imgSrc}
          alt={visual.imageAlt}
          width="800"
          height="450"
          loading="lazy"
          decoding="async"
          onError={() => {
            if (imgSrc !== DEFAULT_SERVICE_IMAGE) {
              setImgSrc(DEFAULT_SERVICE_IMAGE);
            }
          }}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <span className="absolute top-3 left-3 rounded-full border border-[#F5F2F8]/25 bg-[#513758]/90 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#F5F2F8]">
          {visual.badge}
        </span>
      </div>

      {/* Card Body */}
      <div className="p-6 flex flex-1 flex-col">
        <h3 className="font-serif text-2xl font-semibold text-[#F5F2F8] leading-snug mb-2">
          {service.name}
        </h3>

        <p className="text-sm text-[#F5F2F8]/88 leading-relaxed flex-1 mb-4 line-clamp-3">
          {hasShortDesc
            ? service.shortDescription
            : 'Temporary demo summary pending verified BIOVAULT service details.'}
        </p>

        {/* Price + Turnaround */}
        <div className="mb-5 space-y-1.5 border-t border-[#F5F2F8]/12 pt-3">
          <div className="flex items-baseline gap-2 flex-wrap">
            {priceDisplay.isQuoteOnly ? (
              <span className="text-xs font-semibold text-[#AE9ABB] italic">
                Request a Quote
              </span>
            ) : (
              <>
                <span className="text-sm font-bold text-[#F5F2F8]">{priceDisplay.text}</span>
                {priceDisplay.isIndicative && (
                  <span className="text-[11px] text-[#AE9ABB]">(Indicative)</span>
                )}
              </>
            )}
          </div>

          {service.turnaroundLabel && (
            <p className="text-xs text-[#F5F2F8]/75 flex items-center gap-1.5">
              <svg
                className="w-3.5 h-3.5 shrink-0 text-[#AE9ABB]"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6l4 2" />
              </svg>
              <span>{service.turnaroundLabel}</span>
            </p>
          )}
        </div>

        {/* Card Actions */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[#F5F2F8]/15">
          <button
            type="button"
            onClick={() => onReadMore(service)}
            aria-label={`Read more about ${service.name}`}
            className="inline-flex items-center justify-center rounded-full border border-[#F5F2F8]/40 px-4 py-2 text-xs font-semibold text-[#F5F2F8] transition hover:bg-[#F5F2F8]/15"
          >
            Read More
          </button>
          <FutureRouteLink
            routeKey="order"
            query={service?.slug ? { service: service.slug } : undefined}
            className="inline-flex items-center justify-center gap-1 rounded-full bg-[#768340] px-4 py-2 text-xs font-bold text-white transition hover:brightness-110"
          >
            <span>Order Now</span>
            <span aria-hidden="true">↗</span>
          </FutureRouteLink>
        </div>
      </div>
    </article>
  );
}
