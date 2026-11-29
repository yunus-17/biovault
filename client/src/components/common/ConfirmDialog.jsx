import { useEffect } from 'react';

export default function ConfirmDialog({
  isOpen,
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'warning',
  loading = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, loading, onCancel]);

  if (!isOpen) return null;

  const confirmBtnClass =
    variant === 'danger'
      ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500/60'
      : 'bg-amber-600 hover:bg-amber-500 text-white border-amber-500/60';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => !loading && onCancel()}
    >
      <div
        className="w-full max-w-md bg-[#0D0813] border border-[#352440] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#352440] bg-[#120B18]">
          <h3 className="text-base font-serif font-bold text-[#F5F2F8]">{title}</h3>
        </div>

        <div className="p-6 text-sm text-[#AE9ABB] leading-relaxed">{message}</div>

        <div className="px-6 py-4 border-t border-[#352440] bg-[#120B18] flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-[#352440] bg-[#0B0710] hover:bg-[#1a1025] text-xs font-semibold text-[#AE9ABB] hover:text-[#F5F2F8] transition-colors disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-50 ${confirmBtnClass}`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
