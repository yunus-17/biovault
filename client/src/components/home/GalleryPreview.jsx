import FutureRouteLink from '../common/FutureRouteLink.jsx';

const galleryImages = [
  {
    id: 1,
    src: '/images/services/Laboratory_Environment_Placeholder_01.jpeg',
    alt: 'BIOVAULT sterile microbiology laboratory workspace and containment environment',
  },
  {
    id: 2,
    src: '/images/services/Culture_Banking_Placeholder_02.jpeg',
    alt: 'BIOVAULT microbial culture banking and strain storage specimens',
  },
  {
    id: 3,
    src: '/images/services/Microscopy_& _Optics_Placeholder_03.jpeg',
    alt: 'BIOVAULT precision microscopy and optical analysis station',
  },
  {
    id: 4,
    src: '/images/services/Preservation_Facility_Placeholder_04.jpeg',
    alt: 'BIOVAULT controlled-temperature culture preservation facility',
  },
];

export default function GalleryPreview() {
  return (
    <section
      id="gallery"
      className="gallery-preview py-16 md:py-20 bg-[#AE9ABB] text-[#060409]"
      aria-labelledby="gallery-title"
    >
      <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
        <p data-text-reveal className="text-xs font-bold uppercase tracking-[0.2em] text-[#51375B] mb-3">
          Laboratory Gallery
        </p>
        <h2
          data-text-reveal
          id="gallery-title"
          className="font-serif text-3xl md:text-5xl font-semibold leading-tight mb-4"
        >
          A Closer Look at Our Work.
        </h2>
        <p data-text-reveal className="mb-8 max-w-3xl text-base leading-relaxed text-[#18101E]">
          {/* TODO: replace with real BIOVAULT photographs */}
          Authentic BIOVAULT laboratory photographs will be placed here once supplied. Temporary placeholders are shown below.
        </p>
        <div data-text-reveal className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {galleryImages.map(({ id, src, alt }) => (
            <div
              key={id}
              className="aspect-square overflow-hidden rounded-2xl border border-[#51375B]/25 bg-[#F5F2F8]/35"
            >
              <img
                src={src}
                alt={alt}
                className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                loading="lazy"
              />
            </div>
          ))}
        </div>
        <div data-text-reveal>
          <FutureRouteLink
            routeKey="gallery"
            className="inline-flex items-center gap-2 text-sm font-bold text-[#51375B] underline underline-offset-4 hover:text-[#060409]"
          >
            <span>View Our Gallery</span>
            <span aria-hidden="true">↗</span>
          </FutureRouteLink>
        </div>
      </div>
    </section>
  );
}
