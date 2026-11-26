import { useEffect, useState } from 'react';

/**
 * StippleType heading component for "Services We Provide".
 * Mirrors the @reactbits-starter/stipple-type-tw API surface while providing
 * a self-contained stipple-textured typographic reveal with reduced-motion support
 * (used when REACTBITS_LICENSE_KEY is not configured in the environment).
 */
export default function StippleType({
  text = 'Services We Provide',
  className = '',
  as: Tag = 'h1',
  id,
}) {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  return (
    <Tag
      id={id}
      className={`relative inline-block font-serif font-semibold tracking-tight leading-[0.96] text-[#24212B] select-none ${className}`}
      aria-label={text}
    >
      <span className="relative z-10">{text}</span>
      {!reducedMotion && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 opacity-20 mix-blend-multiply"
          style={{
            backgroundImage:
              'radial-gradient(circle, #513758 0.8px, transparent 0.8px)',
            backgroundSize: '4px 4px',
          }}
        />
      )}
    </Tag>
  );
}
