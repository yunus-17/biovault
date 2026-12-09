import mongoose from 'mongoose';

export const GALLERY_CATEGORIES = ['Lab', 'Team', 'Equipment', 'Research', 'Events'];
export const GALLERY_STORAGE_PROVIDERS = ['local', 'supabase', 'external_url'];
export const GALLERY_VIDEO_MIME_TYPES = ['video/mp4', 'video/webm'];

const galleryItemSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Gallery item title is required.'],
      trim: true,
      maxlength: [140, 'Title cannot exceed 140 characters.'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Description cannot exceed 1000 characters.'],
    },
    category: {
      type: String,
      required: [true, 'Category is required.'],
      enum: {
        values: GALLERY_CATEGORIES,
        message: 'Invalid gallery category.',
      },
    },
    imageUrl: {
      type: String,
      required: [true, 'Image URL is required.'],
      trim: true,
      maxlength: [1000, 'Image URL cannot exceed 1000 characters.'],
    },
    imageAlt: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Alt text cannot exceed 200 characters.'],
    },
    storageProvider: {
      type: String,
      enum: GALLERY_STORAGE_PROVIDERS,
      default: 'local',
    },
    storageKey: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Storage key cannot exceed 500 characters.'],
    },
    mimeType: {
      type: String,
      trim: true,
      default: '',
      maxlength: 64,
    },
    fileSize: {
      type: Number,
      default: 0,
      min: 0,
    },
    videoUrl: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Video URL cannot exceed 1000 characters.'],
    },
    videoStorageProvider: {
      type: String,
      enum: ['', ...GALLERY_STORAGE_PROVIDERS],
      default: '',
    },
    videoStorageKey: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Video storage key cannot exceed 500 characters.'],
    },
    videoMimeType: {
      type: String,
      trim: true,
      default: '',
      maxlength: 64,
    },
    videoFileSize: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true },
);

galleryItemSchema.index({ isActive: 1, sortOrder: 1, createdAt: -1 });
galleryItemSchema.index({ category: 1, isActive: 1, sortOrder: 1 });

const GalleryItem = mongoose.model('GalleryItem', galleryItemSchema);
export default GalleryItem;
