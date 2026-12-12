import { isValidDateOnly } from '../../src/domain/dateUtils';
import { buildSmartInputSystemPrompt } from '../../src/features/smart-input/parsers/systemPrompt';
import {
  AI_CHAT_TIMEOUT_MS,
  AI_MAX_BODY_BYTES,
  AI_MAX_INPUT_CHARS,
  AI_MAX_TOKENS,
  GROQ_CHAT_URL,
  checkAiRateLimit,
  fetchWithTimeout,
  getClientIp,
  jsonResponse,
  mapUpstreamGroqError,
  readServerGroqConfig,
} from '../_lib/groqServer';

/**
 * POST /api/ai/smart-parse
 *
 * Dedicated Smart Input AI endpoint (NOT a generic LLM proxy).
 * - Builds the system prompt strictly on the server.
 * - Model is taken strictly from server env `GROQ_MODEL`.
 * - Enforces Content-Type, <= 16 KB body, <= 4000 char input, valid YYYY-MM-DD ctx,
 *   max_tokens <= 2048, 25s timeout, and 10 req/min/IP rate limit.
 * - Never exposes raw Groq error messages or API keys.
 */
export async function POST(request: Request): Promise<Response> {
  const ip = getClientIp(request);
  const rl = checkAiRateLimit(ip);
  if (!rl.allowed) {
    return jsonResponse(
      {
        errorCode: 'RATE_LIMIT',
        message: 'Bạn gửi quá nhiều yêu cầu (tối đa 10 lần/phút). Vui lòng đợi một lát hoặc dùng bộ phân tích offline.',
      },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return jsonResponse(
      {
        errorCode: 'HTTP_ERROR',
        message: 'Yêu cầu phải sử dụng Content-Type: application/json.',
      },
      415,
    );
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > AI_MAX_BODY_BYTES) {
      return jsonResponse(
        {
          errorCode: 'HTTP_ERROR',
          message: 'Dữ liệu gửi lên vượt quá giới hạn 16 KB.',
        },
        413,
      );
    }
  }

  let rawBuffer: ArrayBuffer;
  try {
    rawBuffer = await request.arrayBuffer();
  } catch {
    return jsonResponse(
      {
        errorCode: 'HTTP_ERROR',
        message: 'Không thể đọc nội dung yêu cầu.',
      },
      400,
    );
  }

  if (rawBuffer.byteLength > AI_MAX_BODY_BYTES) {
    return jsonResponse(
      {
        errorCode: 'HTTP_ERROR',
        message: 'Dữ liệu gửi lên vượt quá giới hạn 16 KB.',
      },
      413,
    );
  }

  let parsedBody: unknown;
  try {
    const rawText = new TextDecoder('utf-8').decode(rawBuffer);
    parsedBody = JSON.parse(rawText);
  } catch {
    return jsonResponse(
      {
        errorCode: 'HTTP_ERROR',
        message: 'Nội dung JSON không hợp lệ.',
      },
      400,
    );
  }

  if (typeof parsedBody !== 'object' || parsedBody === null) {
    return jsonResponse(
      {
        errorCode: 'HTTP_ERROR',
        message: 'Dữ liệu yêu cầu không đúng định dạng.',
      },
      400,
    );
  }

  const record = parsedBody as Record<string, unknown>;
  const input = typeof record.input === 'string' ? record.input.trim() : '';
  if (!input) {
    return jsonResponse(
      {
        errorCode: 'HTTP_ERROR',
        message: 'Nội dung cần phân tích không được để trống.',
      },
      400,
    );
  }

  if (input.length > AI_MAX_INPUT_CHARS) {
    return jsonResponse(
      {
        errorCode: 'HTTP_ERROR',
        message: `Nội dung vượt quá giới hạn ${AI_MAX_INPUT_CHARS} ký tự.`,
      },
      400,
    );
  }

  const ctx = record.ctx as Record<string, unknown> | undefined;
  const todayDate = typeof ctx?.todayDate === 'string' ? ctx.todayDate.trim() : '';
  const selectedWeekStart =
    typeof ctx?.selectedWeekStart === 'string' ? ctx.selectedWeekStart.trim() : '';

  if (!isValidDateOnly(todayDate) || !isValidDateOnly(selectedWeekStart)) {
    return jsonResponse(
      {
        errorCode: 'HTTP_ERROR',
        message: 'Ngữ cảnh ngày (todayDate, selectedWeekStart) phải đúng định dạng YYYY-MM-DD.',
      },
      400,
    );
  }

  const { apiKey, model, configured } = readServerGroqConfig();
  if (!configured) {
    return jsonResponse(
      {
        errorCode: 'MISSING_KEY',
        message:
          'AI chưa được cấu hình trên máy chủ. Smart Input vẫn hoạt động bình thường với bộ phân tích offline.',
      },
      503,
    );
  }

  const systemPrompt = buildSmartInputSystemPrompt({
    todayDate,
    selectedWeekStart,
    timeZone: 'Asia/Ho_Chi_Minh',
  });

  try {
    const upstream = await fetchWithTimeout(
      GROQ_CHAT_URL,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: AI_MAX_TOKENS,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: input },
          ],
        }),
      },
      AI_CHAT_TIMEOUT_MS,
    );

    if (!upstream.ok) {
      const errLower = (await upstream.text().catch(() => '')).toLowerCase();
      const mapped = mapUpstreamGroqError(upstream.status, errLower, model);
      return jsonResponse(
        {
          errorCode: mapped.errorCode,
          message: mapped.message,
        },
        mapped.httpStatus,
      );
    }

    const data = (await upstream.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      return jsonResponse(
        {
          errorCode: 'EMPTY_RESPONSE',
          message: 'AI trả về phản hồi trống. Vui lòng thử lại hoặc dùng bộ phân tích offline.',
        },
        502,
      );
    }

    return jsonResponse({ content, model }, 200);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return jsonResponse(
        {
          errorCode: 'TIMEOUT',
          message: 'Yêu cầu tới dịch vụ AI quá thời gian chờ (25 giây).',
        },
        504,
      );
    }
    return jsonResponse(
      {
        errorCode: 'NETWORK_ERROR',
        message:
          'Không thể kết nối từ máy chủ tới dịch vụ AI. Bạn có thể thử lại hoặc dùng bộ phân tích offline.',
      },
      502,
    );
  }
}
