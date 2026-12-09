import { useEffect, useState } from 'react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import GalleryModal from '../../components/admin/GalleryModal';
import {
  deleteAdminGalleryItem,
  fetchAdminGalleryItems,
  reorderAdminGalleryItems,
  toggleAdminGalleryStatus,
} from '../../services/adminGalleryApi';

const CATEGORY_TABS = ['All', 'Lab', 'Team', 'Equipment', 'Research', 'Events'];

const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'inactive', label: 'Inactive' },
];

export default function AdminGalleryPage() {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ all: 0, active: 0, inactive: 0, byCategory: {} });
  const [storageProvider, setStorageProvider] = useState('supabase');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [activeStatus, setActiveStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);

  // Confirm deactivation / deletion state
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [reorderingId, setReorderingId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadGallery = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await fetchAdminGalleryItems({
        search,
        category: activeCategory,
        status: activeStatus,
      });
      setItems(data?.items || []);
      if (data?.counts) setCounts(data.counts);
      if (data?.storageProvider) setStorageProvider(data.storageProvider);
    } catch (err) {
      setErrorMessage(
        err?.response?.data?.error?.message || 'Failed to load gallery items.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGallery();
  }, [search, activeCategory, activeStatus]);

  const handleOpenCreate = () => {
    setSelectedItem(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (item) => {
    setSelectedItem(item);
    setModalOpen(true);
  };

  const executeStatusToggle = async (item, nextIsActive) => {
    setTogglingId(item._id);
    setErrorMessage('');
    try {
      await toggleAdminGalleryStatus(item._id, nextIsActive);
      await loadGallery();
    } catch (err) {
      setErrorMessage(
        err?.response?.data?.error?.message || 'Failed to update gallery item status.',
      );
    } finally {
      setTogglingId(null);
      setConfirmTarget(null);
    }
  };

  const handleToggleClick = (item) => {
    if (item.isActive) {
      // Confirm before hiding an active gallery item from the public API
      setConfirmTarget(item);
    } else {
      executeStatusToggle(item, true);
    }
  };

  const executeDelete = async (item) => {
    setDeletingId(item._id);
    setErrorMessage('');
    try {
      await deleteAdminGalleryItem(item._id);
      await loadGallery();
    } catch (err) {
      setErrorMessage(
        err?.response?.data?.error?.message || 'Failed to delete gallery item.',
      );
    } finally {
      setDeletingId(null);
      setConfirmDeleteTarget(null);
    }
  };

  const handleReorder = async (itemId, direction) => {
    setReorderingId(itemId);
    setErrorMessage('');
    try {
      await reorderAdminGalleryItems({ itemId, direction });
      await loadGallery();
    } catch (err) {
      setErrorMessage(
        err?.response?.data?.error?.message || 'Failed to reorder gallery items.',
      );
    } finally {
      setReorderingId(null);
    }
  };

  const canReorder = activeCategory === 'All' && activeStatus === 'all' && !search.trim();

  return (
    <div className="max-w-7xl mx-auto pt-2 sm:pt-0 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#352440] pb-6">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl text-[#F5F2F8] tracking-wide">
            Gallery Management
          </h1>
          <p className="text-sm text-[#AE9ABB] mt-1">
            Upload, organize, and curate verified laboratory and research imagery for the public gallery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
              storageProvider === 'supabase'
                ? 'bg-[#768340]/15 text-[#9bb056] border-[#768340]/40'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                storageProvider === 'supabase' ? 'bg-[#768340]' : 'bg-amber-400'
              }`}
            />
            <span>
              {storageProvider === 'supabase' ? 'Supabase Storage Active' : 'Local Dev Storage'}
            </span>
          </span>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#5A3798] hover:bg-[#6a44ad] text-xs font-semibold text-[#F5F2F8] shadow-md shadow-[#5A3798]/25 transition-all"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span>Add Gallery Image</span>
          </button>
        </div>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-[#352440] bg-[#120B18]">
          <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider">
            Total Gallery Items
          </div>
          <div className="text-2xl font-serif font-bold text-[#F5F2F8] mt-1">{counts.all}</div>
        </div>
        <div className="p-4 rounded-xl border border-[#352440] bg-[#120B18]">
          <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider">
            Active (Publicly Visible)
          </div>
          <div className="text-2xl font-serif font-bold text-[#9bb056] mt-1">{counts.active}</div>
        </div>
        <div className="p-4 rounded-xl border border-[#352440] bg-[#120B18]">
          <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider">
            Inactive (Hidden)
          </div>
          <div className="text-2xl font-serif font-bold text-[#AE9ABB] mt-1">{counts.inactive}</div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="p-4 rounded-2xl border border-[#352440] bg-[#120B18] space-y-4">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {/* Search */}
          <div className="relative flex-1">
            <span className="absolute inset-y-0 left-3 flex items-center text-[#AE9ABB]">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </span>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search gallery by title, description, or alt text..."
              className="w-full pl-9 pr-8 py-2 bg-[#0B0710] border border-[#352440] rounded-xl text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/60 focus:outline-none focus:border-[#5A3798]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute inset-y-0 right-2.5 flex items-center text-[#AE9ABB] hover:text-[#F5F2F8]"
              >
                ✕
              </button>
            )}
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5 bg-[#0B0710] p-1 rounded-xl border border-[#352440]">
            {STATUS_FILTERS.map((sf) => (
              <button
                key={sf.key}
                type="button"
                onClick={() => setActiveStatus(sf.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activeStatus === sf.key
                    ? 'bg-[#5A3798] text-[#F5F2F8]'
                    : 'text-[#AE9ABB] hover:text-[#F5F2F8]'
                }`}
              >
                {sf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#352440]/60">
          <span className="text-xs text-[#AE9ABB] font-medium mr-1">Category:</span>
          {CATEGORY_TABS.map((cat) => {
            const count = cat === 'All' ? counts.all : counts.byCategory?.[cat] || 0;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                  activeCategory === cat
                    ? 'bg-[#5A3798] text-[#F5F2F8] shadow-sm shadow-[#5A3798]/30'
                    : 'bg-[#0B0710] border border-[#352440] text-[#AE9ABB] hover:text-[#F5F2F8] hover:border-[#5A3798]/50'
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {errorMessage && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-xs">
          {errorMessage}
        </div>
      )}

      {/* Gallery Items List */}
      <div className="border border-[#352440] rounded-2xl bg-[#0D0813] overflow-hidden shadow-xl">
        {loading ? (
          <div className="py-20 text-center text-[#AE9ABB] space-y-3">
            <div className="inline-block w-8 h-8 border-2 border-[#5A3798] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-medium">Loading gallery items...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="py-20 px-6 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#120B18] border border-[#352440] flex items-center justify-center text-[#AE9ABB]">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.75}
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
            </div>
            <h3 className="text-sm font-semibold text-[#F5F2F8]">
              {counts.all === 0 ? 'No gallery images uploaded yet' : 'No matching gallery items'}
            </h3>
            <p className="text-xs text-[#AE9ABB] max-w-md mx-auto">
              {counts.all === 0
                ? 'Upload authentic BIOVAULT laboratory, team, equipment, research, or event photographs using the button above.'
                : 'Try clearing your search or switching category/status filters.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 p-5">
            {items.map((item, idx) => (
              <div
                key={item._id}
                className={`rounded-xl border bg-[#0B0710] overflow-hidden flex flex-col transition-all ${
                  item.isActive
                    ? 'border-[#352440] hover:border-[#5A3798]/60'
                    : 'border-[#352440]/50 opacity-75'
                }`}
              >
                {/* Thumbnail */}
                <div className="relative h-48 bg-[#120B18] border-b border-[#352440]">
                  <img
                    src={item.imageUrl}
                    alt={item.imageAlt || item.title}
                    width="640"
                    height="384"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.style.opacity = '0.25';
                    }}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm border border-white/10 text-[11px] font-mono text-[#F5F2F8]">
                      #{item.sortOrder}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#5A3798]/85 backdrop-blur-sm text-[11px] font-semibold text-[#F5F2F8]">
                      {item.category}
                    </span>
                    {Boolean(item.videoUrl) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/75 backdrop-blur-sm border border-[#AE9ABB]/40 text-[11px] font-medium text-[#F5F2F8]">
                        <svg className="w-3 h-3 text-[#9bb056]" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M8 5v14l11-7z" />
                        </svg>
                        Video
                      </span>
                    )}
                  </div>
                  <div className="absolute top-2.5 right-2.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border backdrop-blur-sm ${
                        item.isActive
                          ? 'bg-[#768340]/85 text-white border-[#768340]'
                          : 'bg-black/75 text-[#AE9ABB] border-[#352440]'
                      }`}
                    >
                      {item.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>

                {/* Details */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <h3 className="text-sm font-serif font-bold text-[#F5F2F8] line-clamp-1">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#AE9ABB] line-clamp-2 min-h-[2rem]">
                      {item.description || 'No description provided.'}
                    </p>
                    <div className="text-[11px] text-[#AE9ABB]/70 truncate">
                      <strong>Alt:</strong> {item.imageAlt || '—'}
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="pt-3 border-t border-[#352440]/60 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!canReorder || idx === 0 || reorderingId === item._id}
                        onClick={() => handleReorder(item._id, 'up')}
                        aria-label={`Move ${item.title} up`}
                        className="p-1.5 rounded-lg border border-[#352440] bg-[#120B18] text-[#AE9ABB] hover:text-[#F5F2F8] disabled:opacity-30 disabled:pointer-events-none"
                        title={canReorder ? 'Move up' : 'Clear filters to reorder'}
                      >
                        <span aria-hidden="true">▲</span>
                      </button>
                      <button
                        type="button"
                        disabled={!canReorder || idx === items.length - 1 || reorderingId === item._id}
                        onClick={() => handleReorder(item._id, 'down')}
                        aria-label={`Move ${item.title} down`}
                        className="p-1.5 rounded-lg border border-[#352440] bg-[#120B18] text-[#AE9ABB] hover:text-[#F5F2F8] disabled:opacity-30 disabled:pointer-events-none"
                        title={canReorder ? 'Move down' : 'Clear filters to reorder'}
                      >
                        <span aria-hidden="true">▼</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={togglingId === item._id || deletingId === item._id}
                        onClick={() => handleToggleClick(item)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50 ${
                          item.isActive
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                            : 'border-[#768340]/40 bg-[#768340]/15 text-[#9bb056] hover:bg-[#768340]/25'
                        }`}
                      >
                        {item.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === item._id}
                        onClick={() => handleOpenEdit(item)}
                        className="px-3 py-1.5 rounded-lg border border-[#5A3798]/60 bg-[#5A3798]/20 hover:bg-[#5A3798]/40 text-[#F5F2F8] text-xs font-medium transition-all disabled:opacity-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === item._id}
                        onClick={() => setConfirmDeleteTarget(item)}
                        className="px-2.5 py-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium transition-all disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Gallery Modal */}
      <GalleryModal
        isOpen={modalOpen}
        itemToEdit={selectedItem}
        onClose={() => setModalOpen(false)}
        onSaved={loadGallery}
      />

      {/* Confirmation Dialog before deactivating a live gallery item */}
      <ConfirmDialog
        isOpen={Boolean(confirmTarget)}
        title="Deactivate Gallery Image"
        message={
          confirmTarget
            ? `Deactivating "${confirmTarget.title}" will hide it from the public Gallery API while preserving its record and stored image. Do you want to continue?`
            : ''
        }
        confirmLabel="Deactivate Image"
        variant="warning"
        loading={Boolean(confirmTarget && togglingId === confirmTarget._id)}
        onConfirm={() => confirmTarget && executeStatusToggle(confirmTarget, false)}
        onCancel={() => setConfirmTarget(null)}
      />

      {/* Confirmation Dialog before permanently deleting a gallery item */}
      <ConfirmDialog
        isOpen={Boolean(confirmDeleteTarget)}
        title="Delete Gallery Item"
        message={
          confirmDeleteTarget
            ? `Permanently deleting "${confirmDeleteTarget.title}" will remove its database record and clean up its stored media${confirmDeleteTarget.videoUrl ? ' (including its uploaded video)' : ''}. This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Permanently"
        variant="danger"
        loading={Boolean(confirmDeleteTarget && deletingId === confirmDeleteTarget._id)}
        onConfirm={() => confirmDeleteTarget && executeDelete(confirmDeleteTarget)}
        onCancel={() => setConfirmDeleteTarget(null)}
      />
    </div>
  );
}
