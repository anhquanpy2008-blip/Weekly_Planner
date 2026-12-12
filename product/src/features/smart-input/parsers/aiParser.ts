import {
  GroqApiError,
  requestGroqSmartParse,
  type FetchLike,
} from '@/api/groqApi';
import { normalizeAiImportPayload } from '@/features/smart-input/schemas/importSchema';
import type { ParseContext, SmartParseResult } from '@/features/smart-input/types';

function extractJsonObject(rawContent: string): unknown {
  const trimmed = rawContent.trim();
  // Strip optional markdown code fences if a model adds them
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    throw new GroqApiError(
      'INVALID_JSON',
      'Phản hồi từ AI không phải JSON hợp lệ. Bạn có thể thử lại hoặc dùng bộ phân tích offline.',
    );
  }
}

export async function parseWithGroqAi(
  input: string,
  ctx: ParseContext,
  options?: {
    signal?: AbortSignal;
    fetchImpl?: FetchLike;
  },
): Promise<SmartParseResult> {
  const { content, model } = await requestGroqSmartParse(
    input,
    {
      todayDate: ctx.todayDate,
      selectedWeekStart: ctx.selectedWeekStart,
    },
    {
      signal: options?.signal,
      fetchImpl: options?.fetchImpl,
    },
  );

  const json = extractJsonObject(content);
  return normalizeAiImportPayload(json, ctx, model);
}
