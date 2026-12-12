import {
  AI_MODELS_TIMEOUT_MS,
  GROQ_MODELS_URL,
  checkAiRateLimit,
  fetchWithTimeout,
  getClientIp,
  jsonResponse,
  mapUpstreamGroqError,
  readServerGroqConfig,
} from '../_lib/groqServer';

/**
 * GET /api/ai/status
 * - Default: returns `{ configured: boolean, model: string }` (never exposes key).
 * - With `?check=1`: verifies server-side connectivity to Groq `/models` and model availability
 *   (rate-limited per IP, never exposes raw Groq error messages or API keys).
 */
export async function GET(request: Request): Promise<Response> {
  const { apiKey, model, configured } = readServerGroqConfig();
  const url = new URL(request.url);
  const shouldCheck = url.searchParams.get('check') === '1';

  if (!shouldCheck) {
    return jsonResponse({ configured, model }, 200);
  }

  const ip = getClientIp(request);
  const rl = checkAiRateLimit(ip);
  if (!rl.allowed) {
    return jsonResponse(
      {
        ok: false,
        configured,
        model,
        modelAvailable: false,
        errorCode: 'RATE_LIMIT',
        message: 'Bạn gửi quá nhiều yêu cầu kiểm tra (tối đa 10 lần/phút). Vui lòng thử lại sau.',
      },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  if (!configured) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        model,
        modelAvailable: false,
        errorCode: 'MISSING_KEY',
        message:
          'AI chưa được cấu hình trên máy chủ. Smart Input vẫn hoạt động bình thường ở chế độ offline.',
      },
      200,
    );
  }

  try {
    const upstream = await fetchWithTimeout(
      GROQ_MODELS_URL,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      },
      AI_MODELS_TIMEOUT_MS,
    );

    if (!upstream.ok) {
      const errLower = (await upstream.text().catch(() => '')).toLowerCase();
      const mapped = mapUpstreamGroqError(upstream.status, errLower, model);
      return jsonResponse(
        {
          ok: false,
          configured: true,
          model,
          modelAvailable: false,
          errorCode: mapped.errorCode,
          message: mapped.message,
        },
        mapped.httpStatus,
      );
    }

    const json = (await upstream.json()) as { data?: Array<{ id?: string }> };
    const models = Array.isArray(json.data) ? json.data : [];
    const modelAvailable = models.some((m) => m.id === model);

    if (!modelAvailable) {
      return jsonResponse(
        {
          ok: false,
          configured: true,
          model,
          modelAvailable: false,
          availableModelsCount: models.length,
          errorCode: 'UNSUPPORTED_MODEL',
          message: `Kết nối Groq thành công (${models.length} model), nhưng model "${model}" không nằm trong danh sách khả dụng. Hãy cập nhật GROQ_MODEL trên máy chủ.`,
        },
        200,
      );
    }

    return jsonResponse(
      {
        ok: true,
        configured: true,
        model,
        modelAvailable: true,
        availableModelsCount: models.length,
        message: `Kết nối Groq Cloud thành công! Model "${model}" sẵn sàng sử dụng.`,
      },
      200,
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return jsonResponse(
        {
          ok: false,
          configured: true,
          model,
          modelAvailable: false,
          errorCode: 'TIMEOUT',
          message: 'Hết thời gian kết nối đến dịch vụ AI (timeout).',
        },
        504,
      );
    }
    return jsonResponse(
      {
        ok: false,
        configured: true,
        model,
        modelAvailable: false,
        errorCode: 'NETWORK_ERROR',
        message: 'Không thể kết nối từ máy chủ tới Groq Cloud.',
      },
      502,
    );
  }
}
