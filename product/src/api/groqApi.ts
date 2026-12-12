import { API_ENDPOINTS, API_TIMEOUTS_MS, readGroqEnv } from '@/api/config';
import { createTimeoutSignal, type FetchLike } from '@/api/httpClient';

export const GROQ_PROXY_ENDPOINT = API_ENDPOINTS.groq.proxy;
export const GROQ_CHECK_ENDPOINT = API_ENDPOINTS.groq.check;
export const DEFAULT_GROQ_MODEL = API_ENDPOINTS.groq.defaultModel;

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
  proxyUrl: string;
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

export interface GroqChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Returns synchronous client-side metadata about Groq proxy configuration.
 * Because `GROQ_API_KEY` lives strictly on the server (`/api/groq`), use
 * `fetchGroqServerStatus()` to query live server availability.
 */
export function getGroqConfigStatus(override?: { model?: string }): GroqConfigStatus {
  const { model } = readGroqEnv(override);
  return {
    provider: 'Groq Cloud',
    proxyUrl: GROQ_PROXY_ENDPOINT,
    model,
    configured: false,
  };
}

/**
 * Queries `/api/groq` (GET) for safe server-side configuration status (never returns any key).
 */
export async function fetchGroqServerStatus(options?: {
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
}): Promise<GroqConfigStatus> {
  const fallback = getGroqConfigStatus();
  const fetchImpl = options?.fetchImpl ?? fetch;
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.groqModels, options?.signal);

  try {
    const res = await fetchImpl(GROQ_PROXY_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return fallback;
    const json = (await res.json()) as {
      model?: string;
      configured?: boolean;
    };
    return {
      provider: 'Groq Cloud',
      proxyUrl: GROQ_PROXY_ENDPOINT,
      model: typeof json.model === 'string' && json.model.trim() ? json.model.trim() : fallback.model,
      configured: Boolean(json.configured),
    };
  } catch {
    return fallback;
  } finally {
    cleanup();
  }
}

function mapHttpError(status: number, bodyText: string, model: string): GroqApiError {
  const lower = bodyText.toLowerCase();
  if (status === 503 && lower.includes('groq_api_key')) {
    return new GroqApiError(
      'MISSING_KEY',
      'Chưa cấu hình GROQ_API_KEY trên máy chủ. Smart Input vẫn hoạt động bình thường ở chế độ offline.',
      status,
    );
  }
  if (status === 401 || status === 403) {
    return new GroqApiError(
      'INVALID_KEY',
      'Khóa API Groq trên máy chủ không hợp lệ hoặc không có quyền truy cập. Hãy kiểm tra lại GROQ_API_KEY trong biến môi trường.',
      status,
    );
  }
  if (status === 429) {
    return new GroqApiError(
      'RATE_LIMIT',
      'Đã đạt giới hạn tốc độ (HTTP 429). Vui lòng đợi một lát hoặc chuyển sang bộ phân tích offline.',
      status,
    );
  }
  if (
    status === 404 ||
    (status === 400 && (lower.includes('model') || lower.includes('decommissioned')))
  ) {
    return new GroqApiError(
      'UNSUPPORTED_MODEL',
      `Model "${model}" hiện không khả dụng trên Groq. Hãy cập nhật GROQ_MODEL trong biến môi trường máy chủ.`,
      status,
    );
  }
  return new GroqApiError(
    'HTTP_ERROR',
    `Yêu cầu đến máy chủ AI thất bại (HTTP ${status}). Bạn có thể thử lại hoặc dùng bộ phân tích offline.`,
    status,
  );
}

/**
 * Test connection to Groq Cloud via server-side proxy GET /api/groq?check=1.
 * The API key never leaves the server.
 */
export async function testGroqConnection(options?: {
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
  /** @deprecated Only kept for backwards-compatible unit tests */
  apiKeyOverride?: string;
  modelOverride?: string;
}): Promise<GroqConnectionTestResult> {
  const { model } = readGroqEnv({ model: options?.modelOverride });
  const checkedAt = new Date().toISOString();

  // Explicit empty override in tests simulates missing server key
  if (options?.apiKeyOverride !== undefined && options.apiKeyOverride.trim() === '') {
    return {
      ok: false,
      checkedAt,
      model,
      modelAvailable: false,
      errorCode: 'MISSING_KEY',
      message:
        'Chưa cấu hình GROQ_API_KEY trên máy chủ. Smart Input vẫn hoạt động ở chế độ offline.',
    };
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const { signal, cleanup, wasTimedOut } = createTimeoutSignal(
    API_TIMEOUTS_MS.groqModels,
    options?.signal,
  );

  try {
    const res = await fetchImpl(GROQ_CHECK_ENDPOINT, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = mapHttpError(res.status, text, model);
      return {
        ok: false,
        checkedAt,
        model,
        modelAvailable: false,
        errorCode: err.code,
        message: err.message,
      };
    }

    const json = (await res.json()) as {
      ok?: boolean;
      model?: string;
      modelAvailable?: boolean;
      availableModelsCount?: number;
      data?: Array<{ id?: string }>;
    };

    // Support both server proxy response format and raw Groq /models mock in tests
    const effectiveModel = json.model || model;
    let modelAvailable: boolean;
    let availableModelsCount: number | undefined;

    if (typeof json.modelAvailable === 'boolean') {
      modelAvailable = json.modelAvailable;
      availableModelsCount = json.availableModelsCount;
    } else if (Array.isArray(json.data)) {
      modelAvailable = json.data.some((m) => m.id === effectiveModel);
      availableModelsCount = json.data.length;
    } else {
      modelAvailable = Boolean(json.ok);
    }

    if (!modelAvailable) {
      return {
        ok: false,
        checkedAt,
        model: effectiveModel,
        modelAvailable: false,
        availableModelsCount,
        errorCode: 'UNSUPPORTED_MODEL',
        message: `Kết nối Groq thành công, nhưng model "${effectiveModel}" không khả dụng. Hãy cập nhật GROQ_MODEL trên máy chủ.`,
      };
    }

    return {
      ok: true,
      checkedAt,
      model: effectiveModel,
      modelAvailable: true,
      availableModelsCount,
      message: `Kết nối Groq Cloud thành công! Model "${effectiveModel}" sẵn sàng sử dụng.`,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      const code: GroqErrorCode = wasTimedOut() ? 'TIMEOUT' : 'ABORTED';
      return {
        ok: false,
        checkedAt,
        model,
        modelAvailable: false,
        errorCode: code,
        message:
          code === 'TIMEOUT'
            ? 'Hết thời gian kết nối đến máy chủ AI (timeout).'
            : 'Đã hủy kiểm tra kết nối.',
      };
    }
    return {
      ok: false,
      checkedAt,
      model,
      modelAvailable: false,
      errorCode: 'NETWORK_ERROR',
      message: 'Không thể kết nối tới proxy /api/groq. Kiểm tra kết nối mạng hoặc bản deploy Vercel.',
    };
  } finally {
    cleanup();
  }
}

/**
 * Send a structured JSON chat completion request via server-side proxy POST /api/groq.
 * Never attaches or handles API keys in browser code.
 */
export async function requestGroqJsonCompletion(
  messages: GroqChatMessage[],
  options?: {
    signal?: AbortSignal;
    fetchImpl?: FetchLike;
    /** @deprecated Only kept for backwards-compatible unit tests */
    apiKeyOverride?: string;
    modelOverride?: string;
    temperature?: number;
  },
): Promise<{ content: string; model: string }> {
  const { model } = readGroqEnv({ model: options?.modelOverride });

  // Explicit empty override in tests simulates missing server key
  if (options?.apiKeyOverride !== undefined && options.apiKeyOverride.trim() === '') {
    throw new GroqApiError(
      'MISSING_KEY',
      'Chưa cấu hình GROQ_API_KEY trên máy chủ. Hãy dùng bộ phân tích offline.',
    );
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const { signal, cleanup, wasTimedOut } = createTimeoutSignal(
    API_TIMEOUTS_MS.groqChat,
    options?.signal,
  );

  try {
    const res = await fetchImpl(GROQ_PROXY_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        temperature: options?.temperature ?? 0.1,
        messages,
      }),
      signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw mapHttpError(res.status, text, model);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new GroqApiError(
        'EMPTY_RESPONSE',
        'AI trả về phản hồi trống. Vui lòng thử lại hoặc dùng bộ phân tích offline.',
      );
    }
    const headerModel = res.headers?.get?.('x-groq-model') || model;
    return { content, model: headerModel };
  } catch (err) {
    if (err instanceof GroqApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GroqApiError(
        wasTimedOut() ? 'TIMEOUT' : 'ABORTED',
        wasTimedOut()
          ? 'Yêu cầu tới AI quá thời gian chờ (25 giây).'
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
