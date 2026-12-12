import {
  authenticateAccount,
  dbJsonResponse,
  generateRandomBase64Url,
  getSql,
  sha256Hex,
} from './_lib/db.js';

export async function POST(): Promise<Response> {
  let sql;
  try {
    sql = getSql();
  } catch {
    return dbJsonResponse({ error: 'Database is not configured' }, 503);
  }

  try {
    const token = generateRandomBase64Url(32);
    const tokenHash = await sha256Hex(token);
    await sql`INSERT INTO accounts (token_hash) VALUES (${tokenHash})`;
    return dbJsonResponse({ token }, 201);
  } catch {
    return dbJsonResponse({ error: 'Failed to create account' }, 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const auth = await authenticateAccount(request);
  if (!auth.ok) return auth.response;

  try {
    await auth.sql`DELETE FROM accounts WHERE id = ${auth.accountId}`;
    return dbJsonResponse({ deleted: true }, 200);
  } catch {
    return dbJsonResponse({ error: 'Failed to delete account' }, 500);
  }
}
