import { useEffect, useState } from 'react';

export default function GalleryLightbox({
  items = [],
  currentIndex = -1,
  onClose,
  onNavigate,
}) {
  const isOpen = currentIndex >= 0 && currentIndex < items.length;
  const currentItem = isOpen ? items[currentIndex] : null;
  const [imgError, setImgError] = useState(false);
  const [imgLoading, setImgLoading] = useState(true);

  useEffect(() => {
    setImgError(false);
    setImgLoading(true);
  }, [currentIndex, currentItem?._id]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        onNavigate((currentIndex - 1 + items.length) % items.length);
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        onNavigate((currentIndex + 1) % items.length);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentIndex, items.length, onClose, onNavigate]);

  if (!isOpen || !currentItem) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={currentItem.title}
      className="fixed inset-0 z-50 bg-[#060409]/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl rounded-2xl border border-[#AE9ABB]/25 bg-[#120B18]/90 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#AE9ABB]/15">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#768340]/20 text-[#9bb056] border border-[#768340]/40">
              {currentItem.category}
            </span>
            <span className="text-xs text-[#AE9ABB] font-mono">
              {currentIndex + 1} / {items.length}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#AE9ABB] hover:text-[#F5F2F8] hover:bg-[#51375B]/30 transition-colors"
            aria-label="Close lightbox"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Full-colour Image Stage */}
        <div className="relative flex-1 bg-[#060409] flex items-center justify-center min-h-[260px] max-h-[65vh] overflow-hidden">
          {imgError ? (
            <div className="py-16 text-center text-sm text-[#AE9ABB]">Image unavailable</div>
          ) : (
            <>
              {imgLoading && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-7 h-7 border-2 border-[#AE9ABB]/40 border-t-[#F5F2F8] rounded-full animate-spin" />
                </div>
              )}
              <img
                src={currentItem.imageUrl}
                alt={currentItem.imageAlt || currentItem.title}
                decoding="async"
                onLoad={() => setImgLoading(false)}
                onError={() => {
                  setImgLoading(false);
                  setImgError(true);
                }}
                className="max-w-full max-h-[65vh] object-contain"
                style={{ filter: 'none' }}
              />
            </>
          )}

          {items.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => onNavigate((currentIndex - 1 + items.length) % items.length)}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#060409]/70 border border-[#AE9ABB]/30 text-[#F5F2F8] hover:bg-[#51375B]/70 transition-colors"
                aria-label="Previous gallery image"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => onNavigate((currentIndex + 1) % items.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#060409]/70 border border-[#AE9ABB]/30 text-[#F5F2F8] hover:bg-[#51375B]/70 transition-colors"
                aria-label="Next gallery image"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </>
          )}
        </div>

        {/* Caption */}
        <div className="p-5 sm:px-6 border-t border-[#AE9ABB]/15 bg-[#120B18]">
          <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#F5F2F8]">
            {currentItem.title}
          </h3>
          {currentItem.description && (
            <p className="mt-1.5 text-sm text-[#F5F2F8]/80 leading-relaxed">
              {currentItem.description}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
