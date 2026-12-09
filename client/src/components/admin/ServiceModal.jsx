import { useEffect, useState, useRef } from 'react';
import {
  createAdminService,
  updateAdminService,
  uploadServiceImageFile,
} from '../../services/adminServicesApi';

const SERVICE_CATEGORIES = [
  'Microbial Identification Services',
  'Molecular & Genetic Analysis',
  'Microbial Characterization & Profiling',
  'Culture Media & Laboratory Supplies',
  'Culture Preservation Services',
];

export default function ServiceModal({
  isOpen,
  onClose,
  serviceToEdit,
  onServiceSaved,
}) {
  const isEditing = Boolean(serviceToEdit);

  // Form State
  const [activeTab, setActiveTab] = useState('basic');
  const [formData, setFormData] = useState({
    name: '',
    slug: '',
    category: SERVICE_CATEGORIES[0],
    shortDescription: '',
    fullDescription: '',
    methodology: '',
    workflow: '',
    sampleRequirements: '',
    deliverables: '',
    priceStatus: 'confirmed',
    price: '',
    currency: 'INR',
    priceUnit: 'per sample',
    turnaroundDays: '',
    turnaroundLabel: '',
    turnaroundIsEstimate: true,
    image: '',
    imageAlt: '',
    storageProvider: '',
    storageKey: '',
    imageMimeType: '',
    imageFileSize: 0,
    isActive: true,
    sortOrder: '',
  });

  const [saving, setSaving] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [successBanner, setSuccessBanner] = useState('');

  // Device File Upload State (deferred upload until submit to avoid orphaned storage objects)
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');

  // Auto-slugify helper
  const slugify = (text) =>
    String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  useEffect(() => {
    if (serviceToEdit) {
      setFormData({
        name: serviceToEdit.name || '',
        slug: serviceToEdit.slug || '',
        category: serviceToEdit.category || SERVICE_CATEGORIES[0],
        shortDescription: serviceToEdit.shortDescription || serviceToEdit.description || '',
        fullDescription: serviceToEdit.fullDescription || '',
        methodology: serviceToEdit.methodology || '',
        workflow: serviceToEdit.workflow || '',
        sampleRequirements: serviceToEdit.sampleRequirements || '',
        deliverables: serviceToEdit.deliverables || '',
        priceStatus: serviceToEdit.priceStatus || 'quote_only',
        price: serviceToEdit.price !== null && serviceToEdit.price !== undefined ? String(serviceToEdit.price) : '',
        currency: serviceToEdit.currency || 'INR',
        priceUnit: serviceToEdit.priceUnit || '',
        turnaroundDays: serviceToEdit.turnaroundDays ? String(serviceToEdit.turnaroundDays) : '',
        turnaroundLabel: serviceToEdit.turnaroundLabel || '',
        turnaroundIsEstimate: serviceToEdit.turnaroundIsEstimate !== false,
        image: serviceToEdit.image || (serviceToEdit.images?.[0] || ''),
        imageAlt: serviceToEdit.imageAlt || '',
        storageProvider: serviceToEdit.storageProvider || '',
        storageKey: serviceToEdit.storageKey || '',
        imageMimeType: serviceToEdit.imageMimeType || '',
        imageFileSize: serviceToEdit.imageFileSize || 0,
        isActive: serviceToEdit.isActive !== false,
        sortOrder: serviceToEdit.sortOrder !== undefined ? String(serviceToEdit.sortOrder) : '',
      });
    } else {
      // Default initial form state for create mode
      setFormData({
        name: '',
        slug: '',
        category: SERVICE_CATEGORIES[0],
        shortDescription: '',
        fullDescription: '',
        methodology: '',
        workflow: '',
        sampleRequirements: '',
        deliverables: '',
        priceStatus: 'confirmed',
        price: '',
        currency: 'INR',
        priceUnit: 'per sample',
        turnaroundDays: '',
        turnaroundLabel: '',
        turnaroundIsEstimate: true,
        image: '',
        imageAlt: '',
        storageProvider: '',
        storageKey: '',
        imageMimeType: '',
        imageFileSize: 0,
        isActive: true,
        sortOrder: '',
      });
    }
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setUploadedFileName('');
    setUploadProgress(0);
    setUploadError('');
    setErrorBanner('');
    setSuccessBanner('');
    setActiveTab('basic');
  }, [serviceToEdit, isOpen]);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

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

  const handleNameChange = (e) => {
    const newName = e.target.value;
    setFormData((prev) => ({
      ...prev,
      name: newName,
      // Auto-generate slug if creating or if slug matches old auto-generated slug
      slug: !isEditing || !prev.slug ? slugify(newName) : prev.slug,
    }));
  };

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError('');
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Image size exceeds the 5 MB limit. Please select a smaller file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    if (!validTypes.includes((file.type || '').toLowerCase())) {
      setUploadError('Invalid format. Only JPEG, PNG, and WebP images are allowed.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setSelectedFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
    setUploadedFileName(file.name);
    if (!formData.imageAlt) {
      setFormData((prev) => ({
        ...prev,
        imageAlt: prev.imageAlt || `${prev.name || 'Service'} illustration`,
      }));
    }
  };

  const handleRemoveImage = () => {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setFormData((prev) => ({
      ...prev,
      image: '',
      storageProvider: '',
      storageKey: '',
      imageMimeType: '',
      imageFileSize: 0,
    }));
    setUploadedFileName('');
    setUploadProgress(0);
    setUploadError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || uploading) return;

    setErrorBanner('');
    setSuccessBanner('');
    setUploadError('');

    // Validation
    if (!formData.name.trim()) {
      setErrorBanner('Service name is required.');
      setActiveTab('basic');
      return;
    }
    if (!formData.slug.trim()) {
      setErrorBanner('Service slug is required.');
      setActiveTab('basic');
      return;
    }
    if (!SERVICE_CATEGORIES.includes(formData.category)) {
      setErrorBanner('Please select a valid service category.');
      setActiveTab('basic');
      return;
    }

    if (formData.priceStatus !== 'quote_only') {
      if (formData.price === '' || formData.price === null || formData.price === undefined) {
        setErrorBanner(
          `${formData.priceStatus === 'confirmed' ? 'Confirmed' : 'Indicative'} price requires a valid positive amount.`,
        );
        setActiveTab('pricing');
        return;
      }
      const p = Number(formData.price);
      if (isNaN(p) || p <= 0) {
        setErrorBanner('Price must be a valid positive number greater than zero.');
        setActiveTab('pricing');
        return;
      }
    }

    setSaving(true);
    try {
      let mediaPayload = {
        image: formData.image.trim(),
        storageProvider: formData.storageProvider || '',
        storageKey: formData.storageKey || '',
        imageMimeType: formData.imageMimeType || '',
        imageFileSize: Number(formData.imageFileSize) || 0,
      };

      if (selectedFile) {
        setUploading(true);
        setUploadProgress(5);
        const uploaded = await uploadServiceImageFile(selectedFile, (percent) => {
          setUploadProgress(percent);
        });
        mediaPayload = {
          image: uploaded.imageUrl,
          storageProvider: uploaded.storageProvider || '',
          storageKey: uploaded.storageKey || '',
          imageMimeType: uploaded.mimeType || '',
          imageFileSize: Number(uploaded.size) || 0,
        };
      }

      const payload = {
        name: formData.name.trim(),
        slug: slugify(formData.slug),
        category: formData.category,
        shortDescription: formData.shortDescription.trim(),
        fullDescription: formData.fullDescription.trim(),
        methodology: formData.methodology.trim(),
        workflow: formData.workflow.trim(),
        sampleRequirements: formData.sampleRequirements.trim(),
        deliverables: formData.deliverables.trim(),
        priceStatus: formData.priceStatus,
        price:
          formData.priceStatus === 'quote_only' || formData.price === ''
            ? null
            : Number(formData.price),
        currency: 'INR',
        priceUnit: formData.priceUnit.trim(),
        turnaroundDays: formData.turnaroundDays ? parseInt(formData.turnaroundDays, 10) : null,
        turnaroundLabel: formData.turnaroundLabel.trim(),
        turnaroundIsEstimate: Boolean(formData.turnaroundIsEstimate),
        ...mediaPayload,
        imageAlt: formData.imageAlt.trim(),
        isActive: Boolean(formData.isActive),
        sortOrder: formData.sortOrder !== '' ? Number(formData.sortOrder) : undefined,
      };

      let result;
      if (isEditing) {
        result = await updateAdminService(serviceToEdit._id, payload);
        setSuccessBanner(`Service "${result.service.name}" updated successfully.`);
      } else {
        result = await createAdminService(payload);
        setSuccessBanner(`Service "${result.service.name}" created successfully.`);
      }

      if (onServiceSaved) {
        onServiceSaved(result.service);
      }

      // Close modal smoothly after brief success display
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        'Failed to save service. Please review the inputs and try again.';
      setErrorBanner(msg);
      if (selectedFile) {
        setUploadError(msg);
        setUploadProgress(0);
      }
    } finally {
      setUploading(false);
      setSaving(false);
    }
  };

  const activePreviewUrl = localPreviewUrl || formData.image;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-modal-title"
      onClick={() => !saving && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto bg-black/85 backdrop-blur-sm animate-fadeIn"
    >
      <div
        className="relative w-full max-w-4xl bg-[#0f0915] border border-[#352440] rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#352440] bg-[#160d20] flex items-center justify-between sticky top-0 z-10">
          <div>
            <h2
              id="service-modal-title"
              className="font-serif text-xl sm:text-2xl text-[#F5F2F8] tracking-wide"
            >
              {isEditing ? 'Edit Service' : 'Create New Service'}
            </h2>
            <p className="text-xs text-[#AE9ABB] mt-0.5">
              {isEditing
                ? `Updating catalogue entry: ${serviceToEdit.name}`
                : 'Add a new scientific service to the BIOVAULT service catalogue'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#AE9ABB] hover:text-[#F5F2F8] hover:bg-[#251535] transition-colors"
            aria-label="Close dialog"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="px-6 border-b border-[#352440] bg-[#120B18] flex gap-2 overflow-x-auto scrollbar-none">
          {[
            { id: 'basic', label: '1. Basic Info' },
            { id: 'pricing', label: '2. Pricing & Delivery' },
            { id: 'specs', label: '3. Technical Specs' },
            { id: 'media', label: '4. Imagery' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 px-3 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-[#5A3798] text-[#F5F2F8]'
                  : 'border-transparent text-[#AE9ABB] hover:text-[#F5F2F8]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6 text-xs text-[#F5F2F8]">
          {/* Notification Banners */}
          {errorBanner && (
            <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-500/40 text-red-200 text-xs flex items-center gap-2">
              <svg className="w-4 h-4 text-red-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span>{errorBanner}</span>
            </div>
          )}

          {successBanner && (
            <div className="p-3.5 rounded-xl bg-green-950/40 border border-green-500/40 text-green-200 text-xs flex items-center gap-2">
              <svg className="w-4 h-4 text-green-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span>{successBanner}</span>
            </div>
          )}

          {/* TAB 1: BASIC INFO */}
          {activeTab === 'basic' && (
            <div className="space-y-4">
              <div>
                <label className="block text-[#AE9ABB] font-medium mb-1">
                  Service Name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={handleNameChange}
                  maxLength={140}
                  placeholder="e.g. Microbial Identification Service"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">
                    URL Slug <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.slug}
                    onChange={(e) => handleInputChange('slug', slugify(e.target.value))}
                    placeholder="e.g. microbial-identification-service"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] font-mono text-[11px] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                  />
                  <p className="text-[10px] text-[#AE9ABB]/60 mt-1">Unique URL identifier for this service.</p>
                </div>

                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">
                    Service Category <span className="text-red-400">*</span>
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => handleInputChange('category', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] focus:outline-none focus:border-[#5A3798] transition-colors"
                  >
                    {SERVICE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} className="bg-[#120B18] text-[#F5F2F8]">
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">Sort Order</label>
                  <input
                    type="number"
                    value={formData.sortOrder}
                    onChange={(e) => handleInputChange('sortOrder', e.target.value)}
                    placeholder="e.g. 1, 2, 3..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                  />
                  <p className="text-[10px] text-[#AE9ABB]/60 mt-1">Numerical order in public and admin lists.</p>
                </div>

                <div className="flex items-center gap-3 pt-5">
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.isActive}
                      onChange={(e) => handleInputChange('isActive', e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-[#352440] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#5A3798]" />
                  </label>
                  <div>
                    <span className="font-semibold text-[#F5F2F8]">Active Service</span>
                    <p className="text-[10px] text-[#AE9ABB]/70">
                      When inactive, this service is hidden from the public website and booking flows.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PRICING & TURNAROUND */}
          {activeTab === 'pricing' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#5A3798]/10 border border-[#5A3798]/30 space-y-1">
                <span className="font-bold text-[#F5F2F8] block">BIOVAULT Pricing Rules</span>
                <p className="text-[11px] text-[#AE9ABB]">
                  BIOVAULT is currently not GST registered (no tax added). Price-on-request services
                  must never display ₹0 in quotations or public catalogues.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">
                    Price Status <span className="text-red-400">*</span>
                  </label>
                  <select
                    value={formData.priceStatus}
                    onChange={(e) => handleInputChange('priceStatus', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] focus:outline-none focus:border-[#5A3798] transition-colors"
                  >
                    <option value="confirmed" className="bg-[#120B18]">Confirmed (Fixed verified price)</option>
                    <option value="indicative" className="bg-[#120B18]">Indicative (Estimate range)</option>
                    <option value="quote_only" className="bg-[#120B18]">Quote Only (Price on Request)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">
                    Price (INR ₹)
                  </label>
                  <input
                    type="number"
                    disabled={formData.priceStatus === 'quote_only'}
                    value={formData.priceStatus === 'quote_only' ? '' : formData.price}
                    onChange={(e) => handleInputChange('price', e.target.value)}
                    placeholder={formData.priceStatus === 'quote_only' ? 'Price on Request (null)' : 'e.g. 1850'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                  <p className="text-[10px] text-[#AE9ABB]/60 mt-1">
                    {formData.priceStatus === 'quote_only'
                      ? 'Locked to Price on Request.'
                      : 'Fixed or starting price per unit.'}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[#AE9ABB] font-medium mb-1">Price Unit</label>
                <input
                  type="text"
                  value={formData.priceUnit}
                  onChange={(e) => handleInputChange('priceUnit', e.target.value)}
                  placeholder="e.g. per sample, per strain, per sequence, per stock"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">Turnaround Days</label>
                  <input
                    type="number"
                    min="1"
                    value={formData.turnaroundDays}
                    onChange={(e) => handleInputChange('turnaroundDays', e.target.value)}
                    placeholder="e.g. 3, 5, 7"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">Turnaround Label</label>
                  <input
                    type="text"
                    value={formData.turnaroundLabel}
                    onChange={(e) => handleInputChange('turnaroundLabel', e.target.value)}
                    placeholder="e.g. 3-5 business days"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: TECHNICAL SPECS */}
          {activeTab === 'specs' && (
            <div className="space-y-4">
              <div>
                <label className="block text-[#AE9ABB] font-medium mb-1">Short Description</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={formData.shortDescription}
                  onChange={(e) => handleInputChange('shortDescription', e.target.value)}
                  placeholder="Brief summary displayed on cards and search results..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                />
                <span className="text-[10px] text-[#AE9ABB]/60">{formData.shortDescription.length} / 300</span>
              </div>

              <div>
                <label className="block text-[#AE9ABB] font-medium mb-1">Full Description</label>
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={formData.fullDescription}
                  onChange={(e) => handleInputChange('fullDescription', e.target.value)}
                  placeholder="Comprehensive scientific description of this service..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">Methodology</label>
                  <textarea
                    rows={2}
                    maxLength={1500}
                    value={formData.methodology}
                    onChange={(e) => handleInputChange('methodology', e.target.value)}
                    placeholder="Laboratory protocols, sequencing techniques, standard operating procedures..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">Workflow</label>
                  <textarea
                    rows={2}
                    maxLength={1500}
                    value={formData.workflow}
                    onChange={(e) => handleInputChange('workflow', e.target.value)}
                    placeholder="Step-by-step processing workflow..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">Sample Requirements</label>
                  <textarea
                    rows={2}
                    maxLength={800}
                    value={formData.sampleRequirements}
                    onChange={(e) => handleInputChange('sampleRequirements', e.target.value)}
                    placeholder="Specimen volume, purity, preservation condition, storage..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[#AE9ABB] font-medium mb-1">Deliverables</label>
                  <textarea
                    rows={2}
                    maxLength={800}
                    value={formData.deliverables}
                    onChange={(e) => handleInputChange('deliverables', e.target.value)}
                    placeholder="Reports, chromatograms, FASTA sequences, certificates..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: IMAGERY */}
          {activeTab === 'media' && (
            <div className="space-y-5">
              {/* Device Upload Section */}
              <div className="p-4 rounded-xl bg-[#160d20] border border-[#352440] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-xs text-[#F5F2F8] block">
                      Upload from Device
                    </span>
                    <p className="text-[11px] text-[#AE9ABB]">
                      Upload directly from your device (JPEG, PNG, WebP — max 5 MB). Optimized automatically on save.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={saving || uploading}
                    className="w-full sm:w-auto px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#5A3798] hover:bg-[#7245be] text-xs font-semibold text-[#F5F2F8] transition-colors disabled:opacity-40 flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                    </svg>
                    <span>{uploading ? 'Uploading...' : selectedFile ? 'Change Image' : 'Choose File'}</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>

                {/* Upload Progress Bar */}
                {uploading && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between text-[10px] text-[#AE9ABB]">
                      <span>Optimizing &amp; uploading to storage...</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-[#352440] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#5A3798] transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Upload Error Banner */}
                {uploadError && (
                  <p className="text-[11px] text-red-400 font-medium">{uploadError}</p>
                )}
              </div>

              {/* Direct Path / URL Input */}
              <div>
                <label className="block text-[#AE9ABB] font-medium mb-1">
                  Or Specify Image URL / Reference Path
                </label>
                <input
                  type="text"
                  value={formData.image}
                  disabled={Boolean(selectedFile) || saving}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      image: nextVal,
                      storageKey: '',
                      storageProvider: nextVal.startsWith('/uploads/')
                        ? 'local'
                        : /^https?:\/\//i.test(nextVal)
                          ? 'external_url'
                          : '',
                    }));
                  }}
                  placeholder="e.g. https://... or /images/services/..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors font-mono text-[11px] disabled:opacity-50"
                />
                <p className="text-[10px] text-[#AE9ABB]/60 mt-1">
                  Supports Supabase cloud URLs, local catalog references, or external CDN URLs.
                </p>
              </div>

              {/* Image Alt Text */}
              <div>
                <label className="block text-[#AE9ABB] font-medium mb-1">
                  Image Alt Text (Accessibility &amp; SEO)
                </label>
                <input
                  type="text"
                  value={formData.imageAlt}
                  onChange={(e) => handleInputChange('imageAlt', e.target.value)}
                  placeholder="e.g. Bacterial culture sequencing illustration"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#120B18] border border-[#352440] text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
                />
              </div>

              {/* Active Image Preview Card */}
              {activePreviewUrl && (
                <div className="p-4 rounded-xl bg-[#120B18] border border-[#352440] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F5F2F8]">Current Image Preview</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1 rounded text-[11px] font-medium text-[#AE9ABB] hover:text-[#F5F2F8] hover:bg-[#1f132b] transition-colors disabled:opacity-40"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleRemoveImage}
                        className="px-2.5 py-1 rounded text-[11px] font-medium text-red-400 hover:text-red-300 hover:bg-red-950/30 transition-colors disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    <div className="w-36 h-24 rounded-lg overflow-hidden border border-[#352440] bg-[#0B0612] shrink-0">
                      <img
                        src={activePreviewUrl}
                        alt={formData.imageAlt || 'Service Preview'}
                        width="144"
                        height="96"
                        decoding="async"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.target.style.opacity = '0.3';
                        }}
                      />
                    </div>
                    <div className="space-y-1 text-[11px] break-all">
                      <p className="text-[#AE9ABB]">
                        <span className="font-medium text-[#F5F2F8]">Source:</span>{' '}
                        {localPreviewUrl ? 'Pending upload on save' : formData.image}
                      </p>
                      {uploadedFileName && (
                        <p className="text-[#AE9ABB]">
                          <span className="font-medium text-[#F5F2F8]">Selected File:</span>{' '}
                          {uploadedFileName}
                        </p>
                      )}
                      <p className="text-[#768340] font-medium">
                        {localPreviewUrl
                          ? '✓ Ready — will optimize & upload to cloud storage on save'
                          : '✓ Validated and ready to save'}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#352440] flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-[#352440] bg-[#120B18] hover:bg-[#1e1329] text-[#AE9ABB] hover:text-[#F5F2F8] font-medium transition-colors"
            >
              Cancel
            </button>

            <div className="flex items-center gap-3">
              {activeTab !== 'basic' && (
                <button
                  type="button"
                  onClick={() => {
                    const tabs = ['basic', 'pricing', 'specs', 'media'];
                    const idx = tabs.indexOf(activeTab);
                    if (idx > 0) setActiveTab(tabs[idx - 1]);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-[#352440] text-[#AE9ABB] hover:text-[#F5F2F8] transition-colors"
                >
                  Previous
                </button>
              )}

              {activeTab !== 'media' ? (
                <button
                  type="button"
                  onClick={() => {
                    const tabs = ['basic', 'pricing', 'specs', 'media'];
                    const idx = tabs.indexOf(activeTab);
                    if (idx < tabs.length - 1) setActiveTab(tabs[idx + 1]);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#352440] hover:bg-[#5A3798]/60 text-[#F5F2F8] font-semibold transition-colors"
                >
                  Next Step
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#5A3798] hover:bg-[#7245be] text-[#F5F2F8] font-semibold transition-colors shadow-lg disabled:opacity-40 flex items-center gap-2"
                >
                  {saving ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{isEditing ? 'Save Changes' : 'Create Service'}</span>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
