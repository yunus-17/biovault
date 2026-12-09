import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Magic UI HeroVideoDialog-inspired cinematic modal for optional BIOVAULT gallery videos.
 * Plays muted by default (never autoplaying unmuted audio), exposes native controls,
 * and pauses + releases decoder resources immediately on close or unmount.
 */
export default function HeroVideoDialog({ item, isOpen = false, onClose }) {
  const videoRef = useRef(null);
  const [videoError, setVideoError] = useState(false);

  const releaseVideoResources = useCallback(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    try {
      videoEl.pause();
      videoEl.currentTime = 0;
      videoEl.removeAttribute('src');
      videoEl.load();
    } catch {
      // Ignore cleanup errors on detached media elements
    }
  }, []);

  const handleClose = useCallback(() => {
    releaseVideoResources();
    onClose?.();
  }, [onClose, releaseVideoResources]);

  useEffect(() => {
    setVideoError(false);
  }, [item?._id, item?.videoUrl, isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      releaseVideoResources();
    };
  }, [isOpen, handleClose, releaseVideoResources]);

  if (!isOpen || !item?.videoUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} video`}
      data-testid="hero-video-dialog"
      className="fixed inset-0 z-50 bg-[#060409]/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-8 bv-hero-dialog-backdrop"
      onClick={handleClose}
    >
      <style>{`
        @keyframes bvHeroDialogScaleIn {
          from {
            opacity: 0;
            transform: scale(0.92);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }
        @keyframes bvHeroBackdropIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .bv-hero-dialog-backdrop {
          animation: bvHeroBackdropIn 220ms ease-out forwards;
        }
        .bv-hero-dialog-panel {
          animation: bvHeroDialogScaleIn 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        @media (prefers-reduced-motion: reduce) {
          .bv-hero-dialog-backdrop,
          .bv-hero-dialog-panel {
            animation: none !important;
          }
        }
      `}</style>

      <div
        className="relative w-full max-w-4xl flex flex-col gap-3 max-h-[92vh] bv-hero-dialog-panel"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Close Row (Magic UI style floating button above frame) */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#768340]/20 text-[#9bb056] border border-[#768340]/40 flex-shrink-0">
              {item.category}
            </span>
            <h3 className="font-serif text-lg sm:text-xl font-semibold text-[#F5F2F8] truncate">
              {item.title}
            </h3>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close video dialog"
            className="p-2 rounded-full bg-[#120B18]/90 border border-[#AE9ABB]/35 text-[#F5F2F8] hover:bg-[#51375B]/50 hover:border-[#AE9ABB] transition-colors flex-shrink-0"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Video Frame */}
        <div className="relative w-full rounded-2xl border border-[#AE9ABB]/35 bg-[#060409] shadow-2xl overflow-hidden">
          {videoError ? (
            <div className="py-20 px-6 text-center text-sm text-[#AE9ABB]">
              Video playback is unavailable in this browser session.
            </div>
          ) : (
            <div className="relative aspect-video max-h-[70vh] w-full bg-black flex items-center justify-center">
              <video
                ref={videoRef}
                src={item.videoUrl}
                poster={item.imageUrl}
                controls
                autoPlay
                muted
                playsInline
                preload="metadata"
                onError={() => setVideoError(true)}
                className="w-full h-full max-h-[70vh] object-contain"
              />
            </div>
          )}

          {item.description && (
            <div className="px-5 py-3.5 border-t border-[#AE9ABB]/15 bg-[#120B18]/95">
              <p className="text-xs sm:text-sm text-[#F5F2F8]/80 leading-relaxed line-clamp-3">
                {item.description}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
