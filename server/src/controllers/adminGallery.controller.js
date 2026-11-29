import mongoose from 'mongoose';
import GalleryItem, {
  GALLERY_CATEGORIES,
  GALLERY_STORAGE_PROVIDERS,
} from '../models/GalleryItem.js';
import { env } from '../config/env.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';
import { removeGalleryObject } from '../services/storage/galleryStorage.js';

/**
 * POST /api/admin/gallery/upload
 * Upload a validated gallery image to configured storage ('supabase' or 'local').
 */
export async function uploadAdminGalleryImage(req, res) {
  if (!req.uploadedGalleryImage) {
    return res.status(400).json({
      error: {
        message: 'No uploaded image found on request.',
        code: 'NO_FILE_UPLOADED',
      },
    });
  }

  await recordAuditEvent({
    request: req,
    action: 'GALLERY_IMAGE_UPLOADED',
    resourceType: 'gallery',
    summary: 'Uploaded gallery image.',
    metadata: { storageProvider: req.uploadedGalleryImage.storageProvider || env.galleryStorageProvider },
    success: true,
  });

  return res.status(200).json({
    success: true,
    ...req.uploadedGalleryImage,
  });
}

/**
 * GET /api/admin/gallery
 * List gallery items with search, category, status filters, and aggregate counts.
 */
export async function getAdminGalleryItems(req, res) {
  try {
    const { search = '', category = 'All', status = 'all' } = req.query;

    const filter = {};
    if (category && category !== 'All' && GALLERY_CATEGORIES.includes(category)) {
      filter.category = category;
    }
    if (status === 'active') {
      filter.isActive = true;
    } else if (status === 'inactive') {
      filter.isActive = false;
    }

    if (search && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ title: regex }, { description: regex }, { imageAlt: regex }];
    }

    const [items, allItemsForCounts] = await Promise.all([
      GalleryItem.find(filter).sort({ sortOrder: 1, createdAt: -1 }).lean(),
      GalleryItem.find({}, 'isActive category').lean(),
    ]);

    const byCategory = {};
    for (const cat of GALLERY_CATEGORIES) {
      byCategory[cat] = 0;
    }

    let activeCount = 0;
    let inactiveCount = 0;

    for (const doc of allItemsForCounts) {
      if (doc.isActive) activeCount += 1;
      else inactiveCount += 1;

      if (doc.category && byCategory[doc.category] !== undefined) {
        byCategory[doc.category] += 1;
      }
    }

    return res.status(200).json({
      success: true,
      items,
      counts: {
        all: allItemsForCounts.length,
        active: activeCount,
        inactive: inactiveCount,
        byCategory,
      },
      storageProvider: env.galleryStorageProvider,
    });
  } catch (error) {
    console.error('[adminGallery] Error listing gallery items:', error);
    return res.status(500).json({
      error: {
        message: 'Failed to retrieve gallery items.',
        code: 'GALLERY_LIST_ERROR',
      },
    });
  }
}

/**
 * POST /api/admin/gallery
 * Create a new gallery item. Rolls back newly uploaded storage object if MongoDB save fails.
 */
export async function createAdminGalleryItem(req, res) {
  const {
    title,
    description = '',
    category,
    imageUrl,
    imageAlt = '',
    storageProvider = 'external_url',
    storageKey = '',
    mimeType = '',
    fileSize = 0,
    isActive = true,
    sortOrder,
  } = req.body || {};

  const rollbackUploadIfNeeded = async () => {
    if (storageKey && ['supabase', 'local'].includes(storageProvider)) {
      await removeGalleryObject({ storageProvider, storageKey });
    }
  };

  try {
    if (!title || typeof title !== 'string' || !title.trim()) {
      await rollbackUploadIfNeeded();
      return res.status(400).json({
        error: { message: 'Gallery item title is required.', code: 'VALIDATION_ERROR' },
      });
    }

    if (!category || !GALLERY_CATEGORIES.includes(category)) {
      await rollbackUploadIfNeeded();
      return res.status(400).json({
        error: {
          message: `Category must be one of: ${GALLERY_CATEGORIES.join(', ')}.`,
          code: 'VALIDATION_ERROR',
        },
      });
    }

    if (!imageUrl || typeof imageUrl !== 'string' || !imageUrl.trim()) {
      await rollbackUploadIfNeeded();
      return res.status(400).json({
        error: { message: 'Image URL is required.', code: 'VALIDATION_ERROR' },
      });
    }

    let resolvedSortOrder = Number(sortOrder);
    if (!Number.isFinite(resolvedSortOrder) || sortOrder === '' || sortOrder === null || sortOrder === undefined) {
      const lastItem = await GalleryItem.findOne({}, 'sortOrder').sort({ sortOrder: -1 }).lean();
      resolvedSortOrder = lastItem ? (lastItem.sortOrder || 0) + 1 : 1;
    }

    const safeProvider = GALLERY_STORAGE_PROVIDERS.includes(storageProvider)
      ? storageProvider
      : 'external_url';

    const item = await GalleryItem.create({
      title: title.trim(),
      description: typeof description === 'string' ? description.trim() : '',
      category,
      imageUrl: imageUrl.trim(),
      imageAlt: typeof imageAlt === 'string' && imageAlt.trim() ? imageAlt.trim() : title.trim(),
      storageProvider: safeProvider,
      storageKey: typeof storageKey === 'string' ? storageKey.trim() : '',
      mimeType: typeof mimeType === 'string' ? mimeType.trim() : '',
      fileSize: Number(fileSize) || 0,
      isActive: Boolean(isActive),
      sortOrder: resolvedSortOrder,
    });

    await recordAuditEvent({
      request: req,
      action: 'GALLERY_ITEM_CREATED',
      resourceType: 'gallery',
      resourceId: item._id.toString(),
      summary: `Gallery item "${item.title}" created.`,
      metadata: { category: item.category, storageProvider: item.storageProvider, isActive: item.isActive },
      success: true,
    });

    return res.status(201).json({
      success: true,
      item,
    });
  } catch (error) {
    await rollbackUploadIfNeeded();
    console.error('[adminGallery] Error creating gallery item:', error);
    return res.status(400).json({
      error: {
        message: error.message || 'Failed to create gallery item.',
        code: 'GALLERY_CREATE_ERROR',
      },
    });
  }
}

/**
 * PUT /api/admin/gallery/:id
 * Edit an existing gallery item.
 * Handles safe image replacement:
 *  - Never deletes the old storage object until MongoDB update succeeds.
 *  - If MongoDB update fails after a new upload, cleans up the newly uploaded object.
 */
export async function updateAdminGalleryItem(req, res) {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({
      error: { message: 'Invalid gallery item ID.', code: 'INVALID_ID' },
    });
  }

  const body = req.body || {};
  const incomingStorageKey = typeof body.storageKey === 'string' ? body.storageKey.trim() : undefined;
  const incomingStorageProvider = body.storageProvider;

  let existing = null;
  let newUploadWasSupplied = false;

  try {
    existing = await GalleryItem.findById(id);
    if (!existing) {
      if (incomingStorageKey && ['supabase', 'local'].includes(incomingStorageProvider)) {
        await removeGalleryObject({
          storageProvider: incomingStorageProvider,
          storageKey: incomingStorageKey,
        });
      }
      return res.status(404).json({
        error: { message: 'Gallery item not found.', code: 'NOT_FOUND' },
      });
    }

    const oldStorageProvider = existing.storageProvider;
    const oldStorageKey = existing.storageKey;
    const oldImageUrl = existing.imageUrl;

    newUploadWasSupplied = Boolean(
      incomingStorageKey &&
        incomingStorageKey !== oldStorageKey &&
        ['supabase', 'local'].includes(incomingStorageProvider),
    );

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim()) {
        throw new Error('Title cannot be empty.');
      }
      existing.title = body.title.trim();
    }

    if (body.description !== undefined) {
      existing.description = typeof body.description === 'string' ? body.description.trim() : '';
    }

    if (body.category !== undefined) {
      if (!GALLERY_CATEGORIES.includes(body.category)) {
        throw new Error(`Category must be one of: ${GALLERY_CATEGORIES.join(', ')}.`);
      }
      existing.category = body.category;
    }

    if (body.imageAlt !== undefined) {
      existing.imageAlt = typeof body.imageAlt === 'string' ? body.imageAlt.trim() : '';
    }

    if (body.imageUrl !== undefined) {
      if (typeof body.imageUrl !== 'string' || !body.imageUrl.trim()) {
        throw new Error('Image URL cannot be empty.');
      }
      existing.imageUrl = body.imageUrl.trim();
    }

    if (incomingStorageProvider !== undefined && GALLERY_STORAGE_PROVIDERS.includes(incomingStorageProvider)) {
      existing.storageProvider = incomingStorageProvider;
    }
    if (incomingStorageKey !== undefined) {
      existing.storageKey = incomingStorageKey;
    }
    if (body.mimeType !== undefined) {
      existing.mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
    }
    if (body.fileSize !== undefined) {
      existing.fileSize = Number(body.fileSize) || 0;
    }

    if (body.isActive !== undefined) {
      existing.isActive = Boolean(body.isActive);
    }

    if (body.sortOrder !== undefined && body.sortOrder !== '' && body.sortOrder !== null) {
      const parsedOrder = Number(body.sortOrder);
      if (Number.isFinite(parsedOrder)) {
        existing.sortOrder = parsedOrder;
      }
    }

    // Save MongoDB document first
    await existing.save();

    // Only after MongoDB update succeeds, remove old storage object if image was replaced
    const imageWasReplaced =
      oldStorageKey &&
      ['supabase', 'local'].includes(oldStorageProvider) &&
      (existing.storageKey !== oldStorageKey || existing.imageUrl !== oldImageUrl);

    if (imageWasReplaced) {
      await removeGalleryObject({
        storageProvider: oldStorageProvider,
        storageKey: oldStorageKey,
      });
    }

    await recordAuditEvent({
      request: req,
      action: 'GALLERY_ITEM_UPDATED',
      resourceType: 'gallery',
      resourceId: existing._id.toString(),
      summary: `Gallery item "${existing.title}" updated.`,
      metadata: { category: existing.category, storageProvider: existing.storageProvider, isActive: existing.isActive },
      success: true,
    });

    return res.status(200).json({
      success: true,
      item: existing,
    });
  } catch (error) {
    // If MongoDB update failed after a new image was uploaded, clean up the new upload
    if (newUploadWasSupplied && incomingStorageKey) {
      await removeGalleryObject({
        storageProvider: incomingStorageProvider,
        storageKey: incomingStorageKey,
      });
    }
    console.error('[adminGallery] Error updating gallery item:', error);
    return res.status(400).json({
      error: {
        message: error.message || 'Failed to update gallery item.',
        code: 'GALLERY_UPDATE_ERROR',
      },
    });
  }
}

/**
 * PATCH /api/admin/gallery/:id/status
 * Activate or deactivate a gallery item.
 */
export async function toggleAdminGalleryStatus(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: { message: 'Invalid gallery item ID.', code: 'INVALID_ID' },
      });
    }

    const { isActive } = req.body || {};
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({
        error: { message: 'isActive boolean value is required.', code: 'VALIDATION_ERROR' },
      });
    }

    const item = await GalleryItem.findByIdAndUpdate(
      id,
      { isActive },
      { new: true, runValidators: true },
    );

    if (!item) {
      return res.status(404).json({
        error: { message: 'Gallery item not found.', code: 'NOT_FOUND' },
      });
    }

    await recordAuditEvent({
      request: req,
      action: 'GALLERY_STATUS_TOGGLED',
      resourceType: 'gallery',
      resourceId: item._id.toString(),
      summary: `Gallery item "${item.title}" ${item.isActive ? 'activated' : 'deactivated'}.`,
      metadata: { isActive: item.isActive, category: item.category },
      success: true,
    });

    return res.status(200).json({
      success: true,
      item,
    });
  } catch (error) {
    console.error('[adminGallery] Error toggling gallery status:', error);
    return res.status(500).json({
      error: { message: 'Failed to update gallery item status.', code: 'STATUS_UPDATE_ERROR' },
    });
  }
}

/**
 * PATCH /api/admin/gallery/reorder
 * Reorder gallery items via { itemId, direction: 'up' | 'down' } or { orderedIds: [...] }.
 */
export async function reorderAdminGalleryItems(req, res) {
  try {
    const { itemId, direction, orderedIds } = req.body || {};

    if (Array.isArray(orderedIds) && orderedIds.length > 0) {
      const bulkOps = orderedIds.map((id, index) => ({
        updateOne: {
          filter: { _id: id },
          update: { $set: { sortOrder: index + 1 } },
        },
      }));
      await GalleryItem.bulkWrite(bulkOps);
      await recordAuditEvent({
        request: req,
        action: 'GALLERY_REORDERED',
        resourceType: 'gallery',
        summary: `Bulk reordered ${orderedIds.length} gallery items.`,
        metadata: { itemCount: orderedIds.length },
        success: true,
      });
      const updated = await GalleryItem.find({}).sort({ sortOrder: 1, createdAt: -1 }).lean();
      return res.status(200).json({ success: true, items: updated });
    }

    if (!itemId || !['up', 'down'].includes(direction)) {
      return res.status(400).json({
        error: {
          message: 'Provide either orderedIds array or itemId with direction ("up" or "down").',
          code: 'VALIDATION_ERROR',
        },
      });
    }

    const allItems = await GalleryItem.find({}).sort({ sortOrder: 1, createdAt: -1 });
    const currentIndex = allItems.findIndex((i) => i._id.toString() === itemId);
    if (currentIndex === -1) {
      return res.status(404).json({
        error: { message: 'Gallery item not found.', code: 'NOT_FOUND' },
      });
    }

    const swapIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (swapIndex < 0 || swapIndex >= allItems.length) {
      return res.status(200).json({ success: true, items: allItems });
    }

    // Normalize sequential sortOrder before swapping so gaps never block movement
    const reordered = [...allItems];
    const [moved] = reordered.splice(currentIndex, 1);
    reordered.splice(swapIndex, 0, moved);

    const bulkOps = reordered.map((doc, idx) => ({
      updateOne: {
        filter: { _id: doc._id },
        update: { $set: { sortOrder: idx + 1 } },
      },
    }));
    await GalleryItem.bulkWrite(bulkOps);

    await recordAuditEvent({
      request: req,
      action: 'GALLERY_REORDERED',
      resourceType: 'gallery',
      resourceId: itemId,
      summary: `Gallery item moved ${direction}.`,
      metadata: { direction },
      success: true,
    });

    const updated = await GalleryItem.find({}).sort({ sortOrder: 1, createdAt: -1 }).lean();
    return res.status(200).json({ success: true, items: updated });
  } catch (error) {
    console.error('[adminGallery] Error reordering gallery items:', error);
    return res.status(500).json({
      error: { message: 'Failed to reorder gallery items.', code: 'REORDER_ERROR' },
    });
  }
}
