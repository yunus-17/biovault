/**
 * Reusable Export CSV / Export Excel button pair for BIOVAULT Admin tables.
 */
export default function AdminExportButtons({
  onExport,
  exportingFormat = '',
  disabled = false,
}) {
  const isBusy = Boolean(exportingFormat);

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => onExport('csv')}
        disabled={disabled || isBusy}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#352440] bg-[#120B18] hover:bg-[#1f132b] hover:border-[#5A3798]/70 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-[#F5F2F8] transition-colors"
        title="Export all matching records as CSV (.csv)"
      >
        {exportingFormat === 'csv' ? (
          <svg className="w-4 h-4 animate-spin text-[#AE9ABB]" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
          </svg>
        ) : (
          <svg className="w-4 h-4 text-[#AE9ABB]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
        )}
        <span>{exportingFormat === 'csv' ? 'Exporting CSV…' : 'Export CSV'}</span>
      </button>

      <button
        type="button"
        onClick={() => onExport('xlsx')}
        disabled={disabled || isBusy}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#768340]/50 bg-[#768340]/15 hover:bg-[#768340]/25 hover:border-[#768340] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-[#d6e49d] transition-colors"
        title="Export all matching records as Excel (.xlsx)"
      >
        {exportingFormat === 'xlsx' ? (
          <svg className="w-4 h-4 animate-spin text-[#d6e49d]" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
          </svg>
        ) : (
          <svg className="w-4 h-4 text-[#9bb056]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        )}
        <span>{exportingFormat === 'xlsx' ? 'Exporting Excel…' : 'Export Excel'}</span>
      </button>
    </div>
  );
}
