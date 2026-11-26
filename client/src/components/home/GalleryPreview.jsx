import FutureRouteLink from '../common/FutureRouteLink.jsx';

const galleryPlaceholders = [
  { id: 1, label: 'Laboratory Environment Placeholder 01' },
  { id: 2, label: 'Culture Banking Placeholder 02' },
  { id: 3, label: 'Microscopy & Optics Placeholder 03' },
  { id: 4, label: 'Preservation Facility Placeholder 04' },
];

export default function GalleryPreview() {
  return (
    <section
      id="gallery"
      className="gallery-preview py-16 md:py-20 bg-[#AE9ABB] text-[#060409]"
      aria-labelledby="gallery-title"
    >
      <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#51375B] mb-3">
          Laboratory Gallery
        </p>
        <h2
          id="gallery-title"
          className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-4"
        >
          A Closer Look at Our Work.
        </h2>
        <p className="mb-8 max-w-3xl text-base leading-relaxed text-[#18101E]">
          {/* TODO: replace with real BIOVAULT photographs */}
          Authentic BIOVAULT laboratory photographs will be placed here once supplied. Temporary placeholders are shown below.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {galleryPlaceholders.map(({ id, label }) => (
            <div
              key={id}
              className="aspect-square rounded-2xl border border-dashed border-[#51375B]/40 bg-[#F5F2F8]/35 p-4 flex items-center justify-center text-center"
            >
              <span className="text-xs font-semibold text-[#51375B]">{label}</span>
            </div>
          ))}
        </div>
        <FutureRouteLink
          routeKey="gallery"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#51375B] underline underline-offset-4 hover:text-[#060409]"
        >
          <span>View Our Gallery</span>
          <span aria-hidden="true">↗</span>
        </FutureRouteLink>
      </div>
    </section>
  );
}
