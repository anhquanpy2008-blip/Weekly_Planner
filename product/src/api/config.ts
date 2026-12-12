
export const API_ENDPOINTS = {
  ai: {
    status: '/api/ai/status',
    statusCheck: '/api/ai/status?check=1',
    smartParse: '/api/ai/smart-parse',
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

export function readSupabaseEnv(override?: { url?: string; anonKey?: string }): {
  url: string;
  anonKey: string;
} {
  const rawUrl = (override?.url ?? import.meta.env.VITE_SUPABASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = (override?.anonKey ?? import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

  const isSafeUrl =
    rawUrl.startsWith('https://') ||
    rawUrl.startsWith('http://localhost') ||
    rawUrl.startsWith('http://127.0.0.1');

  return {
    url: isSafeUrl ? rawUrl : '',
    anonKey,
  };
}
