import { useEffect, useState } from 'react';

const MIN_DISPLAY_DURATION_MS = 2000;
const FONT_WAIT_CEILING_MS = 900;
const HARD_FALLBACK_CEILING_MS = 3000;
const FADE_OUT_DURATION_MS = 380;

function readReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Minimal BIOVAULT initial boot preloader.
 * - Shows on initial app load for a minimum of 2 seconds before fading out cleanly.
 * - Enforces a strict fallback deadline so stalled assets can never trap visitors.
 * - Does not re-trigger during client-side route navigation.
 */
export default function BiovaultPreloader() {
  const [reducedMotion] = useState(() => readReducedMotion());
  const [phase, setPhase] = useState(() => (readReducedMotion() ? 'done' : 'loading'));
  const [progress, setProgress] = useState(() =>
    typeof document !== 'undefined' && document.readyState === 'complete' ? 65 : 28,
  );

  useEffect(() => {
    if (reducedMotion) return undefined;

    let cancelled = false;
    let fadeTimer = null;
    let hardFallbackTimer = null;
    let minDelayTimer = null;

    const finishPreloader = () => {
      if (cancelled) return;
      setProgress(100);

      setPhase((current) => {
        if (current === 'done' || current === 'fading') return current;
        fadeTimer = setTimeout(() => {
          if (!cancelled) setPhase('done');
        }, FADE_OUT_DURATION_MS);
        return 'fading';
      });
    };

    const waitForMinDisplay = () =>
      new Promise((resolve) => {
        minDelayTimer = setTimeout(resolve, MIN_DISPLAY_DURATION_MS);
      });

    const waitForDomLoad = () =>
      new Promise((resolve) => {
        if (document.readyState === 'complete') {
          setProgress((p) => Math.max(p, 76));
          resolve();
          return;
        }
        const onReadyChange = () => {
          if (document.readyState === 'interactive') {
            setProgress((p) => Math.max(p, 52));
          }
        };
        const onLoad = () => {
          document.removeEventListener('readystatechange', onReadyChange);
          setProgress((p) => Math.max(p, 82));
          resolve();
        };
        document.addEventListener('readystatechange', onReadyChange);
        window.addEventListener('load', onLoad, { once: true });
      });

    const waitForFontsBounded = () => {
      if (!document.fonts || !document.fonts.ready) {
        return Promise.resolve();
      }
      return Promise.race([
        document.fonts.ready.catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, FONT_WAIT_CEILING_MS)),
      ]).then(() => {
        if (!cancelled) {
          setProgress((p) => Math.max(p, 88));
        }
      });
    };

    // Never allow stalled network resources to block interactivity indefinitely
    hardFallbackTimer = setTimeout(() => {
      finishPreloader();
    }, HARD_FALLBACK_CEILING_MS);

    Promise.all([waitForDomLoad(), waitForFontsBounded(), waitForMinDisplay()]).then(() => {
      finishPreloader();
    });

    return () => {
      cancelled = true;
      if (fadeTimer) clearTimeout(fadeTimer);
      if (hardFallbackTimer) clearTimeout(hardFallbackTimer);
      if (minDelayTimer) clearTimeout(minDelayTimer);
    };
  }, [reducedMotion]);

  if (phase === 'done') {
    return null;
  }

  const isFading = phase === 'fading';

  return (
    <div
      id="biovault-preloader"
      role="status"
      aria-live="polite"
      aria-label="Loading BIOVAULT"
      aria-hidden={isFading}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#FFFCF8] px-6 text-center select-none ${
        isFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        transition: reducedMotion ? 'none' : `opacity ${FADE_OUT_DURATION_MS}ms ease-out`,
      }}
    >
      <div className="w-full max-w-md flex flex-col items-center">
        <span className="font-serif text-4xl sm:text-5xl font-semibold tracking-[0.22em] text-[#201827] leading-none">
          BIOVAULT
        </span>

        <p className="mt-3 font-sans text-[10px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#513758]">
          MICROBIAL CULTURE BANKING &amp; RESEARCH SOLUTIONS
        </p>

        <div
          className="mt-5 h-[2px] w-44 sm:w-52 overflow-hidden rounded-full bg-[#768340]/20"
          aria-hidden="true"
        >
          <div
            className="h-full bg-[#768340] rounded-full"
            style={{
              width: `${progress}%`,
              transition: reducedMotion ? 'none' : 'width 260ms ease-out',
            }}
          />
        </div>
      </div>
    </div>
  );
}
