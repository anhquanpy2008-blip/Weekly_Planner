import {
  authenticateAccount,
  dbJsonResponse,
  generateRandomBase64Url,
  getServerEnvValue,
  sha256Hex,
} from '../_lib/db.js';

const LINK_CODE_TTL_MS = 10 * 60 * 1000;

export async function POST(request: Request): Promise<Response> {
  const auth = await authenticateAccount(request);
  if (!auth.ok) return auth.response;

  const botUsername = (
    getServerEnvValue('TELEGRAM_BOT_USERNAME') || getServerEnvValue('TBU')
  ).replace(/^@+/, '');
  if (!botUsername) {
    return dbJsonResponse({ error: 'Telegram bot is not configured on the server' }, 503);
  }

  try {
    const code = generateRandomBase64Url(16);
    const codeHash = await sha256Hex(code);
    const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS).toISOString();

    await auth.sql`
      INSERT INTO one_time_codes (code_hash, account_id, purpose, expires_at, used_at)
      VALUES (${codeHash}, ${auth.accountId}, 'link', ${expiresAt}::timestamptz, NULL)
    `;

    return dbJsonResponse(
      {
        url: `https://t.me/${encodeURIComponent(botUsername)}?start=${encodeURIComponent(code)}`,
      },
      200,
    );
  } catch {
    return dbJsonResponse({ error: 'Failed to create Telegram link code' }, 500);
  }
}
