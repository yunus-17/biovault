import { useCallback, useEffect, useRef, useState } from 'react';
import FounderSignatureFallback from './FounderSignatureFallback.jsx';

/**
 * Founder card implementing the state-driven reveal sequence:
 * writing (1.5-2.5s) -> holding (0.8-1.2s) -> revealed portrait (0.6-0.9s).
 * Respects prefers-reduced-motion by revealing the portrait immediately.
 */
export default function FounderCard({
  founderKey,
  name,
  designation,
  draftBio,
  initials,
  webpSrc,
  imageSrc,
  staggerMs = 0,
  prefersReducedMotion = false,
}) {
  const cardRef = useRef(null);
  const hasTriggeredRef = useRef(prefersReducedMotion);
  const holdTimerRef = useRef(null);
  const staggerTimerRef = useRef(null);

  const [phase, setPhase] = useState(() =>
    prefersReducedMotion ? 'revealed' : 'idle',
  );
  const [replayCount, setReplayCount] = useState(0);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    if (prefersReducedMotion) {
      setPhase('revealed');
      hasTriggeredRef.current = true;
      return undefined;
    }

    const element = cardRef.current;
    if (!element || hasTriggeredRef.current) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting && !hasTriggeredRef.current) {
          hasTriggeredRef.current = true;
          observer.disconnect();
          if (staggerMs > 0) {
            staggerTimerRef.current = window.setTimeout(() => {
              setPhase('writing');
            }, staggerMs);
          } else {
            setPhase('writing');
          }
        }
      },
      { threshold: 0.25 },
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
      if (staggerTimerRef.current) window.clearTimeout(staggerTimerRef.current);
    };
  }, [prefersReducedMotion, staggerMs]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const handleSignatureComplete = useCallback(() => {
    setPhase('holding');
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      setPhase('revealed');
    }, 950);
  }, []);

  const handleReplay = () => {
    if (prefersReducedMotion) return;
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    setReplayCount((c) => c + 1);
    setPhase('writing');
  };

  const isPortraitVisible = phase === 'revealed';

  return (
    <article
      ref={cardRef}
      className="rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20 p-6 md:p-7 flex flex-col justify-between"
    >
      <div>
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-xl border border-[#AE9ABB]/25 bg-[#060409] mb-5">
          {/* Signature stage */}
          <div
            className={`absolute inset-0 flex flex-col justify-center p-5 transition-opacity duration-700 ${
              isPortraitVisible ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
            aria-hidden={isPortraitVisible}
          >
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#AE9ABB] mb-3">
              Founder Signature
            </p>
            {phase === 'writing' || phase === 'holding' ? (
              <FounderSignatureFallback
                key={`${founderKey}-${replayCount}`}
                founderKey={founderKey}
                mode="play"
                pen="fountain"
                autoplay
                speed={1}
                frame
                line
                name={name}
                role={designation}
                inkColor="#F5F2F8"
                surfaceColor="rgba(81, 55, 91, 0.25)"
                onComplete={handleSignatureComplete}
              />
            ) : (
              <div className="rounded-xl border border-[#AE9ABB]/20 bg-[#51375B]/15 p-5 text-center">
                <span className="font-serif text-2xl text-[#AE9ABB]">{name}</span>
              </div>
            )}
          </div>

          {/* Portrait reveal stage */}
          <div
            className={`absolute inset-0 transition-all duration-700 ${
              isPortraitVisible
                ? 'opacity-100 scale-100'
                : 'opacity-0 scale-[0.98] pointer-events-none'
            }`}
          >
            {imageSrc && !imgError ? (
              <picture className="block h-full w-full">
                {webpSrc ? <source srcSet={webpSrc} type="image/webp" /> : null}
                <img
                  src={imageSrc}
                  alt={`${name}, ${designation} at BIOVAULT`}
                  width="960"
                  height="1440"
                  loading="lazy"
                  decoding="async"
                  onError={() => setImgError(true)}
                  className="h-full w-full object-cover object-top"
                />
              </picture>
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center p-6 text-center"
                role="img"
                aria-label={`${name}, ${designation} — temporary portrait placeholder`}
              >
                <div className="w-24 h-24 rounded-full border border-[#AE9ABB]/45 bg-[#51375B]/40 flex items-center justify-center mb-4">
                  <span className="font-serif text-3xl font-semibold text-[#F5F2F8]">
                    {initials}
                  </span>
                </div>
                <p className="font-serif text-2xl text-[#F5F2F8] mb-1">{name}</p>
                <p className="text-xs uppercase tracking-[0.18em] text-[#768340] font-bold mb-3">
                  {designation}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-3 mb-2">
          <h3 className="font-serif text-2xl md:text-3xl font-semibold text-[#F5F2F8]">
            {name}
          </h3>
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#768340]">
            {designation}
          </span>
        </div>

        {/* Draft/sample biography — clearly marked as placeholder until verified */}
        <p className="text-sm text-[#F5F2F8]/80 leading-relaxed mb-4">
          {draftBio}
        </p>
      </div>

      {!prefersReducedMotion ? (
        <div className="pt-3 border-t border-[#AE9ABB]/15 flex items-center justify-between">
          <span className="text-[11px] text-[#AE9ABB]/75">
            Draft biography
          </span>
          <button
            type="button"
            onClick={handleReplay}
            className="text-xs font-semibold text-[#AE9ABB] underline underline-offset-4 hover:text-[#F5F2F8]"
          >
            Replay signature
          </button>
        </div>
      ) : null}
    </article>
  );
}
