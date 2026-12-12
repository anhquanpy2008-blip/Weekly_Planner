import { addDaysToDateOnly, getVietnamNow } from '../../src/domain/dateUtils';
import { validateBackupJson } from '../../src/store/persistence';
import {
  dbJsonResponse,
  getServerEnvValue,
  getSql,
  sha256Hex,
  type SqlTag,
} from '../_lib/db';
import { formatDayScheduleMessage, sendTelegramMessage } from '../_lib/telegram';

interface TelegramMessage {
  text?: string;
  chat?: {
    id?: number;
    type?: string;
  };
}

interface TelegramUpdate {
  message?: TelegramMessage;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function helpMessage(): string {
  return [
    '<b>WeekFlow Bot — Danh sách lệnh:</b>',
    '/today — Xem lịch và công việc hôm nay',
    '/tomorrow — Xem lịch và công việc ngày mai',
    '/stop — Tắt bản tin sáng 06:30',
    '/start — Bật lại bản tin sáng',
    '/help — Xem hướng dẫn này',
  ].join('\n');
}

function unlinkedMessage(): string {
  return 'Tài khoản Telegram này chưa liên kết WeekFlow. Mở WeekFlow → <b>Cài đặt → Đồng bộ đám mây → Kết nối Telegram</b> để tạo liên kết.';
}

async function handlePrivateCommand(
  sql: SqlTag,
  chatId: number,
  rawText: string,
  fetchFn: typeof fetch,
  nowDate: Date,
): Promise<void> {
  const trimmed = rawText.trim();
  const parts = trimmed.split(/\s+/);
  const rawCmd = (parts[0] ?? '').toLowerCase();
  const cmd = rawCmd.split('@')[0];
  const arg = parts[1]?.trim() ?? '';

  if (cmd === '/help') {
    await sendTelegramMessage(chatId, helpMessage(), fetchFn);
    return;
  }

  if (cmd === '/start') {
    if (arg) {
      const codeHash = await sha256Hex(arg);
      const nowIso = nowDate.toISOString();
      const claimed = await sql`
        UPDATE one_time_codes
        SET used_at = ${nowIso}::timestamptz
        WHERE code_hash = ${codeHash}
          AND purpose = 'link'
          AND used_at IS NULL
          AND expires_at > ${nowIso}::timestamptz
        RETURNING account_id
      `;
      const accountId = typeof claimed[0]?.account_id === 'string' ? claimed[0].account_id : null;
      if (!accountId) {
        await sendTelegramMessage(
          chatId,
          'Mã liên kết không hợp lệ, đã được sử dụng hoặc đã hết hạn (hiệu lực 10 phút). Hãy mở WeekFlow → <b>Cài đặt → Đồng bộ đám mây → Kết nối Telegram</b> để tạo mã mới.',
          fetchFn,
        );
        return;
      }

      await sql`
        INSERT INTO telegram_links (account_id, chat_id, enabled, linked_at)
        VALUES (${accountId}, ${chatId}, true, ${nowIso}::timestamptz)
        ON CONFLICT (account_id)
        DO UPDATE SET
          chat_id = EXCLUDED.chat_id,
          enabled = true,
          linked_at = EXCLUDED.linked_at
      `;

      await sendTelegramMessage(
        chatId,
        'Đã liên kết WeekFlow ✅\nBạn có thể gõ /today, /tomorrow hoặc /help để bắt đầu.',
        fetchFn,
      );
      return;
    }

    const existing = await sql`
      SELECT account_id FROM telegram_links WHERE chat_id = ${chatId} LIMIT 1
    `;
    if (existing[0]?.account_id) {
      await sql`UPDATE telegram_links SET enabled = true WHERE chat_id = ${chatId}`;
      await sendTelegramMessage(
        chatId,
        'Chào mừng bạn quay lại WeekFlow! Đã bật lại bản tin sáng 06:30.\nGõ /today, /tomorrow hoặc /help.',
        fetchFn,
      );
      return;
    }

    await sendTelegramMessage(
      chatId,
      'Xin chào! Đây là WeekFlow Bot.\nĐể liên kết lịch của bạn, mở WeekFlow → <b>Cài đặt → Đồng bộ đám mây → Bật đồng bộ → Kết nối Telegram</b>.',
      fetchFn,
    );
    return;
  }

  const linkRows = await sql`
    SELECT account_id, enabled FROM telegram_links WHERE chat_id = ${chatId} LIMIT 1
  `;
  const accountId = typeof linkRows[0]?.account_id === 'string' ? linkRows[0].account_id : null;
  if (!accountId) {
    await sendTelegramMessage(chatId, unlinkedMessage(), fetchFn);
    return;
  }

  if (cmd === '/stop') {
    await sql`UPDATE telegram_links SET enabled = false WHERE account_id = ${accountId}`;
    await sendTelegramMessage(
      chatId,
      'Đã tắt bản tin sáng 06:30. Gõ /start bất cứ lúc nào để bật lại.',
      fetchFn,
    );
    return;
  }

  if (cmd === '/today' || cmd === '/tomorrow') {
    const snapRows = await sql`
      SELECT payload FROM snapshots WHERE account_id = ${accountId} LIMIT 1
    `;
    const rawPayload = snapRows[0]?.payload;
    if (!rawPayload) {
      await sendTelegramMessage(
        chatId,
        'Chưa có dữ liệu đồng bộ từ WeekFlow. Hãy mở ứng dụng để đồng bộ dữ liệu trước nhé.',
        fetchFn,
      );
      return;
    }
    const validated = validateBackupJson(JSON.stringify(rawPayload));
    if (!validated.ok) {
      await sendTelegramMessage(
        chatId,
        'Dữ liệu đồng bộ hiện không đọc được. Hãy mở WeekFlow và bấm Đồng bộ ngay.',
        fetchFn,
      );
      return;
    }
    const vnNow = getVietnamNow(nowDate);
    const targetDate =
      cmd === '/tomorrow' ? addDaysToDateOnly(vnNow.dateStr, 1) : vnNow.dateStr;
    const text = formatDayScheduleMessage(
      validated.data,
      targetDate,
      cmd === '/tomorrow' ? 'tomorrow' : 'today',
      nowDate.getTime(),
    );
    await sendTelegramMessage(chatId, text, fetchFn);
    return;
  }

  await sendTelegramMessage(chatId, helpMessage(), fetchFn);
}

export async function POST(
  request: Request,
  options?: { fetchFn?: typeof fetch; nowDate?: Date },
): Promise<Response> {
  const expectedSecret = getServerEnvValue('TELEGRAM_WEBHOOK_SECRET');
  const providedSecret = request.headers.get('x-telegram-bot-api-secret-token')?.trim() ?? '';

  if (!expectedSecret || !providedSecret || !timingSafeStringEqual(providedSecret, expectedSecret)) {
    return dbJsonResponse({ error: 'Unauthorized' }, 401);
  }

  try {
    const update = (await request.json().catch(() => null)) as TelegramUpdate | null;
    const message = update?.message;
    const chatId = message?.chat?.id;
    const chatType = message?.chat?.type;
    const text = message?.text;

    if (chatType !== 'private' || typeof chatId !== 'number' || typeof text !== 'string') {
      return dbJsonResponse({ ok: true }, 200);
    }

    const sql = getSql();
    await handlePrivateCommand(
      sql,
      chatId,
      text,
      options?.fetchFn ?? fetch,
      options?.nowDate ?? new Date(),
    );
  } catch (err) {
    console.error('[telegram-webhook] error:', err);
  }

  return dbJsonResponse({ ok: true }, 200);
}
