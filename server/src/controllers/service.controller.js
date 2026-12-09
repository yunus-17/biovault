import mongoose from 'mongoose';
import { isDatabaseConnected } from '../config/db.js';
import Service, {
  SERVICE_CATEGORIES,
  slugifyServiceName,
} from '../models/Service.js';

function ensureDbReady(response) {
  if (!isDatabaseConnected()) {
    response.status(503).json({
      error: {
        message:
          'Database connection is currently unavailable. Please verify MongoDB Atlas connectivity.',
      },
    });
    return false;
  }
  return true;
}

function sanitizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// ─── Public read endpoints ────────────────────────────────────────────────────

export async function listPublicServices(request, response, next) {
  try {
    if (!ensureDbReady(response)) return;

    const category = sanitizeText(request.query.category);
    const search = sanitizeText(request.query.search);

    const filter = { isActive: true };
    if (category && category !== 'All') {
      if (!SERVICE_CATEGORIES.includes(category)) {
        return response.status(400).json({
          error: { message: 'Invalid service category filter.' },
        });
      }
      filter.category = category;
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.name = { $regex: escaped, $options: 'i' };
    }

    const services = await Service.find(filter)
      .sort({ sortOrder: 1, name: 1 })
      .select('-__v -storageKey -storageProvider')
      .lean();

    response.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return response.status(200).json({
      services,
      categories: SERVICE_CATEGORIES,
      count: services.length,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getPublicServiceById(request, response, next) {
  try {
    if (!ensureDbReady(response)) return;

    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return response.status(400).json({
        error: { message: 'Invalid service ID.' },
      });
    }

    const service = await Service.findOne({ _id: id, isActive: true })
      .select('-__v -storageKey -storageProvider')
      .lean();

    if (!service) {
      return response.status(404).json({
        error: { message: 'Service not found.' },
      });
    }

    response.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return response.status(200).json({ service });
  } catch (error) {
    return next(error);
  }
}

export async function getPublicServiceBySlug(request, response, next) {
  try {
    if (!ensureDbReady(response)) return;

    const slug = sanitizeText(request.params.slug).toLowerCase();
    if (!slug) {
      return response.status(400).json({
        error: { message: 'Service slug is required.' },
      });
    }

    const service = await Service.findOne({ slug, isActive: true })
      .select('-__v -storageKey -storageProvider')
      .lean();

    if (!service) {
      return response.status(404).json({
        error: { message: 'Service not found.' },
      });
    }

    response.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return response.status(200).json({ service });
  } catch (error) {
    return next(error);
  }
}

export async function getServicesByCategory(request, response, next) {
  try {
    if (!ensureDbReady(response)) return;

    const category = sanitizeText(request.params.category);
    if (!SERVICE_CATEGORIES.includes(category)) {
      return response.status(400).json({
        error: {
          message: `Invalid category. Valid categories: ${SERVICE_CATEGORIES.join(', ')}`,
        },
      });
    }

    const services = await Service.find({ category, isActive: true })
      .sort({ sortOrder: 1, name: 1 })
      .select('-__v -storageKey -storageProvider')
      .lean();

    response.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return response.status(200).json({
      services,
      category,
      count: services.length,
    });
  } catch (error) {
    return next(error);
  }
}

// ─── Admin write endpoints ────────────────────────────────────────────────────

export async function createService(request, response, next) {
  try {
    if (!ensureDbReady(response)) return;

    const name = sanitizeText(request.body?.name);
    const category = sanitizeText(request.body?.category);
    const shortDescription = sanitizeText(request.body?.shortDescription);
    const fullDescription = sanitizeText(request.body?.fullDescription);
    const methodology = sanitizeText(request.body?.methodology);
    const workflow = sanitizeText(request.body?.workflow);
    const sampleRequirements = sanitizeText(request.body?.sampleRequirements);
    const deliverables = sanitizeText(request.body?.deliverables);
    const image = sanitizeText(request.body?.image);
    const imageAlt = sanitizeText(request.body?.imageAlt);
    const slug = slugifyServiceName(request.body?.slug || name);
    const sortOrder = Number.isFinite(Number(request.body?.sortOrder))
      ? Number(request.body.sortOrder)
      : 0;

    const price =
      request.body?.price !== undefined && request.body.price !== null
        ? Number(request.body.price)
        : null;
    const priceUnit = sanitizeText(request.body?.priceUnit);
    const priceStatus = ['confirmed', 'indicative', 'quote_only'].includes(request.body?.priceStatus)
      ? request.body.priceStatus
      : 'quote_only';
    const turnaroundDays =
      request.body?.turnaroundDays !== undefined && request.body.turnaroundDays !== null
        ? Number(request.body.turnaroundDays)
        : null;
    const turnaroundLabel = sanitizeText(request.body?.turnaroundLabel);

    if (!name || !slug) {
      return response.status(400).json({
        error: { message: 'A valid service name is required.' },
      });
    }
    if (!SERVICE_CATEGORIES.includes(category)) {
      return response.status(400).json({
        error: { message: 'A valid service category is required.' },
      });
    }

    const existing = await Service.findOne({ slug }).lean();
    if (existing) {
      return response.status(409).json({
        error: { message: 'A service with this slug already exists.' },
      });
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
      images: Array.isArray(request.body?.images) ? request.body.images : [],
      image,
      imageAlt: imageAlt || `${name} visual`,
      isActive: request.body?.isActive !== false,
      sortOrder,
    });

    return response.status(201).json({ service: created });
  } catch (error) {
    if (error?.code === 11000) {
      return response.status(409).json({
        error: { message: 'A service with this slug already exists.' },
      });
    }
    return next(error);
  }
}

export async function updateService(request, response, next) {
  try {
    if (!ensureDbReady(response)) return;

    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return response.status(400).json({
        error: { message: 'Invalid service ID.' },
      });
    }

    const updates = {};

    if (request.body?.name !== undefined) {
      const name = sanitizeText(request.body.name);
      if (!name) {
        return response.status(400).json({ error: { message: 'Service name cannot be empty.' } });
      }
      updates.name = name;
    }
    if (request.body?.slug !== undefined) {
      const slug = slugifyServiceName(request.body.slug);
      if (!slug) {
        return response.status(400).json({ error: { message: 'Service slug cannot be empty.' } });
      }
      const dup = await Service.findOne({ slug, _id: { $ne: id } }).lean();
      if (dup) {
        return response.status(409).json({ error: { message: 'Another service uses this slug.' } });
      }
      updates.slug = slug;
    }
    if (request.body?.category !== undefined) {
      const category = sanitizeText(request.body.category);
      if (!SERVICE_CATEGORIES.includes(category)) {
        return response.status(400).json({ error: { message: 'Invalid service category.' } });
      }
      updates.category = category;
    }
    const textFields = [
      'shortDescription', 'fullDescription', 'methodology', 'workflow',
      'sampleRequirements', 'deliverables', 'image', 'imageAlt', 'priceUnit', 'turnaroundLabel',
    ];
    for (const field of textFields) {
      if (request.body?.[field] !== undefined) {
        updates[field] = sanitizeText(request.body[field]);
      }
    }
    if (request.body?.price !== undefined) {
      updates.price = request.body.price !== null ? Number(request.body.price) : null;
    }
    if (request.body?.priceStatus !== undefined) {
      if (!['confirmed', 'indicative', 'quote_only'].includes(request.body.priceStatus)) {
        return response.status(400).json({ error: { message: 'Invalid priceStatus value.' } });
      }
      updates.priceStatus = request.body.priceStatus;
    }
    if (request.body?.turnaroundDays !== undefined) {
      updates.turnaroundDays =
        request.body.turnaroundDays !== null ? Number(request.body.turnaroundDays) : null;
    }
    if (request.body?.turnaroundIsEstimate !== undefined) {
      updates.turnaroundIsEstimate = Boolean(request.body.turnaroundIsEstimate);
    }
    if (request.body?.sortOrder !== undefined) {
      const sortOrder = Number(request.body.sortOrder);
      if (!Number.isFinite(sortOrder)) {
        return response.status(400).json({ error: { message: 'sortOrder must be a number.' } });
      }
      updates.sortOrder = sortOrder;
    }
    if (request.body?.isActive !== undefined) {
      updates.isActive = Boolean(request.body.isActive);
    }
    if (Array.isArray(request.body?.images)) {
      updates.images = request.body.images;
    }

    const updated = await Service.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    })
      .select('-__v')
      .lean();

    if (!updated) {
      return response.status(404).json({ error: { message: 'Service not found.' } });
    }

    return response.status(200).json({ service: updated });
  } catch (error) {
    return next(error);
  }
}

export async function updateServiceStatus(request, response, next) {
  try {
    if (!ensureDbReady(response)) return;

    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return response.status(400).json({ error: { message: 'Invalid service ID.' } });
    }
    if (typeof request.body?.isActive !== 'boolean') {
      return response.status(400).json({ error: { message: 'isActive must be a boolean.' } });
    }

    const updated = await Service.findByIdAndUpdate(
      id,
      { isActive: request.body.isActive },
      { new: true },
    )
      .select('-__v')
      .lean();

    if (!updated) {
      return response.status(404).json({ error: { message: 'Service not found.' } });
    }

    return response.status(200).json({ service: updated });
  } catch (error) {
    return next(error);
  }
}

export async function deleteService(request, response, next) {
  try {
    if (!ensureDbReady(response)) return;

    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return response.status(400).json({ error: { message: 'Invalid service ID.' } });
    }

    const deleted = await Service.findByIdAndDelete(id).lean();
    if (!deleted) {
      return response.status(404).json({ error: { message: 'Service not found.' } });
    }

    return response.status(200).json({ message: 'Service deleted.', id: deleted._id });
  } catch (error) {
    return next(error);
  }
}
