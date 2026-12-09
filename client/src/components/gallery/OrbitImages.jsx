import { useEffect, useMemo, useRef, useState } from 'react';
import './OrbitImages.css';

/**
 * Elliptical OrbitImages component adapted from ReactBits for BIOVAULT Module F.
 * - Preserves original natural colours of all thumbnails.
 * - Supports click & keyboard (Enter/Space) selection to bring item to front and trigger scroll-to-card.
 * - Respects prefers-reduced-motion and pauses rotation on hover/focus.
 * - Responsive dimensions for desktop, tablet, and mobile without horizontal overflow.
 */
export default function OrbitImages({
  items = [],
  activeItemId = null,
  onSelectItem,
  centerContent,
  durationSeconds = 42,
}) {
  const containerRef = useRef(null);
  const [viewportWidth, setViewportWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const [phaseOffset, setPhaseOffset] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [failedIds, setFailedIds] = useState(() => new Set());

  // Track viewport width for responsive elliptical geometry
  useEffect(() => {
    const handleResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Track prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const geometry = useMemo(() => {
    if (viewportWidth < 640) {
      // Mobile compact orbit with clear inner zone for center title
      return {
        width: Math.min(viewportWidth - 24, 348),
        height: 348,
        rx: 136,
        ry: 132,
        thumbSize: 46,
        tiltDeg: -4,
      };
    }
    if (viewportWidth < 1024) {
      // Tablet orbit
      return {
        width: 640,
        height: 390,
        rx: 255,
        ry: 145,
        thumbSize: 76,
        tiltDeg: -8,
      };
    }
    // Desktop full elliptical orbit
    return {
      width: 960,
      height: 470,
      rx: 400,
      ry: 175,
      thumbSize: 96,
      tiltDeg: -8,
    };
  }, [viewportWidth]);

  // Smooth requestAnimationFrame rotation loop (paused on hover/focus or reduced motion)
  useEffect(() => {
    if (reducedMotion || isPaused || items.length === 0) return undefined;

    let rafId = null;
    let lastTime = performance.now();
    const angularSpeed = (Math.PI * 2) / (durationSeconds * 1000);

    const tick = (now) => {
      const dt = now - lastTime;
      lastTime = now;
      setPhaseOffset((prev) => (prev + dt * angularSpeed) % (Math.PI * 2));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, isPaused, items.length, durationSeconds]);

  // Bring clicked/selected item to front-bottom of ellipse (sin(angle) = 1 -> PI/2)
  const handleItemActivate = (item, idx, e) => {
    e.preventDefault();
    e.stopPropagation();

    if (items.length > 0) {
      const baseAngle = (idx / items.length) * Math.PI * 2;
      const targetFrontAngle = Math.PI / 2;
      setPhaseOffset(targetFrontAngle - baseAngle);
    }

    if (onSelectItem) {
      onSelectItem(item);
    }
  };

  const handleImageError = (id) => {
    setFailedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const cx = geometry.width / 2;
  const cy = geometry.height / 2;
  const tiltRad = (geometry.tiltDeg * Math.PI) / 180;
  const cosTilt = Math.cos(tiltRad);
  const sinTilt = Math.sin(tiltRad);

  return (
    <div
      ref={containerRef}
      className="bv-orbit-container"
      style={{ width: `${geometry.width}px`, height: `${geometry.height}px`, maxWidth: '100%' }}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      aria-label="Interactive elliptical preview of BIOVAULT gallery"
    >
      {/* Subtle botanical green & gold elliptical guide tracks */}
      <svg
        className="bv-orbit-svg"
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="bvOrbitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#768340" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#C9A96E" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#AE9ABB" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        <ellipse
          cx={cx}
          cy={cy}
          rx={geometry.rx}
          ry={geometry.ry}
          transform={`rotate(${geometry.tiltDeg} ${cx} ${cy})`}
          fill="none"
          stroke="url(#bvOrbitGrad)"
          strokeWidth="1.25"
          strokeDasharray="6 6"
        />
        <ellipse
          cx={cx}
          cy={cy}
          rx={geometry.rx * 0.84}
          ry={geometry.ry * 0.84}
          transform={`rotate(${geometry.tiltDeg} ${cx} ${cy})`}
          fill="none"
          stroke="rgba(118, 131, 64, 0.16)"
          strokeWidth="1"
        />
      </svg>

      {/* Center Editorial Content */}
      <div className="bv-orbit-center">
        <div className="bv-orbit-center-inner">{centerContent}</div>
      </div>

      {/* Orbiting Full-Colour Gallery Thumbnails */}
      {items.map((item, idx) => {
        const angle = (idx / items.length) * Math.PI * 2 + phaseOffset;
        const ex = geometry.rx * Math.cos(angle);
        const ey = geometry.ry * Math.sin(angle);

        // Apply subtle elliptical tilt
        const x = cx + (ex * cosTilt - ey * sinTilt);
        const y = cy + (ex * sinTilt + ey * cosTilt);

        // Depth factor from sin(angle) [-1 back .. +1 front]
        const depth = (Math.sin(angle) + 1) / 2; // 0..1
        const scale = 0.78 + depth * 0.34;
        const opacity = 0.62 + depth * 0.38;
        const zIndex = Math.round(5 + depth * 20);
        const half = geometry.thumbSize / 2;
        const isSelected = activeItemId === item._id;
        const hasFailed = failedIds.has(item._id);

        return (
          <button
            key={item._id}
            type="button"
            onClick={(e) => handleItemActivate(item, idx, e)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                handleItemActivate(item, idx, e);
              }
            }}
            className={`bv-orbit-item ${isSelected ? 'is-active' : ''}`}
            style={{
              width: `${geometry.thumbSize}px`,
              height: `${geometry.thumbSize}px`,
              transform: `translate3d(${x - half}px, ${y - half}px, 0) scale(${scale})`,
              opacity,
              zIndex,
            }}
            aria-label={`Jump to gallery item: ${item.title} (${item.category})`}
            title={`${item.title} — Click to view details`}
          >
            {hasFailed ? (
              <div className="w-full h-full flex items-center justify-center bg-[#120B18] text-[10px] text-[#AE9ABB] p-1 text-center">
                {item.category}
              </div>
            ) : (
              <img
                src={item.imageUrl}
                alt={item.imageAlt || item.title}
                width={geometry.thumbSize}
                height={geometry.thumbSize}
                decoding="async"
                draggable={false}
                onError={() => handleImageError(item._id)}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
