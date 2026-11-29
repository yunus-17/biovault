import { useCallback, useEffect, useState } from 'react';
import { fetchAdminAuditLogs } from '../../services/adminAuditApi';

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
    } catch (err) {
      setError(err?.response?.data?.error?.message || 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, search, resourceType, action, successFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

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

        <button
          type="button"
          onClick={loadLogs}
          className="self-start sm:self-auto px-4 py-2 rounded-lg border border-[#352440] bg-[#120B18] hover:bg-[#1f132b] text-xs font-medium text-[#F5F2F8] transition-colors"
        >
          Refresh Logs
        </button>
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
                  <td colSpan={7} className="py-10 text-center text-[#AE9ABB]">
                    Loading audit logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#AE9ABB]">
                    No audit events match the current filters.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr key={entry._id} className="hover:bg-[#1a0f26]/60 transition-colors">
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
                      <button
                        type="button"
                        onClick={() => setSelectedLog(entry)}
                        className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8] underline"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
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
    </div>
  );
}
