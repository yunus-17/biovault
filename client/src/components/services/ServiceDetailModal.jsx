import { useEffect, useRef, useState } from 'react';
import FutureRouteLink from '../common/FutureRouteLink.jsx';
import { getServiceVisualMeta } from '../../config/serviceImages.js';
import { DEFAULT_SERVICE_IMAGE } from '../../data/serviceImages.js';

function DetailSection({ title, content }) {
  if (!content?.trim()) return null;
  return (
    <div className="mb-5">
      <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-[#513758] mb-1.5">
        {title}
      </h3>
      <p className="text-sm text-[#24212B]/85 leading-relaxed">{content}</p>
    </div>
  );
}

function PriceBlock({ service }) {
  const { price, priceUnit, priceStatus, currency, turnaroundLabel, turnaroundIsEstimate } = service;
  const symbol = currency === 'INR' ? '₹' : currency || '₹';

  const priceDisplay = (() => {
    if (priceStatus === 'quote_only' || price === null || price === undefined) {
      return { label: 'Request a Quote', note: null };
    }
    const formatted = `${symbol}${Number(price).toLocaleString('en-IN')}${priceUnit ? ` ${priceUnit}` : ''}`;
    if (priceStatus === 'indicative') {
      return {
        label: formatted,
        note: 'Indicative pricing — subject to confirmation before ordering.',
      };
    }
    return { label: formatted, note: null };
  })();

  return (
    <div className="rounded-xl border border-[#513758]/15 bg-[#AE9ABB]/22 p-4 mb-5 flex flex-col gap-2">
      <div>
        <span className="text-[10px] uppercase tracking-[0.18em] font-bold text-[#513758] block mb-0.5">
          Pricing
        </span>
        <span className="text-lg font-bold text-[#24212B]">{priceDisplay.label}</span>
        {priceDisplay.note && (
          <p className="text-[11px] text-[#513758] font-medium mt-0.5">{priceDisplay.note}</p>
        )}
      </div>
      {turnaroundLabel && (
        <div>
          <span className="text-[10px] uppercase tracking-[0.18em] font-bold text-[#513758] block mb-0.5">
            Indicative Turnaround
          </span>
          <p className="text-sm text-[#24212B]/85">
            {turnaroundLabel}
            {turnaroundIsEstimate && (
              <span className="text-[11px] text-[#513758]/75 ml-1">(estimate, not guaranteed)</span>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

export default function ServiceDetailModal({ service, onClose }) {
  const dialogRef = useRef(null);
  const visual = getServiceVisualMeta(service);
  const [imgSrc, setImgSrc] = useState(visual.imageUrl);

  useEffect(() => {
    setImgSrc(visual.imageUrl);
  }, [visual.imageUrl]);

  useEffect(() => {
    if (!service) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    dialogRef.current?.focus();
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, service]);

  if (!service) return null;

  const hasShortDesc = Boolean(service.shortDescription?.trim());
  const hasFullDesc = Boolean(service.fullDescription?.trim());
  const isDemoCopy = service.descriptionStatus !== 'verified';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#F5F2F8] shadow-2xl border border-[#513758]/20 outline-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby="service-detail-title"
        tabIndex={-1}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-[#F5F2F8]/95 backdrop-blur-sm border-b border-[#513758]/15 px-6 pt-5 pb-4">
          <div>
            <span className="inline-block rounded-full bg-[#513758] text-[#F5F2F8] text-[10px] font-bold uppercase tracking-[0.14em] px-2.5 py-0.5 mb-2">
              {service.category}
            </span>
            <h2
              id="service-detail-title"
              className="font-serif text-2xl font-semibold text-[#24212B] leading-snug"
            >
              {service.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close service details"
            className="shrink-0 mt-1 rounded-full w-8 h-8 flex items-center justify-center border border-[#513758]/25 text-[#513758] hover:bg-[#513758]/10 transition text-lg leading-none"
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          {imgSrc && (
            <div className="mb-5 aspect-[16/9] w-full overflow-hidden rounded-xl border border-[#513758]/15 bg-[#513758]/10">
              <img
                src={imgSrc}
                alt={visual.imageAlt}
                width="800"
                height="450"
                decoding="async"
                onError={() => {
                  if (imgSrc !== DEFAULT_SERVICE_IMAGE) {
                    setImgSrc(DEFAULT_SERVICE_IMAGE);
                  }
                }}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          {isDemoCopy && (
            <p className="mb-4 rounded-lg border border-[#513758]/20 bg-[#AE9ABB]/25 px-3 py-2 text-[11px] font-medium text-[#513758]">
              Temporary demo content: detailed service copy below is a placeholder pending final
              verification by BIOVAULT.
            </p>
          )}

          <PriceBlock service={service} />

          {hasShortDesc && (
            <DetailSection title="Service Overview" content={service.shortDescription} />
          )}

          {hasFullDesc && (
            <DetailSection title="What the Service Involves" content={service.fullDescription} />
          )}

          <DetailSection title="Methodology" content={service.methodology} />
          <DetailSection title="Workflow" content={service.workflow} />
          <DetailSection title="Sample Requirements" content={service.sampleRequirements} />
          <DetailSection title="Deliverables" content={service.deliverables} />
        </div>

        {/* Footer actions */}
        <div className="sticky bottom-0 bg-[#F5F2F8]/95 backdrop-blur-sm border-t border-[#513758]/15 px-6 py-4 flex flex-wrap gap-3 justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#513758]/30 px-5 py-2 text-xs font-semibold text-[#513758] hover:bg-[#513758]/8 transition"
          >
            Close
          </button>
          <FutureRouteLink
            routeKey="order"
            query={service?.slug ? { service: service.slug } : undefined}
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#768340] px-5 py-2 text-xs font-bold text-white hover:brightness-110 transition no-underline"
          >
            <span>Order Now</span>
            <span aria-hidden="true">↗</span>
          </FutureRouteLink>
        </div>
      </div>
    </div>
  );
}
