import { useEffect, useState } from 'react';
import {
  updateAdminEnquiryNotes,
  updateAdminEnquiryStatus,
} from '../../services/adminEnquiriesApi';

const STATUS_CONFIG = {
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

export default function EnquiryDetailModal({
  enquiry,
  isOpen,
  onClose,
  onEnquiryUpdated,
}) {
  const [currentEnquiry, setCurrentEnquiry] = useState(enquiry);
  const [selectedStatus, setSelectedStatus] = useState(enquiry?.status || 'new');
  const [adminNotes, setAdminNotes] = useState(enquiry?.adminNotes || '');
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    setCurrentEnquiry(enquiry);
    setSelectedStatus(enquiry?.status || 'new');
    setAdminNotes(enquiry?.adminNotes || '');
    setFeedbackMessage({ type: '', text: '' });
  }, [enquiry]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !currentEnquiry) return null;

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

  const handleStatusChange = async () => {
    if (selectedStatus === currentEnquiry.status) return;

    setStatusUpdating(true);
    setFeedbackMessage({ type: '', text: '' });
    try {
      const data = await updateAdminEnquiryStatus(
        currentEnquiry.enquiryReference || currentEnquiry._id,
        selectedStatus,
      );
      setCurrentEnquiry(data.enquiry);
      if (onEnquiryUpdated) onEnquiryUpdated(data.enquiry);
      setFeedbackMessage({
        type: 'success',
        text: `Enquiry status updated to "${STATUS_CONFIG[selectedStatus]?.label || selectedStatus}".`,
      });
    } catch (err) {
      setFeedbackMessage({
        type: 'error',
        text: err?.response?.data?.error?.message || 'Failed to update enquiry status.',
      });
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleNotesSave = async () => {
    setNotesSaving(true);
    setFeedbackMessage({ type: '', text: '' });
    try {
      const data = await updateAdminEnquiryNotes(
        currentEnquiry.enquiryReference || currentEnquiry._id,
        adminNotes,
      );
      setCurrentEnquiry(data.enquiry);
      if (onEnquiryUpdated) onEnquiryUpdated(data.enquiry);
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div
        className="relative w-full max-w-3xl bg-[#0f0915] border border-[#352440] rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-5 border-b border-[#352440] bg-[#160d20] flex items-center justify-between sticky top-0 z-10">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <span className="font-mono text-lg font-bold text-[#F5F2F8] tracking-wider">
                {currentEnquiry.enquiryReference}
              </span>
              {(() => {
                const statusKey = currentEnquiry.status || 'new';
                const config = STATUS_CONFIG[statusKey] || {
                  label: statusKey,
                  badgeClass: 'bg-gray-800 text-gray-300 border-gray-700',
                };
                return (
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full border font-medium capitalize ${config.badgeClass}`}
                  >
                    {config.label}
                  </span>
                );
              })()}
            </div>
            <p className="text-xs text-[#AE9ABB]">
              Received on {formatDate(currentEnquiry.createdAt)}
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

          {/* Status Bar */}
          <div className="p-4 rounded-xl bg-[#160d20] border border-[#352440] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#AE9ABB] block mb-1">
                Workflow Status
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="bg-[#0B0710] border border-[#352440] rounded-lg px-3 py-1.5 text-xs text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
                >
                  <option value="new">New</option>
                  <option value="read">Read</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                </select>

                <button
                  type="button"
                  onClick={handleStatusChange}
                  disabled={statusUpdating || selectedStatus === currentEnquiry.status}
                  className="px-3 py-1.5 rounded-lg bg-[#51375b] hover:bg-[#5A3798] text-[#F5F2F8] text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {statusUpdating ? 'Updating...' : 'Save Status'}
                </button>
              </div>
            </div>

            <div className="text-xs text-[#AE9ABB] sm:text-right space-y-0.5">
              {currentEnquiry.readAt && (
                <div>
                  First read: <span className="text-[#F5F2F8]">{formatDate(currentEnquiry.readAt)}</span>
                </div>
              )}
              {currentEnquiry.resolvedAt && (
                <div>
                  Resolved: <span className="text-[#9bb056]">{formatDate(currentEnquiry.resolvedAt)}</span>
                </div>
              )}
              {currentEnquiry.statusUpdatedBy && (
                <div className="text-[11px] text-[#AE9ABB]/70">
                  Updated by {currentEnquiry.statusUpdatedBy}
                </div>
              )}
            </div>
          </div>

          {/* Contact Details Card */}
          <div className="p-4 rounded-xl bg-[#120B18] border border-[#352440] space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#AE9ABB]">
              Contact Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex justify-between border-b border-[#352440]/50 pb-1.5 sm:border-b-0 sm:pb-0">
                <span className="text-[#AE9ABB]">Full Name:</span>
                <span className="font-semibold text-[#F5F2F8]">{currentEnquiry.fullName}</span>
              </div>
              <div className="flex justify-between border-b border-[#352440]/50 pb-1.5 sm:border-b-0 sm:pb-0">
                <span className="text-[#AE9ABB]">Email:</span>
                <a
                  href={`mailto:${currentEnquiry.email}`}
                  className="text-[#9bb056] hover:underline"
                >
                  {currentEnquiry.email}
                </a>
              </div>
              <div className="flex justify-between border-b border-[#352440]/50 pb-1.5 sm:border-b-0 sm:pb-0">
                <span className="text-[#AE9ABB]">Phone:</span>
                <a
                  href={`tel:${currentEnquiry.phone}`}
                  className="text-[#F5F2F8] hover:underline"
                >
                  {currentEnquiry.phone}
                </a>
              </div>
              <div className="flex justify-between">
                <span className="text-[#AE9ABB]">Institution:</span>
                <span className="text-[#F5F2F8]">{currentEnquiry.institution || '—'}</span>
              </div>
            </div>
          </div>

          {/* Subject & Message Card */}
          <div className="p-4 rounded-xl bg-[#120B18] border border-[#352440] space-y-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#AE9ABB] block mb-1">
                Subject
              </span>
              <p className="text-sm font-semibold text-[#F5F2F8]">{currentEnquiry.subject}</p>
            </div>

            <div className="pt-2 border-t border-[#352440]/50">
              <span className="text-xs font-bold uppercase tracking-wider text-[#AE9ABB] block mb-2">
                Message Content
              </span>
              <div className="bg-[#0B0710] p-4 rounded-lg border border-[#352440]/50 text-xs text-[#F5F2F8] whitespace-pre-wrap leading-relaxed">
                {currentEnquiry.message}
              </div>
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
                  Strictly internal to BIOVAULT staff. Never exposed to customer responses or emails.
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
              placeholder="Add internal research notes, assigned staff member, follow-up schedule, or outreach logs..."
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
          <div className="text-xs text-[#AE9ABB]">
            Internal notification status:{' '}
            <strong className="text-[#F5F2F8]">{currentEnquiry.notificationStatus}</strong>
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
