import { useEffect, useState } from 'react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import ServiceModal from '../../components/admin/ServiceModal';
import {
  deleteAdminService,
  fetchAdminServices,
  reorderAdminServices,
  toggleAdminServiceStatus,
} from '../../services/adminServicesApi';

const CATEGORY_TABS = [
  'All',
  'Microbial Identification Services',
  'Molecular & Genetic Analysis',
  'Microbial Characterization & Profiling',
  'Culture Media & Laboratory Supplies',
  'Culture Preservation Services',
];

const STATUS_FILTERS = [
  { key: 'all', label: 'All Services' },
  { key: 'active', label: 'Active' },
  { key: 'inactive', label: 'Inactive' },
];

export default function AdminServicesPage() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({ all: 0, active: 0, inactive: 0, byCategory: {} });
  const [activeCategory, setActiveCategory] = useState('All');
  const [activeStatus, setActiveStatus] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState({ type: '', text: '' });

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedService, setSelectedService] = useState(null);

  // Status toggle, delete & reorder in-flight tracking
  const [togglingId, setTogglingId] = useState(null);
  const [reorderingId, setReorderingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadServices = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await fetchAdminServices({
        search: searchTerm,
        category: activeCategory,
        status: activeStatus,
      });
      setServices(data?.services || []);
      if (data?.counts) {
        setCounts(data.counts);
      }
    } catch (err) {
      setErrorMessage(
        err?.response?.data?.error?.message || 'Failed to load services catalogue.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices();
  }, [activeCategory, activeStatus]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadServices();
  };

  const handleToggleStatus = async (service) => {
    setTogglingId(service._id);
    setFeedbackBanner({ type: '', text: '' });
    try {
      const updated = await toggleAdminServiceStatus(service._id, !service.isActive);
      setServices((prev) =>
        prev.map((s) => (s._id === service._id ? updated.service : s)),
      );
      setFeedbackBanner({
        type: 'success',
        text: `Service "${service.name}" ${updated.service.isActive ? 'activated' : 'deactivated'}.`,
      });
      // Refresh counts in background
      fetchAdminServices({ search: searchTerm, category: activeCategory, status: activeStatus })
        .then((d) => d?.counts && setCounts(d.counts))
        .catch(() => {});
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        text: err?.response?.data?.error?.message || 'Failed to update service status.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleMove = async (service, direction) => {
    setReorderingId(service._id);
    setFeedbackBanner({ type: '', text: '' });
    try {
      const result = await reorderAdminServices({
        serviceId: service._id,
        direction,
      });
      if (result?.services) {
        setServices(result.services);
      } else {
        await loadServices();
      }
      setFeedbackBanner({
        type: 'success',
        text: `Order updated for "${service.name}".`,
      });
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        text: err?.response?.data?.error?.message || 'Failed to reorder service.',
      });
    } finally {
      setReorderingId(null);
    }
  };

  const handleOpenCreate = () => {
    setSelectedService(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (service) => {
    setSelectedService(service);
    setModalOpen(true);
  };

  const handleServiceSaved = (savedService) => {
    setFeedbackBanner({
      type: 'success',
      text: `Service "${savedService.name}" saved successfully.`,
    });
    loadServices();
  };

  const formatPrice = (service) => {
    if (service.priceStatus === 'quote_only' || service.price === null || service.price === undefined) {
      return (
        <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
          Price on Request
        </span>
      );
    }

    const priceText = `₹${Number(service.price).toLocaleString('en-IN')}`;
    const unitText = service.priceUnit ? ` / ${service.priceUnit}` : '';
    const isIndicative = service.priceStatus === 'indicative';

    return (
      <div className="flex flex-col">
        <span className="font-semibold text-[#F5F2F8]">
          {priceText}
          <span className="text-xs text-[#AE9ABB] font-normal">{unitText}</span>
        </span>
        {isIndicative && (
          <span className="text-[10px] text-amber-400 font-medium">Indicative estimate</span>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#352440] pb-6">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl text-[#F5F2F8] tracking-wide">
            Service Catalogue Management
          </h1>
          <p className="text-sm text-[#AE9ABB] mt-1">
            Manage biotechnology laboratory services, pricing rules, technical workflows, and catalogue display ordering.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={loadServices}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#352440] bg-[#120B18] hover:bg-[#1f132b] text-xs font-semibold text-[#F5F2F8] transition-colors"
          >
            <svg
              className={`w-4 h-4 text-[#AE9ABB] ${loading ? 'animate-spin' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#5A3798] hover:bg-[#7245be] text-xs font-semibold text-[#F5F2F8] transition-colors shadow-lg"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span>Add Service</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner.text && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            feedbackBanner.type === 'error'
              ? 'bg-red-950/40 border-red-500/40 text-red-200'
              : 'bg-green-950/40 border-green-500/40 text-green-200'
          }`}
        >
          <span>{feedbackBanner.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner({ type: '', text: '' })}
            className="text-xs opacity-70 hover:opacity-100 ml-4"
          >
            ✕
          </button>
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {STATUS_FILTERS.map((tab) => {
            const isActive = activeStatus === tab.key;
            const count = counts[tab.key] ?? 0;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveStatus(tab.key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all flex items-center gap-2 border ${
                  isActive
                    ? 'bg-[#51375b] text-[#F5F2F8] border-[#AE9ABB]/40 font-semibold shadow-md'
                    : 'bg-[#120B18] text-[#AE9ABB] border-[#352440]/80 hover:text-[#F5F2F8]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full ${
                    isActive ? 'bg-[#120B18]/70 text-[#F5F2F8]' : 'bg-[#1e1329] text-[#AE9ABB]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search Bar */}
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search service name or slug..."
              className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[#120B18] border border-[#352440] text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/50 focus:outline-none focus:border-[#5A3798] transition-colors"
            />
            <svg
              className="w-4 h-4 text-[#AE9ABB] absolute left-3 top-2.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-[#352440] hover:bg-[#5A3798]/60 text-xs font-semibold text-[#F5F2F8] transition-colors"
          >
            Search
          </button>
          {searchTerm && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                loadServices();
              }}
              className="px-2.5 py-2 text-xs text-[#AE9ABB] hover:text-[#F5F2F8]"
            >
              Clear
            </button>
          )}
        </form>
      </div>

      {/* Category Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-[#352440]/60">
        {CATEGORY_TABS.map((cat) => {
          const isSelected = activeCategory === cat;
          const count = cat === 'All' ? counts.all : counts.byCategory?.[cat] ?? 0;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-[11px] whitespace-nowrap transition-all border ${
                isSelected
                  ? 'bg-[#5A3798]/20 border-[#5A3798] text-[#F5F2F8] font-semibold'
                  : 'bg-[#120B18]/60 border-[#352440]/50 text-[#AE9ABB] hover:text-[#F5F2F8] hover:border-[#352440]'
              }`}
            >
              <span>{cat}</span>
              <span className="ml-1.5 text-[10px] opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Services Table */}
      <div className="rounded-xl border border-[#352440] bg-[#120B18] overflow-hidden shadow-xl">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-3">
            <div className="w-8 h-8 border-2 border-[#5A3798] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-[#AE9ABB] uppercase tracking-widest font-mono">
              Loading service catalogue...
            </p>
          </div>
        ) : errorMessage ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-red-400">{errorMessage}</p>
            <button
              type="button"
              onClick={loadServices}
              className="px-4 py-1.5 rounded-lg bg-[#5A3798] text-xs font-semibold"
            >
              Try Again
            </button>
          </div>
        ) : services.length === 0 ? (
          <div className="py-20 text-center space-y-3 px-4">
            <p className="text-sm font-semibold text-[#F5F2F8]">No services found</p>
            <p className="text-xs text-[#AE9ABB] max-w-sm mx-auto">
              No services matched your current category or search filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('All');
                setActiveStatus('all');
                setSearchTerm('');
              }}
              className="px-4 py-1.5 rounded-lg bg-[#352440] text-xs text-[#F5F2F8]"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#F5F2F8] border-collapse">
              <thead>
                <tr className="border-b border-[#352440] bg-[#1a0f24] text-[11px] uppercase tracking-wider text-[#AE9ABB] font-mono">
                  <th className="py-3 px-3 text-center w-16">Order</th>
                  <th className="py-3 px-4">Service Details</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Pricing</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#352440]/50">
                {services.map((service, index) => {
                  const isFirst = index === 0;
                  const isLast = index === services.length - 1;
                  const isToggling = togglingId === service._id;
                  const isReordering = reorderingId === service._id;

                  return (
                    <tr
                      key={service._id}
                      className={`hover:bg-[#1f132b]/50 transition-colors ${
                        !service.isActive ? 'opacity-65' : ''
                      }`}
                    >
                      {/* Order Controls */}
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <span className="font-mono text-xs text-[#AE9ABB] font-semibold w-5 text-center">
                            {service.sortOrder}
                          </span>
                          <div className="flex flex-col">
                            <button
                              type="button"
                              disabled={isFirst || isReordering}
                              onClick={() => handleMove(service, 'up')}
                              aria-label={`Move ${service.name} up`}
                              className="p-1 text-[#AE9ABB] hover:text-[#F5F2F8] disabled:opacity-20 transition-colors"
                              title="Move up"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 15l7-7 7 7" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              disabled={isLast || isReordering}
                              onClick={() => handleMove(service, 'down')}
                              aria-label={`Move ${service.name} down`}
                              className="p-1 text-[#AE9ABB] hover:text-[#F5F2F8] disabled:opacity-20 transition-colors"
                              title="Move down"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* Service Details */}
                      <td className="py-3 px-4 max-w-[260px]">
                        <span className="font-semibold text-[#F5F2F8] block">
                          {service.name}
                        </span>
                        <span className="text-[11px] font-mono text-[#AE9ABB] block truncate">
                          /{service.slug}
                        </span>
                        {service.turnaroundLabel && (
                          <span className="text-[10px] text-[#AE9ABB]/70 block mt-0.5">
                            ⏱ {service.turnaroundLabel}
                          </span>
                        )}
                      </td>

                      {/* Category */}
                      <td className="py-3 px-4 max-w-[180px] text-[#AE9ABB]">
                        <span className="block truncate">{service.category}</span>
                      </td>

                      {/* Pricing */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {formatPrice(service)}
                      </td>

                      {/* Active Status Toggle */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(service)}
                          disabled={isToggling}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all ${
                            service.isActive
                              ? 'bg-[#768340]/20 text-[#9bb056] border-[#768340]/40 hover:bg-[#768340]/30'
                              : 'bg-gray-800/40 text-gray-400 border-gray-700 hover:bg-gray-800'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              service.isActive ? 'bg-[#9bb056]' : 'bg-gray-500'
                            }`}
                          />
                          <span>{service.isActive ? 'Active' : 'Inactive'}</span>
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(service)}
                            className="px-3 py-1.5 rounded-lg border border-[#5A3798]/50 bg-[#5A3798]/15 hover:bg-[#5A3798]/30 text-[#F5F2F8] text-xs font-medium transition-colors"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(service)}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium transition-colors"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Service Create / Edit Modal */}
      <ServiceModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        serviceToEdit={selectedService}
        onServiceSaved={handleServiceSaved}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Service"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}"? Services referenced by existing bookings cannot be deleted and must be deactivated instead.`
            : ''
        }
        confirmLabel="Delete Service"
        variant="danger"
        loading={deleting}
        onCancel={() => !deleting && setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget || deleting) return;
          setDeleting(true);
          setFeedbackBanner({ type: '', text: '' });
          try {
            await deleteAdminService(deleteTarget._id);
            setServices((prev) => prev.filter((s) => s._id !== deleteTarget._id));
            setFeedbackBanner({
              type: 'success',
              text: `Service "${deleteTarget.name}" deleted successfully.`,
            });
            setDeleteTarget(null);
            fetchAdminServices({ search: searchTerm, category: activeCategory, status: activeStatus })
              .then((d) => d?.counts && setCounts(d.counts))
              .catch(() => {});
          } catch (err) {
            setFeedbackBanner({
              type: 'error',
              text:
                err?.response?.data?.error?.message ||
                'Failed to delete service. If it has bookings, deactivate it instead.',
            });
            setDeleteTarget(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
