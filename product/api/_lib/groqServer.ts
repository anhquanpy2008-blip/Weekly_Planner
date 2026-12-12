/**
 * Shared server-only utilities for `product/api/ai/*` Vercel Functions.
 * Uses relative imports only (no `@/` alias).
 */

export const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';
export const DEFAULT_SERVER_GROQ_MODEL = 'qwen/qwen3.8-27b';

export const AI_RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
export const AI_RATE_LIMIT_MAX_REQUESTS = 10; // 10 requests / minute / IP
export const AI_MAX_BODY_BYTES = 16 * 1024; // 16 KB
export const AI_MAX_INPUT_CHARS = 4000;
export const AI_MAX_TOKENS = 2048;
export const AI_CHAT_TIMEOUT_MS = 25_000;
export const AI_MODELS_TIMEOUT_MS = 12_000;

export type ServerGroqErrorCode =
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'RATE_LIMIT'
  | 'UNSUPPORTED_MODEL'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'EMPTY_RESPONSE'
  | 'HTTP_ERROR';

const ipBuckets = new Map<string, number[]>();

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function checkAiRateLimit(
  ip: string,
  nowMs: number = Date.now(),
): { allowed: boolean; retryAfterSec: number } {
  const cutoff = nowMs - AI_RATE_LIMIT_WINDOW_MS;
  const timestamps = (ipBuckets.get(ip) ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= AI_RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + AI_RATE_LIMIT_WINDOW_MS - nowMs) / 1000));
    ipBuckets.set(ip, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(nowMs);
  ipBuckets.set(ip, timestamps);

  if (ipBuckets.size > 1000) {
    for (const [key, list] of ipBuckets.entries()) {
      if (list.every((t) => t <= cutoff)) {
        ipBuckets.delete(key);
      }
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function _resetAiRateLimiterForTests(): void {
  ipBuckets.clear();
}

export function readServerGroqConfig(): {
  apiKey: string;
  model: string;
  configured: boolean;
} {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const env = proc?.env ?? {};
  const apiKey = (env.GROQ_API_KEY ?? '').trim();
  const model = (env.GROQ_MODEL ?? '').trim() || DEFAULT_SERVER_GROQ_MODEL;
  const configured = apiKey.length > 0 && apiKey !== 'YOUR_GROQ_API_KEY';
  return { apiKey, model, configured };
}

/**
 * Maps upstream Groq HTTP errors to sanitized Vietnamese messages and GroqErrorCode.
 * NEVER includes raw Groq response text or API keys.
 */
export function mapUpstreamGroqError(
  status: number,
  upstreamBodyLower: string,
  model: string,
): { httpStatus: number; errorCode: ServerGroqErrorCode; message: string } {
  if (status === 401 || status === 403) {
    return {
      httpStatus: 502,
      errorCode: 'INVALID_KEY',
      message:
        'Khóa API Groq trên máy chủ không hợp lệ hoặc không có quyền truy cập. Vui lòng kiểm tra cấu hình máy chủ.',
    };
  }
  if (status === 429) {
    return {
      httpStatus: 429,
      errorCode: 'RATE_LIMIT',
      message:
        'Đã đạt giới hạn tốc độ (HTTP 429) của Groq. Vui lòng đợi một lát hoặc dùng bộ phân tích offline.',
    };
  }
  if (
    status === 404 ||
    (status === 400 &&
      (upstreamBodyLower.includes('model') || upstreamBodyLower.includes('decommissioned')))
  ) {
    return {
      httpStatus: 400,
      errorCode: 'UNSUPPORTED_MODEL',
      message: `Model "${model}" hiện không khả dụng trên Groq. Vui lòng cập nhật GROQ_MODEL trên máy chủ.`,
    };
  }
  return {
    httpStatus: 502,
    errorCode: 'HTTP_ERROR',
    message:
      'Yêu cầu đến dịch vụ AI thất bại. Bạn có thể thử lại hoặc dùng bộ phân tích offline.',
  };
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
