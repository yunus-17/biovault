import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * Full-Colour PixelImage Reveal Component (adapted from MagicUI PixelImage).
 *
 * IMPORTANT COLOUR RULE:
 * - Strictly preserves the original full-colour image at all times.
 * - Never applies grayscale, desaturation, or black-and-white filters.
 * - Reveals the image once using a staggered pixel-grid mask when entering the viewport
 *   and image load completes, then keeps the image crisp and clear.
 * - Respects prefers-reduced-motion and provides an accessible fallback on load error.
 */
export default function PixelImage({
  src,
  alt = '',
  customGrid = { rows: 4, cols: 6 },
  className = '',
  aspectClass = 'aspect-[4/3]',
}) {
  const containerRef = useRef(null);
  const [inView, setInView] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [revealDone, setRevealDone] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const rows = customGrid?.rows || 4;
  const cols = customGrid?.cols || 6;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12, rootMargin: '40px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Deterministic staggered reveal delays per grid tile (never repeats)
  const tiles = useMemo(() => {
    const total = rows * cols;
    const list = [];
    for (let i = 0; i < total; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      // Pseudo-random deterministic stagger between 0ms and 480ms
      const seed = ((r * 7 + c * 13) % total) / total;
      const delayMs = Math.round(seed * 460);
      list.push({ id: i, r, c, delayMs });
    }
    return list;
  }, [rows, cols]);

  const shouldShow = inView && loaded;

  useEffect(() => {
    if (!shouldShow) return undefined;
    if (reducedMotion) {
      setRevealDone(true);
      return undefined;
    }
    const timer = setTimeout(() => {
      setRevealDone(true);
    }, 900);
    return () => clearTimeout(timer);
  }, [shouldShow, reducedMotion]);

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden bg-[#120B18] ${aspectClass} ${className}`}
    >
      {hasError ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-[#AE9ABB] bg-[#120B18]">
          <svg
            className="w-8 h-8 mb-2 opacity-60"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
          <span className="text-xs font-medium">Image unavailable</span>
        </div>
      ) : (
        <>
          {/* Full-colour original image (never grayscale/desaturated) */}
          <img
            src={src}
            alt={alt}
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => setHasError(true)}
            className={`w-full h-full object-cover transition-[transform,opacity] duration-500 ease-out group-hover:scale-[1.03] ${
              reducedMotion || (loaded && inView) ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ filter: 'none' }}
          />

          {/* Pixel-tile reveal mask overlay (fades out tile-by-tile once image enters & loads) */}
          {!revealDone && !reducedMotion && (
            <div
              className="absolute inset-0 grid pointer-events-none"
              style={{
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
              }}
              aria-hidden="true"
            >
              {tiles.map((tile) => (
                <div
                  key={tile.id}
                  style={{
                    backgroundColor: '#120B18',
                    opacity: shouldShow ? 0 : 1,
                    transitionProperty: 'opacity',
                    transitionDuration: '320ms',
                    transitionTimingFunction: 'ease-out',
                    transitionDelay: shouldShow ? `${tile.delayMs}ms` : '0ms',
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
