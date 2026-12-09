import mongoose from 'mongoose';

export const SERVICE_CATEGORIES = [
  'Microbial Identification Services',
  'Molecular & Genetic Analysis',
  'Microbial Characterization & Profiling',
  'Culture Media & Laboratory Supplies',
  'Culture Preservation Services',
];

export function slugifyServiceName(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const serviceSchema = new mongoose.Schema(
  {
    // --- Identity ---
    name: {
      type: String,
      required: [true, 'Service name is required.'],
      trim: true,
      maxlength: [140, 'Service name cannot exceed 140 characters.'],
    },
    slug: {
      type: String,
      required: [true, 'Service slug is required.'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    category: {
      type: String,
      required: [true, 'Service category is required.'],
      enum: {
        values: SERVICE_CATEGORIES,
        message: 'Invalid service category.',
      },
    },

    // --- Descriptions ---
    shortDescription: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Short description cannot exceed 300 characters.'],
    },
    fullDescription: {
      type: String,
      trim: true,
      default: '',
      maxlength: [3000, 'Full description cannot exceed 3000 characters.'],
    },
    methodology: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1500, 'Methodology cannot exceed 1500 characters.'],
    },
    workflow: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1500, 'Workflow cannot exceed 1500 characters.'],
    },
    sampleRequirements: {
      type: String,
      trim: true,
      default: '',
      maxlength: [800, 'Sample requirements cannot exceed 800 characters.'],
    },
    deliverables: {
      type: String,
      trim: true,
      default: '',
      maxlength: [800, 'Deliverables cannot exceed 800 characters.'],
    },

    // --- Legacy description (kept for backward compatibility) ---
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Description cannot exceed 2000 characters.'],
    },
    descriptionStatus: {
      type: String,
      enum: ['verified', 'pending'],
      default: 'pending',
    },

    // --- Pricing ---
    price: {
      type: Number,
      default: null,
    },
    currency: {
      type: String,
      default: 'INR',
      trim: true,
    },
    priceUnit: {
      // e.g. "per sample", "per strain", "per stock", "per sequence", "per species"
      type: String,
      trim: true,
      default: '',
    },
    priceStatus: {
      // confirmed = verified from client; indicative = approx; quote_only = no price shown
      type: String,
      enum: ['confirmed', 'indicative', 'quote_only'],
      default: 'quote_only',
    },

    // --- Turnaround ---
    turnaroundDays: {
      type: Number,
      default: null,
    },
    turnaroundLabel: {
      // Human-readable string e.g. "3 working days"
      type: String,
      trim: true,
      default: '',
    },
    turnaroundIsEstimate: {
      type: Boolean,
      default: true,
    },

    // --- Media ---
    images: {
      type: [String],
      default: [],
    },
    // Legacy single image fields
    image: {
      type: String,
      trim: true,
      default: '',
    },
    imageAlt: {
      type: String,
      trim: true,
      default: '',
    },
    storageProvider: {
      type: String,
      enum: ['local', 'supabase', 'external_url', ''],
      default: '',
    },
    storageKey: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    imageMimeType: {
      type: String,
      trim: true,
      default: '',
      maxlength: 64,
    },
    imageFileSize: {
      type: Number,
      default: 0,
      min: 0,
    },

    // --- Status & ordering ---
    isActive: {
      type: Boolean,
      default: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

// Indexes (slug already has unique: true on the field definition)
serviceSchema.index({ category: 1, sortOrder: 1 });
serviceSchema.index({ isActive: 1 });

const Service = mongoose.model('Service', serviceSchema);

export default Service;
