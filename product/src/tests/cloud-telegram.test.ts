import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as createAccountPost, DELETE as deleteAccountDel } from '../../api/account';
import { GET as syncGet, PUT as syncPut } from '../../api/sync';
import { POST as telegramLinkPost } from '../../api/telegram/link';
import { POST as telegramWebhookPost } from '../../api/telegram/webhook';
import { runTelegramDigest } from '../../api/telegram-digest';
import { _setSqlForTests, sha256Hex, type SqlTag } from '../../api/_lib/db';
import { escapeTelegramHtml, formatDayScheduleMessage } from '../../api/_lib/telegram';
import { createDemoSeedData, createEmptyAppData } from '@/store/seed';

interface MockAccount {
  id: string;
  tokenHash: string;
}

interface MockSnapshot {
  accountId: string;
  payload: unknown;
  schemaVersion: number;
  updatedAt: string;
}

interface MockTelegramLink {
  accountId: string;
  chatId: number;
  enabled: boolean;
  digestTime: string;
  lastDigestDate: string | null;
  linkedAt: string;
}

interface MockOneTimeCode {
  codeHash: string;
  accountId: string;
  purpose: string;
  expiresAt: string;
  usedAt: string | null;
}

function createInMemoryNeonDb() {
  const accounts = new Map<string, MockAccount>();
  const snapshots = new Map<string, MockSnapshot>();
  const telegramLinks = new Map<string, MockTelegramLink>();
  const oneTimeCodes = new Map<string, MockOneTimeCode>();
  let seq = 1;

  const sql: SqlTag = async (strings, ...values) => {
    const query = strings.join('?').replace(/\s+/g, ' ').trim();

    if (query.startsWith('INSERT INTO accounts')) {
      const tokenHash = String(values[0]);
      const id = `acct-${seq++}`;
      accounts.set(id, { id, tokenHash });
      return [{ id }];
    }

    if (query.startsWith('SELECT id FROM accounts WHERE token_hash =')) {
      const tokenHash = String(values[0]);
      for (const a of accounts.values()) {
        if (a.tokenHash === tokenHash) return [{ id: a.id }];
      }
      return [];
    }

    if (query.startsWith('DELETE FROM accounts WHERE id =')) {
      const id = String(values[0]);
      accounts.delete(id);
      snapshots.delete(id);
      telegramLinks.delete(id);
      for (const [k, c] of oneTimeCodes.entries()) {
        if (c.accountId === id) oneTimeCodes.delete(k);
      }
      return [];
    }

    if (query.startsWith('SELECT payload, updated_at FROM snapshots WHERE account_id =')) {
      const accountId = String(values[0]);
      const snap = snapshots.get(accountId);
      if (!snap) return [];
      return [{ payload: snap.payload, updated_at: snap.updatedAt }];
    }

    if (query.startsWith('SELECT payload FROM snapshots WHERE account_id =')) {
      const accountId = String(values[0]);
      const snap = snapshots.get(accountId);
      if (!snap) return [];
      return [{ payload: snap.payload }];
    }

    if (query.startsWith('INSERT INTO snapshots')) {
      const accountId = String(values[0]);
      const payload = JSON.parse(String(values[1]));
      const schemaVersion = Number(values[2]);
      const updatedAt = String(values[3]);
      snapshots.set(accountId, { accountId, payload, schemaVersion, updatedAt });
      return [];
    }

    if (query.startsWith('INSERT INTO one_time_codes')) {
      const codeHash = String(values[0]);
      const accountId = String(values[1]);
      const expiresAt = String(values[2]);
      oneTimeCodes.set(codeHash, {
        codeHash,
        accountId,
        purpose: 'link',
        expiresAt,
        usedAt: null,
      });
      return [];
    }

    if (query.startsWith('UPDATE one_time_codes SET used_at =')) {
      const nowIso = String(values[0]);
      const codeHash = String(values[1]);
      const checkNowIso = String(values[2]);
      const entry = oneTimeCodes.get(codeHash);
      if (
        !entry ||
        entry.purpose !== 'link' ||
        entry.usedAt !== null ||
        Date.parse(entry.expiresAt) <= Date.parse(checkNowIso)
      ) {
        return [];
      }
      entry.usedAt = nowIso;
      return [{ account_id: entry.accountId }];
    }

    if (query.startsWith('INSERT INTO telegram_links')) {
      const accountId = String(values[0]);
      const chatId = Number(values[1]);
      const linkedAt = String(values[2]);
      const existing = telegramLinks.get(accountId);
      telegramLinks.set(accountId, {
        accountId,
        chatId,
        enabled: true,
        digestTime: existing?.digestTime ?? '06:30',
        lastDigestDate: existing?.lastDigestDate ?? null,
        linkedAt,
      });
      return [];
    }

    if (query.startsWith('SELECT account_id, digest_time FROM telegram_links WHERE chat_id =')) {
      const chatId = Number(values[0]);
      for (const link of telegramLinks.values()) {
        if (link.chatId === chatId) {
          return [{ account_id: link.accountId, digest_time: link.digestTime }];
        }
      }
      return [];
    }

    if (query.startsWith('SELECT account_id, enabled, digest_time FROM telegram_links WHERE chat_id =')) {
      const chatId = Number(values[0]);
      for (const link of telegramLinks.values()) {
        if (link.chatId === chatId) {
          return [
            {
              account_id: link.accountId,
              enabled: link.enabled,
              digest_time: link.digestTime,
            },
          ];
        }
      }
      return [];
    }

    if (query.startsWith('UPDATE telegram_links SET enabled = true WHERE chat_id =')) {
      const chatId = Number(values[0]);
      for (const link of telegramLinks.values()) {
        if (link.chatId === chatId) link.enabled = true;
      }
      return [];
    }

    if (query.startsWith('UPDATE telegram_links SET enabled = true WHERE account_id =')) {
      const accountId = String(values[0]);
      const link = telegramLinks.get(accountId);
      if (link) link.enabled = true;
      return [];
    }

    if (query.startsWith('UPDATE telegram_links SET enabled = false WHERE account_id =')) {
      const accountId = String(values[0]);
      const link = telegramLinks.get(accountId);
      if (link) link.enabled = false;
      return [];
    }

    if (query.startsWith('UPDATE telegram_links SET digest_time =')) {
      const nextTime = String(values[0]);
      const accountId = String(values[1]);
      const link = telegramLinks.get(accountId);
      if (link) link.digestTime = nextTime;
      return [];
    }

    if (query.startsWith('DELETE FROM telegram_links WHERE account_id =')) {
      const accountId = String(values[0]);
      telegramLinks.delete(accountId);
      return [];
    }

    if (query.startsWith('UPDATE telegram_links SET last_digest_date =')) {
      const todayVn = String(values[0]);
      const accountId = String(values[1]);
      const link = telegramLinks.get(accountId);
      if (link) link.lastDigestDate = todayVn;
      return [];
    }

    if (query.startsWith('SELECT tl.account_id, tl.chat_id, tl.digest_time, s.payload FROM telegram_links tl')) {
      const currentTimeVn = String(values[0]);
      const todayVn = String(values[1]);
      const out: Array<Record<string, unknown>> = [];
      for (const link of telegramLinks.values()) {
        if (!link.enabled) continue;
        if (link.digestTime > currentTimeVn) continue;
        if (link.lastDigestDate !== null && link.lastDigestDate >= todayVn) continue;
        const snap = snapshots.get(link.accountId);
        if (!snap) continue;
        out.push({
          account_id: link.accountId,
          chat_id: link.chatId,
          digest_time: link.digestTime,
          payload: snap.payload,
        });
      }
      return out;
    }

    throw new Error(`Unhandled mock SQL query: ${query}`);
  };

  return { sql, accounts, snapshots, telegramLinks, oneTimeCodes };
}

function getEnv(): Record<string, string | undefined> {
  const g = globalThis as { process?: { env: Record<string, string | undefined> } };
  if (!g.process) g.process = { env: {} };
  return g.process.env;
}

describe('Phiếu 3 & 4: Neon Cloud Sync + Telegram Bot & Morning Digest', () => {
  let db: ReturnType<typeof createInMemoryNeonDb>;

  beforeEach(() => {
    db = createInMemoryNeonDb();
    _setSqlForTests(db.sql);
    const env = getEnv();
    env.TELEGRAM_BOT_TOKEN = 'mock_bot_token_123';
    env.TELEGRAM_WEBHOOK_SECRET = 'super_secret_webhook_token_32chars_min';
    env.TELEGRAM_BOT_USERNAME = 'weekflow_dev_bot';
  });

  afterEach(() => {
    _setSqlForTests(null);
  });

  it('stores only sha256(token) in accounts, rejects missing/bad tokens with 401, and isolates Account A from Account B', async () => {
    const resA = await createAccountPost();
    expect(resA.status).toBe(201);
    const { token: tokenA } = (await resA.json()) as { token: string };

    const resB = await createAccountPost();
    expect(resB.status).toBe(201);
    const { token: tokenB } = (await resB.json()) as { token: string };

    const hashA = await sha256Hex(tokenA);
    const storedA = [...db.accounts.values()].find((a) => a.tokenHash === hashA);
    expect(storedA).toBeDefined();
    expect(storedA?.tokenHash).not.toBe(tokenA);

    const noAuth = await syncGet(new Request('https://weekflow.app/api/sync'));
    expect(noAuth.status).toBe(401);

    const badAuth = await syncGet(
      new Request('https://weekflow.app/api/sync', {
        headers: { Authorization: 'Bearer invalid_token_1234567890' },
      }),
    );
    expect(badAuth.status).toBe(401);

    const payloadA = createEmptyAppData(true);
    payloadA.notes.push({
      id: 'n-secret',
      title: 'Ghi chú riêng của A',
      body: 'Chỉ A thấy',
      pinned: true,
      tags: [],
      updatedAt: '2026-12-10T10:00:00+07:00',
    });

    const putA = await syncPut(
      new Request('https://weekflow.app/api/sync', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${tokenA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ payload: payloadA, baseUpdatedAt: null }),
      }),
    );
    expect(putA.status).toBe(200);
    const { updatedAt: updatedA } = (await putA.json()) as { updatedAt: string };

    const getB = await syncGet(
      new Request('https://weekflow.app/api/sync', {
        headers: { Authorization: `Bearer ${tokenB}` },
      }),
    );
    expect(getB.status).toBe(200);
    const bodyB = (await getB.json()) as { exists: boolean };
    expect(bodyB.exists).toBe(false);

    const conflictPutA = await syncPut(
      new Request('https://weekflow.app/api/sync', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${tokenA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ payload: payloadA, baseUpdatedAt: '2026-01-01T00:00:00.000Z' }),
      }),
    );
    expect(conflictPutA.status).toBe(409);

    const okUpdateA = await syncPut(
      new Request('https://weekflow.app/api/sync', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${tokenA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ payload: payloadA, baseUpdatedAt: updatedA }),
      }),
    );
    expect(okUpdateA.status).toBe(200);

    const delA = await deleteAccountDel(
      new Request('https://weekflow.app/api/account', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenA}` },
      }),
    );
    expect(delA.status).toBe(200);

    const afterDelA = await syncGet(
      new Request('https://weekflow.app/api/sync', {
        headers: { Authorization: `Bearer ${tokenA}` },
      }),
    );
    expect(afterDelA.status).toBe(401);
  });

  it('rejects >4MB sync payload (413) and invalid backup payload (400)', async () => {
    const resA = await createAccountPost();
    const { token } = (await resA.json()) as { token: string };

    const badPayload = await syncPut(
      new Request('https://weekflow.app/api/sync', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ payload: { schemaVersion: 99 }, baseUpdatedAt: null }),
      }),
    );
    expect(badPayload.status).toBe(400);

    const hugeHeader = await syncPut(
      new Request('https://weekflow.app/api/sync', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Length': String(5 * 1024 * 1024),
        },
        body: JSON.stringify({ payload: {}, baseUpdatedAt: null }),
      }),
    );
    expect(hugeHeader.status).toBe(413);
  });

  it('validates webhook secret (401), links via one-time deep link, rejects reused/expired codes, escapes HTML, and handles /today + /stop', async () => {
    const unauthWebhook = await telegramWebhookPost(
      new Request('https://weekflow.app/api/telegram/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { chat: { id: 1001, type: 'private' }, text: '/today' } }),
      }),
    );
    expect(unauthWebhook.status).toBe(401);

    const acctRes = await createAccountPost();
    const { token } = (await acctRes.json()) as { token: string };

    const demoData = createDemoSeedData(new Date('2026-12-08T08:00:00+07:00'));
    demoData.events.push({
      id: 'ev-html',
      title: '<b>test</b> & co',
      categoryId: 'work',
      allDay: false,
      start: '2026-12-08T09:00:00+07:00',
      end: '2026-12-08T10:00:00+07:00',
      busy: true,
    });
    await syncPut(
      new Request('https://weekflow.app/api/sync', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ payload: demoData, baseUpdatedAt: null }),
      }),
    );

    const linkRes = await telegramLinkPost(
      new Request('https://weekflow.app/api/telegram/link', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(linkRes.status).toBe(200);
    const { url } = (await linkRes.json()) as { url: string };
    expect(url).toMatch(/^https:\/\/t\.me\/weekflow_dev_bot\?start=/);
    const code = new URL(url).searchParams.get('start')!;

    const sentMessages: Array<{ chat_id: number; text: string; parse_mode: string }> = [];
    const mockTgFetch: typeof fetch = async (_u, init) => {
      sentMessages.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const secret = getEnv().TELEGRAM_WEBHOOK_SECRET!;
    const nowDate = new Date('2026-12-08T07:00:00+07:00');

    const startRes = await telegramWebhookPost(
      new Request('https://weekflow.app/api/telegram/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': secret,
        },
        body: JSON.stringify({
          message: { chat: { id: 55501, type: 'private' }, text: `/start ${code}` },
        }),
      }),
      { fetchFn: mockTgFetch, nowDate },
    );
    expect(startRes.status).toBe(200);
    expect(sentMessages[0].text).toContain('Đã liên kết WeekFlow ✅');

    await telegramWebhookPost(
      new Request('https://weekflow.app/api/telegram/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': secret,
        },
        body: JSON.stringify({
          message: { chat: { id: 99999, type: 'private' }, text: `/start ${code}` },
        }),
      }),
      { fetchFn: mockTgFetch, nowDate },
    );
    expect(sentMessages[1].text).toContain('không hợp lệ');

    await telegramWebhookPost(
      new Request('https://weekflow.app/api/telegram/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': secret,
        },
        body: JSON.stringify({
          message: { chat: { id: 55501, type: 'private' }, text: '/today' },
        }),
      }),
      { fetchFn: mockTgFetch, nowDate },
    );
    expect(sentMessages[2].parse_mode).toBe('HTML');
    expect(sentMessages[2].text).toContain('&lt;b&gt;test&lt;/b&gt; &amp; co');

    const digestFirst = await runTelegramDigest({ nowDate, fetchFn: mockTgFetch });
    expect(digestFirst).toEqual({ sent: 1, disabled: 0, skipped: 0 });

    const digestDuplicate = await runTelegramDigest({ nowDate, fetchFn: mockTgFetch });
    expect(digestDuplicate).toEqual({ sent: 0, disabled: 0, skipped: 0 });

    await telegramWebhookPost(
      new Request('https://weekflow.app/api/telegram/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': secret,
        },
        body: JSON.stringify({
          message: { chat: { id: 55501, type: 'private' }, text: '/stop' },
        }),
      }),
      { fetchFn: mockTgFetch, nowDate },
    );

    const nextDay = new Date('2026-12-09T06:30:00+07:00');
    const digestAfterStop = await runTelegramDigest({ nowDate: nextDay, fetchFn: mockTgFetch });
    expect(digestAfterStop).toEqual({ sent: 0, disabled: 0, skipped: 0 });

    expect(escapeTelegramHtml('<b>test</b> & co')).toBe('&lt;b&gt;test&lt;/b&gt; &amp; co');
    const emptyMsg = formatDayScheduleMessage(createEmptyAppData(true), '2026-12-08', 'digest');
    expect(emptyMsg.length).toBeGreaterThan(20);
  });

  it('disables telegram link automatically when Telegram returns HTTP 403 (bot blocked)', async () => {
    const acctRes = await createAccountPost();
    const { token } = (await acctRes.json()) as { token: string };
    const accountId = [...db.accounts.values()][0].id;

    await syncPut(
      new Request('https://weekflow.app/api/sync', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ payload: createEmptyAppData(true), baseUpdatedAt: null }),
      }),
    );

    db.telegramLinks.set(accountId, {
      accountId,
      chatId: 77701,
      enabled: true,
      digestTime: '06:30',
      lastDigestDate: null,
      linkedAt: '2026-12-07T00:00:00.000Z',
    });

    const blockedFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ ok: false, error_code: 403 }), { status: 403 });

    const res = await runTelegramDigest({
      nowDate: new Date('2026-12-08T06:30:00+07:00'),
      fetchFn: blockedFetch,
    });
    expect(res).toEqual({ sent: 0, disabled: 1, skipped: 0 });
    expect(db.telegramLinks.get(accountId)?.enabled).toBe(false);
  });

  it('supports full bot command suite: /now, /baocao, /week, /next, /tasks, /overdue, /deadlines, /goals, /stats, /free, /notes, /holidays, /settime, /pause, /resume, /unlink', async () => {
    const acctRes = await createAccountPost();
    const { token } = (await acctRes.json()) as { token: string };
    const accountId = [...db.accounts.values()][0].id;

    const nowDate = new Date('2026-12-08T09:30:00+07:00');
    const demoData = createDemoSeedData(nowDate);
    demoData.manualHolidays.push({
      id: 'h-test',
      date: '2026-12-25',
      name: 'Nghỉ lễ thử nghiệm',
      type: 'public_holiday',
      source: 'manual',
      confirmed: true,
    });
    await syncPut(
      new Request('https://weekflow.app/api/sync', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ payload: demoData, baseUpdatedAt: null }),
      }),
    );

    db.telegramLinks.set(accountId, {
      accountId,
      chatId: 88801,
      enabled: true,
      digestTime: '06:30',
      lastDigestDate: null,
      linkedAt: '2026-12-07T00:00:00.000Z',
    });

    const sent: string[] = [];
    const mockTgFetch: typeof fetch = async (_u, init) => {
      const body = JSON.parse(String(init?.body)) as { text: string };
      sent.push(body.text);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const secret = getEnv().TELEGRAM_WEBHOOK_SECRET!;
    const sendCmd = async (text: string) => {
      const res = await telegramWebhookPost(
        new Request('https://weekflow.app/api/telegram/webhook', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Bot-Api-Secret-Token': secret,
          },
          body: JSON.stringify({
            message: { chat: { id: 88801, type: 'private' }, text },
          }),
        }),
        { fetchFn: mockTgFetch, nowDate },
      );
      expect(res.status).toBe(200);
      return sent[sent.length - 1];
    };

    expect(await sendCmd('/now')).toContain('Bản tin WeekFlow');
    expect(await sendCmd('/baocao')).toContain('Bản tin WeekFlow');
    expect(await sendCmd('/week')).toContain('Lịch tuần');
    expect(await sendCmd('/next')).toContain('Đang diễn ra');
    expect(await sendCmd('/tasks')).toContain('Công việc đang mở');
    expect(await sendCmd('/overdue')).toContain('quá hạn');
    expect(await sendCmd('/deadlines')).toContain('Deadline trong 7 ngày');
    expect(await sendCmd('/goals')).toContain('Mục tiêu tuần');
    expect(await sendCmd('/stats')).toContain('Thống kê tuần');
    expect(await sendCmd('/free')).toContain('Khung giờ rảnh hôm nay');
    expect(await sendCmd('/notes')).toContain('Ghi chú đã ghim');
    expect(await sendCmd('/holidays')).toContain('Nghỉ lễ thử nghiệm');

    expect(await sendCmd('/settime 99:99')).toContain('Định dạng giờ chưa đúng');
    expect(await sendCmd('/settime 07:30')).toContain('07:30');
    expect(db.telegramLinks.get(accountId)?.digestTime).toBe('07:30');

    const beforeDigestTime = await runTelegramDigest({
      nowDate: new Date('2026-12-08T07:00:00+07:00'),
      fetchFn: mockTgFetch,
    });
    expect(beforeDigestTime.sent).toBe(0);

    const atDigestTime = await runTelegramDigest({
      nowDate: new Date('2026-12-08T07:35:00+07:00'),
      fetchFn: mockTgFetch,
    });
    expect(atDigestTime.sent).toBe(1);

    expect(await sendCmd('/pause')).toContain('tạm dừng');
    expect(db.telegramLinks.get(accountId)?.enabled).toBe(false);

    expect(await sendCmd('/resume')).toContain('07:30');
    expect(db.telegramLinks.get(accountId)?.enabled).toBe(true);

    expect(await sendCmd('/unlink')).toContain('hủy liên kết');
    expect(db.telegramLinks.has(accountId)).toBe(false);
    expect(db.snapshots.has(accountId)).toBe(true);

    expect(await sendCmd('/today')).toContain('chưa liên kết');
  });
});
