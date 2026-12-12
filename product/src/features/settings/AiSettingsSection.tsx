import React, { useEffect, useState } from 'react';
import {
  AlignLeft,
  CheckCircle2,
  Cpu,
  Loader2,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  fetchGroqServerStatus,
  getGroqConfigStatus,
  testGroqConnection,
  type GroqConfigStatus,
  type GroqConnectionTestResult,
} from '@/api/groqApi';
import { parseIsoToVnLocal } from '@/domain/dateUtils';

export const AiSettingsSection: React.FC = () => {
  const [config, setConfig] = useState<GroqConfigStatus>(() => getGroqConfigStatus());
  const [testing, setTesting] = useState(false);
  const [lastResult, setLastResult] = useState<GroqConnectionTestResult | null>(null);

  useEffect(() => {
    let active = true;
    void fetchGroqServerStatus().then((status) => {
      if (active) setConfig(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleTestConnection = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const res = await testGroqConnection();
      setLastResult(res);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="max-w-2xl">
      {/* Status & Connection Test */}
      <div className="wf-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-medium flex items-center gap-2">
            <AlignLeft className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--wf-muted)' }} />
            Trạng thái AI &amp; Smart Input
          </h2>
          <span
            className="text-xs wf-mono font-medium"
            style={{
              color: config.configured ? 'var(--wf-success)' : 'var(--wf-muted)',
            }}
          >
            {config.configured ? 'Đã cấu hình (Máy chủ)' : 'Chế độ Offline'}
          </span>
        </div>

        {!config.configured && (
          <div
            className="p-3 rounded-lg border text-xs flex items-start gap-2"
            style={{
              backgroundColor: 'var(--wf-surface-muted)',
              borderColor: 'var(--wf-border)',
            }}
          >
            <WifiOff
              className="w-4 h-4 shrink-0 mt-0.5"
              strokeWidth={1.5}
              style={{ color: 'var(--wf-muted)' }}
            />
            <span>
              AI chưa được kích hoạt. Smart Input vẫn hoạt động bình thường với Offline Parser mà
              không cần khóa API. Xem hướng dẫn cấu hình trong <code>README.md</code>.
            </span>
          </div>
        )}

        <div className="space-y-2.5 text-sm">
          <div className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'var(--wf-border)' }}>
            <span style={{ color: 'var(--wf-muted)' }}>Nhà cung cấp AI</span>
            <span className="font-semibold">{config.provider} (Free Plan)</span>
          </div>
          <div className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'var(--wf-border)' }}>
            <span style={{ color: 'var(--wf-muted)' }}>Model đang cấu hình</span>
            <code className="text-xs px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--wf-surface-muted)' }}>
              {config.model}
            </code>
          </div>
          <div className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'var(--wf-border)' }}>
            <span style={{ color: 'var(--wf-muted)' }}>Offline Parser</span>
            <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--wf-success)' }}>
              <Cpu size={14} />
              Luôn sẵn sàng
            </span>
          </div>
          <div className="flex items-center justify-between py-1.5">
            <span style={{ color: 'var(--wf-muted)' }}>Bảo mật API Key</span>
            <span className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--wf-muted)' }}>
              <ShieldCheck size={14} style={{ color: 'var(--wf-primary)' }} />
              Proxy máy chủ (/api/groq) · Không gửi key xuống trình duyệt
            </span>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="wf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2"
          >
            {testing ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Đang kiểm tra kết nối...
              </>
            ) : (
              <>
                <RefreshCw size={15} />
                Kiểm tra kết nối Groq
              </>
            )}
          </button>
        </div>

        {lastResult && (
          <div
            className="p-3.5 rounded-xl border text-xs space-y-1"
            style={{
              backgroundColor: lastResult.ok
                ? 'color-mix(in srgb, var(--wf-success) 10%, transparent)'
                : 'color-mix(in srgb, var(--wf-danger) 10%, transparent)',
              borderColor: lastResult.ok ? 'var(--wf-success)' : 'var(--wf-danger)',
            }}
            role="status"
          >
            <div className="font-semibold flex items-center gap-1.5">
              {lastResult.ok ? (
                <CheckCircle2 size={15} style={{ color: 'var(--wf-success)' }} />
              ) : (
                <XCircle size={15} style={{ color: 'var(--wf-danger)' }} />
              )}
              <span>{lastResult.message}</span>
            </div>
            <div style={{ color: 'var(--wf-muted)' }}>
              Kiểm tra lúc {parseIsoToVnLocal(lastResult.checkedAt).timeStr} · Model: {lastResult.model}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
