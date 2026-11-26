import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { gsap } from 'gsap';
import './TextLoop.css';

const PATH_PRESETS = {
  // Smooth continuous sine-wave spanning well beyond 0..1440 so text enters/exits off-screen cleanly
  wave: 'M -720 65 Q -540 15 -360 65 T 0 65 T 360 65 T 720 65 T 1080 65 T 1440 65 T 1800 65 T 2160 65',
  arch: 'M -200 100 Q 720 10 1640 100',
  line: 'M -720 65 L 2160 65',
};

/**
 * Curved wave-shaped TextLoop ribbon powered by SVG <textPath> + GSAP ticker.
 * Visually highlighted in BIOVAULT Deep Purple (#5A3798) / English Violet (#513758)
 * with Old Moss Green (#768340) accents, isolated to this ribbon.
 */
export default function TextLoop({
  text = 'IDENTIFY • ANALYSE • CHARACTERIZE • PRESERVE • ADVANCE RESEARCH',
  shape = 'wave',
  speed = 1.6, // % of path length per second
  className = '',
}) {
  const pathId = useId().replace(/:/g, '');
  const textPathRef = useRef(null);
  const pausedRef = useRef(false);
  const offsetPctRef = useRef(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  const pathData = PATH_PRESETS[shape] || PATH_PRESETS.wave;

  // Build repeated phrase segments with Old Moss Green bullet separators
  const segments = useMemo(() => {
    const clean = String(text || '').trim();
    const parts = clean.split('•').map((p) => p.trim()).filter(Boolean);
    return parts.length > 0 ? parts : [clean];
  }, [text]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const el = textPathRef.current;
    if (!el || reducedMotion) {
      if (el) el.setAttribute('startOffset', '0%');
      return undefined;
    }

    offsetPctRef.current = 0;

    const tick = (_time, deltaTime) => {
      if (pausedRef.current || !textPathRef.current) return;
      const dt = Math.min(deltaTime || 16.67, 50) / 1000;
      offsetPctRef.current -= speed * dt;
      // Seamless wrap every 25% of the extended path
      if (offsetPctRef.current <= -25) {
        offsetPctRef.current += 25;
      }
      textPathRef.current.setAttribute('startOffset', `${offsetPctRef.current.toFixed(3)}%`);
    };

    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
    };
  }, [reducedMotion, speed, text]);

  const repeatCount = reducedMotion ? 3 : 6;

  return (
    <section
      className={`bv-textloop ${className}`}
      onMouseEnter={() => {
        pausedRef.current = true;
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
      }}
      onFocus={() => {
        pausedRef.current = true;
      }}
      onBlur={() => {
        pausedRef.current = false;
      }}
      aria-label={text}
    >
      <div className="bv-textloop__inner">
        <svg
          className="bv-textloop__svg"
          viewBox="0 0 1440 130"
          preserveAspectRatio="xMidYMid slice"
          role="img"
          aria-label={text}
        >
          <defs>
            <path id={`bv-wave-${pathId}`} d={pathData} fill="none" />
          </defs>

          {/* Subtle decorative wave guide */}
          <use
            href={`#bv-wave-${pathId}`}
            className="bv-textloop__guide"
          />

          <text className="bv-textloop__text" dy="5">
            <textPath
              ref={textPathRef}
              href={`#bv-wave-${pathId}`}
              startOffset="0%"
            >
              {Array.from({ length: repeatCount }).map((_, repIndex) =>
                segments.map((seg, segIndex) => (
                  <tspan key={`${repIndex}-${segIndex}`}>
                    <tspan className="bv-textloop__word">{seg}</tspan>
                    <tspan className="bv-textloop__dot" dx="14">
                      •
                    </tspan>
                    <tspan dx="14"> </tspan>
                  </tspan>
                )),
              )}
            </textPath>
          </text>
        </svg>
      </div>
    </section>
  );
}
