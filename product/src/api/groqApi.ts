import { API_ENDPOINTS, API_TIMEOUTS_MS } from '@/api/config';
import { createTimeoutSignal, type FetchLike } from '@/api/httpClient';

export const AI_STATUS_ENDPOINT = API_ENDPOINTS.ai.status;
export const AI_STATUS_CHECK_ENDPOINT = API_ENDPOINTS.ai.statusCheck;
export const AI_SMART_PARSE_ENDPOINT = API_ENDPOINTS.ai.smartParse;
export const DEFAULT_GROQ_MODEL = API_ENDPOINTS.ai.defaultModel;

export type { FetchLike };

export type GroqErrorCode =
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'RATE_LIMIT'
  | 'UNSUPPORTED_MODEL'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'NETWORK_ERROR'
  | 'EMPTY_RESPONSE'
  | 'INVALID_JSON'
  | 'HTTP_ERROR';

const VALID_ERROR_CODES = new Set<GroqErrorCode>([
  'MISSING_KEY',
  'INVALID_KEY',
  'RATE_LIMIT',
  'UNSUPPORTED_MODEL',
  'TIMEOUT',
  'ABORTED',
  'NETWORK_ERROR',
  'EMPTY_RESPONSE',
  'INVALID_JSON',
  'HTTP_ERROR',
]);

export class GroqApiError extends Error {
  code: GroqErrorCode;
  status?: number;

  constructor(code: GroqErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'GroqApiError';
    this.code = code;
    this.status = status;
  }
}

export interface GroqConfigStatus {
  provider: 'Groq Cloud';
  model: string;
  configured: boolean;
}

export interface GroqConnectionTestResult {
  ok: boolean;
  checkedAt: string;
  model: string;
  modelAvailable: boolean;
  availableModelsCount?: number;
  message: string;
  errorCode?: GroqErrorCode;
}

export interface SmartParseRequestContext {
  todayDate: string;
  selectedWeekStart: string;
}

/**
 * Synchronous initial placeholder status before `/api/ai/status` resolves.
 */
export function getGroqConfigStatus(): GroqConfigStatus {
  return {
    provider: 'Groq Cloud',
    model: DEFAULT_GROQ_MODEL,
    configured: false,
  };
}

/**
 * Fetches live server AI status from `GET /api/ai/status`.
 */
export async function fetchGroqServerStatus(options?: {
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
}): Promise<GroqConfigStatus> {
  const fallback = getGroqConfigStatus();
  const fetchImpl = options?.fetchImpl ?? fetch;
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.groqModels, options?.signal);

  try {
    const res = await fetchImpl(AI_STATUS_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return fallback;
    const json = (await res.json()) as { configured?: boolean; model?: string };
    return {
      provider: 'Groq Cloud',
      model: typeof json.model === 'string' && json.model.trim() ? json.model.trim() : fallback.model,
      configured: Boolean(json.configured),
    };
  } catch {
    return fallback;
  } finally {
    cleanup();
  }
}

function parseServerErrorPayload(
  status: number,
  rawBody: unknown,
): { code: GroqErrorCode; message: string } {
  const body =
    rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : undefined;
  const rawCode = typeof body?.errorCode === 'string' ? (body.errorCode as GroqErrorCode) : undefined;
  const rawMsg = typeof body?.message === 'string' && body.message.trim() ? body.message.trim() : '';

  if (rawCode && VALID_ERROR_CODES.has(rawCode)) {
    return {
      code: rawCode,
      message: rawMsg || fallbackMessageForCode(rawCode, status),
    };
  }

  if (status === 503) {
    return { code: 'MISSING_KEY', message: rawMsg || fallbackMessageForCode('MISSING_KEY', status) };
  }
  if (status === 401 || status === 403) {
    return { code: 'INVALID_KEY', message: rawMsg || fallbackMessageForCode('INVALID_KEY', status) };
  }
  if (status === 429) {
    return { code: 'RATE_LIMIT', message: rawMsg || fallbackMessageForCode('RATE_LIMIT', status) };
  }
  if (status === 504) {
    return { code: 'TIMEOUT', message: rawMsg || fallbackMessageForCode('TIMEOUT', status) };
  }
  return { code: 'HTTP_ERROR', message: rawMsg || fallbackMessageForCode('HTTP_ERROR', status) };
}

function fallbackMessageForCode(code: GroqErrorCode, status?: number): string {
  switch (code) {
    case 'MISSING_KEY':
      return 'AI chưa được cấu hình trên máy chủ. Smart Input vẫn hoạt động bình thường với bộ phân tích offline.';
    case 'INVALID_KEY':
      return 'Khóa API AI trên máy chủ không hợp lệ. Vui lòng kiểm tra cấu hình máy chủ.';
    case 'RATE_LIMIT':
      return 'Đã đạt giới hạn tốc độ (HTTP 429). Vui lòng đợi một lát hoặc dùng bộ phân tích offline.';
    case 'UNSUPPORTED_MODEL':
      return 'Model AI cấu hình trên máy chủ hiện không khả dụng.';
    case 'TIMEOUT':
      return 'Yêu cầu tới dịch vụ AI quá thời gian chờ (25 giây).';
    case 'EMPTY_RESPONSE':
      return 'AI trả về phản hồi trống. Vui lòng thử lại hoặc dùng bộ phân tích offline.';
    default:
      return `Yêu cầu đến dịch vụ AI thất bại${status ? ` (HTTP ${status})` : ''}. Bạn có thể thử lại hoặc dùng bộ phân tích offline.`;
  }
}

/**
 * Tests server-side Groq connectivity via `GET /api/ai/status?check=1`.
 */
export async function testGroqConnection(options?: {
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
}): Promise<GroqConnectionTestResult> {
  const checkedAt = new Date().toISOString();
  const fetchImpl = options?.fetchImpl ?? fetch;
  const { signal, cleanup, wasTimedOut } = createTimeoutSignal(
    API_TIMEOUTS_MS.groqModels,
    options?.signal,
  );

  try {
    const res = await fetchImpl(AI_STATUS_CHECK_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      configured?: boolean;
      model?: string;
      modelAvailable?: boolean;
      availableModelsCount?: number;
      errorCode?: GroqErrorCode;
      message?: string;
    } | null;

    const model =
      typeof json?.model === 'string' && json.model.trim() ? json.model.trim() : DEFAULT_GROQ_MODEL;

    if (!res.ok) {
      const mapped = parseServerErrorPayload(res.status, json);
      return {
        ok: false,
        checkedAt,
        model,
        modelAvailable: false,
        errorCode: mapped.code,
        message: mapped.message,
      };
    }

    if (!json || !json.ok || !json.modelAvailable) {
      const code =
        json?.errorCode && VALID_ERROR_CODES.has(json.errorCode)
          ? json.errorCode
          : json?.configured === false
            ? 'MISSING_KEY'
            : 'UNSUPPORTED_MODEL';
      return {
        ok: false,
        checkedAt,
        model,
        modelAvailable: false,
        availableModelsCount: json?.availableModelsCount,
        errorCode: code,
        message: json?.message || fallbackMessageForCode(code),
      };
    }

    return {
      ok: true,
      checkedAt,
      model,
      modelAvailable: true,
      availableModelsCount: json.availableModelsCount,
      message:
        json.message || `Kết nối Groq Cloud thành công! Model "${model}" sẵn sàng sử dụng.`,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      const code: GroqErrorCode = wasTimedOut() ? 'TIMEOUT' : 'ABORTED';
      return {
        ok: false,
        checkedAt,
        model: DEFAULT_GROQ_MODEL,
        modelAvailable: false,
        errorCode: code,
        message:
          code === 'TIMEOUT'
            ? 'Hết thời gian kết nối đến dịch vụ AI (timeout).'
            : 'Đã hủy kiểm tra kết nối.',
      };
    }
    return {
      ok: false,
      checkedAt,
      model: DEFAULT_GROQ_MODEL,
      modelAvailable: false,
      errorCode: 'NETWORK_ERROR',
      message: 'Không thể kết nối tới máy chủ AI. Kiểm tra kết nối mạng hoặc bản deploy.',
    };
  } finally {
    cleanup();
  }
}

/**
 * Calls server-side `POST /api/ai/smart-parse` with `{ input, ctx }`.
 * The server builds the system prompt, chooses the model, and calls Groq securely.
 */
export async function requestGroqSmartParse(
  input: string,
  ctx: SmartParseRequestContext,
  options?: {
    signal?: AbortSignal;
    fetchImpl?: FetchLike;
  },
): Promise<{ content: string; model: string }> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const { signal, cleanup, wasTimedOut } = createTimeoutSignal(
    API_TIMEOUTS_MS.groqChat,
    options?.signal,
  );

  try {
    const res = await fetchImpl(AI_SMART_PARSE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        input,
        ctx: {
          todayDate: ctx.todayDate,
          selectedWeekStart: ctx.selectedWeekStart,
        },
      }),
      signal,
    });

    const json = (await res.json().catch(() => null)) as {
      content?: string;
      model?: string;
      errorCode?: GroqErrorCode;
      message?: string;
    } | null;

    if (!res.ok) {
      const mapped = parseServerErrorPayload(res.status, json);
      throw new GroqApiError(mapped.code, mapped.message, res.status);
    }

    const content = typeof json?.content === 'string' ? json.content.trim() : '';
    const model =
      typeof json?.model === 'string' && json.model.trim() ? json.model.trim() : DEFAULT_GROQ_MODEL;

    if (!content) {
      throw new GroqApiError('EMPTY_RESPONSE', fallbackMessageForCode('EMPTY_RESPONSE'));
    }

    return { content, model };
  } catch (err) {
    if (err instanceof GroqApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GroqApiError(
        wasTimedOut() ? 'TIMEOUT' : 'ABORTED',
        wasTimedOut()
          ? 'Yêu cầu tới dịch vụ AI quá thời gian chờ (25 giây).'
          : 'Bạn đã hủy yêu cầu phân tích AI.',
      );
    }
    throw new GroqApiError(
      'NETWORK_ERROR',
      'Lỗi kết nối mạng khi gọi máy chủ AI. Dữ liệu bạn nhập vẫn được giữ nguyên; bạn có thể dùng bộ phân tích offline.',
    );
  } finally {
    cleanup();
  }
}
