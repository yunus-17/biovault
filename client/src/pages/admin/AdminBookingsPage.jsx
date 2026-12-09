import { useEffect, useState } from 'react';
import AdminExportButtons from '../../components/admin/AdminExportButtons';
import BookingDetailModal from '../../components/admin/BookingDetailModal';
import { exportAdminBookings, fetchAdminBookings } from '../../services/adminBookingsApi';

const STATUS_PILLS = [
  { key: 'all', label: 'All Bookings' },
  { key: 'pending', label: 'Pending Review' },
  { key: 'reviewed', label: 'Reviewed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'cancelled', label: 'Cancelled' },
];

const STATUS_CLASSES = {
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  reviewed: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  confirmed: 'bg-[#768340]/20 text-[#9bb056] border-[#768340]/40',
  cancelled: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export default function AdminBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [counts, setCounts] = useState({ all: 0, pending: 0, reviewed: 0, confirmed: 0, cancelled: 0 });
  const [activeStatus, setActiveStatus] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [exportingFormat, setExportingFormat] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Selected booking for modal detail inspection
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const loadBookings = async (pageToLoad = 1) => {
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await fetchAdminBookings({
        page: pageToLoad,
        limit: 10,
        search: searchTerm,
        status: activeStatus,
        dateFrom,
        dateTo,
      });

      setBookings(data.bookings || []);
      setPagination(data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
      if (data.counts) {
        setCounts(data.counts);
      }
    } catch (err) {
      setErrorMessage(
        err?.response?.data?.error?.message || 'Failed to load bookings from database.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBookings(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStatus]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadBookings(1);
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setDateFrom('');
    setDateTo('');
    setActiveStatus('all');
    // will trigger useEffect with activeStatus='all'
  };

  const handleOpenDetail = (booking) => {
    setSelectedBooking(booking);
    setModalOpen(true);
  };

  const handleBookingUpdated = (updatedBooking) => {
    // Update local list in-place
    setBookings((prev) =>
      prev.map((b) => (b.bookingId === updatedBooking.bookingId ? updatedBooking : b)),
    );
    // Refresh counts
    fetchAdminBookings({ page: pagination.page, limit: pagination.limit })
      .then((d) => {
        if (d?.counts) setCounts(d.counts);
      })
      .catch(() => {});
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
      return String(dateString);
    }
  };

  const formatCurrency = (amount) => {
    if (typeof amount !== 'number' || isNaN(amount)) return '—';
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#352440] pb-6">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl text-[#F5F2F8] tracking-wide">
            Booking Management
          </h1>
          <p className="text-sm text-[#AE9ABB] mt-1">
            Review customer orders, inspect sample specifications, and manage quotation statuses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <AdminExportButtons
            exportingFormat={exportingFormat}
            onExport={async (format) => {
              setExportingFormat(format);
              setErrorMessage('');
              try {
                await exportAdminBookings({
                  format,
                  search: searchTerm,
                  status: activeStatus,
                  dateFrom,
                  dateTo,
                });
              } catch (err) {
                setErrorMessage(err?.message || 'Failed to export bookings.');
              } finally {
                setExportingFormat('');
              }
            }}
          />

          <button
            type="button"
            onClick={() => loadBookings(pagination.page)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#352440] bg-[#120B18] hover:bg-[#1f132b] text-xs font-semibold text-[#F5F2F8] transition-colors"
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
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        {STATUS_PILLS.map((pill) => {
          const isActive = activeStatus === pill.key;
          const count = counts[pill.key] ?? 0;
          return (
            <button
              key={pill.key}
              type="button"
              onClick={() => setActiveStatus(pill.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all flex items-center gap-2 border ${
                isActive
                  ? 'bg-[#51375b] text-[#F5F2F8] border-[#AE9ABB]/40 font-semibold shadow-md'
                  : 'bg-[#120B18] text-[#AE9ABB] border-[#352440]/80 hover:text-[#F5F2F8] hover:border-[#5A3798]/60'
              }`}
            >
              <span>{pill.label}</span>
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

      {/* Search & Filter Toolbar */}
      <div className="p-4 rounded-xl bg-[#120B18] border border-[#352440] space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col md:flex-row gap-3">
          {/* Search Input */}
          <div className="flex-1 relative">
            <svg
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#AE9ABB]/60"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search bookings"
              placeholder="Search reference, customer name, email, or institution..."
              className="w-full pl-10 pr-4 py-2 rounded-lg bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors"
            />
          </div>

          {/* Date range filters */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Filter bookings from date"
              title="Date from"
              className="flex-1 min-w-0 sm:flex-initial px-3 py-2 rounded-lg bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
            />
            <span className="text-xs text-[#AE9ABB]">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Filter bookings to date"
              title="Date to"
              className="flex-1 min-w-0 sm:flex-initial px-3 py-2 rounded-lg bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
            />
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#51375b] hover:bg-[#5A3798] text-[#F5F2F8] text-xs font-semibold transition-colors"
            >
              Apply Filter
            </button>
            {(searchTerm || dateFrom || dateTo || activeStatus !== 'all') && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-3 py-2 rounded-lg border border-[#352440] hover:bg-[#1a0f26] text-xs text-[#AE9ABB] hover:text-[#F5F2F8] transition-colors"
              >
                Clear
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Error state */}
      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/60 text-rose-200 text-xs flex items-center justify-between">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => loadBookings(pagination.page)}
            className="underline font-semibold hover:text-white"
          >
            Retry
          </button>
        </div>
      )}

      {/* Bookings Table View */}
      <div className="rounded-xl border border-[#352440] bg-[#120B18] overflow-hidden shadow-xl">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-3">
            <div className="w-8 h-8 border-2 border-[#5A3798] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-[#AE9ABB] uppercase tracking-widest font-mono">
              Loading bookings...
            </p>
          </div>
        ) : bookings.length === 0 ? (
          <div className="py-20 text-center space-y-3 px-4">
            <svg
              className="w-12 h-12 mx-auto text-[#AE9ABB]/30"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <p className="text-sm font-semibold text-[#F5F2F8]">No bookings found</p>
            <p className="text-xs text-[#AE9ABB] max-w-sm mx-auto">
              {searchTerm || dateFrom || dateTo || activeStatus !== 'all'
                ? 'Try adjusting your search criteria or resetting filters.'
                : 'No customer bookings have been recorded yet.'}
            </p>
            {(searchTerm || dateFrom || dateTo || activeStatus !== 'all') && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-2 text-xs font-semibold text-[#9bb056] hover:underline"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#352440] bg-[#160d20] text-[#AE9ABB] font-semibold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Services</th>
                  <th className="py-3 px-4 text-right">Estimated Total</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#352440]/50">
                {bookings.map((booking) => {
                  const services = booking.services || [];
                  const firstService = services[0]?.serviceNameSnapshot || 'General Enquiry';
                  const remainingServicesCount = services.length - 1;

                  return (
                    <tr
                      key={booking.bookingId || booking._id}
                      onClick={() => handleOpenDetail(booking)}
                      className="hover:bg-[#1c1126]/60 transition-colors cursor-pointer group"
                    >
                      {/* Reference */}
                      <td className="py-3 px-4 font-mono font-bold text-[#F5F2F8] group-hover:text-[#AE9ABB] transition-colors whitespace-nowrap">
                        {booking.bookingId}
                      </td>

                      {/* Date */}
                      <td className="py-3 px-4 text-[#AE9ABB] whitespace-nowrap">
                        {formatDate(booking.createdAt)}
                      </td>

                      {/* Customer */}
                      <td className="py-3 px-4 space-y-0.5">
                        <span className="font-semibold text-[#F5F2F8] block">
                          {booking.customerName}
                        </span>
                        <span className="text-[11px] text-[#AE9ABB] block truncate max-w-[200px]">
                          {booking.email}
                        </span>
                      </td>

                      {/* Services summary */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[#F5F2F8] font-medium truncate max-w-[220px]">
                            {firstService}
                          </span>
                          {remainingServicesCount > 0 && (
                            <span className="text-[10px] bg-[#51375b]/60 text-[#AE9ABB] px-1.5 py-0.5 rounded font-mono">
                              +{remainingServicesCount} more
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Estimated Total */}
                      <td className="py-3 px-4 text-right font-medium whitespace-nowrap text-[#F5F2F8]">
                        {booking.estimatedTotal > 0 ? (
                          formatCurrency(booking.estimatedTotal)
                        ) : (
                          <span className="text-[#AE9ABB] italic text-[11px]">Quote required</span>
                        )}
                      </td>

                      {/* Status Badge */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                            STATUS_CLASSES[booking.status] || 'bg-gray-800 text-gray-300'
                          }`}
                        >
                          {STATUS_PILLS.find((p) => p.key === booking.status)?.label ||
                            booking.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenDetail(booking);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-[#5A3798]/50 bg-[#5A3798]/15 hover:bg-[#5A3798]/30 text-[#F5F2F8] text-xs font-medium transition-colors"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Toolbar */}
        {!loading && bookings.length > 0 && (
          <div className="px-4 py-3 border-t border-[#352440] bg-[#160d20] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#AE9ABB]">
            <div>
              Showing{' '}
              <strong className="text-[#F5F2F8]">
                {(pagination.page - 1) * pagination.limit + 1}
              </strong>{' '}
              to{' '}
              <strong className="text-[#F5F2F8]">
                {Math.min(pagination.page * pagination.limit, pagination.total)}
              </strong>{' '}
              of <strong className="text-[#F5F2F8]">{pagination.total}</strong> bookings
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => loadBookings(pagination.page - 1)}
                disabled={!pagination.hasPrev}
                className="px-3 py-1.5 rounded-lg border border-[#352440] hover:bg-[#1a0f26] text-[#F5F2F8] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                Previous
              </button>

              <span className="px-3 py-1.5 text-[#F5F2F8] font-mono">
                Page {pagination.page} of {pagination.totalPages}
              </span>

              <button
                type="button"
                onClick={() => loadBookings(pagination.page + 1)}
                disabled={!pagination.hasNext}
                className="px-3 py-1.5 rounded-lg border border-[#352440] hover:bg-[#1a0f26] text-[#F5F2F8] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Booking Detail Modal */}
      <BookingDetailModal
        booking={selectedBooking}
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onBookingUpdated={handleBookingUpdated}
      />
    </div>
  );
}
