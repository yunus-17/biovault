import mongoose from 'mongoose';
import Service, { SERVICE_CATEGORIES, slugifyServiceName } from '../models/Service.js';
import Booking from '../models/Booking.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';
import { sanitizeString } from '../utils/sanitize.js';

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
export async function listAdminServices(request, response, next) {
  try {
    const { search, category, status } = request.query;

    const filter = {};

    // Filter by active/inactive status
    if (status === 'active') {
      filter.isActive = true;
    } else if (status === 'inactive') {
      filter.isActive = false;
    }

    // Filter by category
    if (category && category !== 'All') {
      if (SERVICE_CATEGORIES.includes(category)) {
        filter.category = category;
      }
    }

    // Search by name, slug, or category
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

    // Fetch services and status counts in parallel
    const [services, totalAll, totalActive, totalInactive] = await Promise.all([
      Service.find(filter)
        .sort({ sortOrder: 1, name: 1 })
        .select('-__v')
        .lean(),
      Service.countDocuments({}),
      Service.countDocuments({ isActive: true }),
      Service.countDocuments({ isActive: false }),
    ]);

    // Aggregate category counts
    const categoryCountsRaw = await Service.aggregate([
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
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get single service details by ID or slug.
 */
export async function getAdminServiceById(request, response, next) {
  try {
    const { id } = request.params;
    const query = buildServiceQuery(id);

    const service = await Service.findOne(query).select('-__v').lean();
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
 */
export async function createAdminService(request, response, next) {
  try {
    const rawName = request.body?.name;
    const rawCategory = request.body?.category;
    const rawSlug = request.body?.slug;

    if (!rawName || typeof rawName !== 'string' || !rawName.trim()) {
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
      return response.status(400).json({
        error: {
          message: `Invalid service category. Must be one of: ${SERVICE_CATEGORIES.join(', ')}`,
          code: 'INVALID_CATEGORY',
        },
      });
    }

    // Slug generation and duplicate check
    const slug = slugifyServiceName(rawSlug || name);
    if (!slug) {
      return response.status(400).json({
        error: {
          message: 'Could not generate a valid URL slug from the provided name.',
          code: 'INVALID_SLUG',
        },
      });
    }

    const existingSlug = await Service.findOne({ slug }).lean();
    if (existingSlug) {
      return response.status(409).json({
        error: {
          message: `A service with slug "${slug}" already exists. Please choose a unique name or slug.`,
          code: 'DUPLICATE_SLUG',
        },
      });
    }

    // Price and price status validation
    const rawPriceStatus = request.body?.priceStatus;
    const priceStatus = ['confirmed', 'indicative', 'quote_only'].includes(rawPriceStatus)
      ? rawPriceStatus
      : 'quote_only';

    let price = null;
    if (priceStatus === 'quote_only') {
      price = null; // Price on request must NEVER store 0 or a number
    } else {
      if (request.body?.price === undefined || request.body?.price === null || request.body?.price === '') {
        return response.status(400).json({
          error: {
            message: `${priceStatus === 'confirmed' ? 'Confirmed' : 'Indicative'} price requires a valid positive amount.`,
            code: 'PRICE_REQUIRED',
          },
        });
      }
      const parsedPrice = Number(request.body.price);
      if (isNaN(parsedPrice) || parsedPrice <= 0) {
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

    const image = sanitizeString(request.body?.image || '', 500);
    const imageAlt = sanitizeString(request.body?.imageAlt || `${name} biological service illustration`, 200);
    const images = Array.isArray(request.body?.images)
      ? request.body.images.map((img) => sanitizeString(img, 500)).filter(Boolean)
      : image ? [image] : [];

    const isActive = request.body?.isActive !== false;

    // Determine sort order
    let sortOrder = 0;
    if (request.body?.sortOrder !== undefined && Number.isFinite(Number(request.body.sortOrder))) {
      sortOrder = Number(request.body.sortOrder);
    } else {
      const highestOrder = await Service.findOne().sort({ sortOrder: -1 }).select('sortOrder').lean();
      sortOrder = (highestOrder?.sortOrder || 0) + 1;
    }

    const created = await Service.create({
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
      image: image || (images.length > 0 ? images[0] : ''),
      imageAlt,
      isActive,
      sortOrder,
    });

    await recordAuditEvent({
      request,
      action: 'SERVICE_CREATED',
      resourceType: 'service',
      resourceId: created._id.toString(),
      summary: `Service "${created.name}" created.`,
      metadata: { category: created.category, slug: created.slug, isActive: created.isActive },
      success: true,
    });

    return response.status(201).json({
      message: `Service "${created.name}" created successfully.`,
      service: created,
    });
  } catch (error) {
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
 * Update an existing service.
 */
export async function updateAdminService(request, response, next) {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return response.status(400).json({
        error: { message: 'Invalid service ID format.', code: 'INVALID_SERVICE_ID' },
      });
    }

    const existingService = await Service.findById(id);
    if (!existingService) {
      return response.status(404).json({
        error: { message: 'Service not found.', code: 'SERVICE_NOT_FOUND' },
      });
    }

    const updates = {};

    // Validate name
    if (request.body?.name !== undefined) {
      const name = sanitizeString(request.body.name, 140);
      if (!name) {
        return response.status(400).json({
          error: { message: 'Service name cannot be empty.', code: 'INVALID_NAME' },
        });
      }
      updates.name = name;
    }

    // Validate slug
    if (request.body?.slug !== undefined) {
      const slug = slugifyServiceName(request.body.slug);
      if (!slug) {
        return response.status(400).json({
          error: { message: 'Service slug cannot be empty.', code: 'INVALID_SLUG' },
        });
      }
      const duplicate = await Service.findOne({ slug, _id: { $ne: id } }).lean();
      if (duplicate) {
        return response.status(409).json({
          error: {
            message: `Another service is already using the slug "${slug}".`,
            code: 'DUPLICATE_SLUG',
          },
        });
      }
      updates.slug = slug;
    }

    // Validate category
    if (request.body?.category !== undefined) {
      const category = sanitizeString(request.body.category, 100);
      if (!SERVICE_CATEGORIES.includes(category)) {
        return response.status(400).json({
          error: {
            message: `Invalid service category. Must be one of: ${SERVICE_CATEGORIES.join(', ')}`,
            code: 'INVALID_CATEGORY',
          },
        });
      }
      updates.category = category;
    }

    // Pricing updates
    if (request.body?.priceStatus !== undefined) {
      const priceStatus = request.body.priceStatus;
      if (!['confirmed', 'indicative', 'quote_only'].includes(priceStatus)) {
        return response.status(400).json({
          error: {
            message: 'Invalid price status. Must be confirmed, indicative, or quote_only.',
            code: 'INVALID_PRICE_STATUS',
          },
        });
      }
      updates.priceStatus = priceStatus;
      if (priceStatus === 'quote_only') {
        updates.price = null; // Quote only must never have a number
      }
    }

    if (request.body?.price !== undefined) {
      const targetStatus = updates.priceStatus || existingService.priceStatus;
      if (targetStatus === 'quote_only') {
        updates.price = null;
      } else if (request.body.price === null || request.body.price === '') {
        return response.status(400).json({
          error: {
            message: `${targetStatus === 'confirmed' ? 'Confirmed' : 'Indicative'} price requires a valid positive amount.`,
            code: 'PRICE_REQUIRED',
          },
        });
      } else {
        const parsed = Number(request.body.price);
        if (isNaN(parsed) || parsed <= 0) {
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

    // Descriptions & technical specs
    const textFields = [
      'shortDescription',
      'fullDescription',
      'methodology',
      'workflow',
      'sampleRequirements',
      'deliverables',
      'turnaroundLabel',
      'image',
      'imageAlt',
    ];

    for (const field of textFields) {
      if (request.body?.[field] !== undefined) {
        updates[field] = sanitizeString(request.body[field], 3000);
      }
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
        return response.status(400).json({
          error: { message: 'sortOrder must be a valid number.', code: 'INVALID_SORT_ORDER' },
        });
      }
      updates.sortOrder = sortNum;
    }

    if (Array.isArray(request.body?.images)) {
      updates.images = request.body.images.map((img) => sanitizeString(img, 500)).filter(Boolean);
      if (!updates.image && updates.images.length > 0) {
        updates.image = updates.images[0];
      }
    }

    const updated = await Service.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    })
      .select('-__v')
      .lean();

    await recordAuditEvent({
      request,
      action: 'SERVICE_UPDATED',
      resourceType: 'service',
      resourceId: id,
      summary: `Service "${updated.name}" updated.`,
      metadata: { fieldsUpdated: Object.keys(updates), slug: updated.slug },
      success: true,
    });

    return response.status(200).json({
      message: `Service "${updated.name}" updated successfully.`,
      service: updated,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Toggle active/inactive status of a service.
 */
export async function toggleAdminServiceStatus(request, response, next) {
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

    const service = await Service.findByIdAndUpdate(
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

    await recordAuditEvent({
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
 * Reorder services:
 * Supports:
 * 1. Swapping/moving a single service: { serviceId, direction: 'up' | 'down' }
 * 2. Bulk ordered array: { serviceIds: [id1, id2, ...] }
 */
export async function reorderAdminServices(request, response, next) {
  try {
    // 1. Single service move up / down
    const { serviceId, direction } = request.body || {};
    if (serviceId && (direction === 'up' || direction === 'down')) {
      if (!mongoose.Types.ObjectId.isValid(serviceId)) {
        return response.status(400).json({
          error: { message: 'Invalid serviceId.', code: 'INVALID_ID' },
        });
      }

      // Fetch all services ordered by sortOrder
      const allServices = await Service.find({}).sort({ sortOrder: 1, _id: 1 });
      const currentIndex = allServices.findIndex((s) => s._id.toString() === serviceId);

      if (currentIndex === -1) {
        return response.status(404).json({
          error: { message: 'Service not found in catalogue.', code: 'SERVICE_NOT_FOUND' },
        });
      }

      const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
      if (targetIndex < 0 || targetIndex >= allServices.length) {
        // Already at top or bottom boundary
        return response.status(200).json({
          message: 'Service is already at the boundary.',
          services: allServices,
        });
      }

      // Swap positions
      const currentService = allServices[currentIndex];
      const adjacentService = allServices[targetIndex];

      const tempOrder = currentService.sortOrder;
      currentService.sortOrder = adjacentService.sortOrder;
      adjacentService.sortOrder = tempOrder;

      // If sort orders were identical, normalize sequential
      if (currentService.sortOrder === adjacentService.sortOrder) {
        if (direction === 'up') {
          currentService.sortOrder = Math.max(1, adjacentService.sortOrder - 1);
        } else {
          currentService.sortOrder = adjacentService.sortOrder + 1;
        }
      }

      await Promise.all([currentService.save(), adjacentService.save()]);

      await recordAuditEvent({
        request,
        action: 'SERVICE_REORDERED',
        resourceType: 'service',
        resourceId: serviceId,
        summary: `Service "${currentService.name}" moved ${direction}.`,
        metadata: { direction },
        success: true,
      });

      const refreshed = await Service.find({}).sort({ sortOrder: 1, name: 1 }).select('-__v').lean();
      return response.status(200).json({
        message: `Service "${currentService.name}" moved ${direction} successfully.`,
        services: refreshed,
      });
    }

    // 2. Bulk array of IDs: { serviceIds: [...] }
    const { serviceIds } = request.body || {};
    if (Array.isArray(serviceIds) && serviceIds.length > 0) {
      const bulkOps = serviceIds.map((id, index) => ({
        updateOne: {
          filter: { _id: id },
          update: { $set: { sortOrder: index + 1 } },
        },
      }));

      await Service.bulkWrite(bulkOps);

      await recordAuditEvent({
        request,
        action: 'SERVICE_REORDERED',
        resourceType: 'service',
        summary: `Bulk reordered ${serviceIds.length} services.`,
        metadata: { itemCount: serviceIds.length },
        success: true,
      });

      const refreshed = await Service.find({}).sort({ sortOrder: 1, name: 1 }).select('-__v').lean();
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
export async function uploadServiceImage(request, response) {
  if (!request.uploadedImage) {
    return response.status(400).json({
      error: {
        message: 'No image was processed.',
        code: 'IMAGE_PROCESS_FAILED',
      },
    });
  }

  await recordAuditEvent({
    request,
    action: 'SERVICE_IMAGE_UPLOADED',
    resourceType: 'service',
    summary: 'Uploaded service image.',
    success: true,
  });

  return response.status(200).json({
    message: 'Service image uploaded successfully.',
    imageUrl: request.uploadedImage.url,
    filename: request.uploadedImage.filename,
    originalName: request.uploadedImage.originalName,
    size: request.uploadedImage.size,
    mimeType: request.uploadedImage.mimeType,
  });
}
