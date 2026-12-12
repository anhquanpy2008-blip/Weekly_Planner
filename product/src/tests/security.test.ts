import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as smartParsePost } from '../../api/ai/smart-parse';
import { GET as statusGet } from '../../api/ai/status';
import {
  _resetAiRateLimiterForTests,
  AI_MAX_INPUT_CHARS,
  AI_RATE_LIMIT_MAX_REQUESTS,
  checkAiRateLimit,
} from '../../api/_lib/groqServer';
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

const VALID_CTX = {
  todayDate: '2026-12-08',
  selectedWeekStart: '2026-12-07',
};

describe('Security Hardening', () => {
  beforeEach(() => {
    _resetAiRateLimiterForTests();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Server-side /api/ai/* Restricted Proxy', () => {
    it('GET /api/ai/status returns configured=false without leaking any key', async () => {
      const env = getServerEnv();
      const prev = env.GROQ_API_KEY;
      delete env.GROQ_API_KEY;
      try {
        const res = await statusGet(new Request('https://weekflow.app/api/ai/status'));
        expect(res.status).toBe(200);
        const json = (await res.json()) as Record<string, unknown>;
        expect(json.configured).toBe(false);
        expect(typeof json.model).toBe('string');
        expect(json.apiKey).toBeUndefined();
      } finally {
        if (prev !== undefined) env.GROQ_API_KEY = prev;
      }
    });

    it('POST /api/ai/smart-parse enforces Content-Type, 16KB body cap, 4000-char input cap, and YYYY-MM-DD ctx', async () => {
      const env = getServerEnv();
      const prev = env.GROQ_API_KEY;
      env.GROQ_API_KEY = 'mock_server_only_key';
      try {
        // Non-JSON content-type -> 415
        const badCt = await smartParsePost(
          new Request('https://weekflow.app/api/ai/smart-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain', 'x-forwarded-for': '203.0.113.1' },
            body: 'hello',
          }),
        );
        expect(badCt.status).toBe(415);

        // Input > 4000 chars -> 400
        const tooLongInput = await smartParsePost(
          new Request('https://weekflow.app/api/ai/smart-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.2' },
            body: JSON.stringify({ input: 'a'.repeat(AI_MAX_INPUT_CHARS + 1), ctx: VALID_CTX }),
          }),
        );
        expect(tooLongInput.status).toBe(400);

        // Body > 16 KB -> 413
        const tooBigBody = await smartParsePost(
          new Request('https://weekflow.app/api/ai/smart-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.3' },
            body: JSON.stringify({
              input: 'ok',
              ctx: VALID_CTX,
              pad: 'x'.repeat(17 * 1024),
            }),
          }),
        );
        expect(tooBigBody.status).toBe(413);

        // Invalid date format -> 400
        const badCtx = await smartParsePost(
          new Request('https://weekflow.app/api/ai/smart-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.4' },
            body: JSON.stringify({
              input: 'Thứ 2 học 8h',
              ctx: { todayDate: '2026-02-31', selectedWeekStart: 'not-a-date' },
            }),
          }),
        );
        expect(badCtx.status).toBe(400);
      } finally {
        if (prev !== undefined) env.GROQ_API_KEY = prev;
        else delete env.GROQ_API_KEY;
      }
    });

    it('POST /api/ai/smart-parse returns 503 MISSING_KEY when server key is absent', async () => {
      const env = getServerEnv();
      const prev = env.GROQ_API_KEY;
      delete env.GROQ_API_KEY;
      try {
        const res = await smartParsePost(
          new Request('https://weekflow.app/api/ai/smart-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.5' },
            body: JSON.stringify({ input: 'Thứ 2 8h-10h học bài', ctx: VALID_CTX }),
          }),
        );
        expect(res.status).toBe(503);
        const json = (await res.json()) as { errorCode?: string };
        expect(json.errorCode).toBe('MISSING_KEY');
      } finally {
        if (prev !== undefined) env.GROQ_API_KEY = prev;
      }
    });

    it('enforces 10 req/min/IP rate limit (429) and never leaks upstream Groq errors or keys', async () => {
      const now = Date.now();
      for (let i = 0; i < AI_RATE_LIMIT_MAX_REQUESTS; i++) {
        expect(checkAiRateLimit('198.51.100.7', now + i).allowed).toBe(true);
      }
      const blocked = checkAiRateLimit('198.51.100.7', now + 11);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSec).toBeGreaterThan(0);

      // Verify upstream raw Groq error body & key are NEVER leaked to caller
      const env = getServerEnv();
      const prevKey = env.GROQ_API_KEY;
      const prevModel = env.GROQ_MODEL;
      env.GROQ_API_KEY = 'secret_server_token_12345';
      env.GROQ_MODEL = 'llama-3.3-70b-versatile';

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(
          new Response('Invalid API key: secret_server_token_12345 raw upstream detail', {
            status: 401,
          }),
        );

      try {
        const res = await smartParsePost(
          new Request('https://weekflow.app/api/ai/smart-parse', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.99' },
            body: JSON.stringify({
              input: 'Thứ 2 8h học bài',
              ctx: VALID_CTX,
              model: 'client-injected-model', // Must be ignored
            }),
          }),
        );
        expect(res.status).toBe(502);
        const text = await res.text();
        expect(text).not.toContain('secret_server_token_12345');
        expect(text).not.toContain('raw upstream detail');
        const json = JSON.parse(text) as { errorCode?: string };
        expect(json.errorCode).toBe('INVALID_KEY');

        // Confirm upstream payload used server model & server-built system prompt & max_tokens <= 2048
        const [, init] = fetchSpy.mock.calls[0];
        const sent = JSON.parse(String(init?.body)) as {
          model: string;
          max_tokens: number;
          messages: Array<{ role: string; content: string }>;
        };
        expect(sent.model).toBe('llama-3.3-70b-versatile');
        expect(sent.max_tokens).toBeLessThanOrEqual(2048);
        expect(sent.messages[0].role).toBe('system');
        expect(sent.messages[0].content).toContain('WeekFlow');
        expect(sent.messages[1]).toEqual({ role: 'user', content: 'Thứ 2 8h học bài' });
      } finally {
        if (prevKey !== undefined) env.GROQ_API_KEY = prevKey;
        else delete env.GROQ_API_KEY;
        if (prevModel !== undefined) env.GROQ_MODEL = prevModel;
        else delete env.GROQ_MODEL;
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
