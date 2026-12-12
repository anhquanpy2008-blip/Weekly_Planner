import { handleSchedule } from '@vercel/schedules';
import { getVietnamNow } from '../src/domain/dateUtils.js';
import { validateBackupJson } from '../src/store/persistence.js';
import { getSql } from './_lib/db.js';
import { formatDayScheduleMessage, sendTelegramMessage } from './_lib/telegram.js';

export async function runTelegramDigest(options?: {
  nowDate?: Date;
  fetchFn?: typeof fetch;
}): Promise<{ sent: number; disabled: number; skipped: number }> {
  const nowDate = options?.nowDate ?? new Date();
  const fetchFn = options?.fetchFn ?? fetch;
  const vnNow = getVietnamNow(nowDate);
  const todayVn = vnNow.dateStr;
  const currentTimeVn = vnNow.timeStr;

  const sql = getSql();
  const rows = await sql`
    SELECT tl.account_id, tl.chat_id, tl.digest_time, s.payload
    FROM telegram_links tl
    JOIN snapshots s ON s.account_id = tl.account_id
    WHERE tl.enabled = true
      AND tl.digest_time <= ${currentTimeVn}
      AND (tl.last_digest_date IS NULL OR tl.last_digest_date < ${todayVn}::date)
  `;

  let sent = 0;
  let disabled = 0;
  let skipped = 0;

  for (const row of rows) {
    const accountId = typeof row.account_id === 'string' ? row.account_id : null;
    const chatId =
      typeof row.chat_id === 'number' || typeof row.chat_id === 'string' ? row.chat_id : null;
    if (!accountId || chatId === null || !row.payload) {
      skipped++;
      continue;
    }

    const validated = validateBackupJson(JSON.stringify(row.payload));
    if (!validated.ok) {
      skipped++;
      continue;
    }

    const text = formatDayScheduleMessage(validated.data, todayVn, 'digest', nowDate.getTime());
    const result = await sendTelegramMessage(chatId, text, fetchFn);

    if (result.status === 403) {
      await sql`
        UPDATE telegram_links
        SET enabled = false
        WHERE account_id = ${accountId}
      `;
      disabled++;
      continue;
    }

    if (result.ok) {
      await sql`
        UPDATE telegram_links
        SET last_digest_date = ${todayVn}::date
        WHERE account_id = ${accountId}
      `;
      sent++;
    } else {
      skipped++;
    }
  }

  return { sent, disabled, skipped };
}

export const POST = handleSchedule(async () => {
  await runTelegramDigest();
});
