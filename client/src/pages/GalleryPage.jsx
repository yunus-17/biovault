import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import HomeHeader from '../components/home/HomeHeader.jsx';
import Footer from '../components/home/Footer.jsx';
import OrbitImages from '../components/gallery/OrbitImages.jsx';
import PixelImage from '../components/gallery/PixelImage.jsx';
import GalleryLightbox from '../components/gallery/GalleryLightbox.jsx';
import HeroVideoDialog from '../components/gallery/HeroVideoDialog.jsx';
import { fetchPublicGallery } from '../services/galleryApi.js';
import {
  animateGridCardReveals,
  animateSectionTextReveals,
} from '../utils/motionReveals.js';

const GALLERY_CATEGORIES = ['All', 'Lab', 'Team', 'Equipment', 'Research', 'Events'];

/**
 * Determine asymmetric editorial grid span & aspect ratio by card index.
 */
function getEditorialLayout(index, totalCount) {
  if (totalCount === 1) {
    return { spanClass: 'md:col-span-12 max-w-4xl mx-auto w-full', aspectClass: 'aspect-[16/9]' };
  }
  if (totalCount === 2) {
    return { spanClass: 'md:col-span-6', aspectClass: 'aspect-[4/3]' };
  }

  const slot = index % 5;
  if (slot === 0) {
    return { spanClass: 'md:col-span-7', aspectClass: 'aspect-[16/10]' };
  }
  if (slot === 1) {
    return { spanClass: 'md:col-span-5', aspectClass: 'aspect-[4/3]' };
  }
  return { spanClass: 'md:col-span-4', aspectClass: 'aspect-[4/3]' };
}

export default function GalleryPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeOrbitId, setActiveOrbitId] = useState(null);
  const [highlightedCardId, setHighlightedCardId] = useState(null);
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [activeVideoItem, setActiveVideoItem] = useState(null);

  const pageRef = useRef(null);
  const gridRef = useRef(null);
  const highlightTimerRef = useRef(null);

  const loadGallery = useCallback(async (signal) => {
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await fetchPublicGallery({ signal });
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (error) {
      if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') return;
      const serverMsg = error?.response?.data?.error?.message;
      setErrorMessage(
        serverMsg || 'Unable to load gallery images right now. Please try again shortly.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Gallery — BIOVAULT Microbial Culture Banking & Research';
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const controller = new AbortController();
    loadGallery(controller.signal);
    return () => {
      controller.abort();
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, [loadGallery]);

  useEffect(() => {
    return animateSectionTextReveals(pageRef.current, {
      sectionSelector: 'section',
      itemSelector: '[data-gallery-text]',
      start: 'top 88%',
    });
  }, []);

  useEffect(() => {
    if (loading || !gridRef.current) return undefined;
    return animateGridCardReveals(gridRef.current, '[data-gallery-card-id]', {
      duration: 0.48,
      stagger: 0.055,
    });
  }, [loading, selectedCategory]);

  // Select up to 8 representative active items for the elliptical orbit
  const orbitItems = useMemo(() => {
    if (items.length <= 8) return items;
    // Spread across categories where possible, preserving order
    const picked = [];
    const seenIds = new Set();
    const categories = ['Lab', 'Equipment', 'Research', 'Team', 'Events'];
    for (const cat of categories) {
      const match = items.find((i) => i.category === cat && !seenIds.has(i._id));
      if (match) {
        picked.push(match);
        seenIds.add(match._id);
      }
    }
    for (const item of items) {
      if (picked.length >= 8) break;
      if (!seenIds.has(item._id)) {
        picked.push(item);
        seenIds.add(item._id);
      }
    }
    return picked;
  }, [items]);

  // Category counts derived from API items
  const categoryCounts = useMemo(() => {
    const counts = { All: items.length, Lab: 0, Team: 0, Equipment: 0, Research: 0, Events: 0 };
    for (const item of items) {
      if (item.category && counts[item.category] !== undefined) {
        counts[item.category] += 1;
      }
    }
    return counts;
  }, [items]);

  // Filtered editorial gallery items
  const filteredItems = useMemo(() => {
    if (selectedCategory === 'All') return items;
    return items.filter((item) => item.category === selectedCategory);
  }, [items, selectedCategory]);

  // Scroll to matching gallery card when an orbit image is selected
  const scrollToGalleryCard = useCallback(
    (item) => {
      if (!item?._id) return;
      setActiveOrbitId(item._id);

      const needsFilterReset =
        selectedCategory !== 'All' && item.category !== selectedCategory;

      if (needsFilterReset) {
        setSelectedCategory('All');
      }

      const executeScroll = () => {
        const target = document.querySelector(`[data-gallery-card-id="${item._id}"]`);
        if (!target) return;

        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'center',
        });

        setHighlightedCardId(item._id);
        if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = setTimeout(() => {
          setHighlightedCardId(null);
        }, 2100);
      };

      // Allow React to render un-filtered card if filter was cleared
      if (needsFilterReset) {
        setTimeout(executeScroll, 80);
      } else {
        executeScroll();
      }
    },
    [selectedCategory],
  );

  return (
    <div ref={pageRef} className="min-h-screen bg-[#060409] text-[#F5F2F8] flex flex-col">
      <HomeHeader />

      <div className="flex-1">
        {/* Section A — Inside the BIOVAULT (Circular / Elliptical Orbit Hero) */}
        <section
          className="relative pt-12 pb-16 md:pt-16 md:pb-20 border-b border-[#AE9ABB]/15 overflow-x-clip"
          style={{
            background:
              'radial-gradient(circle at 50% 25%, rgba(81, 55, 91, 0.35) 0%, rgba(118, 131, 64, 0.08) 45%, rgba(6, 4, 9, 1) 80%)',
          }}
          aria-labelledby="gallery-hero-heading"
        >
          <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
            {orbitItems.length > 0 ? (
              <OrbitImages
                items={orbitItems}
                activeItemId={activeOrbitId}
                onSelectItem={scrollToGalleryCard}
                centerContent={
                  <div className="max-w-[190px] sm:max-w-sm mx-auto rounded-2xl border border-[#AE9ABB]/20 bg-[#060409]/80 backdrop-blur-md px-3.5 py-3 sm:px-7 sm:py-6 shadow-2xl">
                    <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.2em] text-[#768340] mb-1 sm:mb-2">
                      BIOVAULT / GALLERY
                    </p>
                    <h1
                      id="gallery-hero-heading"
                      className="font-serif text-lg sm:text-4xl md:text-5xl font-semibold text-[#F5F2F8] leading-tight"
                    >
                      Inside the BIOVAULT
                    </h1>
                    <p className="mt-1.5 sm:mt-3 text-[11px] sm:text-sm text-[#F5F2F8]/80 leading-snug sm:leading-relaxed">
                      <span className="hidden sm:inline">
                        Explore our microbiology laboratories, specialized equipment, research team, and scientific events. Select any orbiting photograph to jump to its story.
                      </span>
                      <span className="sm:hidden">
                        Tap any orbiting photo to explore.
                      </span>
                    </p>
                  </div>
                }
              />
            ) : (
              <div className="max-w-3xl mx-auto text-center py-10 sm:py-14">
                <p data-gallery-text className="text-xs font-bold uppercase tracking-[0.22em] text-[#768340] mb-3">
                  BIOVAULT / GALLERY
                </p>
                <h1
                  data-gallery-text
                  id="gallery-hero-heading"
                  className="font-serif text-4xl sm:text-5xl md:text-6xl font-semibold text-[#F5F2F8] leading-tight mb-5"
                >
                  Inside the BIOVAULT
                </h1>
                <p data-gallery-text className="text-base sm:text-lg text-[#F5F2F8]/80 leading-relaxed">
                  Explore our microbiology laboratories, specialized equipment, research team, and scientific events.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Section B — Explore Our Gallery (Category Filters) */}
        <section
          className="py-12 md:py-16 w-[min(100%-2.5rem,1440px)] mx-auto"
          aria-labelledby="explore-gallery-heading"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 border-b border-[#AE9ABB]/15 pb-6">
            <div>
              <span data-gallery-text className="text-xs font-bold uppercase tracking-[0.2em] text-[#768340] block mb-2">
                Curated Visual Archive
              </span>
              <h2
                data-gallery-text
                id="explore-gallery-heading"
                className="font-serif text-3xl sm:text-4xl font-semibold text-[#F5F2F8]"
              >
                Explore Our Gallery
              </h2>
            </div>

            {/* Category Filter Pills */}
            <div
              className="flex flex-wrap items-center gap-2"
              role="tablist"
              aria-label="Gallery category filters"
            >
              {GALLERY_CATEGORIES.map((category) => {
                const isSelected = selectedCategory === category;
                const count = categoryCounts[category] ?? 0;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedCategory(category)}
                    className={`px-4 py-2 rounded-full text-xs font-semibold transition-all border ${
                      isSelected
                        ? 'bg-[#768340] text-[#060409] border-[#768340] shadow-md shadow-[#768340]/20'
                        : 'bg-[#51375B]/20 text-[#AE9ABB] border-[#AE9ABB]/25 hover:text-[#F5F2F8] hover:border-[#AE9ABB]/50'
                    }`}
                  >
                    {category} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section C — Detailed Editorial Gallery Cards */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6" aria-busy="true">
              {[0, 1, 2, 3, 4].map((idx) => {
                const { spanClass, aspectClass } = getEditorialLayout(idx, 5);
                return (
                  <div
                    key={idx}
                    className={`${spanClass} rounded-2xl border border-[#AE9ABB]/15 bg-[#51375B]/10 overflow-hidden animate-pulse`}
                  >
                    <div className={`w-full ${aspectClass} bg-[#120B18]`} />
                    <div className="p-6 space-y-3">
                      <div className="h-4 w-20 rounded bg-[#51375B]/30" />
                      <div className="h-6 w-2/3 rounded bg-[#51375B]/30" />
                      <div className="h-4 w-full rounded bg-[#51375B]/20" />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : errorMessage ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-500/40 bg-rose-950/30 backdrop-blur-sm p-8 text-center max-w-xl mx-auto space-y-4"
            >
              <p className="text-sm text-rose-200">{errorMessage}</p>
              <button
                type="button"
                onClick={() => loadGallery()}
                className="inline-flex items-center gap-2 rounded-full bg-[#768340] px-5 py-2.5 text-xs font-bold text-[#060409] hover:brightness-110 transition"
              >
                Retry Loading Gallery
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20 backdrop-blur-sm p-10 sm:p-14 text-center max-w-2xl mx-auto space-y-3">
              <h3 className="font-serif text-2xl text-[#F5F2F8]">
                Gallery Photographs Coming Soon
              </h3>
              <p className="text-sm text-[#AE9ABB] leading-relaxed">
                Authentic BIOVAULT laboratory, equipment, team, and research photographs will appear here as soon as they are published by our team.
              </p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20 backdrop-blur-sm p-10 text-center max-w-xl mx-auto space-y-4">
              <h3 className="font-serif text-xl text-[#F5F2F8]">
                No images in “{selectedCategory}” yet
              </h3>
              <p className="text-xs text-[#AE9ABB]">
                Try viewing all categories to explore available BIOVAULT photographs.
              </p>
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className="inline-flex items-center gap-2 rounded-full bg-[#768340] px-5 py-2 text-xs font-bold text-[#060409] hover:brightness-110 transition"
              >
                Show All Categories
              </button>
            </div>
          ) : (
            <div ref={gridRef} className="grid grid-cols-1 md:grid-cols-12 gap-6">
              {filteredItems.map((item, idx) => {
                const { spanClass, aspectClass } = getEditorialLayout(idx, filteredItems.length);
                const isHighlighted = highlightedCardId === item._id;
                const hasVideo = Boolean(item.videoUrl);

                return (
                  <article
                    key={item._id}
                    data-gallery-card-id={item._id}
                    className={`${spanClass} group rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20 backdrop-blur-sm shadow-xl overflow-hidden flex flex-col transition-all duration-300 hover:border-[#AE9ABB]/50 ${
                      isHighlighted ? 'bv-card-highlighted' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => (hasVideo ? setActiveVideoItem(item) : setLightboxIndex(idx))}
                      className="relative w-full text-left focus-visible:outline-none"
                      aria-label={
                        hasVideo
                          ? `Play video for ${item.title}`
                          : `Open full-size view of ${item.title}`
                      }
                    >
                      <PixelImage
                        src={item.imageUrl}
                        alt={item.imageAlt || item.title}
                        customGrid={{ rows: 4, cols: 6 }}
                        aspectClass={aspectClass}
                      />
                      {hasVideo ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 flex items-center justify-center"
                          >
                            <span className="flex items-center justify-center w-16 h-16 rounded-full bg-[#060409]/55 backdrop-blur-md border border-[#AE9ABB]/45 shadow-2xl transition-transform duration-300 ease-out group-hover:scale-110">
                              <span className="flex items-center justify-center w-11 h-11 rounded-full bg-gradient-to-b from-[#768340]/90 to-[#515b2b] text-[#F5F2F8] shadow-md">
                                <svg
                                  className="w-5 h-5 translate-x-0.5 fill-current"
                                  viewBox="0 0 24 24"
                                >
                                  <path d="M8 5v14l11-7z" />
                                </svg>
                              </span>
                            </span>
                          </span>
                          <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-[#060409]/75 backdrop-blur-sm border border-[#AE9ABB]/25 text-[11px] font-medium text-[#F5F2F8] opacity-0 group-hover:opacity-100 transition-opacity">
                            Watch Video ▶
                          </span>
                        </>
                      ) : (
                        <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-[#060409]/75 backdrop-blur-sm border border-[#AE9ABB]/25 text-[11px] font-medium text-[#F5F2F8] opacity-0 group-hover:opacity-100 transition-opacity">
                          Expand ↗
                        </span>
                      )}
                    </button>

                    <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#768340]/20 text-[#9bb056] border border-[#768340]/40">
                            {item.category}
                          </span>
                        </div>
                        <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#F5F2F8] leading-snug">
                          {item.title}
                        </h3>
                        {item.description && (
                          <p className="mt-2 text-sm text-[#F5F2F8]/80 leading-relaxed">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Section D — Closing CTA */}
        <section
          className="py-14 md:py-20 border-t border-[#AE9ABB]/15"
          aria-labelledby="gallery-cta-heading"
        >
          <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
            <div className="rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20 backdrop-blur-sm p-8 sm:p-12 text-center max-w-4xl mx-auto shadow-xl">
              <span data-gallery-text className="text-xs font-bold uppercase tracking-[0.2em] text-[#768340] block mb-2">
                Collaborate With BIOVAULT
              </span>
              <h2
                data-gallery-text
                id="gallery-cta-heading"
                className="font-serif text-3xl sm:text-4xl font-semibold text-[#F5F2F8] mb-4"
              >
                Ready to Work With Our Laboratory?
              </h2>
              <p data-gallery-text className="text-sm sm:text-base text-[#F5F2F8]/80 max-w-2xl mx-auto leading-relaxed mb-8">
                Explore our microbial identification, molecular analysis, and culture preservation services, or reach out directly to discuss your research project.
              </p>
              <div data-gallery-text className="flex flex-wrap items-center justify-center gap-4">
                <Link
                  to="/services"
                  className="inline-flex items-center gap-2 rounded-full bg-[#768340] px-7 py-3 text-sm font-bold text-[#060409] transition hover:brightness-110"
                >
                  <span>Explore Services</span>
                  <span aria-hidden="true">↗</span>
                </Link>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-2 rounded-full border border-[#AE9ABB]/40 bg-[#060409]/40 px-7 py-3 text-sm font-semibold text-[#F5F2F8] transition hover:border-[#AE9ABB] hover:bg-[#51375B]/30"
                >
                  <span>Contact BIOVAULT</span>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>

      <Footer />

      <GalleryLightbox
        items={filteredItems}
        currentIndex={lightboxIndex}
        onClose={() => setLightboxIndex(-1)}
        onNavigate={(nextIdx) => setLightboxIndex(nextIdx)}
      />

      <HeroVideoDialog
        item={activeVideoItem}
        isOpen={Boolean(activeVideoItem)}
        onClose={() => setActiveVideoItem(null)}
      />
    </div>
  );
}
