import type { AppSettings, PersistedAppData } from '@/domain/types';
import { validateBackupJson, type BackupSummary } from '@/store/persistence';
import { API_TIMEOUTS_MS, readSupabaseEnv } from '@/api/config';
import { createTimeoutSignal } from '@/api/httpClient';

export const SUPABASE_SESSION_KEY = 'weekflow:supabase_session:v1';
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const SESSION_EXPIRY_SKEW_MS = 60 * 1000; // Refresh/reject 60s before actual expiry

export function isSupabaseSessionExpired(
  session: Pick<SupabaseSession, 'expiresAtMs'>,
  nowMs: number = Date.now(),
): boolean {
  if (!Number.isFinite(session.expiresAtMs) || session.expiresAtMs <= 0) return true;
  return session.expiresAtMs - SESSION_EXPIRY_SKEW_MS <= nowMs;
}

export interface SupabaseConfigStatus {
  configured: boolean;
  url: string;
}

export interface SupabaseSession {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
  userId: string;
  email: string;
}

export interface CloudSyncPullResult {
  ok: true;
  exists: boolean;
  updatedAt?: string;
  data?: PersistedAppData;
  counts?: BackupSummary;
}

export type CloudSyncError = {
  ok: false;
  error: string;
};

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const { url, anonKey } = readSupabaseEnv();
  return {
    configured: Boolean(url && anonKey),
    url,
  };
}

export function isBackupReminderDue(
  settings: Pick<
    AppSettings,
    | 'backupReminderEnabled'
    | 'backupReminderIntervalDays'
    | 'lastBackupAt'
    | 'backupReminderSnoozedUntil'
  >,
  nowMs: number = Date.now(),
): { due: boolean; daysSinceLastBackup: number | null } {
  if (settings.backupReminderEnabled === false) {
    return { due: false, daysSinceLastBackup: null };
  }
  if (settings.backupReminderSnoozedUntil) {
    const snoozeMs = Date.parse(settings.backupReminderSnoozedUntil);
    if (!Number.isNaN(snoozeMs) && snoozeMs > nowMs) {
      return { due: false, daysSinceLastBackup: null };
    }
  }
  if (!settings.lastBackupAt) {
    return { due: true, daysSinceLastBackup: null };
  }
  const lastMs = Date.parse(settings.lastBackupAt);
  if (Number.isNaN(lastMs)) {
    return { due: true, daysSinceLastBackup: null };
  }
  const intervalDays = Math.max(1, settings.backupReminderIntervalDays ?? 7);
  const diffDays = Math.floor((nowMs - lastMs) / MS_PER_DAY);
  return {
    due: nowMs - lastMs >= intervalDays * MS_PER_DAY,
    daysSinceLastBackup: Math.max(0, diffDays),
  };
}

export function loadSupabaseSession(nowMs: number = Date.now()): SupabaseSession | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SUPABASE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupabaseSession>;
    if (
      !parsed ||
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.email !== 'string'
    ) {
      return null;
    }
    const session: SupabaseSession = {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? '',
      expiresAtMs: Number(parsed.expiresAtMs) || 0,
      userId: parsed.userId,
      email: parsed.email,
    };
    // If expired and there is no refreshToken to renew it, clear stale session
    if (isSupabaseSessionExpired(session, nowMs) && !session.refreshToken) {
      clearSupabaseSession();
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export async function refreshSupabaseSession(
  session: SupabaseSession,
  fetchFn: typeof fetch = fetch,
  overrideCreds?: { url: string; anonKey: string },
): Promise<{ ok: true; session: SupabaseSession } | CloudSyncError> {
  const { url, anonKey } = readSupabaseEnv(overrideCreds);
  if (!url || !anonKey) {
    return { ok: false, error: 'Chưa cấu hình Supabase.' };
  }
  if (!session.refreshToken) {
    clearSupabaseSession();
    return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
  }
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.supabase);
  try {
    const res = await fetchFn(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: session.refreshToken }),
      signal,
    });
    if (!res.ok) {
      clearSupabaseSession();
      return { ok: false, error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
    }
    const body = (await res.json()) as Record<string, unknown>;
    const renewed = parseAuthSession(body, session.email);
    if (!renewed) {
      clearSupabaseSession();
      return { ok: false, error: 'Không thể làm mới phiên đăng nhập.' };
    }
    saveSupabaseSession(renewed);
    return { ok: true, session: renewed };
  } catch {
    return { ok: false, error: 'Không thể kết nối tới Supabase để làm mới phiên.' };
  } finally {
    cleanup();
  }
}

async function ensureFreshSession(
  session: SupabaseSession,
  fetchFn: typeof fetch,
  overrideCreds?: { url: string; anonKey: string },
): Promise<{ ok: true; session: SupabaseSession } | CloudSyncError> {
  if (!isSupabaseSessionExpired(session)) {
    return { ok: true, session };
  }
  return refreshSupabaseSession(session, fetchFn, overrideCreds);
}

export function saveSupabaseSession(session: SupabaseSession): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SUPABASE_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage error
  }
}

export function clearSupabaseSession(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(SUPABASE_SESSION_KEY);
  } catch {
    // Ignore storage error
  }
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as {
      error_description?: string;
      msg?: string;
      message?: string;
      error?: string;
    };
    return (
      body.error_description ||
      body.msg ||
      body.message ||
      body.error ||
      `Lỗi máy chủ (${res.status})`
    );
  } catch {
    return `Lỗi máy chủ (${res.status})`;
  }
}

function parseAuthSession(
  body: Record<string, unknown>,
  fallbackEmail: string,
): SupabaseSession | null {
  const accessToken = typeof body.access_token === 'string' ? body.access_token : '';
  const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token : '';
  const expiresIn = typeof body.expires_in === 'number' ? body.expires_in : 3600;
  const user = (body.user ?? {}) as { id?: string; email?: string };
  if (!accessToken || !user.id) return null;
  return {
    accessToken,
    refreshToken,
    expiresAtMs: Date.now() + expiresIn * 1000,
    userId: user.id,
    email: user.email || fallbackEmail,
  };
}

export async function signInWithEmail(
  email: string,
  password: string,
  fetchFn: typeof fetch = fetch,
  overrideCreds?: { url: string; anonKey: string },
): Promise<{ ok: true; session: SupabaseSession } | CloudSyncError> {
  const { url, anonKey } = readSupabaseEnv(overrideCreds);
  if (!url || !anonKey) {
    return { ok: false, error: 'Chưa cấu hình VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY.' };
  }
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.supabase);
  try {
    const res = await fetchFn(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: email.trim(), password }),
      signal,
    });
    if (!res.ok) {
      return { ok: false, error: await parseErrorMessage(res) };
    }
    const body = (await res.json()) as Record<string, unknown>;
    const session = parseAuthSession(body, email.trim());
    if (!session) {
      return { ok: false, error: 'Phản hồi đăng nhập không hợp lệ.' };
    }
    saveSupabaseSession(session);
    return { ok: true, session };
  } catch {
    return { ok: false, error: 'Không thể kết nối tới Supabase. Kiểm tra mạng hoặc URL.' };
  } finally {
    cleanup();
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  fetchFn: typeof fetch = fetch,
  overrideCreds?: { url: string; anonKey: string },
): Promise<
  { ok: true; session: SupabaseSession | null; needsEmailConfirmation: boolean } | CloudSyncError
> {
  const { url, anonKey } = readSupabaseEnv(overrideCreds);
  if (!url || !anonKey) {
    return { ok: false, error: 'Chưa cấu hình VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY.' };
  }
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.supabase);
  try {
    const res = await fetchFn(`${url}/auth/v1/signup`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: email.trim(), password }),
      signal,
    });
    if (!res.ok) {
      return { ok: false, error: await parseErrorMessage(res) };
    }
    const body = (await res.json()) as Record<string, unknown>;
    const session = parseAuthSession(body, email.trim());
    if (session) {
      saveSupabaseSession(session);
      return { ok: true, session, needsEmailConfirmation: false };
    }
    return { ok: true, session: null, needsEmailConfirmation: true };
  } catch {
    return { ok: false, error: 'Không thể kết nối tới Supabase để đăng ký.' };
  } finally {
    cleanup();
  }
}

export async function signOutSupabase(
  session: SupabaseSession,
  fetchFn: typeof fetch = fetch,
  overrideCreds?: { url: string; anonKey: string },
): Promise<void> {
  const { url, anonKey } = readSupabaseEnv(overrideCreds);
  clearSupabaseSession();
  if (!url || !anonKey) return;
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.supabase);
  try {
    await fetchFn(`${url}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${session.accessToken}`,
      },
      signal,
    });
  } catch {
    // Local session is already cleared
  } finally {
    cleanup();
  }
}

export async function pushBackupToCloud(
  session: SupabaseSession,
  data: PersistedAppData,
  fetchFn: typeof fetch = fetch,
  overrideCreds?: { url: string; anonKey: string },
): Promise<{ ok: true; updatedAt: string } | CloudSyncError> {
  const { url, anonKey } = readSupabaseEnv(overrideCreds);
  if (!url || !anonKey) {
    return { ok: false, error: 'Chưa cấu hình Supabase.' };
  }
  const fresh = await ensureFreshSession(session, fetchFn, overrideCreds);
  if (!fresh.ok) return fresh;
  const activeSession = fresh.session;

  const updatedAt = new Date().toISOString();
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.supabase);
  try {
    const res = await fetchFn(`${url}/rest/v1/weekflow_backups?on_conflict=user_id`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${activeSession.accessToken}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        user_id: activeSession.userId,
        schema_version: 1,
        payload: data,
        updated_at: updatedAt,
      }),
      signal,
    });
    if (!res.ok) {
      return { ok: false, error: await parseErrorMessage(res) };
    }
    return { ok: true, updatedAt };
  } catch {
    return { ok: false, error: 'Lỗi mạng khi đẩy dữ liệu lên đám mây.' };
  } finally {
    cleanup();
  }
}

export async function pullBackupFromCloud(
  session: SupabaseSession,
  fetchFn: typeof fetch = fetch,
  overrideCreds?: { url: string; anonKey: string },
): Promise<CloudSyncPullResult | CloudSyncError> {
  const { url, anonKey } = readSupabaseEnv(overrideCreds);
  if (!url || !anonKey) {
    return { ok: false, error: 'Chưa cấu hình Supabase.' };
  }
  const fresh = await ensureFreshSession(session, fetchFn, overrideCreds);
  if (!fresh.ok) return fresh;
  const activeSession = fresh.session;

  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.supabase);
  try {
    const res = await fetchFn(
      `${url}/rest/v1/weekflow_backups?user_id=eq.${encodeURIComponent(activeSession.userId)}&select=payload,updated_at&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${activeSession.accessToken}`,
        },
        signal,
      },
    );
    if (!res.ok) {
      return { ok: false, error: await parseErrorMessage(res) };
    }
    const rows = (await res.json()) as Array<{ payload?: unknown; updated_at?: string }>;
    if (!Array.isArray(rows) || rows.length === 0 || !rows[0]?.payload) {
      return { ok: true, exists: false };
    }
    const validated = validateBackupJson(JSON.stringify(rows[0].payload));
    if (!validated.ok) {
      return { ok: false, error: `Dữ liệu trên đám mây không hợp lệ: ${validated.error}` };
    }
    return {
      ok: true,
      exists: true,
      updatedAt: rows[0].updated_at,
      data: validated.data,
      counts: validated.counts,
    };
  } catch {
    return { ok: false, error: 'Lỗi mạng khi tải dữ liệu từ đám mây.' };
  } finally {
    cleanup();
  }
}
