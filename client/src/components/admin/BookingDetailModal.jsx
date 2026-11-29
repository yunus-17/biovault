import { useEffect, useState } from 'react';
import {
  updateAdminBookingNotes,
  updateAdminBookingStatus,
} from '../../services/adminBookingsApi';

const STATUS_CONFIG = {
  pending: {
    label: 'Pending Review',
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

export default function BookingDetailModal({
  booking,
  isOpen,
  onClose,
  onBookingUpdated,
}) {
  const [currentBooking, setCurrentBooking] = useState(booking);
  const [selectedStatus, setSelectedStatus] = useState(booking?.status || 'pending');
  const [adminNotes, setAdminNotes] = useState(booking?.adminNotes || '');
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    setCurrentBooking(booking);
    setSelectedStatus(booking?.status || 'pending');
    setAdminNotes(booking?.adminNotes || '');
    setFeedbackMessage({ type: '', text: '' });
  }, [booking]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !currentBooking) return null;

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    try {
      return new Date(dateString).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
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

  const handleStatusChange = async () => {
    if (selectedStatus === currentBooking.status) return;

    setStatusUpdating(true);
    setFeedbackMessage({ type: '', text: '' });
    try {
      const data = await updateAdminBookingStatus(
        currentBooking.bookingId || currentBooking._id,
        selectedStatus,
      );
      setCurrentBooking(data.booking);
      if (onBookingUpdated) onBookingUpdated(data.booking);
      setFeedbackMessage({
        type: 'success',
        text: `Status updated to "${STATUS_CONFIG[selectedStatus]?.label || selectedStatus}".`,
      });
    } catch (err) {
      setFeedbackMessage({
        type: 'error',
        text: err?.response?.data?.error?.message || 'Failed to update booking status.',
      });
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleNotesSave = async () => {
    setNotesSaving(true);
    setFeedbackMessage({ type: '', text: '' });
    try {
      const data = await updateAdminBookingNotes(
        currentBooking.bookingId || currentBooking._id,
        adminNotes,
      );
      setCurrentBooking(data.booking);
      if (onBookingUpdated) onBookingUpdated(data.booking);
      setFeedbackMessage({
        type: 'success',
        text: 'Internal notes saved successfully.',
      });
    } catch (err) {
      setFeedbackMessage({
        type: 'error',
        text: err?.response?.data?.error?.message || 'Failed to save admin notes.',
      });
    } finally {
      setNotesSaving(false);
    }
  };

  const services = currentBooking.services || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div
        className="relative w-full max-w-4xl bg-[#0f0915] border border-[#352440] rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-5 border-b border-[#352440] bg-[#160d20] flex items-center justify-between sticky top-0 z-10">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <span className="font-mono text-lg font-bold text-[#F5F2F8] tracking-wider">
                {currentBooking.bookingId}
              </span>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${
                  STATUS_CONFIG[currentBooking.status]?.badgeClass || 'bg-gray-800 text-gray-300'
                }`}
              >
                {STATUS_CONFIG[currentBooking.status]?.label || currentBooking.status}
              </span>
            </div>
            <p className="text-xs text-[#AE9ABB]">
              Received on {formatDate(currentBooking.createdAt)}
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

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm text-[#F5F2F8]">
          {/* Feedback message banner */}
          {feedbackMessage.text && (
            <div
              className={`p-3 rounded-lg text-xs font-medium flex items-center gap-2 ${
                feedbackMessage.type === 'success'
                  ? 'bg-emerald-950/50 border border-emerald-700/60 text-emerald-200'
                  : 'bg-rose-950/50 border border-rose-700/60 text-rose-200'
              }`}
            >
              <span>{feedbackMessage.text}</span>
            </div>
          )}

          {/* Top Status & Quick Action Bar */}
          <div className="p-4 rounded-xl bg-[#160d20] border border-[#352440] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] block mb-1">
                Booking Status
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="bg-[#0B0710] border border-[#352440] rounded-lg px-3 py-1.5 text-xs text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
                >
                  <option value="pending">Pending Review</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="confirmed">Confirmed / Accepted</option>
                  <option value="cancelled">Cancelled</option>
                </select>

                <button
                  type="button"
                  onClick={handleStatusChange}
                  disabled={statusUpdating || selectedStatus === currentBooking.status}
                  className="px-3 py-1.5 rounded-lg bg-[#51375b] hover:bg-[#5A3798] text-[#F5F2F8] text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {statusUpdating ? 'Updating...' : 'Save Status'}
                </button>
              </div>
            </div>

            {currentBooking.statusUpdatedAt && (
              <div className="text-xs text-[#AE9ABB] sm:text-right">
                <span>Last updated: {formatDate(currentBooking.statusUpdatedAt)}</span>
                {currentBooking.statusUpdatedBy && (
                  <span className="block text-[11px] text-[#AE9ABB]/70">
                    by {currentBooking.statusUpdatedBy}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Customer & Sample Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Customer Details */}
            <div className="p-4 rounded-xl bg-[#120B18] border border-[#352440] space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#AE9ABB]">
                Customer Information
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between border-b border-[#352440]/50 pb-1.5">
                  <span className="text-[#AE9ABB]">Full Name:</span>
                  <span className="font-semibold text-[#F5F2F8] text-right">
                    {currentBooking.customerName}
                  </span>
                </div>
                <div className="flex justify-between border-b border-[#352440]/50 pb-1.5">
                  <span className="text-[#AE9ABB]">Email:</span>
                  <a
                    href={`mailto:${currentBooking.email}`}
                    className="text-[#9bb056] hover:underline text-right"
                  >
                    {currentBooking.email}
                  </a>
                </div>
                <div className="flex justify-between border-b border-[#352440]/50 pb-1.5">
                  <span className="text-[#AE9ABB]">Phone:</span>
                  <a
                    href={`tel:${currentBooking.phone}`}
                    className="text-[#F5F2F8] hover:underline text-right"
                  >
                    {currentBooking.phone}
                  </a>
                </div>
                <div className="flex justify-between border-b border-[#352440]/50 pb-1.5">
                  <span className="text-[#AE9ABB]">Institution / Org:</span>
                  <span className="text-[#F5F2F8] text-right">
                    {currentBooking.organisation || '—'}
                  </span>
                </div>
                <div className="flex justify-between pb-0.5">
                  <span className="text-[#AE9ABB]">Location:</span>
                  <span className="text-[#F5F2F8] text-right">
                    {currentBooking.location || '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Sample & Technical Details */}
            <div className="p-4 rounded-xl bg-[#120B18] border border-[#352440] space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#AE9ABB]">
                Sample &amp; Requirements
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between border-b border-[#352440]/50 pb-1.5">
                  <span className="text-[#AE9ABB]">Sample Type:</span>
                  <span className="font-semibold text-[#F5F2F8] text-right">
                    {currentBooking.sampleType || '—'}
                  </span>
                </div>
                <div className="flex justify-between border-b border-[#352440]/50 pb-1.5">
                  <span className="text-[#AE9ABB]">Preferred Date:</span>
                  <span className="text-[#F5F2F8] text-right">
                    {currentBooking.preferredDate
                      ? formatDate(currentBooking.preferredDate)
                      : 'None specified'}
                  </span>
                </div>
                <div className="space-y-1 border-b border-[#352440]/50 pb-1.5">
                  <span className="text-[#AE9ABB] block">Sample Description:</span>
                  <p className="text-[#F5F2F8] bg-[#0B0710] p-2 rounded border border-[#352440]/40 text-[11px] whitespace-pre-wrap">
                    {currentBooking.sampleDescription || 'No sample description provided.'}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-[#AE9ABB] block">Additional Requirements:</span>
                  <p className="text-[#F5F2F8] bg-[#0B0710] p-2 rounded border border-[#352440]/40 text-[11px] whitespace-pre-wrap">
                    {currentBooking.additionalRequirements || 'None.'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Selected Services & Quotation Table */}
          <div className="p-4 rounded-xl bg-[#120B18] border border-[#352440] space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#AE9ABB]">
              Selected Services &amp; Quotation
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#352440] text-[#AE9ABB] font-semibold">
                    <th className="py-2.5 px-3">Service Name</th>
                    <th className="py-2.5 px-3 text-center">Qty</th>
                    <th className="py-2.5 px-3 text-right">Unit Price</th>
                    <th className="py-2.5 px-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#352440]/40">
                  {services.map((svc, idx) => (
                    <tr key={idx} className="hover:bg-[#1a0f26]/40 transition-colors">
                      <td className="py-2.5 px-3 font-medium text-[#F5F2F8]">
                        {svc.serviceNameSnapshot || 'Service'}
                      </td>
                      <td className="py-2.5 px-3 text-center text-[#AE9ABB]">{svc.quantity || 1}</td>
                      <td className="py-2.5 px-3 text-right">
                        {svc.priceStatus === 'quote_only' || svc.unitPriceSnapshot === null ? (
                          <span className="text-xs text-[#AE9ABB] italic">Price on Request</span>
                        ) : (
                          formatCurrency(svc.unitPriceSnapshot)
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium">
                        {svc.priceStatus === 'quote_only' || svc.lineTotal === null ? (
                          <span className="text-xs text-[#AE9ABB] italic">Quote Required</span>
                        ) : (
                          formatCurrency(svc.lineTotal)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[#352440] font-bold text-xs">
                    <td colSpan={3} className="py-3 px-3 text-right text-[#AE9ABB]">
                      Estimated Total ({currentBooking.currency || 'INR'}):
                    </td>
                    <td className="py-3 px-3 text-right text-[#F5F2F8] text-sm font-semibold">
                      {currentBooking.estimatedTotal > 0
                        ? formatCurrency(currentBooking.estimatedTotal)
                        : 'Pending Confirmation'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Internal Admin Notes */}
          <div className="p-4 rounded-xl bg-[#120B18] border border-[#352440] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#AE9ABB]">
                  Internal Admin Notes
                </h3>
                <p className="text-[11px] text-[#AE9ABB]/60">
                  Strictly internal to BIOVAULT staff. Never shown on customer receipts, emails, or PDFs.
                </p>
              </div>
              <span className="text-[11px] font-mono text-[#AE9ABB]/50">
                {adminNotes.length} / 3000
              </span>
            </div>

            <textarea
              rows={3}
              maxLength={3000}
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder="Add internal observations, sample intake notes, quarantine status, or lab assignee..."
              className="w-full px-3 py-2.5 rounded-lg bg-[#0B0710] border border-[#352440] text-xs text-[#F5F2F8] placeholder-[#AE9ABB]/40 focus:outline-none focus:border-[#5A3798] transition-colors resize-y"
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleNotesSave}
                disabled={notesSaving}
                className="px-4 py-2 rounded-lg bg-[#51375b] hover:bg-[#5A3798] text-[#F5F2F8] text-xs font-semibold tracking-wide transition-all disabled:opacity-40"
              >
                {notesSaving ? 'Saving Notes...' : 'Save Internal Notes'}
              </button>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-[#352440] bg-[#160d20] flex items-center justify-between">
          <div className="flex items-center gap-4 text-xs text-[#AE9ABB]">
            <span>
              Internal email: <strong className="text-[#F5F2F8]">{currentBooking.internalNotificationStatus}</strong>
            </span>
            <span>•</span>
            <span>
              Customer email: <strong className="text-[#F5F2F8]">{currentBooking.emailNotificationStatus}</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#352440] hover:bg-[#251535] text-[#F5F2F8] text-xs font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
