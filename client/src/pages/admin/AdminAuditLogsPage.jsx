import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  bulkDeleteAdminAuditLogs,
  deleteAdminAuditLog,
  fetchAdminAuditLogs,
} from '../../services/adminAuditApi';

const PROTECTED_META_AUDIT_ACTIONS = new Set(['AUDIT_LOG_DELETED', 'AUDIT_LOGS_BULK_DELETED']);

function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function AdminAuditLogsPage() {
  const { admin } = useAdminAuth();
  const isSuperAdmin = admin?.role === 'superadmin';
  const isDeletingRef = useRef(false);

  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  });
  const [counts, setCounts] = useState({ all: 0, failed: 0, auth: 0 });
  const [filterOptions, setFilterOptions] = useState({ actions: [], resourceTypes: [] });

  const [search, setSearch] = useState('');
  const [resourceType, setResourceType] = useState('all');
  const [action, setAction] = useState('all');
  const [successFilter, setSuccessFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [confirmSingleTarget, setConfirmSingleTarget] = useState(null);
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const loadLogs = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await fetchAdminAuditLogs({
        page,
        limit: 20,
        search: search.trim() || undefined,
        resourceType: resourceType !== 'all' ? resourceType : undefined,
        action: action !== 'all' ? action : undefined,
        success: successFilter !== 'all' ? successFilter : undefined,
      });
      setLogs(data.logs || []);
      if (data.pagination) setPagination(data.pagination);
      if (data.counts) setCounts(data.counts);
      if (data.filters) setFilterOptions(data.filters);
      setSelectedIds(new Set());
    } catch (err) {
      setError(err?.response?.data?.error?.message || 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, search, resourceType, action, successFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const deletableVisibleIds = useMemo(
    () => logs.filter((entry) => !PROTECTED_META_AUDIT_ACTIONS.has(entry.action)).map((entry) => entry._id),
    [logs],
  );

  const allDeletableVisibleSelected =
    deletableVisibleIds.length > 0 && deletableVisibleIds.every((id) => selectedIds.has(id));

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allDeletableVisibleSelected) {
        deletableVisibleIds.forEach((id) => next.delete(id));
      } else {
        deletableVisibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleConfirmSingleDelete = async () => {
    if (!confirmSingleTarget || deleting || isDeletingRef.current) return;
    isDeletingRef.current = true;
    setDeleting(true);
    setFeedback(null);
    try {
      const result = await deleteAdminAuditLog(confirmSingleTarget._id);
      setConfirmSingleTarget(null);
      setFeedback({
        type: 'success',
        message: result?.message || 'Deleted 1 audit log record.',
      });
      if (logs.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadLogs();
      }
    } catch (err) {
      setConfirmSingleTarget(null);
      setFeedback({
        type: 'error',
        message: err?.response?.data?.error?.message || 'Failed to delete audit log record.',
      });
    } finally {
      isDeletingRef.current = false;
      setDeleting(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || deleting || isDeletingRef.current) return;
    isDeletingRef.current = true;
    setDeleting(true);
    setFeedback(null);
    try {
      const result = await bulkDeleteAdminAuditLogs(ids);
      setConfirmBulkOpen(false);
      setSelectedIds(new Set());
      setFeedback({
        type: 'success',
        message: result?.message || `Deleted ${result?.deletedCount ?? ids.length} selected audit log record(s).`,
      });
      if (ids.length >= logs.length && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadLogs();
      }
    } catch (err) {
      setConfirmBulkOpen(false);
      setFeedback({
        type: 'error',
        message: err?.response?.data?.error?.message || 'Failed to delete selected audit logs.',
      });
    } finally {
      isDeletingRef.current = false;
      setDeleting(false);
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setResourceType('all');
    setAction('all');
    setSuccessFilter('all');
    setPage(1);
  };

  return (
    <div className="space-y-6 pt-2">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#F5F2F8] tracking-wide">
            Audit Logs
          </h1>
          <p className="text-sm text-[#AE9ABB] mt-1">
            Append-only administrative activity &amp; security trail (retained &ge; 1 year).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {isSuperAdmin && selectedIds.size > 0 && (
            <>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setSelectedIds(new Set())}
                className="px-3 py-2 rounded-lg border border-[#352440] bg-[#0B0710] hover:bg-[#1a0f26] text-xs font-medium text-[#AE9ABB] transition-colors disabled:opacity-50"
              >
                Clear ({selectedIds.size})
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setFeedback(null);
                  setConfirmBulkOpen(true);
                }}
                className="px-4 py-2 rounded-lg border border-rose-500/50 bg-rose-600/20 hover:bg-rose-600/35 text-xs font-semibold text-rose-200 transition-colors disabled:opacity-50"
              >
                Delete Selected ({selectedIds.size})
              </button>
            </>
          )}
          <button
            type="button"
            onClick={loadLogs}
            className="px-4 py-2 rounded-lg border border-[#352440] bg-[#120B18] hover:bg-[#1f132b] text-xs font-medium text-[#F5F2F8] transition-colors"
          >
            Refresh Logs
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#352440] bg-[#120B18]/80 p-4">
          <div className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">Total Events</div>
          <div className="text-2xl font-serif text-[#F5F2F8] mt-1">{counts.all}</div>
        </div>
        <div className="rounded-xl border border-[#352440] bg-[#120B18]/80 p-4">
          <div className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">Auth Events</div>
          <div className="text-2xl font-serif text-[#F5F2F8] mt-1">{counts.auth}</div>
        </div>
        <div className="rounded-xl border border-[#352440] bg-[#120B18]/80 p-4">
          <div className="text-xs uppercase tracking-wider text-[#AE9ABB]/70">Failed Attempts</div>
          <div className="text-2xl font-serif text-red-300 mt-1">{counts.failed}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-[#352440] bg-[#120B18]/80 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search actor, resource ID, summary..."
          className="px-3 py-2 rounded-lg bg-[#0B0710] border border-[#352440] text-sm text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
        />

        <select
          value={resourceType}
          onChange={(e) => {
            setResourceType(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-[#0B0710] border border-[#352440] text-sm text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
        >
          <option value="all">All Resources</option>
          {(filterOptions.resourceTypes || []).map((rt) => (
            <option key={rt} value={rt}>
              {rt.toUpperCase()}
            </option>
          ))}
        </select>

        <select
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-[#0B0710] border border-[#352440] text-sm text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
        >
          <option value="all">All Actions</option>
          {(filterOptions.actions || []).map((act) => (
            <option key={act} value={act}>
              {act}
            </option>
          ))}
        </select>

        <select
          value={successFilter}
          onChange={(e) => {
            setSuccessFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-[#0B0710] border border-[#352440] text-sm text-[#F5F2F8] focus:outline-none focus:border-[#5A3798]"
        >
          <option value="all">All Outcomes</option>
          <option value="true">Success Only</option>
          <option value="false">Failed Only</option>
        </select>

        <button
          type="button"
          onClick={handleResetFilters}
          className="px-3 py-2 rounded-lg border border-[#352440] bg-[#1a0f26] hover:bg-[#2a193d] text-xs font-medium text-[#AE9ABB] hover:text-[#F5F2F8] transition-colors"
        >
          Reset Filters
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 p-4 rounded-xl border text-xs ${
            feedback.type === 'error'
              ? 'border-red-500/40 bg-red-500/10 text-red-200'
              : 'border-[#768340]/50 bg-[#768340]/15 text-[#b4c468]'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-sm">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-[#352440] bg-[#120B18]/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#352440] text-[11px] uppercase tracking-wider text-[#AE9ABB]/80 bg-[#0B0710]/60">
                {isSuperAdmin && (
                  <th className="py-3 px-3 w-10">
                    <input
                      type="checkbox"
                      checked={allDeletableVisibleSelected}
                      disabled={deletableVisibleIds.length === 0 || deleting}
                      onChange={toggleSelectAllVisible}
                      aria-label="Select all deletable audit logs on this page"
                      className="rounded border-[#352440] bg-[#0B0710] accent-rose-500"
                    />
                  </th>
                )}
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Resource</th>
                <th className="py-3 px-4">Summary</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#352440]/50 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 8 : 7} className="py-10 text-center text-[#AE9ABB]">
                    Loading audit logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 8 : 7} className="py-10 text-center text-[#AE9ABB]">
                    No audit events match the current filters.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const isProtected = PROTECTED_META_AUDIT_ACTIONS.has(entry.action);
                  const isSelected = selectedIds.has(entry._id);
                  return (
                  <tr key={entry._id} className="hover:bg-[#1a0f26]/60 transition-colors">
                    {isSuperAdmin && (
                      <td className="py-3 px-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={isProtected || deleting}
                          onChange={() => toggleSelectOne(entry._id)}
                          aria-label={`Select audit log ${entry.action}`}
                          title={isProtected ? 'Deletion audit records are protected' : 'Select entry for cleanup'}
                          className="rounded border-[#352440] bg-[#0B0710] accent-rose-500 disabled:opacity-30"
                        />
                      </td>
                    )}
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-[#AE9ABB]">
                      {formatTimestamp(entry.createdAt)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-medium text-[#F5F2F8]">
                      {entry.adminUsername}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-[#51375b]/60 text-[#F5F2F8] border border-[#5A3798]/40">
                        {entry.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-[#AE9ABB]">
                      <span className="uppercase">{entry.resourceType}</span>
                      {entry.resourceId ? (
                        <span className="ml-1.5 font-mono text-[#F5F2F8]">#{entry.resourceId}</span>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#F5F2F8] max-w-md truncate">
                      {entry.summary}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          entry.success
                            ? 'bg-[#768340]/20 text-[#b4c468]'
                            : 'bg-red-500/20 text-red-300'
                        }`}
                      >
                        {entry.success ? 'Success' : 'Failed'}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(entry)}
                          className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8] underline"
                        >
                          Inspect
                        </button>
                        {isSuperAdmin && !isProtected && (
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={() => {
                              setFeedback(null);
                              setConfirmSingleTarget(entry);
                            }}
                            aria-label={`Delete audit log ${entry.action}`}
                            className="text-xs text-rose-300 hover:text-rose-200 underline disabled:opacity-40"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[#352440] flex items-center justify-between text-xs text-[#AE9ABB]">
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!pagination.hasPrev}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded border border-[#352440] disabled:opacity-40 hover:bg-[#1f132b] text-[#F5F2F8]"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNext}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded border border-[#352440] disabled:opacity-40 hover:bg-[#1f132b] text-[#F5F2F8]"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Metadata Detail Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#352440] bg-[#120B18] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#352440] pb-3">
              <h3 className="font-serif text-lg text-[#F5F2F8]">Audit Event Details</h3>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="text-sm text-[#AE9ABB] hover:text-[#F5F2F8]"
              >
                Close
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div>
                <span className="text-[#AE9ABB]">Action:</span>{' '}
                <span className="font-mono text-[#F5F2F8]">{selectedLog.action}</span>
              </div>
              <div>
                <span className="text-[#AE9ABB]">Actor:</span>{' '}
                <span className="text-[#F5F2F8]">{selectedLog.adminUsername}</span>
              </div>
              <div>
                <span className="text-[#AE9ABB]">Timestamp:</span>{' '}
                <span className="text-[#F5F2F8]">{formatTimestamp(selectedLog.createdAt)}</span>
              </div>
              <div>
                <span className="text-[#AE9ABB]">IP Address:</span>{' '}
                <span className="font-mono text-[#F5F2F8]">{selectedLog.ipAddress || '—'}</span>
              </div>
              <div>
                <span className="text-[#AE9ABB]">Summary:</span>{' '}
                <p className="text-[#F5F2F8] mt-1">{selectedLog.summary}</p>
              </div>
              <div>
                <span className="text-[#AE9ABB]">Sanitized Metadata:</span>
                <pre className="mt-1 p-3 rounded-lg bg-[#0B0710] border border-[#352440] text-[11px] text-[#F5F2F8] overflow-x-auto">
                  {JSON.stringify(selectedLog.metadata || {}, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Single Audit Log Delete Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(confirmSingleTarget)}
        title="Delete Audit Log Record"
        variant="danger"
        confirmLabel="Delete 1 Record"
        loading={deleting}
        onConfirm={handleConfirmSingleDelete}
        onCancel={() => !deleting && setConfirmSingleTarget(null)}
        message={
          confirmSingleTarget
            ? `You are about to permanently delete 1 audit log record (${confirmSingleTarget.action} by ${confirmSingleTarget.adminUsername} on ${formatTimestamp(confirmSingleTarget.createdAt)}). This cleanup will be recorded in the audit trail.`
            : ''
        }
      />

      {/* Bulk Audit Logs Delete Confirmation */}
      <ConfirmDialog
        isOpen={confirmBulkOpen}
        title="Delete Selected Audit Logs"
        variant="danger"
        confirmLabel={`Delete ${selectedIds.size} Record${selectedIds.size === 1 ? '' : 's'}`}
        loading={deleting}
        onConfirm={handleConfirmBulkDelete}
        onCancel={() => !deleting && setConfirmBulkOpen(false)}
        message={`You are about to permanently delete ${selectedIds.size} selected audit log record(s). Unselected records will be preserved, and this cleanup activity will be recorded in the audit trail.`}
      />
    </div>
  );
}
