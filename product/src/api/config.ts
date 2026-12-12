/**
 * Centralized API endpoints, timeouts, and environment configuration.
 *
 * Security rule:
 * - This is the ONLY module in the application that reads API keys / external URLs
 *   from `import.meta.env`.
 * - Public status helpers NEVER return raw API keys or tokens.
 * - All external endpoints use HTTPS.
 */

export const API_ENDPOINTS = {
  groq: {
    proxy: '/api/groq',
    check: '/api/groq?check=1',
    defaultModel: 'qwen/qwen3.8-27b',
  },
  holidays: {
    dorabot: (year: number, schedule: string) =>
      `https://dorabot.io/lich-am/api/ngay-le.php?nam=${encodeURIComponent(String(year))}&doi_tuong=${encodeURIComponent(schedule)}`,
    openWorkdays: (year: number) =>
      `https://openworkdays.com/api/v1/vn/${encodeURIComponent(String(year))}.json`,
  },
} as const;

export const API_TIMEOUTS_MS = {
  groqChat: 25_000,
  groqModels: 12_000,
  holidays: 8_000,
  supabase: 15_000,
} as const;

/**
 * Reads public Groq display settings (model name only).
 * API keys are NEVER read in browser code — `GROQ_API_KEY` lives strictly on the server (`/api/groq`).
 */
export function readGroqEnv(override?: { model?: string }): {
  model: string;
} {
  const model =
    (override?.model ?? import.meta.env.VITE_GROQ_MODEL ?? '').trim() ||
    API_ENDPOINTS.groq.defaultModel;
  return { model };
}

export function readSupabaseEnv(override?: { url?: string; anonKey?: string }): {
  url: string;
  anonKey: string;
} {
  const rawUrl = (override?.url ?? import.meta.env.VITE_SUPABASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = (override?.anonKey ?? import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

  // Only accept HTTPS (or localhost for local Supabase CLI development)
  const isSafeUrl =
    rawUrl.startsWith('https://') ||
    rawUrl.startsWith('http://localhost') ||
    rawUrl.startsWith('http://127.0.0.1');

  return {
    url: isSafeUrl ? rawUrl : '',
    anonKey,
  };
}
