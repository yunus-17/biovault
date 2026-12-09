import { useEffect, useRef, useState } from 'react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import AdminExportButtons from '../../components/admin/AdminExportButtons';
import CustomerDetailModal from '../../components/admin/CustomerDetailModal';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  anonymizeAdminCustomer,
  deleteAdminCustomer,
  exportAdminCustomers,
  fetchAdminCustomers,
} from '../../services/adminCustomersApi';

export default function AdminCustomersPage() {
  const { admin } = useAdminAuth();
  const isSuperAdmin = admin?.role === 'superadmin';
  const isDeletingRef = useRef(false);
  const isAnonymizingRef = useRef(false);

  const [customers, setCustomers] = useState([]);
  const [metrics, setMetrics] = useState({
    totalCustomers: 0,
    withBookings: 0,
    withEnquiries: 0,
    withBoth: 0,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 15,
    totalCustomers: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('latestActivity');
  const [sortOrder, setSortOrder] = useState('desc');
  const [loading, setLoading] = useState(true);
  const [exportingFormat, setExportingFormat] = useState('');
  const [error, setError] = useState(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Selected customer for modal & deletion
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [copiedField, setCopiedField] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [anonymizeTarget, setAnonymizeTarget] = useState(null);
  const [anonymizing, setAnonymizing] = useState(false);
  const [actionStatus, setActionStatus] = useState(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPagination((prev) => ({ ...prev, page: 1 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch customers on state changes
  useEffect(() => {
    let isMounted = true;
    const loadCustomers = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchAdminCustomers({
          page: pagination.page,
          limit: pagination.limit,
          search,
          type: typeFilter,
          sortBy,
          sortOrder,
        });

        if (isMounted) {
          setCustomers(data.customers || []);
          setPagination(data.pagination || { page: 1, limit: 15, totalCustomers: 0, totalPages: 1 });
          if (data.metrics) setMetrics(data.metrics);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.response?.data?.message || 'Failed to retrieve customer records.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadCustomers();
    return () => {
      isMounted = false;
    };
  }, [pagination.page, pagination.limit, search, typeFilter, sortBy, sortOrder, reloadNonce]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting || isDeletingRef.current) return;
    isDeletingRef.current = true;
    setDeleting(true);
    setActionStatus(null);
    try {
      const result = await deleteAdminCustomer(deleteTarget.id);
      setActionStatus({
        type: 'success',
        message: result?.message || `Customer "${deleteTarget.name}" (${deleteTarget.email}) deleted successfully.`,
      });
      setDeleteTarget(null);
      if (customers.length === 1 && pagination.page > 1) {
        setPagination((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }));
      } else {
        setReloadNonce((n) => n + 1);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        err?.message ||
        'Failed to delete customer record.';
      setActionStatus({
        type: 'error',
        message: msg,
      });
      setDeleteTarget(null);
    } finally {
      isDeletingRef.current = false;
      setDeleting(false);
    }
  };

  const handleConfirmAnonymize = async () => {
    if (!anonymizeTarget || anonymizing || isAnonymizingRef.current) return;
    isAnonymizingRef.current = true;
    setAnonymizing(true);
    setActionStatus(null);
    try {
      const result = await anonymizeAdminCustomer(anonymizeTarget.id);
      setActionStatus({
        type: 'success',
        message:
          result?.message ||
          `Customer "${anonymizeTarget.name}" (${anonymizeTarget.email}) personal information has been permanently anonymized.`,
      });
      setAnonymizeTarget(null);
      if (customers.length === 1 && pagination.page > 1) {
        setPagination((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }));
      } else {
        setReloadNonce((n) => n + 1);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        err?.message ||
        'Failed to anonymize customer records.';
      setActionStatus({
        type: 'error',
        message: msg,
      });
      setAnonymizeTarget(null);
    } finally {
      isAnonymizingRef.current = false;
      setAnonymizing(false);
    }
  };

  const handleOpenDetail = (customerId) => {
    setSelectedCustomerId(customerId);
    setIsModalOpen(true);
  };

  const handleCloseDetail = () => {
    setIsModalOpen(false);
    setSelectedCustomerId(null);
  };

  const handleCopy = (text, fieldKey) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldKey);
    setTimeout(() => setCopiedField(''), 2000);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    try {
      return new Date(dateString).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  const formatRelativeTime = (dateString) => {
    if (!dateString) return '—';
    try {
      const now = new Date();
      const past = new Date(dateString);
      const diffMs = now - past;
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      const diffDays = Math.floor(diffHours / 24);

      if (diffHours < 1) return 'Just now';
      if (diffHours < 24) return `${diffHours}h ago`;
      if (diffDays === 1) return 'Yesterday';
      if (diffDays < 30) return `${diffDays}d ago`;
      return formatDate(dateString);
    } catch {
      return '—';
    }
  };

  return (
    <div className="max-w-7xl mx-auto pt-2 sm:pt-0 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#352440] pb-6">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl text-[#F5F2F8] tracking-wide">
            Customer Directory
          </h1>
          <p className="text-sm text-[#AE9ABB] mt-1">
            Authoritative customer profiles derived dynamically from bookings and enquiries without data duplication.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <AdminExportButtons
            exportingFormat={exportingFormat}
            onExport={async (format) => {
              setExportingFormat(format);
              setError(null);
              try {
                await exportAdminCustomers({
                  format,
                  search,
                  type: typeFilter,
                  sortBy,
                  sortOrder,
                });
              } catch (err) {
                setError(err?.message || 'Failed to export customer records.');
              } finally {
                setExportingFormat('');
              }
            }}
          />

          <div className="flex items-center gap-2 text-xs text-[#768340] bg-[#768340]/10 border border-[#768340]/30 px-3 py-1.5 rounded-full font-medium whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-[#768340] animate-pulse" />
            <span>Read-Only Portal · Non-Destructive</span>
          </div>
        </div>
      </div>

      {/* Global Customer Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-[#352440] bg-[#120B18] shadow-sm">
          <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider">
            Total Unique Customers
          </div>
          <div className="text-2xl font-serif font-bold text-[#F5F2F8] mt-1">
            {metrics.totalCustomers}
          </div>
          <div className="text-[11px] text-[#AE9ABB] mt-0.5">Distinct email identities</div>
        </div>

        <div className="p-4 rounded-xl border border-[#352440] bg-[#120B18] shadow-sm">
          <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider">
            With Bookings
          </div>
          <div className="text-2xl font-serif font-bold text-[#9bb056] mt-1">
            {metrics.withBookings}
          </div>
          <div className="text-[11px] text-[#AE9ABB] mt-0.5">Placed laboratory orders</div>
        </div>

        <div className="p-4 rounded-xl border border-[#352440] bg-[#120B18] shadow-sm">
          <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider">
            With Enquiries
          </div>
          <div className="text-2xl font-serif font-bold text-cyan-400 mt-1">
            {metrics.withEnquiries}
          </div>
          <div className="text-[11px] text-[#AE9ABB] mt-0.5">Submitted contact inquiries</div>
        </div>

        <div className="p-4 rounded-xl border border-[#352440] bg-[#120B18] shadow-sm">
          <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider">
            Dual-Channel Customers
          </div>
          <div className="text-2xl font-serif font-bold text-amber-300 mt-1">
            {metrics.withBoth}
          </div>
          <div className="text-[11px] text-[#AE9ABB] mt-0.5">Both bookings & enquiries</div>
        </div>
      </div>

      {/* Search, Filter & Sort Controls */}
      <div className="p-4 rounded-2xl border border-[#352440] bg-[#120B18] space-y-4">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {/* Search bar */}
          <div className="relative flex-1">
            <span className="absolute inset-y-0 left-3 flex items-center text-[#AE9ABB]">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search customers"
              placeholder="Search by customer name, email, phone, or institution..."
              className="w-full pl-9 pr-8 py-2 bg-[#0B0710] border border-[#352440] rounded-xl text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/60 focus:outline-none focus:border-[#5A3798]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute inset-y-0 right-2.5 flex items-center text-[#AE9ABB] hover:text-[#F5F2F8]"
              >
                ✕
              </button>
            )}
          </div>

          {/* Sort Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="customer-sort" className="text-xs text-[#AE9ABB] whitespace-nowrap">
              Sort:
            </label>
            <select
              id="customer-sort"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPagination((prev) => ({ ...prev, page: 1 }));
              }}
              className="flex-1 min-w-0 sm:flex-initial bg-[#0B0710] border border-[#352440] rounded-xl px-3 py-2 text-xs text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
            >
              <option value="latestActivity">Latest Activity</option>
              <option value="totalBookings">Most Bookings</option>
              <option value="totalEnquiries">Most Enquiries</option>
              <option value="name">Name (A-Z)</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                setPagination((prev) => ({ ...prev, page: 1 }));
              }}
              className="px-3 py-2 bg-[#0B0710] border border-[#352440] rounded-xl text-xs text-[#AE9ABB] hover:text-[#F5F2F8] transition-colors"
              title={`Switch to ${sortOrder === 'asc' ? 'Descending' : 'Ascending'}`}
            >
              {sortOrder === 'asc' ? '▲ Asc' : '▼ Desc'}
            </button>
          </div>
        </div>

        {/* Relationship Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#352440]/60">
          <span className="text-xs text-[#AE9ABB] font-medium mr-1">Relationship:</span>
          {[
            { id: 'all', label: `All Customers (${metrics.totalCustomers})` },
            { id: 'bookings_only', label: `Bookings Only (${metrics.withBookings - metrics.withBoth})` },
            { id: 'enquiries_only', label: `Enquiries Only (${metrics.withEnquiries - metrics.withBoth})` },
            { id: 'both', label: `Both Channels (${metrics.withBoth})` },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => {
                setTypeFilter(pill.id);
                setPagination((prev) => ({ ...prev, page: 1 }));
              }}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                typeFilter === pill.id
                  ? 'bg-[#5A3798] text-[#F5F2F8] shadow-sm shadow-[#5A3798]/30'
                  : 'bg-[#0B0710] border border-[#352440] text-[#AE9ABB] hover:text-[#F5F2F8] hover:border-[#5A3798]/50'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Action Result Banner */}
      {actionStatus && (
        <div
          role={actionStatus.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 p-4 rounded-xl border text-xs ${
            actionStatus.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-[#768340]/50 bg-[#768340]/15 text-[#b4c468]'
          }`}
        >
          <span>{actionStatus.message}</span>
          <button
            type="button"
            onClick={() => setActionStatus(null)}
            aria-label="Dismiss notification"
            className="text-current opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Customer Data Table */}
      <div className="border border-[#352440] rounded-2xl bg-[#0D0813] overflow-hidden shadow-xl">
        {loading ? (
          <div className="py-20 text-center text-[#AE9ABB] space-y-3">
            <div className="inline-block w-8 h-8 border-2 border-[#5A3798] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-medium">Aggregating customer directory...</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-rose-300 space-y-2">
            <p className="font-semibold text-sm">Failed to load customer directory.</p>
            <p className="text-xs text-rose-300/80">{error}</p>
          </div>
        ) : customers.length === 0 ? (
          <div className="py-20 text-center text-[#AE9ABB] space-y-2">
            <p className="text-sm font-semibold text-[#F5F2F8]">No matching customers found</p>
            <p className="text-xs text-[#AE9ABB]/80">
              Try adjusting your search query or relationship filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#120B18] text-[#AE9ABB] border-b border-[#352440]">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Customer Name & Contact</th>
                  <th className="px-5 py-3.5 font-semibold">Institution / Organisation</th>
                  <th className="px-5 py-3.5 font-semibold text-center">Bookings</th>
                  <th className="px-5 py-3.5 font-semibold text-center">Enquiries</th>
                  <th className="px-5 py-3.5 font-semibold">Latest Activity</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#352440]/60 bg-[#0B0710]">
                {customers.map((c) => {
                  return (
                    <tr key={c.id} className="hover:bg-[#160E1E] transition-colors">
                      {/* Name & Contact */}
                      <td className="px-5 py-4">
                        <div className="font-medium text-[#F5F2F8] text-sm flex items-center gap-2">
                          <span>{c.name}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <a
                            href={`mailto:${c.email}`}
                            className="text-[#AE9ABB] hover:text-[#F5F2F8] font-mono text-[11px] underline truncate max-w-[200px]"
                            title={c.email}
                          >
                            {c.email}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopy(c.email, `email_${c.id}`)}
                            className="text-[10px] text-[#5A3798] hover:text-[#AE9ABB] transition-colors"
                          >
                            {copiedField === `email_${c.id}` ? '✓' : 'Copy'}
                          </button>
                        </div>
                        {c.phone && c.phone !== '—' && (
                          <div className="text-[11px] text-[#AE9ABB]/80 font-mono mt-0.5">
                            {c.phone}
                          </div>
                        )}
                      </td>

                      {/* Institution */}
                      <td className="px-5 py-4 text-[#AE9ABB] max-w-[220px] truncate" title={c.institution}>
                        {c.institution && c.institution !== '—' ? (
                          <span className="px-2 py-0.5 rounded-md bg-[#160E1E] border border-[#352440] text-[#F5F2F8]">
                            {c.institution}
                          </span>
                        ) : (
                          <span className="text-[#AE9ABB]/60">—</span>
                        )}
                      </td>

                      {/* Bookings Count */}
                      <td className="px-5 py-4 text-center">
                        {c.totalBookings > 0 ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#768340]/20 text-[#9bb056] border border-[#768340]/40">
                            {c.totalBookings}
                          </span>
                        ) : (
                          <span className="text-[#AE9ABB]/50">0</span>
                        )}
                      </td>

                      {/* Enquiries Count */}
                      <td className="px-5 py-4 text-center">
                        {c.totalEnquiries > 0 ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                            {c.totalEnquiries}
                          </span>
                        ) : (
                          <span className="text-[#AE9ABB]/50">0</span>
                        )}
                      </td>

                      {/* Latest Activity */}
                      <td className="px-5 py-4">
                        <div className="text-[#F5F2F8] font-medium">
                          {formatRelativeTime(c.latestActivity)}
                        </div>
                        <div className="text-[11px] text-[#AE9ABB]/70 font-mono">
                          {formatDate(c.latestActivity)}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenDetail(c.id)}
                            className="px-3.5 py-1.5 rounded-lg border border-[#5A3798]/60 bg-[#5A3798]/20 hover:bg-[#5A3798]/40 text-[#F5F2F8] text-xs font-medium transition-all"
                          >
                            View Dossier
                          </button>
                          {isSuperAdmin && (
                            <>
                              <button
                                type="button"
                                disabled={deleting || anonymizing}
                                onClick={() => {
                                  setActionStatus(null);
                                  setAnonymizeTarget(c);
                                }}
                                aria-label={`Anonymize customer ${c.name}`}
                                className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-medium transition-all disabled:opacity-50"
                              >
                                Anonymize Customer
                              </button>
                              <button
                                type="button"
                                disabled={deleting || anonymizing}
                                onClick={() => {
                                  setActionStatus(null);
                                  setDeleteTarget(c);
                                }}
                                aria-label={`Delete customer ${c.name}`}
                                className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium transition-all disabled:opacity-50"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {!loading && customers.length > 0 && (
          <div className="px-5 py-3.5 bg-[#120B18] border-t border-[#352440] flex items-center justify-between text-xs text-[#AE9ABB]">
            <div>
              Showing{' '}
              <strong className="text-[#F5F2F8]">
                {Math.min(
                  (pagination.page - 1) * pagination.limit + 1,
                  pagination.totalCustomers
                )}
              </strong>{' '}
              to{' '}
              <strong className="text-[#F5F2F8]">
                {Math.min(
                  pagination.page * pagination.limit,
                  pagination.totalCustomers
                )}
              </strong>{' '}
              of <strong className="text-[#F5F2F8]">{pagination.totalCustomers}</strong> matching customers
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPagination((prev) => ({ ...prev, page: prev.page - 1 }))}
                className="px-3 py-1 rounded-lg border border-[#352440] bg-[#0B0710] text-[#AE9ABB] hover:text-[#F5F2F8] hover:border-[#5A3798] transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                Previous
              </button>
              <span className="px-2 font-mono text-[#F5F2F8]">
                {pagination.page} / {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPagination((prev) => ({ ...prev, page: prev.page + 1 }))}
                className="px-3 py-1 rounded-lg border border-[#352440] bg-[#0B0710] text-[#AE9ABB] hover:text-[#F5F2F8] hover:border-[#5A3798] transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Customer Detail Dossier Modal */}
      <CustomerDetailModal
        customerId={selectedCustomerId}
        isOpen={isModalOpen}
        onClose={handleCloseDetail}
      />

      {/* Anonymize Customer PII Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(anonymizeTarget)}
        title="Anonymize Customer"
        variant="warning"
        confirmLabel="Confirm Anonymize"
        loading={anonymizing}
        onConfirm={handleConfirmAnonymize}
        onCancel={() => !anonymizing && setAnonymizeTarget(null)}
        message={
          anonymizeTarget ? (
            <div className="space-y-3">
              <p>
                This action will permanently anonymize personal information for{' '}
                <strong className="text-[#F5F2F8]">{anonymizeTarget.name}</strong> (
                <span className="font-mono text-[#F5F2F8]">{anonymizeTarget.email}</span>).
              </p>
              <p className="text-xs text-[#AE9ABB]">
                Affected historical records:{' '}
                <strong className="text-[#F5F2F8]">{anonymizeTarget.totalBookings || 0}</strong>{' '}
                booking(s) and{' '}
                <strong className="text-[#F5F2F8]">{anonymizeTarget.totalEnquiries || 0}</strong>{' '}
                enquiry record(s). Personal identifiers (name, email, phone, organisation, location)
                will be replaced irreversibly, while booking IDs, services, dates, statuses, and
                financial history will remain intact.
              </p>
            </div>
          ) : (
            ''
          )
        }
      />

      {/* Delete Customer Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Customer Record"
        variant="danger"
        confirmLabel="Delete Customer"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
        message={
          deleteTarget ? (
            <div className="space-y-3">
              <p>
                You are requesting permanent deletion for customer{' '}
                <strong className="text-[#F5F2F8]">{deleteTarget.name}</strong> (
                <span className="font-mono text-[#F5F2F8]">{deleteTarget.email}</span>
                {deleteTarget.institution && deleteTarget.institution !== '—'
                  ? `, ${deleteTarget.institution}`
                  : ''}
                ).
              </p>
              <p className="text-xs text-[#AE9ABB]">
                Linked historical records: <strong className="text-[#F5F2F8]">{deleteTarget.totalBookings || 0}</strong> booking(s) and{' '}
                <strong className="text-[#F5F2F8]">{deleteTarget.totalEnquiries || 0}</strong> enquiry record(s). Historical bookings, enquiries, and audit logs are never cascade-deleted; deletion will be blocked if related records exist.
              </p>
            </div>
          ) : (
            ''
          )
        }
      />
    </div>
  );
}
