import { beforeEach, describe, expect, it } from 'vitest';
import {
  GET as groqProxyGet,
  POST as groqProxyPost,
  _resetRateLimiterForTests,
  checkRateLimit,
} from '../../api/groq';
import {
  isSafeThemeBackgroundSource,
  isSafeThemePosterUrl,
  validateBackupJson,
  exportAppDataJson,
} from '@/store/persistence';
import { createEmptyAppData } from '@/store/seed';
import { PRESET_THEMES } from '@/styles/tokens';
import {
  isSupabaseSessionExpired,
  loadSupabaseSession,
  saveSupabaseSession,
  refreshSupabaseSession,
  type SupabaseSession,
} from '@/api/supabaseApi';

function getServerEnv(): Record<string, string | undefined> {
  const g = globalThis as { process?: { env: Record<string, string | undefined> } };
  if (!g.process) g.process = { env: {} };
  return g.process.env;
}

describe('Security Hardening', () => {
  beforeEach(() => {
    _resetRateLimiterForTests();
    window.localStorage.clear();
  });

  describe('1. Server-side /api/groq Proxy', () => {
    it('returns configured=false on GET without leaking any API key', async () => {
      const env = getServerEnv();
      const prev = env.GROQ_API_KEY;
      delete env.GROQ_API_KEY;
      try {
        const res = await groqProxyGet(new Request('https://weekflow.app/api/groq'));
        expect(res.status).toBe(200);
        const json = (await res.json()) as Record<string, unknown>;
        expect(json.configured).toBe(false);
        expect(json.apiKey).toBeUndefined();
      } finally {
        if (prev !== undefined) env.GROQ_API_KEY = prev;
      }
    });

    it('returns 503 on POST when GROQ_API_KEY is missing on the server', async () => {
      const env = getServerEnv();
      const prev = env.GROQ_API_KEY;
      delete env.GROQ_API_KEY;
      try {
        const res = await groqProxyPost(
          new Request('https://weekflow.app/api/groq', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] }),
          }),
        );
        expect(res.status).toBe(503);
      } finally {
        if (prev !== undefined) env.GROQ_API_KEY = prev;
      }
    });

    it('rejects malformed payloads and enforces per-IP rate limiting', async () => {
      const env = getServerEnv();
      const prev = env.GROQ_API_KEY;
      env.GROQ_API_KEY = 'mock_server_only_key';
      try {
        const badRes = await groqProxyPost(
          new Request('https://weekflow.app/api/groq', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
            body: JSON.stringify({ messages: [{ role: 'tool', content: 'bad role' }] }),
          }),
        );
        expect(badRes.status).toBe(400);

        // Exhaust sliding window for a test IP
        const now = Date.now();
        for (let i = 0; i < 20; i++) {
          expect(checkRateLimit('198.51.100.7', now + i).allowed).toBe(true);
        }
        const blocked = checkRateLimit('198.51.100.7', now + 21);
        expect(blocked.allowed).toBe(false);
        expect(blocked.retryAfterSec).toBeGreaterThan(0);
      } finally {
        if (prev !== undefined) env.GROQ_API_KEY = prev;
        else delete env.GROQ_API_KEY;
      }
    });
  });

  describe('2. Backup & Theme Background URL Validation', () => {
    it('allows only local idb:, /themes/, presets, or raster data:image/ sources', () => {
      expect(isSafeThemeBackgroundSource('image', 'idb:bg_12345')).toBe(true);
      expect(isSafeThemeBackgroundSource('video', 'idb:bg_video_9')).toBe(true);
      expect(isSafeThemeBackgroundSource('image', '/themes/mist-hills.svg')).toBe(true);
      expect(isSafeThemeBackgroundSource('preset', 'aurora-night')).toBe(true);
      expect(isSafeThemeBackgroundSource('image', 'data:image/webp;base64,AAAA')).toBe(true);

      // Blocked vectors
      expect(isSafeThemeBackgroundSource('image', 'https://evil.example/track.png')).toBe(false);
      expect(isSafeThemeBackgroundSource('image', 'http://127.0.0.1/secret.png')).toBe(false);
      expect(isSafeThemeBackgroundSource('image', 'javascript:alert(1)')).toBe(false);
      expect(isSafeThemeBackgroundSource('image', 'data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
      expect(isSafeThemeBackgroundSource('image', '/themes/../index.html')).toBe(false);
      expect(isSafeThemeBackgroundSource('preset', 'unknown-preset')).toBe(false);

      expect(isSafeThemePosterUrl('data:image/jpeg;base64,AAAA')).toBe(true);
      expect(isSafeThemePosterUrl('https://evil.example/poster.jpg')).toBe(false);
    });

    it('rejects backup JSON containing external tracking URLs or invalid settings types', () => {
      const data = createEmptyAppData(true);
      data.themes.push({
        ...PRESET_THEMES[0],
        id: 'evil-theme',
        name: 'Evil',
        builtin: false,
        background: {
          kind: 'image',
          source: 'https://tracker.evil.example/pixel.png',
          overlayOpacity: 0.5,
          blurPx: 0,
          surfaceOpacity: 0.9,
        },
      });
      const res = validateBackupJson(exportAppDataJson(data));
      expect(res.ok).toBe(false);

      const badSettings = createEmptyAppData(true);
      const raw = JSON.parse(exportAppDataJson(badSettings)) as Record<string, unknown>;
      (raw.settings as Record<string, unknown>).displayStartHour = 'not-a-number';
      const settingsRes = validateBackupJson(JSON.stringify(raw));
      expect(settingsRes.ok).toBe(false);
    });
  });

  describe('3. Supabase Session Expiry & Refresh', () => {
    it('detects expired sessions and clears stale sessions lacking a refresh token', () => {
      const expired: SupabaseSession = {
        accessToken: 'tok_old',
        refreshToken: '',
        expiresAtMs: Date.now() - 10_000,
        userId: 'u1',
        email: 'user@example.com',
      };
      expect(isSupabaseSessionExpired(expired)).toBe(true);
      saveSupabaseSession(expired);
      expect(loadSupabaseSession()).toBeNull();
    });

    it('refreshes an expired session using refreshToken', async () => {
      const expiredWithRefresh: SupabaseSession = {
        accessToken: 'tok_old',
        refreshToken: 'ref_valid',
        expiresAtMs: Date.now() - 10_000,
        userId: 'u1',
        email: 'user@example.com',
      };

      const fakeFetch: typeof fetch = async () =>
        new Response(
          JSON.stringify({
            access_token: 'tok_new',
            refresh_token: 'ref_new',
            expires_in: 3600,
            user: { id: 'u1', email: 'user@example.com' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );

      const res = await refreshSupabaseSession(expiredWithRefresh, fakeFetch, {
        url: 'https://demo.supabase.co',
        anonKey: 'anon_key',
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.session.accessToken).toBe('tok_new');
        expect(isSupabaseSessionExpired(res.session)).toBe(false);
      }
    });
  });
});
