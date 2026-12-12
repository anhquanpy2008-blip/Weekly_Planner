import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CloudDownload, HardDrive } from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { PersistedAppData } from '@/domain/types';
import {
  CLOUD_SYNC_EVENT_NAME,
  loadSyncBaseUpdatedAt,
  loadSyncToken,
  pullCloudSnapshot,
  pushCloudSnapshot,
  saveSyncBaseUpdatedAt,
} from '@/api/cloudSyncApi';
import { Modal } from '@/components/ui/Modal';

interface SyncConflictState {
  reason: 'newer_on_server' | 'conflict_409';
  serverUpdatedAt: string;
  serverData: PersistedAppData;
}

function extractPersistedPayload(state: ReturnType<typeof useAppStore.getState>): PersistedAppData {
  return {
    schemaVersion: 1,
    seeded: state.seeded,
    categories: state.categories,
    projects: state.projects,
    tasks: state.tasks,
    events: state.events,
    weeklyRules: state.weeklyRules,
    eventExceptions: state.eventExceptions,
    templates: state.templates,
    assignments: state.assignments,
    templateExceptions: state.templateExceptions,
    notes: state.notes,
    goals: state.goals,
    timeLogs: state.timeLogs,
    manualHolidays: state.manualHolidays,
    settings: state.settings,
    themes: state.themes,
    holidayCache: state.holidayCache,
  };
}

function computeContentFingerprint(data: PersistedAppData): string {
  const { lastCloudSyncAt: _ignoreCloud, lastBackupAt: _ignoreBackup, ...restSettings } = data.settings;
  return JSON.stringify({ ...data, settings: restSettings });
}

export function CloudSyncManager() {
  const restoreBackup = useAppStore((s) => s.restoreBackup);
  const markBackupCompleted = useAppStore((s) => s.markBackupCompleted);
  const showToast = useAppStore((s) => s.showToast);

  const [conflict, setConflict] = useState<SyncConflictState | null>(null);
  const [resolving, setResolving] = useState(false);

  const lastFingerprintRef = useRef<string>(
    computeContentFingerprint(extractPersistedPayload(useAppStore.getState())),
  );
  const debounceTimerRef = useRef<number | null>(null);
  const syncingRef = useRef(false);
  const suppressedRef = useRef(false);

  useEffect(() => {
    let active = true;
    const token = loadSyncToken();
    if (!token) return;

    void pullCloudSnapshot(token).then((res) => {
      if (!active || !res.ok || !res.exists || !res.data || !res.updatedAt) return;
      const localBase = loadSyncBaseUpdatedAt();
      const serverMs = Date.parse(res.updatedAt);
      const localMs = localBase ? Date.parse(localBase) : 0;
      if (!localBase || (!Number.isNaN(serverMs) && serverMs > localMs)) {
        const localFp = computeContentFingerprint(extractPersistedPayload(useAppStore.getState()));
        const serverFp = computeContentFingerprint(res.data);
        if (localFp !== serverFp) {
          setConflict({
            reason: 'newer_on_server',
            serverUpdatedAt: res.updatedAt,
            serverData: res.data,
          });
        } else {
          saveSyncBaseUpdatedAt(res.updatedAt);
        }
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const clearPending = () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };

    const schedulePush = () => {
      if (suppressedRef.current) return;
      const token = loadSyncToken();
      if (!token) return;

      const payload = extractPersistedPayload(useAppStore.getState());
      const fp = computeContentFingerprint(payload);
      if (fp === lastFingerprintRef.current) return;

      clearPending();
      debounceTimerRef.current = window.setTimeout(() => {
        void (async () => {
          const activeToken = loadSyncToken();
          if (!activeToken || syncingRef.current) return;
          syncingRef.current = true;
          try {
            const latestPayload = extractPersistedPayload(useAppStore.getState());
            const latestFp = computeContentFingerprint(latestPayload);
            const baseUpdatedAt = loadSyncBaseUpdatedAt();
            const res = await pushCloudSnapshot(activeToken, latestPayload, baseUpdatedAt);
            if (res.ok) {
              lastFingerprintRef.current = latestFp;
              saveSyncBaseUpdatedAt(res.updatedAt);
              suppressedRef.current = true;
              markBackupCompleted('cloud');
              suppressedRef.current = false;
            } else if ('conflict' in res && res.conflict) {
              let serverData = res.serverData;
              let serverUpdatedAt = res.serverUpdatedAt;
              if (!serverData) {
                const pulled = await pullCloudSnapshot(activeToken);
                if (pulled.ok && pulled.exists && pulled.data) {
                  serverData = pulled.data;
                  serverUpdatedAt = pulled.updatedAt ?? serverUpdatedAt;
                }
              }
              if (serverData) {
                setConflict({
                  reason: 'conflict_409',
                  serverUpdatedAt,
                  serverData,
                });
              }
            }
          } finally {
            syncingRef.current = false;
          }
        })();
      }, 5000);
    };

    const unsub = useAppStore.subscribe(() => {
      schedulePush();
    });

    const onSyncChange = () => {
      lastFingerprintRef.current = computeContentFingerprint(
        extractPersistedPayload(useAppStore.getState()),
      );
      clearPending();
    };
    window.addEventListener(CLOUD_SYNC_EVENT_NAME, onSyncChange);

    return () => {
      unsub();
      clearPending();
      window.removeEventListener(CLOUD_SYNC_EVENT_NAME, onSyncChange);
    };
  }, [markBackupCompleted]);

  const handleUseCloudVersion = () => {
    if (!conflict) return;
    suppressedRef.current = true;
    restoreBackup(conflict.serverData);
    saveSyncBaseUpdatedAt(conflict.serverUpdatedAt);
    markBackupCompleted('cloud');
    lastFingerprintRef.current = computeContentFingerprint(
      extractPersistedPayload(useAppStore.getState()),
    );
    suppressedRef.current = false;
    setConflict(null);
    showToast('Đã áp dụng bản dữ liệu từ đám mây', { type: 'success' });
  };

  const handleKeepLocalVersion = async () => {
    if (!conflict) return;
    const token = loadSyncToken();
    if (!token) {
      setConflict(null);
      return;
    }
    setResolving(true);
    try {
      const latestPayload = extractPersistedPayload(useAppStore.getState());
      const res = await pushCloudSnapshot(token, latestPayload, conflict.serverUpdatedAt);
      if (res.ok) {
        saveSyncBaseUpdatedAt(res.updatedAt);
        lastFingerprintRef.current = computeContentFingerprint(latestPayload);
        suppressedRef.current = true;
        markBackupCompleted('cloud');
        suppressedRef.current = false;
        setConflict(null);
        showToast('Đã giữ bản trên máy và cập nhật lên đám mây', { type: 'success' });
      } else {
        showToast(res.error, { type: 'error' });
      }
    } finally {
      setResolving(false);
    }
  };

  if (!conflict) return null;

  return (
    <Modal
      open={Boolean(conflict)}
      onClose={() => setConflict(null)}
      title="Phát hiện thay đổi trên đám mây"
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div
          className="p-3 rounded-xl border text-xs flex items-start gap-2.5"
          style={{
            borderColor: 'var(--wf-warning)',
            backgroundColor: 'color-mix(in srgb, var(--wf-warning) 10%, var(--wf-surface))',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--wf-warning)' }} />
          <div className="space-y-1">
            <p className="font-medium">
              {conflict.reason === 'conflict_409'
                ? 'Dữ liệu trên đám mây vừa được sửa ở thiết bị khác.'
                : 'Trên đám mây có bản dữ liệu mới hơn bản đang mở trên máy này.'}
            </p>
            <p style={{ color: 'var(--wf-muted)' }}>
              Cập nhật trên đám mây lúc:{' '}
              <span className="wf-mono">
                {conflict.serverUpdatedAt
                  ? new Date(conflict.serverUpdatedAt).toLocaleString('vi-VN')
                  : '—'}
              </span>
            </p>
          </div>
        </div>

        <p className="text-xs" style={{ color: 'var(--wf-muted)' }}>
          WeekFlow không bao giờ tự ghi đè dữ liệu của bạn. Hãy chọn bản muốn giữ lại:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={resolving}
            onClick={handleUseCloudVersion}
            className="wf-btn-primary py-2.5 px-3 text-xs inline-flex items-center justify-center gap-1.5"
          >
            <CloudDownload className="w-4 h-4" />
            Dùng bản trên đám mây
          </button>
          <button
            type="button"
            disabled={resolving}
            onClick={() => void handleKeepLocalVersion()}
            className="wf-btn-secondary py-2.5 px-3 text-xs inline-flex items-center justify-center gap-1.5"
          >
            <HardDrive className="w-4 h-4" />
            Giữ bản trên máy
          </button>
        </div>
      </div>
    </Modal>
  );
}
