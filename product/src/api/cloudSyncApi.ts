import { API_ENDPOINTS, API_TIMEOUTS_MS } from '@/api/config';
import { createTimeoutSignal, type FetchLike } from '@/api/httpClient';
import type { PersistedAppData } from '@/domain/types';
import { validateBackupJson, type BackupSummary } from '@/store/persistence';

export const CLOUD_SYNC_TOKEN_KEY = 'weekflow:cloud_sync_token:v1';
export const CLOUD_SYNC_BASE_UPDATED_AT_KEY = 'weekflow:cloud_sync_base_updated_at:v1';
export const CLOUD_SYNC_EVENT_NAME = 'weekflow:cloud-sync-changed';

export type CloudPullResult =
  | {
      ok: true;
      exists: boolean;
      updatedAt: string | null;
      data?: PersistedAppData;
      counts?: BackupSummary;
    }
  | {
      ok: false;
      status?: number;
      error: string;
    };

export type CloudPushResult =
  | {
      ok: true;
      updatedAt: string;
    }
  | {
      ok: false;
      conflict: true;
      serverUpdatedAt: string;
      serverData?: PersistedAppData;
      error: string;
    }
  | {
      ok: false;
      conflict?: false;
      status?: number;
      error: string;
    };

function notifySyncStateChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CLOUD_SYNC_EVENT_NAME));
  }
}

export function loadSyncToken(): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const val = window.localStorage.getItem(CLOUD_SYNC_TOKEN_KEY)?.trim();
    return val ? val : null;
  } catch {
    return null;
  }
}

export function saveSyncToken(token: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CLOUD_SYNC_TOKEN_KEY, token.trim());
    notifySyncStateChange();
  } catch {
  }
}

export function clearSyncToken(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(CLOUD_SYNC_TOKEN_KEY);
    window.localStorage.removeItem(CLOUD_SYNC_BASE_UPDATED_AT_KEY);
    notifySyncStateChange();
  } catch {
  }
}

export function loadSyncBaseUpdatedAt(): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const val = window.localStorage.getItem(CLOUD_SYNC_BASE_UPDATED_AT_KEY)?.trim();
    return val ? val : null;
  } catch {
    return null;
  }
}

export function saveSyncBaseUpdatedAt(updatedAt: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (updatedAt) {
      window.localStorage.setItem(CLOUD_SYNC_BASE_UPDATED_AT_KEY, updatedAt);
    } else {
      window.localStorage.removeItem(CLOUD_SYNC_BASE_UPDATED_AT_KEY);
    }
  } catch {
  }
}

export async function createCloudAccount(
  fetchImpl: FetchLike = fetch,
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.cloudSync);
  try {
    const res = await fetchImpl(API_ENDPOINTS.sync.account, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      signal,
    });
    const json = (await res.json().catch(() => null)) as { token?: string; error?: string } | null;
    if (!res.ok || !json?.token) {
      return {
        ok: false,
        error: json?.error || `Không thể tạo tài khoản đồng bộ (HTTP ${res.status}).`,
      };
    }
    return { ok: true, token: json.token };
  } catch {
    return { ok: false, error: 'Không thể kết nối máy chủ để bật đồng bộ đám mây.' };
  } finally {
    cleanup();
  }
}

export async function deleteCloudAccount(
  token: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.cloudSync);
  try {
    const res = await fetchImpl(API_ENDPOINTS.sync.account, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal,
    });
    if (!res.ok && res.status !== 401) {
      return { ok: false, error: `Không thể xóa dữ liệu đám mây (HTTP ${res.status}).` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Không thể kết nối máy chủ để xóa dữ liệu đám mây.' };
  } finally {
    cleanup();
  }
}

export async function pullCloudSnapshot(
  token: string,
  fetchImpl: FetchLike = fetch,
): Promise<CloudPullResult> {
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.cloudSync);
  try {
    const res = await fetchImpl(API_ENDPOINTS.sync.sync, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal,
    });
    if (res.status === 401) {
      return { ok: false, status: 401, error: 'Mã khôi phục không hợp lệ hoặc đã bị xóa.' };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: `Không thể tải dữ liệu từ đám mây (HTTP ${res.status}).`,
      };
    }
    const json = (await res.json()) as {
      exists?: boolean;
      updatedAt?: string | null;
      payload?: unknown;
    };
    if (!json.exists || !json.payload) {
      return { ok: true, exists: false, updatedAt: null };
    }
    const validated = validateBackupJson(JSON.stringify(json.payload));
    if (!validated.ok) {
      return { ok: false, error: `Dữ liệu trên đám mây không hợp lệ: ${validated.error}` };
    }
    return {
      ok: true,
      exists: true,
      updatedAt: typeof json.updatedAt === 'string' ? json.updatedAt : null,
      data: validated.data,
      counts: validated.counts,
    };
  } catch {
    return { ok: false, error: 'Lỗi mạng khi tải dữ liệu từ đám mây.' };
  } finally {
    cleanup();
  }
}

export async function pushCloudSnapshot(
  token: string,
  payload: PersistedAppData,
  baseUpdatedAt: string | null,
  fetchImpl: FetchLike = fetch,
): Promise<CloudPushResult> {
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.cloudSync);
  try {
    const res = await fetchImpl(API_ENDPOINTS.sync.sync, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ payload, baseUpdatedAt }),
      signal,
    });
    const json = (await res.json().catch(() => null)) as {
      updatedAt?: string;
      payload?: unknown;
      error?: string;
    } | null;

    if (res.status === 409) {
      let serverData: PersistedAppData | undefined;
      if (json?.payload) {
        const validated = validateBackupJson(JSON.stringify(json.payload));
        if (validated.ok) serverData = validated.data;
      }
      return {
        ok: false,
        conflict: true,
        serverUpdatedAt: typeof json?.updatedAt === 'string' ? json.updatedAt : '',
        serverData,
        error: 'Phát hiện xung đột: dữ liệu trên đám mây đã được cập nhật từ thiết bị khác.',
      };
    }
    if (res.status === 401) {
      return { ok: false, status: 401, error: 'Mã khôi phục không hợp lệ hoặc đã bị xóa.' };
    }
    if (res.status === 413) {
      return { ok: false, status: 413, error: 'Dữ liệu vượt quá giới hạn đồng bộ 4 MB.' };
    }
    if (!res.ok || !json?.updatedAt) {
      return {
        ok: false,
        status: res.status,
        error: json?.error || `Không thể đẩy dữ liệu lên đám mây (HTTP ${res.status}).`,
      };
    }
    return { ok: true, updatedAt: json.updatedAt };
  } catch {
    return { ok: false, error: 'Lỗi mạng khi đẩy dữ liệu lên đám mây.' };
  } finally {
    cleanup();
  }
}

export async function createTelegramLink(
  token: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.cloudSync);
  try {
    const res = await fetchImpl(API_ENDPOINTS.sync.telegramLink, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal,
    });
    const json = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
    if (!res.ok || !json?.url) {
      return {
        ok: false,
        error: json?.error || `Không thể tạo liên kết Telegram (HTTP ${res.status}).`,
      };
    }
    return { ok: true, url: json.url };
  } catch {
    return { ok: false, error: 'Không thể kết nối máy chủ để tạo liên kết Telegram.' };
  } finally {
    cleanup();
  }
}
