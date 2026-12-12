import type { PersistedAppData } from '../../src/domain/types.js';
import { addDaysToDateOnly, getVietnamNow } from '../../src/domain/dateUtils.js';
import { validateBackupJson } from '../../src/store/persistence.js';
import {
  dbJsonResponse,
  getServerEnvValue,
  getSql,
  sha256Hex,
  type SqlTag,
} from '../_lib/db.js';
import {
  formatDayScheduleMessage,
  formatFreeSlotsMessage,
  formatGoalsMessage,
  formatNextEventMessage,
  formatPinnedNotesMessage,
  formatTasksListMessage,
  formatUpcomingHolidaysMessage,
  formatWeekScheduleMessage,
  formatWeeklyStatsMessage,
  isValidTimeHhMm,
  sendTelegramMessage,
} from '../_lib/telegram.js';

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
    '',
    '<b>Báo cáo &amp; Lịch trình</b>',
    '/now hoặc /baocao — Gửi ngay bản tổng hợp đầy đủ',
    '/today — Lịch hôm nay',
    '/tomorrow — Lịch ngày mai',
    '/week — Lịch cả tuần',
    '/next — Sự kiện hiện tại và tiếp theo',
    '/free — Khung giờ rảnh hôm nay',
    '',
    '<b>Công việc, Mục tiêu &amp; Ghi chú</b>',
    '/tasks — Công việc đang mở',
    '/overdue — Công việc quá hạn',
    '/deadlines — Deadline trong 7 ngày tới',
    '/goals — Tiến độ mục tiêu tuần',
    '/stats — Thống kê tuần',
    '/notes — Ghi chú đã ghim',
    '/holidays — Ngày lễ sắp tới',
    '',
    '<b>Cài đặt bản tin</b>',
    '/settime 07:30 — Đổi giờ gửi bản tin hằng ngày',
    '/pause — Tạm dừng bản tin hằng ngày',
    '/resume — Bật lại bản tin hằng ngày',
    '/unlink — Hủy liên kết Telegram',
    '/help — Xem trợ giúp',
  ].join('\n');
}

function unlinkedMessage(): string {
  return 'Tài khoản Telegram này chưa liên kết WeekFlow. Mở WeekFlow → <b>Cài đặt → Đồng bộ đám mây → Kết nối Telegram</b> để tạo liên kết.';
}

async function loadValidatedSnapshot(
  sql: SqlTag,
  accountId: string,
): Promise<{ ok: true; data: PersistedAppData } | { ok: false; message: string }> {
  const snapRows = await sql`
    SELECT payload FROM snapshots WHERE account_id = ${accountId} LIMIT 1
  `;
  const rawPayload = snapRows[0]?.payload;
  if (!rawPayload) {
    return {
      ok: false,
      message: 'Chưa có dữ liệu đồng bộ từ WeekFlow. Hãy mở ứng dụng để đồng bộ dữ liệu trước nhé.',
    };
  }
  const validated = validateBackupJson(JSON.stringify(rawPayload));
  if (!validated.ok) {
    return {
      ok: false,
      message: 'Dữ liệu đồng bộ hiện không đọc được. Hãy mở WeekFlow và bấm Đồng bộ ngay.',
    };
  }
  return { ok: true, data: validated.data };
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
        'Đã liên kết WeekFlow ✅\nGõ /now để xem bản tổng hợp ngay, hoặc /help để xem tất cả lệnh.',
        fetchFn,
      );
      return;
    }

    const existing = await sql`
      SELECT account_id, digest_time FROM telegram_links WHERE chat_id = ${chatId} LIMIT 1
    `;
    if (existing[0]?.account_id) {
      await sql`UPDATE telegram_links SET enabled = true WHERE chat_id = ${chatId}`;
      const digestTime =
        typeof existing[0]?.digest_time === 'string' ? existing[0].digest_time : '06:30';
      await sendTelegramMessage(
        chatId,
        `Chào mừng bạn quay lại WeekFlow! Bản tin hằng ngày đang bật lúc <b>${digestTime}</b>.\nGõ /now, /today hoặc /help.`,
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
    SELECT account_id, enabled, digest_time FROM telegram_links WHERE chat_id = ${chatId} LIMIT 1
  `;
  const accountId = typeof linkRows[0]?.account_id === 'string' ? linkRows[0].account_id : null;
  if (!accountId) {
    await sendTelegramMessage(chatId, unlinkedMessage(), fetchFn);
    return;
  }
  const currentDigestTime =
    typeof linkRows[0]?.digest_time === 'string' ? linkRows[0].digest_time : '06:30';

  if (cmd === '/pause' || cmd === '/stop') {
    await sql`UPDATE telegram_links SET enabled = false WHERE account_id = ${accountId}`;
    await sendTelegramMessage(
      chatId,
      'Đã tạm dừng bản tin hằng ngày. Gõ /resume bất cứ lúc nào để bật lại.',
      fetchFn,
    );
    return;
  }

  if (cmd === '/resume') {
    await sql`UPDATE telegram_links SET enabled = true WHERE account_id = ${accountId}`;
    await sendTelegramMessage(
      chatId,
      `Đã bật lại bản tin hằng ngày lúc <b>${currentDigestTime}</b> (giờ Việt Nam).`,
      fetchFn,
    );
    return;
  }

  if (cmd === '/settime') {
    if (!isValidTimeHhMm(arg)) {
      await sendTelegramMessage(
        chatId,
        'Định dạng giờ chưa đúng. Hãy nhập theo mẫu <b>HH:MM</b> (24 giờ), ví dụ:\n<code>/settime 07:30</code>',
        fetchFn,
      );
      return;
    }
    await sql`UPDATE telegram_links SET digest_time = ${arg} WHERE account_id = ${accountId}`;
    await sendTelegramMessage(
      chatId,
      `Đã đổi giờ gửi bản tin hằng ngày sang <b>${arg}</b> (giờ Việt Nam).`,
      fetchFn,
    );
    return;
  }

  if (cmd === '/unlink') {
    await sql`DELETE FROM telegram_links WHERE account_id = ${accountId}`;
    await sendTelegramMessage(
      chatId,
      'Đã hủy liên kết Telegram với WeekFlow. Dữ liệu trên web vẫn được giữ nguyên; bạn có thể kết nối lại bất cứ lúc nào trong Cài đặt.',
      fetchFn,
    );
    return;
  }

  const snapshotCommands = new Set([
    '/now',
    '/baocao',
    '/today',
    '/tomorrow',
    '/week',
    '/next',
    '/tasks',
    '/overdue',
    '/deadlines',
    '/goals',
    '/stats',
    '/free',
    '/notes',
    '/holidays',
  ]);

  if (!snapshotCommands.has(cmd)) {
    await sendTelegramMessage(chatId, helpMessage(), fetchFn);
    return;
  }

  const snap = await loadValidatedSnapshot(sql, accountId);
  if (!snap.ok) {
    await sendTelegramMessage(chatId, snap.message, fetchFn);
    return;
  }

  const vnNow = getVietnamNow(nowDate);
  const todayDate = vnNow.dateStr;
  const nowMs = nowDate.getTime();
  let reply: string;

  switch (cmd) {
    case '/now':
    case '/baocao':
      reply = formatDayScheduleMessage(snap.data, todayDate, 'digest', nowMs);
      break;
    case '/today':
      reply = formatDayScheduleMessage(snap.data, todayDate, 'today', nowMs);
      break;
    case '/tomorrow':
      reply = formatDayScheduleMessage(
        snap.data,
        addDaysToDateOnly(todayDate, 1),
        'tomorrow',
        nowMs,
      );
      break;
    case '/week':
      reply = formatWeekScheduleMessage(snap.data, todayDate);
      break;
    case '/next':
      reply = formatNextEventMessage(snap.data, todayDate, nowMs);
      break;
    case '/tasks':
      reply = formatTasksListMessage(snap.data, 'open', nowMs);
      break;
    case '/overdue':
      reply = formatTasksListMessage(snap.data, 'overdue', nowMs);
      break;
    case '/deadlines':
      reply = formatTasksListMessage(snap.data, 'deadlines', nowMs);
      break;
    case '/goals':
      reply = formatGoalsMessage(snap.data, todayDate);
      break;
    case '/stats':
      reply = formatWeeklyStatsMessage(snap.data, todayDate, nowDate);
      break;
    case '/free':
      reply = formatFreeSlotsMessage(snap.data, todayDate);
      break;
    case '/notes':
      reply = formatPinnedNotesMessage(snap.data);
      break;
    case '/holidays':
      reply = formatUpcomingHolidaysMessage(snap.data, todayDate);
      break;
    default:
      reply = helpMessage();
  }

  await sendTelegramMessage(chatId, reply, fetchFn);
}

export async function POST(
  request: Request,
  options?: { fetchFn?: typeof fetch; nowDate?: Date },
): Promise<Response> {
  const expectedSecret =
    getServerEnvValue('TELEGRAM_WEBHOOK_SECRET') || getServerEnvValue('TWS');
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
