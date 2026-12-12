/**
 * Vercel Function: Server-side proxy for Groq Cloud API.
 *
 * Security:
 * - Reads `GROQ_API_KEY` and `GROQ_MODEL` strictly from server `process.env`
 *   (NEVER exposed to the browser bundle via `VITE_*`).
 * - Enforces a per-IP sliding-window rate limit to protect quota.
 * - Validates request payload size, message count, roles, and temperature.
 *
 * Routes:
 * - GET  /api/groq           -> safe public config status (never returns key)
 * - GET  /api/groq?check=1   -> server-side connection + model availability check
 * - POST /api/groq           -> forwards structured JSON chat completion to Groq
 */

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';
const DEFAULT_MODEL = 'qwen/qwen3.8-27b';

const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS = 20;
const MAX_BODY_CHARS = 32_000;
const MAX_MESSAGES = 8;
const ALLOWED_ROLES = new Set(['system', 'user', 'assistant']);

// Per-instance sliding-window store (reset on cold start; complements Vercel WAF)
const ipBuckets = new Map<string, number[]>();

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function checkRateLimit(ip: string, nowMs: number = Date.now()): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const cutoff = nowMs - RATE_LIMIT_WINDOW_MS;
  const timestamps = (ipBuckets.get(ip) ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - nowMs) / 1000));
    ipBuckets.set(ip, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(nowMs);
  ipBuckets.set(ip, timestamps);

  // Prevent unbounded map growth
  if (ipBuckets.size > 1000) {
    for (const [key, list] of ipBuckets.entries()) {
      if (list.every((t) => t <= cutoff)) {
        ipBuckets.delete(key);
      }
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function _resetRateLimiterForTests(): void {
  ipBuckets.clear();
}

function readServerGroqConfig(): { apiKey: string; model: string } {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const env = proc?.env ?? {};
  const apiKey = (env.GROQ_API_KEY ?? '').trim();
  const model = (env.GROQ_MODEL ?? '').trim() || DEFAULT_MODEL;
  return { apiKey, model };
}

export async function GET(request: Request): Promise<Response> {
  const { apiKey, model } = readServerGroqConfig();
  const configured = apiKey.length > 0 && apiKey !== 'YOUR_GROQ_API_KEY';

  const url = new URL(request.url);
  const shouldCheck = url.searchParams.get('check') === '1';

  if (!shouldCheck) {
    return jsonResponse({
      provider: 'Groq Cloud',
      model,
      configured,
    });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(ip);
  if (!rl.allowed) {
    return jsonResponse(
      {
        ok: false,
        errorCode: 'RATE_LIMIT',
        model,
        modelAvailable: false,
        message: 'Quá nhiều yêu cầu trong 1 phút. Vui lòng thử lại sau giây lát.',
      },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  if (!configured) {
    return jsonResponse(
      {
        ok: false,
        errorCode: 'MISSING_KEY',
        model,
        modelAvailable: false,
        message:
          'Chưa cấu hình GROQ_API_KEY trên máy chủ (Vercel Environment Variables). Smart Input vẫn hoạt động ở chế độ offline.',
      },
      503,
    );
  }

  try {
    const upstream = await fetch(GROQ_MODELS_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      return jsonResponse(
        {
          ok: false,
          model,
          modelAvailable: false,
          upstreamStatus: upstream.status,
          error: errText.slice(0, 300),
        },
        upstream.status,
      );
    }

    const data = (await upstream.json()) as { data?: Array<{ id?: string }> };
    const models = Array.isArray(data.data) ? data.data : [];
    const modelAvailable = models.some((m) => m.id === model);

    return jsonResponse({
      ok: modelAvailable,
      model,
      modelAvailable,
      availableModelsCount: models.length,
    });
  } catch {
    return jsonResponse(
      {
        ok: false,
        model,
        modelAvailable: false,
        errorCode: 'NETWORK_ERROR',
        message: 'Không thể kết nối từ máy chủ tới Groq Cloud.',
      },
      502,
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  const ip = getClientIp(request);
  const rl = checkRateLimit(ip);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Rate limit exceeded. Please retry later.' },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  const { apiKey, model: serverModel } = readServerGroqConfig();
  if (!apiKey || apiKey === 'YOUR_GROQ_API_KEY') {
    return jsonResponse(
      { error: 'GROQ_API_KEY is not configured on the server.' },
      503,
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ error: 'Unable to read request body.' }, 400);
  }

  if (rawText.length > MAX_BODY_CHARS) {
    return jsonResponse({ error: 'Payload too large.' }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return jsonResponse({ error: 'Invalid JSON body.' }, 400);
  }

  if (typeof body !== 'object' || body === null) {
    return jsonResponse({ error: 'Invalid request payload.' }, 400);
  }

  const record = body as Record<string, unknown>;
  const rawMessages = record.messages;
  if (!Array.isArray(rawMessages) || rawMessages.length === 0 || rawMessages.length > MAX_MESSAGES) {
    return jsonResponse({ error: 'Invalid messages array.' }, 400);
  }

  const sanitizedMessages: Array<{ role: string; content: string }> = [];
  for (const item of rawMessages) {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as Record<string, unknown>).role !== 'string' ||
      typeof (item as Record<string, unknown>).content !== 'string'
    ) {
      return jsonResponse({ error: 'Malformed message item.' }, 400);
    }
    const role = (item as Record<string, unknown>).role as string;
    const content = (item as Record<string, unknown>).content as string;
    if (!ALLOWED_ROLES.has(role) || content.length === 0 || content.length > 16_000) {
      return jsonResponse({ error: 'Invalid message role or content length.' }, 400);
    }
    sanitizedMessages.push({ role, content });
  }

  const rawTemp = typeof record.temperature === 'number' ? record.temperature : 0.1;
  const temperature = Number.isFinite(rawTemp) ? Math.min(1, Math.max(0, rawTemp)) : 0.1;

  try {
    const upstream = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: serverModel,
        temperature,
        response_format: { type: 'json_object' },
        messages: sanitizedMessages,
      }),
    });

    const responseText = await upstream.text();
    if (!upstream.ok) {
      return jsonResponse(
        { error: responseText.slice(0, 500) },
        upstream.status,
      );
    }

    return new Response(responseText, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Groq-Model': serverModel,
      },
    });
  } catch {
    return jsonResponse({ error: 'Upstream Groq request failed.' }, 502);
  }
}
