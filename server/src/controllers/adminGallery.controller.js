import mongoose from 'mongoose';
import GalleryItem, {
  GALLERY_CATEGORIES,
  GALLERY_STORAGE_PROVIDERS,
  GALLERY_VIDEO_MIME_TYPES,
} from '../models/GalleryItem.js';
import { env } from '../config/env.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';
import {
  removeGalleryObject,
  removeGalleryVideoObject,
} from '../services/storage/galleryStorage.js';

const GALLERY_IDEMPOTENCY_TTL_MS = 60_000;
const recentCreateSubmissions = new Map();

function pruneRecentSubmissions(now = Date.now()) {
  for (const [key, entry] of recentCreateSubmissions.entries()) {
    if (now - entry.createdAt > GALLERY_IDEMPOTENCY_TTL_MS && !entry.pending) {
      recentCreateSubmissions.delete(key);
    }
  }
}

function isSafeMediaUrl(value, { allowRelativeUploads = true } = {}) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (allowRelativeUploads && trimmed.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeOptionalVideoInput({
  videoUrl,
  videoStorageProvider,
  videoStorageKey,
  videoMimeType,
  videoFileSize,
}) {
  const cleanUrl = typeof videoUrl === 'string' ? videoUrl.trim() : '';
  if (!cleanUrl) {
    return {
      videoUrl: '',
      videoStorageProvider: '',
      videoStorageKey: '',
      videoMimeType: '',
      videoFileSize: 0,
    };
  }

  if (!isSafeMediaUrl(cleanUrl)) {
    throw new Error('Video URL must be a valid HTTP(S) or stored upload URL.');
  }

  const cleanMime = typeof videoMimeType === 'string' ? videoMimeType.trim().toLowerCase() : '';
  if (cleanMime && !GALLERY_VIDEO_MIME_TYPES.includes(cleanMime)) {
    throw new Error('Unsupported video MIME type. Only MP4 and WebM are permitted.');
  }

  const cleanProvider = GALLERY_STORAGE_PROVIDERS.includes(videoStorageProvider)
    ? videoStorageProvider
    : cleanUrl.startsWith('/uploads/')
      ? 'local'
      : 'external_url';

  return {
    videoUrl: cleanUrl,
    videoStorageProvider: cleanProvider,
    videoStorageKey: typeof videoStorageKey === 'string' ? videoStorageKey.trim() : '',
    videoMimeType: cleanMime,
    videoFileSize: Math.max(0, Number(videoFileSize) || 0),
  };
}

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
 * POST /api/admin/gallery/upload-video
 * Upload an optional validated gallery video (MP4/WebM) to configured storage.
 */
export async function uploadAdminGalleryVideo(req, res) {
  if (!req.uploadedGalleryVideo) {
    return res.status(400).json({
      error: {
        message: 'No uploaded video found on request.',
        code: 'NO_FILE_UPLOADED',
      },
    });
  }

  await recordAuditEvent({
    request: req,
    action: 'GALLERY_VIDEO_UPLOADED',
    resourceType: 'gallery',
    summary: 'Uploaded optional gallery video.',
    metadata: {
      storageProvider: req.uploadedGalleryVideo.videoStorageProvider || env.galleryStorageProvider,
      videoMimeType: req.uploadedGalleryVideo.videoMimeType,
      videoFileSize: req.uploadedGalleryVideo.videoFileSize,
    },
    success: true,
  });

  return res.status(200).json({
    success: true,
    ...req.uploadedGalleryVideo,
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
 * Create a new gallery item. Rolls back newly uploaded image/video storage objects if MongoDB save fails.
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
    videoUrl = '',
    videoStorageProvider = '',
    videoStorageKey = '',
    videoMimeType = '',
    videoFileSize = 0,
    isActive = true,
    sortOrder,
  } = req.body || {};

  const idempotencyKeyRaw = req.get?.('x-idempotency-key') || req.body?.submissionKey || '';
  const idempotencyKey =
    typeof idempotencyKeyRaw === 'string' && idempotencyKeyRaw.trim()
      ? `${req.admin?._id?.toString() || 'anon'}:${idempotencyKeyRaw.trim()}`
      : '';

  if (idempotencyKey) {
    pruneRecentSubmissions();
    const existingEntry = recentCreateSubmissions.get(idempotencyKey);
    if (existingEntry) {
      if (existingEntry.pending) {
        return res.status(409).json({
          error: {
            message: 'This gallery submission is already being processed.',
            code: 'DUPLICATE_SUBMISSION_IN_PROGRESS',
          },
        });
      }
      return res.status(200).json({
        success: true,
        duplicate: true,
        item: existingEntry.item,
      });
    }
    recentCreateSubmissions.set(idempotencyKey, {
      pending: true,
      createdAt: Date.now(),
    });
  }

  const rollbackUploadsIfNeeded = async () => {
    const cleanups = [];
    if (storageKey && ['supabase', 'local'].includes(storageProvider)) {
      cleanups.push(removeGalleryObject({ storageProvider, storageKey }));
    }
    if (videoStorageKey && ['supabase', 'local'].includes(videoStorageProvider)) {
      cleanups.push(
        removeGalleryVideoObject({
          storageProvider: videoStorageProvider,
          storageKey: videoStorageKey,
        }),
      );
    }
    if (cleanups.length > 0) {
      await Promise.all(cleanups);
    }
  };

  try {
    if (!title || typeof title !== 'string' || !title.trim()) {
      await rollbackUploadsIfNeeded();
      if (idempotencyKey) recentCreateSubmissions.delete(idempotencyKey);
      return res.status(400).json({
        error: { message: 'Gallery item title is required.', code: 'VALIDATION_ERROR' },
      });
    }

    if (!category || !GALLERY_CATEGORIES.includes(category)) {
      await rollbackUploadsIfNeeded();
      if (idempotencyKey) recentCreateSubmissions.delete(idempotencyKey);
      return res.status(400).json({
        error: {
          message: `Category must be one of: ${GALLERY_CATEGORIES.join(', ')}.`,
          code: 'VALIDATION_ERROR',
        },
      });
    }

    if (!imageUrl || typeof imageUrl !== 'string' || !imageUrl.trim()) {
      await rollbackUploadsIfNeeded();
      if (idempotencyKey) recentCreateSubmissions.delete(idempotencyKey);
      return res.status(400).json({
        error: { message: 'Image URL is required.', code: 'VALIDATION_ERROR' },
      });
    }

    const normalizedVideo = normalizeOptionalVideoInput({
      videoUrl,
      videoStorageProvider,
      videoStorageKey,
      videoMimeType,
      videoFileSize,
    });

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
      ...normalizedVideo,
      isActive: Boolean(isActive),
      sortOrder: resolvedSortOrder,
    });

    if (idempotencyKey) {
      recentCreateSubmissions.set(idempotencyKey, {
        pending: false,
        createdAt: Date.now(),
        item,
      });
    }

    await recordAuditEvent({
      request: req,
      action: 'GALLERY_ITEM_CREATED',
      resourceType: 'gallery',
      resourceId: item._id.toString(),
      summary: `Gallery item "${item.title}" created.`,
      metadata: {
        category: item.category,
        storageProvider: item.storageProvider,
        hasVideo: Boolean(item.videoUrl),
        isActive: item.isActive,
      },
      success: true,
    });

    return res.status(201).json({
      success: true,
      item,
    });
  } catch (error) {
    if (idempotencyKey) recentCreateSubmissions.delete(idempotencyKey);
    await rollbackUploadsIfNeeded();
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
 * Handles safe image and optional video replacement/removal:
 *  - Never deletes old image or video storage objects until MongoDB update succeeds.
 *  - If MongoDB update fails after new uploads, cleans up only the newly uploaded objects.
 *  - Replacing or removing a video never deletes the existing image object.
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
  const incomingVideoStorageKey =
    typeof body.videoStorageKey === 'string' ? body.videoStorageKey.trim() : undefined;
  const incomingVideoStorageProvider = body.videoStorageProvider;

  let existing = null;
  let newImageUploadWasSupplied = false;
  let newVideoUploadWasSupplied = false;

  const cleanupNewUploads = async () => {
    const ops = [];
    if (newImageUploadWasSupplied && incomingStorageKey) {
      ops.push(
        removeGalleryObject({
          storageProvider: incomingStorageProvider,
          storageKey: incomingStorageKey,
        }),
      );
    }
    if (newVideoUploadWasSupplied && incomingVideoStorageKey) {
      ops.push(
        removeGalleryVideoObject({
          storageProvider: incomingVideoStorageProvider,
          storageKey: incomingVideoStorageKey,
        }),
      );
    }
    if (ops.length > 0) await Promise.all(ops);
  };

  try {
    existing = await GalleryItem.findById(id);
    if (!existing) {
      const missingOps = [];
      if (incomingStorageKey && ['supabase', 'local'].includes(incomingStorageProvider)) {
        missingOps.push(
          removeGalleryObject({
            storageProvider: incomingStorageProvider,
            storageKey: incomingStorageKey,
          }),
        );
      }
      if (incomingVideoStorageKey && ['supabase', 'local'].includes(incomingVideoStorageProvider)) {
        missingOps.push(
          removeGalleryVideoObject({
            storageProvider: incomingVideoStorageProvider,
            storageKey: incomingVideoStorageKey,
          }),
        );
      }
      if (missingOps.length > 0) await Promise.all(missingOps);

      return res.status(404).json({
        error: { message: 'Gallery item not found.', code: 'NOT_FOUND' },
      });
    }

    const oldStorageProvider = existing.storageProvider;
    const oldStorageKey = existing.storageKey;
    const oldImageUrl = existing.imageUrl;

    const oldVideoStorageProvider = existing.videoStorageProvider;
    const oldVideoStorageKey = existing.videoStorageKey;
    const oldVideoUrl = existing.videoUrl;

    newImageUploadWasSupplied = Boolean(
      incomingStorageKey &&
        incomingStorageKey !== oldStorageKey &&
        ['supabase', 'local'].includes(incomingStorageProvider),
    );

    newVideoUploadWasSupplied = Boolean(
      incomingVideoStorageKey &&
        incomingVideoStorageKey !== oldVideoStorageKey &&
        ['supabase', 'local'].includes(incomingVideoStorageProvider),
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

    // Handle optional video update / removal without disturbing image fields
    if (body.removeVideo === true || body.videoUrl === '') {
      existing.videoUrl = '';
      existing.videoStorageProvider = '';
      existing.videoStorageKey = '';
      existing.videoMimeType = '';
      existing.videoFileSize = 0;
    } else if (body.videoUrl !== undefined) {
      const normalizedVideo = normalizeOptionalVideoInput({
        videoUrl: body.videoUrl,
        videoStorageProvider: body.videoStorageProvider,
        videoStorageKey: body.videoStorageKey,
        videoMimeType: body.videoMimeType,
        videoFileSize: body.videoFileSize,
      });
      existing.videoUrl = normalizedVideo.videoUrl;
      existing.videoStorageProvider = normalizedVideo.videoStorageProvider;
      existing.videoStorageKey = normalizedVideo.videoStorageKey;
      existing.videoMimeType = normalizedVideo.videoMimeType;
      existing.videoFileSize = normalizedVideo.videoFileSize;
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

    // Only after MongoDB update succeeds, remove old image if image was replaced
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

    // Only after MongoDB update succeeds, remove old video if video was replaced or removed
    const videoWasReplacedOrRemoved =
      oldVideoStorageKey &&
      ['supabase', 'local'].includes(oldVideoStorageProvider) &&
      (existing.videoStorageKey !== oldVideoStorageKey || existing.videoUrl !== oldVideoUrl);

    if (videoWasReplacedOrRemoved) {
      await removeGalleryVideoObject({
        storageProvider: oldVideoStorageProvider,
        storageKey: oldVideoStorageKey,
      });
    }

    await recordAuditEvent({
      request: req,
      action: 'GALLERY_ITEM_UPDATED',
      resourceType: 'gallery',
      resourceId: existing._id.toString(),
      summary: `Gallery item "${existing.title}" updated.`,
      metadata: {
        category: existing.category,
        storageProvider: existing.storageProvider,
        hasVideo: Boolean(existing.videoUrl),
        isActive: existing.isActive,
      },
      success: true,
    });

    return res.status(200).json({
      success: true,
      item: existing,
    });
  } catch (error) {
    await cleanupNewUploads();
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
 * DELETE /api/admin/gallery/:id
 * Permanently delete a gallery item and clean up its associated image & optional video
 * strictly after the MongoDB deletion succeeds.
 */
export async function deleteAdminGalleryItem(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: { message: 'Invalid gallery item ID.', code: 'INVALID_ID' },
      });
    }

    const existing = await GalleryItem.findById(id).lean();
    if (!existing) {
      return res.status(404).json({
        error: { message: 'Gallery item not found.', code: 'NOT_FOUND' },
      });
    }

    // Delete MongoDB record first so storage is never deleted if DB fails
    await GalleryItem.deleteOne({ _id: existing._id });

    // Best-effort post-deletion cleanup for both stored image and optional video
    const cleanupPromises = [];
    if (existing.storageKey && ['supabase', 'local'].includes(existing.storageProvider)) {
      cleanupPromises.push(
        removeGalleryObject({
          storageProvider: existing.storageProvider,
          storageKey: existing.storageKey,
        }),
      );
    }
    if (existing.videoStorageKey && ['supabase', 'local'].includes(existing.videoStorageProvider)) {
      cleanupPromises.push(
        removeGalleryVideoObject({
          storageProvider: existing.videoStorageProvider,
          storageKey: existing.videoStorageKey,
        }),
      );
    }
    if (cleanupPromises.length > 0) {
      await Promise.all(cleanupPromises);
    }

    await recordAuditEvent({
      request: req,
      action: 'GALLERY_ITEM_DELETED',
      resourceType: 'gallery',
      resourceId: existing._id.toString(),
      summary: `Gallery item "${existing.title}" permanently deleted.`,
      metadata: {
        category: existing.category,
        hadVideo: Boolean(existing.videoUrl),
      },
      success: true,
    });

    return res.status(200).json({
      success: true,
      deletedId: existing._id.toString(),
    });
  } catch (error) {
    console.error('[adminGallery] Error deleting gallery item:', error);
    return res.status(500).json({
      error: { message: 'Failed to delete gallery item.', code: 'GALLERY_DELETE_ERROR' },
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
