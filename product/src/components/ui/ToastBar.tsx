import { useEffect } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useAppStore } from '@/store/appStore';

export function ToastBar() {
  const toast = useAppStore((s) => s.toast);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const undo = useAppStore((s) => s.undo);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => dismissToast(), 5500);
    return () => clearTimeout(t);
  }, [toast, dismissToast]);

  if (!toast) return null;

  const accentColor =
    toast.type === 'error'
      ? 'var(--wf-danger)'
      : toast.type === 'warning'
        ? 'var(--wf-warning)'
        : 'var(--wf-primary)';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-md flex items-center gap-3 px-4 py-3 rounded-xl border wf-enter"
      style={{
        backgroundColor: 'var(--wf-surface)',
        borderColor: 'var(--wf-border)',
        borderLeftWidth: '3px',
        borderLeftColor: accentColor,
        color: 'var(--wf-text)',
        boxShadow: 'var(--wf-shadow-float)',
      }}
    >
      <span className="text-sm flex-1">{toast.message}</span>
      {toast.canUndo && (
        <button
          type="button"
          onClick={undo}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 h-7 rounded-md cursor-pointer transition-colors"
          style={{
            backgroundColor: 'var(--wf-surface-muted)',
            color: 'var(--wf-text)',
          }}
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          Hoàn tác
        </button>
      )}
      <button
        type="button"
        onClick={dismissToast}
        aria-label="Đóng thông báo"
        className="w-7 h-7 flex items-center justify-center rounded-md cursor-pointer transition-colors hover:bg-[var(--wf-surface-muted)]"
        style={{ color: 'var(--wf-muted)' }}
      >
        <X className="w-4 h-4" strokeWidth={1.5} />
      </button>
    </div>
  );
}
