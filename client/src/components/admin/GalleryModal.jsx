import { useEffect, useRef, useState } from 'react';
import {
  createAdminGalleryItem,
  updateAdminGalleryItem,
  uploadGalleryImageFile,
  uploadGalleryVideoFile,
} from '../../services/adminGalleryApi';

const GALLERY_CATEGORIES = ['Lab', 'Team', 'Equipment', 'Research', 'Events'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_VIDEO_SIZE_BYTES = 25 * 1024 * 1024;
const ALLOWED_VIDEO_MIME_TYPES = ['video/mp4', 'video/webm'];
const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.webm'];

function generateSubmissionKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `gal_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function GalleryModal({ isOpen, itemToEdit, onClose, onSaved }) {
  const isEditMode = Boolean(itemToEdit);
  const fileInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const isSubmittingRef = useRef(false);
  const submissionKeyRef = useRef(generateSubmissionKey());

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'Lab',
    imageUrl: '',
    imageAlt: '',
    storageProvider: 'external_url',
    storageKey: '',
    mimeType: '',
    fileSize: 0,
    videoUrl: '',
    videoStorageProvider: '',
    videoStorageKey: '',
    videoMimeType: '',
    videoFileSize: 0,
    isActive: true,
    sortOrder: '',
  });

  const [selectedFile, setSelectedFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);

  const [selectedVideoFile, setSelectedVideoFile] = useState(null);
  const [localVideoPreviewUrl, setLocalVideoPreviewUrl] = useState('');
  const [videoUploadProgress, setVideoUploadProgress] = useState(0);
  const [removeExistingVideo, setRemoveExistingVideo] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    submissionKeyRef.current = generateSubmissionKey();
    isSubmittingRef.current = false;

    if (itemToEdit) {
      setFormData({
        title: itemToEdit.title || '',
        description: itemToEdit.description || '',
        category: itemToEdit.category || 'Lab',
        imageUrl: itemToEdit.imageUrl || '',
        imageAlt: itemToEdit.imageAlt || '',
        storageProvider: itemToEdit.storageProvider || 'external_url',
        storageKey: itemToEdit.storageKey || '',
        mimeType: itemToEdit.mimeType || '',
        fileSize: itemToEdit.fileSize || 0,
        videoUrl: itemToEdit.videoUrl || '',
        videoStorageProvider: itemToEdit.videoStorageProvider || '',
        videoStorageKey: itemToEdit.videoStorageKey || '',
        videoMimeType: itemToEdit.videoMimeType || '',
        videoFileSize: itemToEdit.videoFileSize || 0,
        isActive: itemToEdit.isActive !== false,
        sortOrder:
          itemToEdit.sortOrder !== undefined && itemToEdit.sortOrder !== null
            ? String(itemToEdit.sortOrder)
            : '',
      });
    } else {
      setFormData({
        title: '',
        description: '',
        category: 'Lab',
        imageUrl: '',
        imageAlt: '',
        storageProvider: 'external_url',
        storageKey: '',
        mimeType: '',
        fileSize: 0,
        videoUrl: '',
        videoStorageProvider: '',
        videoStorageKey: '',
        videoMimeType: '',
        videoFileSize: 0,
        isActive: true,
        sortOrder: '',
      });
    }

    setSelectedFile(null);
    setLocalPreviewUrl('');
    setUploadProgress(0);
    setSelectedVideoFile(null);
    setLocalVideoPreviewUrl('');
    setVideoUploadProgress(0);
    setRemoveExistingVideo(false);
    setErrorMessage('');
  }, [isOpen, itemToEdit]);

  // Clean up object URL on unmount or file change
  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  // Clean up video object URL on unmount or file change
  useEffect(() => {
    return () => {
      if (localVideoPreviewUrl) {
        URL.revokeObjectURL(localVideoPreviewUrl);
      }
    };
  }, [localVideoPreviewUrl]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage('');

    if (!ALLOWED_MIME_TYPES.includes(file.type.toLowerCase())) {
      setErrorMessage('Invalid file format. Please select a JPEG, PNG, or WebP image.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setErrorMessage('File size exceeds the 5 MB limit. Please choose a smaller image.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }

    setSelectedFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearSelectedFile = () => {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setUploadProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleVideoFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage('');

    const fileNameLower = String(file.name || '').toLowerCase();
    const hasValidExtension = ALLOWED_VIDEO_EXTENSIONS.some((ext) => fileNameLower.endsWith(ext));
    const normalizedMime = String(file.type || '').toLowerCase();
    const hasValidMime = ALLOWED_VIDEO_MIME_TYPES.includes(normalizedMime);

    if (!hasValidExtension || (normalizedMime && !hasValidMime)) {
      setErrorMessage('Invalid video format. Please select an MP4 or WebM video.');
      if (videoInputRef.current) videoInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      setErrorMessage('Video size exceeds the 25 MB limit. Please choose a smaller video.');
      if (videoInputRef.current) videoInputRef.current.value = '';
      return;
    }

    if (localVideoPreviewUrl) {
      URL.revokeObjectURL(localVideoPreviewUrl);
    }

    setSelectedVideoFile(file);
    setLocalVideoPreviewUrl(URL.createObjectURL(file));
    setRemoveExistingVideo(false);
  };

  const handleRemoveVideo = () => {
    if (localVideoPreviewUrl) {
      URL.revokeObjectURL(localVideoPreviewUrl);
    }
    setSelectedVideoFile(null);
    setLocalVideoPreviewUrl('');
    setVideoUploadProgress(0);
    if (videoInputRef.current) videoInputRef.current.value = '';

    if (formData.videoUrl) {
      setRemoveExistingVideo(true);
      setFormData((prev) => ({
        ...prev,
        videoUrl: '',
        videoStorageProvider: '',
        videoStorageKey: '',
        videoMimeType: '',
        videoFileSize: 0,
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || isSubmittingRef.current) return;
    setErrorMessage('');

    if (!formData.title.trim()) {
      setErrorMessage('Title is required.');
      return;
    }

    if (!selectedFile && !formData.imageUrl.trim()) {
      setErrorMessage('Please select an image file from your device or provide a valid image URL.');
      return;
    }

    isSubmittingRef.current = true;
    setSaving(true);
    try {
      let imagePayload = {
        imageUrl: formData.imageUrl.trim(),
        storageProvider: formData.storageProvider,
        storageKey: formData.storageKey,
        mimeType: formData.mimeType,
        fileSize: formData.fileSize,
      };

      // Upload new file only when saving to avoid orphaned storage objects on cancel
      if (selectedFile) {
        setUploadProgress(5);
        const uploaded = await uploadGalleryImageFile(selectedFile, (pct) => {
          setUploadProgress(pct);
        });
        imagePayload = {
          imageUrl: uploaded.imageUrl,
          storageProvider: uploaded.storageProvider,
          storageKey: uploaded.storageKey,
          mimeType: uploaded.mimeType,
          fileSize: uploaded.fileSize,
        };
      }

      let videoPayload = {};
      if (selectedVideoFile) {
        setVideoUploadProgress(5);
        const uploadedVideo = await uploadGalleryVideoFile(selectedVideoFile, (pct) => {
          setVideoUploadProgress(pct);
        });
        videoPayload = {
          videoUrl: uploadedVideo.videoUrl,
          videoStorageProvider: uploadedVideo.videoStorageProvider,
          videoStorageKey: uploadedVideo.videoStorageKey,
          videoMimeType: uploadedVideo.videoMimeType,
          videoFileSize: uploadedVideo.videoFileSize,
        };
      } else if (removeExistingVideo) {
        videoPayload = {
          removeVideo: true,
          videoUrl: '',
          videoStorageProvider: '',
          videoStorageKey: '',
          videoMimeType: '',
          videoFileSize: 0,
        };
      } else if (formData.videoUrl) {
        videoPayload = {
          videoUrl: formData.videoUrl,
          videoStorageProvider: formData.videoStorageProvider,
          videoStorageKey: formData.videoStorageKey,
          videoMimeType: formData.videoMimeType,
          videoFileSize: formData.videoFileSize,
        };
      }

      const payload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        category: formData.category,
        imageAlt: formData.imageAlt.trim() || formData.title.trim(),
        isActive: Boolean(formData.isActive),
        ...imagePayload,
        ...videoPayload,
      };

      if (formData.sortOrder !== '') {
        const parsed = Number(formData.sortOrder);
        if (Number.isFinite(parsed)) payload.sortOrder = parsed;
      }

      if (isEditMode) {
        await updateAdminGalleryItem(itemToEdit._id, payload);
      } else {
        await createAdminGalleryItem(payload, { idempotencyKey: submissionKeyRef.current });
      }

      onSaved();
      onClose();
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        err?.message ||
        'Failed to save gallery item.';
      setErrorMessage(msg);
      setUploadProgress(0);
      setVideoUploadProgress(0);
    } finally {
      isSubmittingRef.current = false;
      setSaving(false);
    }
  };

  const activePreviewUrl = localPreviewUrl || formData.imageUrl;
  const activeVideoPreviewUrl = localVideoPreviewUrl || formData.videoUrl;
  const existingVideoName = formData.videoStorageKey
    ? formData.videoStorageKey.split('/').pop()
    : formData.videoUrl
      ? formData.videoUrl.split('/').pop()
      : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gallery-modal-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-2xl bg-[#0D0813] border border-[#352440] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#352440] bg-[#120B18]">
          <div>
            <h2 id="gallery-modal-title" className="text-lg font-serif font-bold text-[#F5F2F8]">
              {isEditMode ? 'Edit Gallery Item' : 'Add Gallery Image'}
            </h2>
            <p className="text-xs text-[#AE9ABB] mt-0.5">
              {isEditMode
                ? 'Update metadata or replace the stored gallery image.'
                : 'Upload a verified JPEG, PNG, or WebP image (max 5 MB) with metadata.'}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-2 rounded-lg text-[#AE9ABB] hover:text-[#F5F2F8] hover:bg-[#1f132b] transition-colors disabled:opacity-50"
            aria-label="Close dialog"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 text-sm text-[#F5F2F8]">
          {errorMessage && (
            <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-xs">
              {errorMessage}
            </div>
          )}

          {/* Image Upload & Live Preview */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB]">
              Gallery Image *
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              {/* Upload Box */}
              <div className="p-4 rounded-xl border border-dashed border-[#5A3798]/60 bg-[#120B18]/70 space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                  id="gallery-file-upload"
                />
                <label
                  htmlFor="gallery-file-upload"
                  className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-lg bg-[#0B0710] hover:bg-[#1a1025] border border-[#352440] cursor-pointer transition-colors text-center"
                >
                  <svg className="w-7 h-7 text-[#AE9ABB]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.75}
                      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                  <span className="text-xs font-semibold text-[#F5F2F8]">
                    {selectedFile ? 'Change Selected Image' : 'Upload from Device'}
                  </span>
                  <span className="text-[11px] text-[#AE9ABB]">JPEG, PNG, or WebP · Max 5 MB</span>
                </label>

                {selectedFile && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#AE9ABB] bg-[#0B0710] px-3 py-1.5 rounded-lg border border-[#352440]">
                    <span className="truncate font-mono">{selectedFile.name}</span>
                    <button
                      type="button"
                      onClick={handleClearSelectedFile}
                      className="text-rose-300 hover:text-rose-200 flex-shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                )}

                {saving && uploadProgress > 0 && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-[#AE9ABB]">
                      <span>Uploading to storage...</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-[#0B0710] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#5A3798] transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Preview Box */}
              <div className="p-3 rounded-xl border border-[#352440] bg-[#0B0710] flex flex-col items-center justify-center min-h-[160px]">
                {activePreviewUrl ? (
                  <div className="w-full space-y-2">
                    <img
                      src={activePreviewUrl}
                      alt={formData.imageAlt || formData.title || 'Gallery preview'}
                      width="320"
                      height="144"
                      decoding="async"
                      className="w-full h-36 object-cover rounded-lg border border-[#352440]"
                    />
                    <div className="text-[10px] text-[#AE9ABB] text-center truncate">
                      {localPreviewUrl
                        ? 'Preview (pending upload on save)'
                        : `Current image (${formData.storageProvider || 'stored'})`}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-[#AE9ABB]/60 text-center px-4">
                    Image preview will appear here before saving.
                  </div>
                )}
              </div>
            </div>

            {/* Optional URL input fallback */}
            <div>
              <label className="block text-[11px] text-[#AE9ABB] mb-1">
                Or Image URL (auto-populated on upload)
              </label>
              <input
                type="text"
                value={formData.imageUrl}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    imageUrl: e.target.value,
                    storageProvider: prev.storageProvider === 'supabase' ? prev.storageProvider : 'external_url',
                  }))
                }
                disabled={Boolean(selectedFile)}
                placeholder="https://... or uploaded automatically"
                className="w-full px-3.5 py-2 rounded-xl bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/50 focus:outline-none focus:border-[#5A3798] disabled:opacity-50"
              />
            </div>
          </div>

          {/* Optional Video Upload & Preview */}
          <div className="space-y-3">
            <label
              htmlFor="gallery-video-upload"
              className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB]"
            >
              Upload Video (Optional)
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              {/* Video Upload Box */}
              <div className="p-4 rounded-xl border border-dashed border-[#5A3798]/50 bg-[#120B18]/70 space-y-3">
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,.mp4,.webm"
                  onChange={handleVideoFileChange}
                  disabled={saving}
                  className="hidden"
                  id="gallery-video-upload"
                />
                <label
                  htmlFor="gallery-video-upload"
                  className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-lg bg-[#0B0710] hover:bg-[#1a1025] border border-[#352440] cursor-pointer transition-colors text-center"
                >
                  <svg className="w-7 h-7 text-[#AE9ABB]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.75}
                      d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                    />
                  </svg>
                  <span className="text-xs font-semibold text-[#F5F2F8]">
                    {selectedVideoFile || formData.videoUrl ? 'Replace Video' : 'Select Video File'}
                  </span>
                  <span className="text-[11px] text-[#AE9ABB]">MP4 or WebM · Max 25 MB · Optional</span>
                </label>

                {(selectedVideoFile || formData.videoUrl) && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#AE9ABB] bg-[#0B0710] px-3 py-1.5 rounded-lg border border-[#352440]">
                    <span className="truncate font-mono" data-testid="selected-video-filename">
                      {selectedVideoFile ? selectedVideoFile.name : existingVideoName}
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleRemoveVideo}
                      className="text-rose-300 hover:text-rose-200 flex-shrink-0 disabled:opacity-50"
                    >
                      Remove
                    </button>
                  </div>
                )}

                {saving && videoUploadProgress > 0 && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-[#AE9ABB]">
                      <span>Uploading video to storage...</span>
                      <span>{videoUploadProgress}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-[#0B0710] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#768340] transition-all duration-200"
                        style={{ width: `${videoUploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Video Preview Box */}
              <div className="p-3 rounded-xl border border-[#352440] bg-[#0B0710] flex flex-col items-center justify-center min-h-[160px]">
                {activeVideoPreviewUrl ? (
                  <div className="w-full space-y-2">
                    <video
                      src={activeVideoPreviewUrl}
                      controls
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-36 rounded-lg border border-[#352440] bg-black object-cover"
                    />
                    <div className="text-[10px] text-[#AE9ABB] text-center truncate">
                      {localVideoPreviewUrl
                        ? 'Video preview (pending upload on save)'
                        : `Current video (${formData.videoStorageProvider || 'stored'})`}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-[#AE9ABB]/60 text-center px-4">
                    {removeExistingVideo
                      ? 'Existing video will be removed when you save.'
                      : 'Optional video preview appears here when an MP4 or WebM clip is attached.'}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Title & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-1.5">
                Title *
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={formData.title}
                onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g., Laminar Air Flow Biosafety Cabinet"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/50 focus:outline-none focus:border-[#5A3798]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-1.5">
                Category *
              </label>
              <select
                value={formData.category}
                onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
              >
                {GALLERY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-1.5">
              Description
            </label>
            <textarea
              rows={3}
              maxLength={1000}
              value={formData.description}
              onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Brief scientific or facility context for this gallery image..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/50 focus:outline-none focus:border-[#5A3798]"
            />
          </div>

          {/* Alt Text & Sort Order */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-1.5">
                Image Alt Text
              </label>
              <input
                type="text"
                maxLength={200}
                value={formData.imageAlt}
                onChange={(e) => setFormData((prev) => ({ ...prev, imageAlt: e.target.value }))}
                placeholder="Descriptive text for accessibility & screen readers"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/50 focus:outline-none focus:border-[#5A3798]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] mb-1.5">
                Display Order
              </label>
              <input
                type="number"
                min={1}
                value={formData.sortOrder}
                onChange={(e) => setFormData((prev) => ({ ...prev, sortOrder: e.target.value }))}
                placeholder="Auto"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/50 focus:outline-none focus:border-[#5A3798]"
              />
            </div>
          </div>

          {/* Active Toggle */}
          <div className="flex items-center justify-between p-3.5 rounded-xl border border-[#352440] bg-[#120B18]/60">
            <div>
              <div className="text-xs font-semibold text-[#F5F2F8]">Active Public Visibility</div>
              <div className="text-[11px] text-[#AE9ABB]">
                Only active items are returned by the public Gallery API.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFormData((prev) => ({ ...prev, isActive: !prev.isActive }))}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                formData.isActive
                  ? 'bg-[#768340]/20 text-[#9bb056] border-[#768340]/40'
                  : 'bg-[#1a1025] text-[#AE9ABB] border-[#352440]'
              }`}
            >
              {formData.isActive ? 'Active' : 'Inactive'}
            </button>
          </div>

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-[#352440] flex items-center justify-end gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#352440] bg-[#0B0710] hover:bg-[#1a1025] text-xs font-semibold text-[#AE9ABB] hover:text-[#F5F2F8] transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#5A3798] hover:bg-[#6a44ad] text-xs font-semibold text-[#F5F2F8] shadow-md shadow-[#5A3798]/25 transition-all disabled:opacity-50"
            >
              {saving
                ? selectedFile || selectedVideoFile
                  ? 'Uploading & Saving...'
                  : 'Saving...'
                : isEditMode
                  ? 'Save Changes'
                  : 'Save Gallery Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
