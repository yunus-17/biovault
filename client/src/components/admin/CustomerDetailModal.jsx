import { useEffect, useState } from 'react';
import { fetchAdminCustomerById } from '../../services/adminCustomersApi';

const BOOKING_STATUS_CONFIG = {
  pending: {
    label: 'Pending',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  reviewed: {
    label: 'Reviewed',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  },
  confirmed: {
    label: 'Confirmed',
    badgeClass: 'bg-[#768340]/20 text-[#9bb056] border-[#768340]/40',
  },
  cancelled: {
    label: 'Cancelled',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
};

const ENQUIRY_STATUS_CONFIG = {
  new: {
    label: 'New',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  },
  read: {
    label: 'Read',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  },
  in_progress: {
    label: 'In Progress',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  resolved: {
    label: 'Resolved',
    badgeClass: 'bg-[#768340]/20 text-[#9bb056] border-[#768340]/40',
  },
};

export default function CustomerDetailModal({ customerId, isOpen, onClose }) {
  const [loading, setLoading] = useState(false);
  const [customerData, setCustomerData] = useState(null);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('bookings');
  const [copiedField, setCopiedField] = useState('');

  useEffect(() => {
    if (!isOpen || !customerId) {
      setCustomerData(null);
      setError(null);
      return;
    }

    let isMounted = true;
    const loadCustomer = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchAdminCustomerById(customerId);
        if (isMounted) {
          setCustomerData(data);
          // Set initial active tab based on available interactions
          if (data.bookings && data.bookings.length > 0) {
            setActiveTab('bookings');
          } else if (data.enquiries && data.enquiries.length > 0) {
            setActiveTab('enquiries');
          }
        }
      } catch (err) {
        if (isMounted) {
          setError(err.response?.data?.message || 'Failed to load customer profile.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadCustomer();
    return () => {
      isMounted = false;
    };
  }, [isOpen, customerId]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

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

  const formatDateTime = (dateString) => {
    if (!dateString) return '—';
    try {
      return new Date(dateString).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '—';
    }
  };

  const handleCopy = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(''), 2000);
  };

  const customer = customerData?.customer;
  const bookings = customerData?.bookings || [];
  const enquiries = customerData?.enquiries || [];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
      <div
        className="relative w-full max-w-4xl bg-[#0D0813] border border-[#352440] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#352440] bg-[#120B18]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#5A3798]/20 border border-[#5A3798]/40 flex items-center justify-center text-[#F5F2F8] font-bold text-base">
              {customer?.name ? customer.name.charAt(0).toUpperCase() : 'C'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-serif font-bold text-[#F5F2F8]">
                  {loading ? 'Loading Customer Dossier...' : customer?.name || 'Customer Dossier'}
                </h2>
                {customer?.institution && customer.institution !== '—' && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-[#1e1329] border border-[#352440] text-[#AE9ABB]">
                    {customer.institution}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#AE9ABB] font-mono">
                Customer Identifier: {customerId ? `${customerId.slice(0, 16)}...` : '—'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#AE9ABB] hover:text-[#F5F2F8] hover:bg-[#1f132b] transition-colors"
            aria-label="Close customer modal"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm text-[#F5F2F8]">
          {loading && (
            <div className="py-16 text-center text-[#AE9ABB] space-y-3">
              <div className="inline-block w-8 h-8 border-2 border-[#5A3798] border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-medium">Aggregating customer interaction records...</p>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-sm">
              <span className="font-semibold">Error:</span> {error}
            </div>
          )}

          {!loading && !error && customer && (
            <>
              {/* Customer Profile & Interaction Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-[#352440] bg-[#120B18]/60">
                  <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider mb-1">
                    Contact Email
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={`mailto:${customer.email}`}
                      className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8] underline truncate font-mono"
                      title={customer.email}
                    >
                      {customer.email}
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopy(customer.email, 'email')}
                      className="text-[11px] text-[#5A3798] hover:text-[#AE9ABB] transition-colors flex-shrink-0"
                    >
                      {copiedField === 'email' ? '✓ Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-[#352440] bg-[#120B18]/60">
                  <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider mb-1">
                    Contact Phone
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={`tel:${customer.phone}`}
                      className="text-xs text-[#F5F2F8] hover:text-[#AE9ABB] truncate font-mono"
                    >
                      {customer.phone || '—'}
                    </a>
                    {customer.phone && customer.phone !== '—' && (
                      <button
                        type="button"
                        onClick={() => handleCopy(customer.phone, 'phone')}
                        className="text-[11px] text-[#5A3798] hover:text-[#AE9ABB] transition-colors flex-shrink-0"
                      >
                        {copiedField === 'phone' ? '✓ Copied' : 'Copy'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-[#352440] bg-[#120B18]/60">
                  <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider mb-1">
                    Total Interactions
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-bold font-serif text-[#F5F2F8]">
                      {customer.totalInteractions}
                    </span>
                    <span className="text-xs text-[#AE9ABB]">
                      ({customer.totalBookings} bookings, {customer.totalEnquiries} enquiries)
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-[#352440] bg-[#120B18]/60">
                  <div className="text-[11px] font-bold text-[#AE9ABB] uppercase tracking-wider mb-1">
                    Estimated Booking Value
                  </div>
                  <div className="text-xl font-bold font-serif text-[#9bb056]">
                    ₹{Number(customer.totalSpendEstimate || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Relationship Timeline Banner */}
              <div className="p-3.5 rounded-xl border border-[#352440]/60 bg-[#160E1E]/50 flex flex-wrap items-center justify-between gap-4 text-xs text-[#AE9ABB]">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#768340]" />
                  <span>
                    <strong>First Interaction:</strong> {formatDateTime(customer.firstActivity)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#5A3798]" />
                  <span>
                    <strong>Latest Activity:</strong> {formatDateTime(customer.latestActivity)}
                  </span>
                </div>
                {customer.location && customer.location !== '—' && (
                  <div>
                    <strong>Location:</strong> {customer.location}
                  </div>
                )}
              </div>

              {/* History Tabs */}
              <div>
                <div className="flex items-center gap-2 border-b border-[#352440] pb-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('bookings')}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                      activeTab === 'bookings'
                        ? 'bg-[#5A3798] text-[#F5F2F8] shadow-md shadow-[#5A3798]/20'
                        : 'text-[#AE9ABB] hover:text-[#F5F2F8] hover:bg-[#1f132b]'
                    }`}
                  >
                    Booking History ({bookings.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('enquiries')}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                      activeTab === 'enquiries'
                        ? 'bg-[#5A3798] text-[#F5F2F8] shadow-md shadow-[#5A3798]/20'
                        : 'text-[#AE9ABB] hover:text-[#F5F2F8] hover:bg-[#1f132b]'
                    }`}
                  >
                    Enquiry History ({enquiries.length})
                  </button>
                </div>

                {/* Tab Content: Bookings */}
                {activeTab === 'bookings' && (
                  <div className="mt-4">
                    {bookings.length === 0 ? (
                      <div className="py-8 text-center text-[#AE9ABB] text-xs">
                        No customer bookings on file.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-[#352440] rounded-xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#120B18] text-[#AE9ABB] border-b border-[#352440]">
                            <tr>
                              <th className="px-4 py-3 font-semibold">Reference</th>
                              <th className="px-4 py-3 font-semibold">Date</th>
                              <th className="px-4 py-3 font-semibold">Services Requested</th>
                              <th className="px-4 py-3 font-semibold">Sample Type</th>
                              <th className="px-4 py-3 font-semibold">Total Amount</th>
                              <th className="px-4 py-3 font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#352440]/60 bg-[#0B0710]">
                            {bookings.map((b) => {
                              const statusCfg =
                                BOOKING_STATUS_CONFIG[b.status] || BOOKING_STATUS_CONFIG.pending;
                              const serviceList = Array.isArray(b.services) && b.services.length > 0
                                ? b.services.map((s) => `${s.serviceNameSnapshot} (x${s.quantity})`).join(', ')
                                : b.serviceNameSnapshot || 'Custom Service';

                              return (
                                <tr key={b._id} className="hover:bg-[#160E1E] transition-colors">
                                  <td className="px-4 py-3 font-mono font-medium text-[#F5F2F8]">
                                    {b.bookingId}
                                  </td>
                                  <td className="px-4 py-3 text-[#AE9ABB]">
                                    {formatDate(b.createdAt)}
                                  </td>
                                  <td className="px-4 py-3 text-[#F5F2F8] max-w-xs truncate" title={serviceList}>
                                    {serviceList}
                                  </td>
                                  <td className="px-4 py-3 text-[#AE9ABB]">
                                    {b.sampleType || '—'}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-[#F5F2F8]">
                                    {b.estimatedTotal > 0
                                      ? `₹${Number(b.estimatedTotal).toLocaleString('en-IN')}`
                                      : 'Price on Request'}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${statusCfg.badgeClass}`}
                                    >
                                      {statusCfg.label}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Tab Content: Enquiries */}
                {activeTab === 'enquiries' && (
                  <div className="mt-4">
                    {enquiries.length === 0 ? (
                      <div className="py-8 text-center text-[#AE9ABB] text-xs">
                        No customer enquiries on file.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-[#352440] rounded-xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#120B18] text-[#AE9ABB] border-b border-[#352440]">
                            <tr>
                              <th className="px-4 py-3 font-semibold">Reference</th>
                              <th className="px-4 py-3 font-semibold">Date</th>
                              <th className="px-4 py-3 font-semibold">Subject</th>
                              <th className="px-4 py-3 font-semibold">Message Preview</th>
                              <th className="px-4 py-3 font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#352440]/60 bg-[#0B0710]">
                            {enquiries.map((e) => {
                              const statusCfg =
                                ENQUIRY_STATUS_CONFIG[e.status] || ENQUIRY_STATUS_CONFIG.new;

                              return (
                                <tr key={e._id} className="hover:bg-[#160E1E] transition-colors">
                                  <td className="px-4 py-3 font-mono font-medium text-[#F5F2F8]">
                                    {e.enquiryReference}
                                  </td>
                                  <td className="px-4 py-3 text-[#AE9ABB]">
                                    {formatDate(e.createdAt)}
                                  </td>
                                  <td className="px-4 py-3 text-[#F5F2F8] max-w-xs truncate" title={e.subject}>
                                    {e.subject}
                                  </td>
                                  <td className="px-4 py-3 text-[#AE9ABB] max-w-md truncate" title={e.message}>
                                    {e.message}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${statusCfg.badgeClass}`}
                                    >
                                      {statusCfg.label}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-[#352440] bg-[#120B18] flex items-center justify-between text-xs text-[#AE9ABB]">
          <span>
            Read-only customer profile derived from authoritative database records.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#5A3798]/60 bg-[#5A3798]/20 hover:bg-[#5A3798]/40 text-[#F5F2F8] font-medium transition-all"
          >
            Close Dossier
          </button>
        </div>
      </div>
    </div>
  );
}
