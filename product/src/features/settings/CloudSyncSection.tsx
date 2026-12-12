import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { PersistedAppData } from '@/domain/types';
import {
  CLOUD_SYNC_EVENT_NAME,
  clearSyncToken,
  createCloudAccount,
  createTelegramLink,
  deleteCloudAccount,
  loadSyncBaseUpdatedAt,
  loadSyncToken,
  pullCloudSnapshot,
  pushCloudSnapshot,
  saveSyncBaseUpdatedAt,
  saveSyncToken,
} from '@/api/cloudSyncApi';

function extractPersistedData(): PersistedAppData {
  const s = useAppStore.getState();
  return {
    schemaVersion: 1,
    seeded: s.seeded,
    categories: s.categories,
    projects: s.projects,
    tasks: s.tasks,
    events: s.events,
    weeklyRules: s.weeklyRules,
    eventExceptions: s.eventExceptions,
    templates: s.templates,
    assignments: s.assignments,
    templateExceptions: s.templateExceptions,
    notes: s.notes,
    goals: s.goals,
    timeLogs: s.timeLogs,
    manualHolidays: s.manualHolidays,
    settings: s.settings,
    themes: s.themes,
    holidayCache: s.holidayCache,
  };
}

export function CloudSyncSection() {
  const lastCloudSyncAt = useAppStore((s) => s.settings.lastCloudSyncAt);
  const restoreBackup = useAppStore((s) => s.restoreBackup);
  const markBackupCompleted = useAppStore((s) => s.markBackupCompleted);
  const showToast = useAppStore((s) => s.showToast);

  const [token, setToken] = useState<string | null>(() => loadSyncToken());
  const [showToken, setShowToken] = useState(false);
  const [copied, setCopied] = useState(false);
  const [restoreInput, setRestoreInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [telegramUrl, setTelegramUrl] = useState<string | null>(null);
  const [linkingTelegram, setLinkingTelegram] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const onSyncChange = () => setToken(loadSyncToken());
    window.addEventListener(CLOUD_SYNC_EVENT_NAME, onSyncChange);
    return () => window.removeEventListener(CLOUD_SYNC_EVENT_NAME, onSyncChange);
  }, []);

  const handleEnableSync = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const created = await createCloudAccount();
      if (!created.ok) {
        setErrorMsg(created.error);
        return;
      }
      saveSyncToken(created.token);
      setToken(created.token);

      const pushed = await pushCloudSnapshot(created.token, extractPersistedData(), null);
      if (pushed.ok) {
        saveSyncBaseUpdatedAt(pushed.updatedAt);
        markBackupCompleted('cloud');
        showToast('Đã bật đồng bộ đám mây và đẩy dữ liệu thành công', { type: 'success' });
      } else {
        setErrorMsg(pushed.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleManualSync = async () => {
    if (!token) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const baseUpdatedAt = loadSyncBaseUpdatedAt();
      const pushed = await pushCloudSnapshot(token, extractPersistedData(), baseUpdatedAt);
      if (pushed.ok) {
        saveSyncBaseUpdatedAt(pushed.updatedAt);
        markBackupCompleted('cloud');
        showToast('Đã đồng bộ dữ liệu lên đám mây', { type: 'success' });
      } else if ('conflict' in pushed && pushed.conflict) {
        setErrorMsg(pushed.error);
      } else {
        setErrorMsg(pushed.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreWithToken = async () => {
    const trimmed = restoreInput.trim();
    if (!trimmed) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const pulled = await pullCloudSnapshot(trimmed);
      if (!pulled.ok) {
        setErrorMsg(pulled.error);
        return;
      }
      saveSyncToken(trimmed);
      setToken(trimmed);
      setRestoreInput('');
      if (pulled.exists && pulled.data) {
        restoreBackup(pulled.data);
        saveSyncBaseUpdatedAt(pulled.updatedAt);
        markBackupCompleted('cloud');
        showToast('Đã khôi phục dữ liệu từ đám mây', { type: 'success' });
      } else {
        saveSyncBaseUpdatedAt(null);
        showToast('Đã kết nối mã khôi phục (chưa có bản sao lưu trên đám mây)', { type: 'info' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyToken = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      showToast('Đã sao chép mã khôi phục', { type: 'success' });
    } catch {
      showToast('Không thể tự sao chép. Hãy bấm Hiện để sao chép thủ công.', { type: 'warning' });
    }
  };

  const handleDisableAndDelete = async () => {
    if (!token) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await deleteCloudAccount(token);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      clearSyncToken();
      setToken(null);
      setShowToken(false);
      setTelegramUrl(null);
      setConfirmDelete(false);
      showToast('Đã tắt đồng bộ và xóa toàn bộ dữ liệu trên đám mây', { type: 'info' });
    } finally {
      setBusy(false);
    }
  };

  const handleConnectTelegram = async () => {
    if (!token) return;
    setErrorMsg('');
    setLinkingTelegram(true);
    try {
      const res = await createTelegramLink(token);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setTelegramUrl(res.url);
      window.open(res.url, '_blank', 'noopener,noreferrer');
      showToast('Đã tạo liên kết Telegram (hiệu lực 10 phút)', { type: 'success' });
    } finally {
      setLinkingTelegram(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div className="wf-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-medium inline-flex items-center gap-2">
            <Cloud className="w-4 h-4" style={{ color: 'var(--wf-primary)' }} />
            Đồng bộ đám mây
          </h2>
          <span
            className="text-xs wf-mono font-medium"
            style={{ color: token ? 'var(--wf-success)' : 'var(--wf-muted)' }}
          >
            {token ? 'Đang bật' : 'Chưa bật'}
          </span>
        </div>

        <p className="text-xs" style={{ color: 'var(--wf-muted)' }}>
          Đồng bộ lịch tuần, công việc, mục tiêu và ghi chú giữa nhiều trình duyệt và cho phép bot
          Telegram đọc lịch của bạn.
        </p>

        {!token ? (
          <div className="space-y-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleEnableSync()}
              className="wf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
              Bật đồng bộ
            </button>

            <div
              className="pt-4 border-t space-y-2.5"
              style={{ borderColor: 'var(--wf-border)' }}
            >
              <div className="text-xs font-medium inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--wf-muted)' }} />
                Đã có mã khôi phục từ trình duyệt khác?
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  value={restoreInput}
                  onChange={(e) => setRestoreInput(e.target.value)}
                  placeholder="Dán mã khôi phục vào đây..."
                  className="wf-input text-xs font-mono flex-1"
                />
                <button
                  type="button"
                  disabled={busy || !restoreInput.trim()}
                  onClick={() => void handleRestoreWithToken()}
                  className="wf-btn-secondary px-3.5 py-2 text-xs shrink-0"
                >
                  Khôi phục dữ liệu
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                backgroundColor: 'var(--wf-surface-muted)',
                borderColor: 'var(--wf-border)',
              }}
            >
              <div>
                <span style={{ color: 'var(--wf-muted)' }}>Đồng bộ lần cuối: </span>
                <span className="wf-mono font-medium">
                  {lastCloudSyncAt
                    ? new Date(lastCloudSyncAt).toLocaleString('vi-VN')
                    : 'Đang chờ đồng bộ'}
                </span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleManualSync()}
                className="wf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                Đồng bộ ngay
              </button>
            </div>

            <div
              className="p-3.5 rounded-xl border space-y-2.5"
              style={{ borderColor: 'var(--wf-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium inline-flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--wf-primary)' }} />
                  Mã khôi phục
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="wf-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1"
                  >
                    {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showToken ? 'Ẩn' : 'Hiện'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyToken()}
                    className="wf-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Đã sao chép' : 'Sao chép'}
                  </button>
                </div>
              </div>

              <div
                className="p-2 rounded-lg font-mono text-xs break-all select-all"
                style={{ backgroundColor: 'var(--wf-surface-muted)' }}
              >
                {showToken ? token : '•'.repeat(32)}
              </div>

              <p
                className="text-[11px] flex items-center gap-1.5"
                style={{ color: 'var(--wf-warning)' }}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Ai có mã này sẽ xem được dữ liệu của bạn.
              </p>
            </div>

            <div
              className="p-3.5 rounded-xl border space-y-2.5"
              style={{ borderColor: 'var(--wf-border)' }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-xs font-medium">Telegram Bot</div>
                  <div className="text-[11px]" style={{ color: 'var(--wf-muted)' }}>
                    Xem lịch bằng lệnh /today, /tomorrow và nhận bản tin 06:30 mỗi sáng
                  </div>
                </div>
                <button
                  type="button"
                  disabled={linkingTelegram}
                  onClick={() => void handleConnectTelegram()}
                  className="wf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  {linkingTelegram ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Kết nối Telegram
                </button>
              </div>
              {telegramUrl && (
                <div className="text-xs break-all">
                  <span style={{ color: 'var(--wf-muted)' }}>Nếu trình duyệt không tự mở, bấm: </span>
                  <a
                    href={telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-mono"
                    style={{ color: 'var(--wf-primary)' }}
                  >
                    {telegramUrl}
                  </a>
                </div>
              )}
            </div>

            <div className="pt-2 border-t" style={{ borderColor: 'var(--wf-border)' }}>
              {!confirmDelete ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                  className="wf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
                  style={{ color: 'var(--wf-danger)', borderColor: 'var(--wf-danger)' }}
                >
                  <CloudOff className="w-3.5 h-3.5" />
                  Tắt đồng bộ và xoá dữ liệu trên đám mây
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs" style={{ color: 'var(--wf-danger)' }}>
                    Xóa toàn bộ dữ liệu đám mây và hủy liên kết Telegram?
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDisableAndDelete()}
                    className="wf-btn-danger px-3 py-1.5 text-xs inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xác nhận xóa
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                    className="wf-btn-secondary px-3 py-1.5 text-xs"
                  >
                    Hủy
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            className="p-2.5 rounded-lg border text-xs flex items-start gap-2"
            style={{
              borderColor: 'var(--wf-danger)',
              color: 'var(--wf-danger)',
              backgroundColor: 'color-mix(in srgb, var(--wf-danger) 8%, var(--wf-surface))',
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>
    </div>
  );
}
