import GalleryItem, { GALLERY_CATEGORIES } from '../models/GalleryItem.js';

/**
 * GET /api/gallery
 * Public read-only endpoint for active gallery items (used by Module F).
 * Strictly excludes inactive items and internal storage metadata.
 */
export async function getPublicGalleryItems(req, res) {
  try {
    const { category } = req.query;
    const filter = { isActive: true };

    if (category && category !== 'All' && GALLERY_CATEGORIES.includes(category)) {
      filter.category = category;
    }

    const items = await GalleryItem.find(filter)
      .select('_id title description category imageUrl imageAlt videoUrl videoMimeType sortOrder createdAt')
      .sort({ sortOrder: 1, createdAt: -1 })
      .lean();

    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return res.status(200).json({
      success: true,
      items,
      categories: GALLERY_CATEGORIES,
    });
  } catch (error) {
    console.error('[gallery] Error fetching public gallery items:', error);
    return res.status(500).json({
      error: {
        message: 'Failed to load gallery items.',
        code: 'PUBLIC_GALLERY_ERROR',
      },
    });
  }
}
