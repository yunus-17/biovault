import mongoose from 'mongoose';
import Service, { SERVICE_CATEGORIES, slugifyServiceName } from '../models/Service.js';
import Booking from '../models/Booking.js';
import { env } from '../config/env.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';
import { removeMediaObject } from '../services/storage/mediaStorage.js';
import { sanitizeString } from '../utils/sanitize.js';

const SERVICE_STORAGE_PROVIDERS = ['local', 'supabase', 'external_url', ''];

function inferServiceStorageProvider(rawProvider, imageUrl, storageKey) {
  if (rawProvider !== undefined && SERVICE_STORAGE_PROVIDERS.includes(rawProvider)) {
    return rawProvider;
  }
  if (storageKey && String(storageKey).startsWith('services/')) {
    return 'supabase';
  }
  if (typeof imageUrl === 'string' && imageUrl.startsWith('/uploads/')) {
    return 'local';
  }
  if (typeof imageUrl === 'string' && /^https?:\/\//i.test(imageUrl)) {
    return 'external_url';
  }
  return '';
}

export function createAdminServiceHandlers(deps = {}) {
  const ServiceModel = deps.models?.Service || Service;
  const BookingModel = deps.models?.Booking || Booking;
  const mediaRemover = deps.removeMediaObject || removeMediaObject;
  const auditWriter = deps.recordAuditEvent || recordAuditEvent;

  /**
   * Build query to locate service by MongoDB ObjectId or URL slug.
   */
  function buildServiceQuery(idOrSlug) {
    const trimmed = String(idOrSlug || '').trim();
    if (mongoose.Types.ObjectId.isValid(trimmed)) {
      return { $or: [{ _id: trimmed }, { slug: trimmed }] };
    }
    return { slug: trimmed.toLowerCase() };
  }

  /**
   * List all services for the admin portal with search, category filtering, and status filtering.
   * Returns all services ordered by sortOrder ascending.
   */
  async function listAdminServices(request, response, next) {
    try {
      const { search, category, status } = request.query;

      const filter = {};

      if (status === 'active') {
        filter.isActive = true;
      } else if (status === 'inactive') {
        filter.isActive = false;
      }

      if (category && category !== 'All') {
        if (SERVICE_CATEGORIES.includes(category)) {
          filter.category = category;
        }
      }

      if (search && typeof search === 'string' && search.trim()) {
        const sanitized = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const searchRegex = new RegExp(sanitized, 'i');
        filter.$or = [
          { name: searchRegex },
          { slug: searchRegex },
          { category: searchRegex },
          { shortDescription: searchRegex },
        ];
      }

      const [services, totalAll, totalActive, totalInactive] = await Promise.all([
        ServiceModel.find(filter)
          .sort({ sortOrder: 1, name: 1 })
          .select('-__v')
          .lean(),
        ServiceModel.countDocuments({}),
        ServiceModel.countDocuments({ isActive: true }),
        ServiceModel.countDocuments({ isActive: false }),
      ]);

      const categoryCountsRaw = await ServiceModel.aggregate([
        { $group: { _id: '$category', count: { $sum: 1 } } },
      ]);
      const categoryCounts = {};
      for (const cat of SERVICE_CATEGORIES) {
        const found = categoryCountsRaw.find((c) => c._id === cat);
        categoryCounts[cat] = found ? found.count : 0;
      }

      return response.status(200).json({
        services,
        total: services.length,
        counts: {
          all: totalAll,
          active: totalActive,
          inactive: totalInactive,
          byCategory: categoryCounts,
        },
        categories: SERVICE_CATEGORIES,
        storageProvider: env.serviceStorageProvider,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get single service details by ID or slug.
   */
  async function getAdminServiceById(request, response, next) {
    try {
      const { id } = request.params;
      const query = buildServiceQuery(id);

      const service = await ServiceModel.findOne(query).select('-__v').lean();
      if (!service) {
        return response.status(404).json({
          error: {
            message: `Service not found for ID or slug "${id}".`,
            code: 'SERVICE_NOT_FOUND',
          },
        });
      }

      return response.status(200).json({ service });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Create a new service in the catalogue.
   * Rolls back newly uploaded Supabase object if validation or DB write fails.
   */
  async function createAdminService(request, response, next) {
    const incomingStorageKey = sanitizeString(request.body?.storageKey || '', 500);
    const incomingImage = sanitizeString(request.body?.image || '', 1000);
    const incomingStorageProvider = inferServiceStorageProvider(
      request.body?.storageProvider,
      incomingImage,
      incomingStorageKey,
    );

    const rollbackUploadedImage = async () => {
      if (incomingStorageProvider === 'supabase' && incomingStorageKey) {
        await mediaRemover({
          storageProvider: 'supabase',
          storageKey: incomingStorageKey,
          folder: 'services',
        });
      }
    };

    try {
      const rawName = request.body?.name;
      const rawCategory = request.body?.category;
      const rawSlug = request.body?.slug;

      if (!rawName || typeof rawName !== 'string' || !rawName.trim()) {
        await rollbackUploadedImage();
        return response.status(400).json({
          error: {
            message: 'Service name is required.',
            code: 'SERVICE_NAME_REQUIRED',
          },
        });
      }

      const name = sanitizeString(rawName, 140);
      const category = sanitizeString(rawCategory, 100);

      if (!SERVICE_CATEGORIES.includes(category)) {
        await rollbackUploadedImage();
        return response.status(400).json({
          error: {
            message: `Invalid service category. Must be one of: ${SERVICE_CATEGORIES.join(', ')}`,
            code: 'INVALID_CATEGORY',
          },
        });
      }

      const slug = slugifyServiceName(rawSlug || name);
      if (!slug) {
        await rollbackUploadedImage();
        return response.status(400).json({
          error: {
            message: 'Could not generate a valid URL slug from the provided name.',
            code: 'INVALID_SLUG',
          },
        });
      }

      const existingSlug = await ServiceModel.findOne({ slug }).lean();
      if (existingSlug) {
        await rollbackUploadedImage();
        return response.status(409).json({
          error: {
            message: `A service with slug "${slug}" already exists. Please choose a unique name or slug.`,
            code: 'DUPLICATE_SLUG',
          },
        });
      }

      const rawPriceStatus = request.body?.priceStatus;
      const priceStatus = ['confirmed', 'indicative', 'quote_only'].includes(rawPriceStatus)
        ? rawPriceStatus
        : 'quote_only';

      let price = null;
      if (priceStatus === 'quote_only') {
        price = null;
      } else {
        if (request.body?.price === undefined || request.body?.price === null || request.body?.price === '') {
          await rollbackUploadedImage();
          return response.status(400).json({
            error: {
              message: `${priceStatus === 'confirmed' ? 'Confirmed' : 'Indicative'} price requires a valid positive amount.`,
              code: 'PRICE_REQUIRED',
            },
          });
        }
        const parsedPrice = Number(request.body.price);
        if (isNaN(parsedPrice) || parsedPrice <= 0) {
          await rollbackUploadedImage();
          return response.status(400).json({
            error: {
              message: `${priceStatus === 'confirmed' ? 'Confirmed' : 'Indicative'} price requires a valid positive amount.`,
              code: 'INVALID_PRICE',
            },
          });
        }
        price = Math.round(parsedPrice * 100) / 100;
      }

      const priceUnit = sanitizeString(request.body?.priceUnit || '', 100);
      const shortDescription = sanitizeString(request.body?.shortDescription || '', 300);
      const fullDescription = sanitizeString(request.body?.fullDescription || '', 3000);
      const methodology = sanitizeString(request.body?.methodology || '', 1500);
      const workflow = sanitizeString(request.body?.workflow || '', 1500);
      const sampleRequirements = sanitizeString(request.body?.sampleRequirements || '', 800);
      const deliverables = sanitizeString(request.body?.deliverables || '', 800);
      const turnaroundLabel = sanitizeString(request.body?.turnaroundLabel || '', 100);
      const turnaroundDays =
        request.body?.turnaroundDays !== undefined && request.body?.turnaroundDays !== null && request.body?.turnaroundDays !== ''
          ? Math.max(1, parseInt(request.body.turnaroundDays, 10))
          : null;

      const imageAlt = sanitizeString(request.body?.imageAlt || `${name} biological service illustration`, 200);
      const images = Array.isArray(request.body?.images)
        ? request.body.images.map((img) => sanitizeString(img, 1000)).filter(Boolean)
        : incomingImage ? [incomingImage] : [];
      const finalImage = incomingImage || (images.length > 0 ? images[0] : '');

      const isActive = request.body?.isActive !== false;

      let sortOrder = 0;
      if (request.body?.sortOrder !== undefined && Number.isFinite(Number(request.body.sortOrder))) {
        sortOrder = Number(request.body.sortOrder);
      } else {
        const highestOrder = await ServiceModel.findOne().sort({ sortOrder: -1 }).select('sortOrder').lean();
        sortOrder = (highestOrder?.sortOrder || 0) + 1;
      }

      const created = await ServiceModel.create({
        name,
        slug,
        category,
        shortDescription,
        fullDescription,
        methodology,
        workflow,
        sampleRequirements,
        deliverables,
        description: shortDescription,
        descriptionStatus: shortDescription ? 'verified' : 'pending',
        price,
        currency: 'INR',
        priceUnit,
        priceStatus,
        turnaroundDays,
        turnaroundLabel,
        turnaroundIsEstimate: request.body?.turnaroundIsEstimate !== false,
        images,
        image: finalImage,
        imageAlt,
        storageProvider: finalImage ? incomingStorageProvider : '',
        storageKey: finalImage ? incomingStorageKey : '',
        imageMimeType: finalImage ? sanitizeString(request.body?.imageMimeType || request.body?.mimeType || '', 64) : '',
        imageFileSize: finalImage ? (Number(request.body?.imageFileSize ?? request.body?.fileSize) || 0) : 0,
        isActive,
        sortOrder,
      });

      await auditWriter({
        request,
        action: 'SERVICE_CREATED',
        resourceType: 'service',
        resourceId: created._id.toString(),
        summary: `Service "${created.name}" created.`,
        metadata: {
          category: created.category,
          slug: created.slug,
          isActive: created.isActive,
          storageProvider: created.storageProvider || undefined,
        },
        success: true,
      });

      return response.status(201).json({
        message: `Service "${created.name}" created successfully.`,
        service: created,
      });
    } catch (error) {
      await rollbackUploadedImage();
      if (error?.code === 11000) {
        return response.status(409).json({
          error: {
            message: 'A service with this slug already exists.',
            code: 'DUPLICATE_SLUG',
          },
        });
      }
      next(error);
    }
  }

  /**
   * Update an existing service with safe image replacement & post-commit cleanup.
   * Never deletes old storage objects until MongoDB update succeeds, and never
   * automatically deletes existing local disk files.
   */
  async function updateAdminService(request, response, next) {
    const incomingStorageKey =
      request.body?.storageKey !== undefined
        ? sanitizeString(request.body.storageKey, 500)
        : undefined;
    const incomingStorageProvider = request.body?.storageProvider;

    let existingService = null;
    let newSupabaseUploadSupplied = false;

    const rollbackNewSupabaseUpload = async () => {
      if (newSupabaseUploadSupplied && incomingStorageKey) {
        await mediaRemover({
          storageProvider: 'supabase',
          storageKey: incomingStorageKey,
          folder: 'services',
        });
      }
    };

    try {
      const { id } = request.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        if (incomingStorageProvider === 'supabase' && incomingStorageKey) {
          await mediaRemover({
            storageProvider: 'supabase',
            storageKey: incomingStorageKey,
            folder: 'services',
          });
        }
        return response.status(400).json({
          error: { message: 'Invalid service ID format.', code: 'INVALID_SERVICE_ID' },
        });
      }

      existingService = await ServiceModel.findById(id);
      if (!existingService) {
        if (incomingStorageProvider === 'supabase' && incomingStorageKey) {
          await mediaRemover({
            storageProvider: 'supabase',
            storageKey: incomingStorageKey,
            folder: 'services',
          });
        }
        return response.status(404).json({
          error: { message: 'Service not found.', code: 'SERVICE_NOT_FOUND' },
        });
      }

      const oldStorageProvider = existingService.storageProvider || '';
      const oldStorageKey = existingService.storageKey || '';
      const oldImage = existingService.image || '';

      newSupabaseUploadSupplied = Boolean(
        incomingStorageKey &&
          incomingStorageKey !== oldStorageKey &&
          incomingStorageProvider === 'supabase',
      );

      const updates = {};

      if (request.body?.name !== undefined) {
        const name = sanitizeString(request.body.name, 140);
        if (!name) {
          await rollbackNewSupabaseUpload();
          return response.status(400).json({
            error: { message: 'Service name cannot be empty.', code: 'INVALID_NAME' },
          });
        }
        updates.name = name;
      }

      if (request.body?.slug !== undefined) {
        const slug = slugifyServiceName(request.body.slug);
        if (!slug) {
          await rollbackNewSupabaseUpload();
          return response.status(400).json({
            error: { message: 'Service slug cannot be empty.', code: 'INVALID_SLUG' },
          });
        }
        const duplicate = await ServiceModel.findOne({ slug, _id: { $ne: id } }).lean();
        if (duplicate) {
          await rollbackNewSupabaseUpload();
          return response.status(409).json({
            error: {
              message: `Another service is already using the slug "${slug}".`,
              code: 'DUPLICATE_SLUG',
            },
          });
        }
        updates.slug = slug;
      }

      if (request.body?.category !== undefined) {
        const category = sanitizeString(request.body.category, 100);
        if (!SERVICE_CATEGORIES.includes(category)) {
          await rollbackNewSupabaseUpload();
          return response.status(400).json({
            error: {
              message: `Invalid service category. Must be one of: ${SERVICE_CATEGORIES.join(', ')}`,
              code: 'INVALID_CATEGORY',
            },
          });
        }
        updates.category = category;
      }

      if (request.body?.priceStatus !== undefined) {
        const priceStatus = request.body.priceStatus;
        if (!['confirmed', 'indicative', 'quote_only'].includes(priceStatus)) {
          await rollbackNewSupabaseUpload();
          return response.status(400).json({
            error: {
              message: 'Invalid price status. Must be confirmed, indicative, or quote_only.',
              code: 'INVALID_PRICE_STATUS',
            },
          });
        }
        updates.priceStatus = priceStatus;
        if (priceStatus === 'quote_only') {
          updates.price = null;
        }
      }

      if (request.body?.price !== undefined) {
        const targetStatus = updates.priceStatus || existingService.priceStatus;
        if (targetStatus === 'quote_only') {
          updates.price = null;
        } else if (request.body.price === null || request.body.price === '') {
          await rollbackNewSupabaseUpload();
          return response.status(400).json({
            error: {
              message: `${targetStatus === 'confirmed' ? 'Confirmed' : 'Indicative'} price requires a valid positive amount.`,
              code: 'PRICE_REQUIRED',
            },
          });
        } else {
          const parsed = Number(request.body.price);
          if (isNaN(parsed) || parsed <= 0) {
            await rollbackNewSupabaseUpload();
            return response.status(400).json({
              error: {
                message: `${targetStatus === 'confirmed' ? 'Confirmed' : 'Indicative'} price requires a valid positive amount.`,
                code: 'INVALID_PRICE',
              },
            });
          }
          updates.price = Math.round(parsed * 100) / 100;
        }
      }

      if (request.body?.priceUnit !== undefined) {
        updates.priceUnit = sanitizeString(request.body.priceUnit, 100);
      }

      const textFields = [
        'shortDescription',
        'fullDescription',
        'methodology',
        'workflow',
        'sampleRequirements',
        'deliverables',
        'turnaroundLabel',
        'imageAlt',
      ];

      for (const field of textFields) {
        if (request.body?.[field] !== undefined) {
          updates[field] = sanitizeString(request.body[field], 3000);
        }
      }

      if (request.body?.image !== undefined) {
        updates.image = sanitizeString(request.body.image, 3000);
      }

      if (updates.shortDescription) {
        updates.description = updates.shortDescription;
        updates.descriptionStatus = 'verified';
      }

      if (request.body?.turnaroundDays !== undefined) {
        updates.turnaroundDays =
          request.body.turnaroundDays !== null && request.body.turnaroundDays !== ''
            ? Math.max(1, parseInt(request.body.turnaroundDays, 10))
            : null;
      }

      if (request.body?.turnaroundIsEstimate !== undefined) {
        updates.turnaroundIsEstimate = Boolean(request.body.turnaroundIsEstimate);
      }

      if (request.body?.isActive !== undefined) {
        updates.isActive = Boolean(request.body.isActive);
      }

      if (request.body?.sortOrder !== undefined) {
        const sortNum = Number(request.body.sortOrder);
        if (!Number.isFinite(sortNum)) {
          await rollbackNewSupabaseUpload();
          return response.status(400).json({
            error: { message: 'sortOrder must be a valid number.', code: 'INVALID_SORT_ORDER' },
          });
        }
        updates.sortOrder = sortNum;
      }

      if (Array.isArray(request.body?.images)) {
        updates.images = request.body.images.map((img) => sanitizeString(img, 1000)).filter(Boolean);
        if (!updates.image && updates.images.length > 0) {
          updates.image = updates.images[0];
        }
      } else if (updates.image !== undefined) {
        updates.images = updates.image ? [updates.image] : [];
      }

      if (incomingStorageKey !== undefined) {
        updates.storageKey = incomingStorageKey;
      } else if (updates.image !== undefined && updates.image !== oldImage) {
        updates.storageKey = '';
      }

      if (incomingStorageProvider !== undefined && SERVICE_STORAGE_PROVIDERS.includes(incomingStorageProvider)) {
        updates.storageProvider = incomingStorageProvider;
      } else if (updates.image !== undefined && updates.image !== oldImage) {
        updates.storageProvider = inferServiceStorageProvider(
          undefined,
          updates.image,
          updates.storageKey,
        );
      }

      if (updates.image === '') {
        updates.storageProvider = '';
        updates.storageKey = '';
        updates.imageMimeType = '';
        updates.imageFileSize = 0;
      } else {
        if (request.body?.imageMimeType !== undefined || request.body?.mimeType !== undefined) {
          updates.imageMimeType = sanitizeString(request.body.imageMimeType ?? request.body.mimeType, 64);
        }
        if (request.body?.imageFileSize !== undefined || request.body?.fileSize !== undefined) {
          updates.imageFileSize = Number(request.body.imageFileSize ?? request.body.fileSize) || 0;
        }
      }

      // Persist MongoDB update first
      const updated = await ServiceModel.findByIdAndUpdate(id, updates, {
        new: true,
        runValidators: true,
      })
        .select('-__v')
        .lean();

      // Strictly after DB update succeeds, clean up replaced Supabase object (never touch local disk files)
      const shouldCleanOldSupabase =
        oldStorageProvider === 'supabase' &&
        oldStorageKey &&
        ((updated.storageKey || '') !== oldStorageKey || (updated.image || '') !== oldImage);

      if (shouldCleanOldSupabase) {
        await mediaRemover({
          storageProvider: 'supabase',
          storageKey: oldStorageKey,
          folder: 'services',
        });
      }

      await auditWriter({
        request,
        action: 'SERVICE_UPDATED',
        resourceType: 'service',
        resourceId: id,
        summary: `Service "${updated.name}" updated.`,
        metadata: {
          fieldsUpdated: Object.keys(updates),
          slug: updated.slug,
          storageProvider: updated.storageProvider || undefined,
        },
        success: true,
      });

      return response.status(200).json({
        message: `Service "${updated.name}" updated successfully.`,
        service: updated,
      });
    } catch (error) {
      await rollbackNewSupabaseUpload();
      next(error);
    }
  }

  /**
   * Toggle active/inactive status of a service.
   */
  async function toggleAdminServiceStatus(request, response, next) {
    try {
      const { id } = request.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return response.status(400).json({
          error: { message: 'Invalid service ID format.', code: 'INVALID_SERVICE_ID' },
        });
      }

      if (typeof request.body?.isActive !== 'boolean') {
        return response.status(400).json({
          error: { message: 'Field "isActive" must be a boolean.', code: 'INVALID_STATUS_PAYLOAD' },
        });
      }

      const service = await ServiceModel.findByIdAndUpdate(
        id,
        { isActive: request.body.isActive },
        { new: true },
      )
        .select('-__v')
        .lean();

      if (!service) {
        return response.status(404).json({
          error: { message: 'Service not found.', code: 'SERVICE_NOT_FOUND' },
        });
      }

      const statusWord = service.isActive ? 'activated' : 'deactivated';

      await auditWriter({
        request,
        action: 'SERVICE_STATUS_TOGGLED',
        resourceType: 'service',
        resourceId: id,
        summary: `Service "${service.name}" ${statusWord}.`,
        metadata: { isActive: service.isActive, slug: service.slug },
        success: true,
      });

      return response.status(200).json({
        message: `Service "${service.name}" ${statusWord} successfully.`,
        service,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Permanently delete an unreferenced service and clean up its Supabase storage object
   * only after MongoDB deletion succeeds. Never removes local disk files automatically.
   */
  async function deleteAdminService(request, response, next) {
    try {
      const { id } = request.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return response.status(400).json({
          error: { message: 'Invalid service ID format.', code: 'INVALID_SERVICE_ID' },
        });
      }

      const existing = await ServiceModel.findById(id).lean();
      if (!existing) {
        return response.status(404).json({
          error: { message: 'Service not found.', code: 'SERVICE_NOT_FOUND' },
        });
      }

      const referencedByBooking = await BookingModel.exists({
        $or: [{ serviceId: id }, { 'services.serviceId': id }],
      });
      if (referencedByBooking) {
        return response.status(409).json({
          error: {
            message:
              'Services referenced by existing bookings cannot be permanently deleted. Deactivate the service instead.',
            code: 'SERVICE_IN_USE',
          },
        });
      }

      const deleted = await ServiceModel.findByIdAndDelete(id).lean();
      if (!deleted) {
        return response.status(404).json({
          error: { message: 'Service not found.', code: 'SERVICE_NOT_FOUND' },
        });
      }

      if (deleted.storageProvider === 'supabase' && deleted.storageKey) {
        await mediaRemover({
          storageProvider: 'supabase',
          storageKey: deleted.storageKey,
          folder: 'services',
        });
      }

      await auditWriter({
        request,
        action: 'SERVICE_DELETED',
        resourceType: 'service',
        resourceId: id,
        summary: `Service "${deleted.name}" deleted.`,
        metadata: { slug: deleted.slug, storageProvider: deleted.storageProvider || undefined },
        success: true,
      });

      return response.status(200).json({
        message: `Service "${deleted.name}" deleted successfully.`,
        deletedId: id,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Reorder services:
   * 1. Single service move up / down: { serviceId, direction: 'up' | 'down' }
   * 2. Bulk ordered array: { serviceIds: [id1, id2, ...] }
   */
  async function reorderAdminServices(request, response, next) {
    try {
      const { serviceId, direction } = request.body || {};
      if (serviceId && (direction === 'up' || direction === 'down')) {
        if (!mongoose.Types.ObjectId.isValid(serviceId)) {
          return response.status(400).json({
            error: { message: 'Invalid serviceId.', code: 'INVALID_ID' },
          });
        }

        const allServices = await ServiceModel.find({}).sort({ sortOrder: 1, _id: 1 });
        const currentIndex = allServices.findIndex((s) => s._id.toString() === serviceId);

        if (currentIndex === -1) {
          return response.status(404).json({
            error: { message: 'Service not found in catalogue.', code: 'SERVICE_NOT_FOUND' },
          });
        }

        const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
        if (targetIndex < 0 || targetIndex >= allServices.length) {
          return response.status(200).json({
            message: 'Service is already at the boundary.',
            services: allServices,
          });
        }

        const currentService = allServices[currentIndex];
        const adjacentService = allServices[targetIndex];

        const tempOrder = currentService.sortOrder;
        currentService.sortOrder = adjacentService.sortOrder;
        adjacentService.sortOrder = tempOrder;

        if (currentService.sortOrder === adjacentService.sortOrder) {
          if (direction === 'up') {
            currentService.sortOrder = Math.max(1, adjacentService.sortOrder - 1);
          } else {
            currentService.sortOrder = adjacentService.sortOrder + 1;
          }
        }

        await Promise.all([currentService.save(), adjacentService.save()]);

        await auditWriter({
          request,
          action: 'SERVICE_REORDERED',
          resourceType: 'service',
          resourceId: serviceId,
          summary: `Service "${currentService.name}" moved ${direction}.`,
          metadata: { direction },
          success: true,
        });

        const refreshed = await ServiceModel.find({}).sort({ sortOrder: 1, name: 1 }).select('-__v').lean();
        return response.status(200).json({
          message: `Service "${currentService.name}" moved ${direction} successfully.`,
          services: refreshed,
        });
      }

      const { serviceIds } = request.body || {};
      if (Array.isArray(serviceIds) && serviceIds.length > 0) {
        const bulkOps = serviceIds.map((id, index) => ({
          updateOne: {
            filter: { _id: id },
            update: { $set: { sortOrder: index + 1 } },
          },
        }));

        await ServiceModel.bulkWrite(bulkOps);

        await auditWriter({
          request,
          action: 'SERVICE_REORDERED',
          resourceType: 'service',
          summary: `Bulk reordered ${serviceIds.length} services.`,
          metadata: { itemCount: serviceIds.length },
          success: true,
        });

        const refreshed = await ServiceModel.find({}).sort({ sortOrder: 1, name: 1 }).select('-__v').lean();
        return response.status(200).json({
          message: 'Services reordered successfully.',
          services: refreshed,
        });
      }

      return response.status(400).json({
        error: {
          message: 'Invalid reorder payload. Provide either { serviceId, direction: "up"|"down" } or { serviceIds: [...] }.',
          code: 'INVALID_REORDER_PAYLOAD',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Handle direct device image upload for service imagery.
   */
  async function uploadServiceImage(request, response) {
    if (!request.uploadedImage) {
      return response.status(400).json({
        error: {
          message: 'No image was processed.',
          code: 'IMAGE_PROCESS_FAILED',
        },
      });
    }

    await auditWriter({
      request,
      action: 'SERVICE_IMAGE_UPLOADED',
      resourceType: 'service',
      summary: 'Uploaded service image.',
      metadata: {
        storageProvider: request.uploadedImage.storageProvider || env.serviceStorageProvider,
      },
      success: true,
    });

    return response.status(200).json({
      message: 'Service image uploaded successfully.',
      imageUrl: request.uploadedImage.url,
      url: request.uploadedImage.url,
      filename: request.uploadedImage.filename,
      storageProvider: request.uploadedImage.storageProvider,
      storageKey: request.uploadedImage.storageKey,
      originalName: request.uploadedImage.originalName,
      size: request.uploadedImage.size,
      fileSize: request.uploadedImage.fileSize,
      originalSize: request.uploadedImage.originalSize,
      width: request.uploadedImage.width,
      height: request.uploadedImage.height,
      mimeType: request.uploadedImage.mimeType,
    });
  }

  return {
    listAdminServices,
    getAdminServiceById,
    createAdminService,
    updateAdminService,
    toggleAdminServiceStatus,
    deleteAdminService,
    reorderAdminServices,
    uploadServiceImage,
  };
}

const defaultHandlers = createAdminServiceHandlers();

export const listAdminServices = defaultHandlers.listAdminServices;
export const getAdminServiceById = defaultHandlers.getAdminServiceById;
export const createAdminService = defaultHandlers.createAdminService;
export const updateAdminService = defaultHandlers.updateAdminService;
export const toggleAdminServiceStatus = defaultHandlers.toggleAdminServiceStatus;
export const deleteAdminService = defaultHandlers.deleteAdminService;
export const reorderAdminServices = defaultHandlers.reorderAdminServices;
export const uploadServiceImage = defaultHandlers.uploadServiceImage;
