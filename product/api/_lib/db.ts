import { neon } from '@neondatabase/serverless';

export type SqlTag = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Array<Record<string, unknown>>>;

let testSqlOverride: SqlTag | null = null;

export function _setSqlForTests(fn: SqlTag | null): void {
  testSqlOverride = fn;
}

export function getServerEnvValue(key: string): string {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return (proc?.env?.[key] ?? '').trim();
}

export function getSql(): SqlTag {
  if (testSqlOverride) return testSqlOverride;
  const databaseUrl = getServerEnvValue('DATABASE_URL');
  if (!databaseUrl) {
    throw new Error('DATABASE_URL_MISSING');
  }
  const client = neon(databaseUrl);
  return (strings: TemplateStringsArray, ...values: unknown[]) =>
    client(strings, ...values) as Promise<Array<Record<string, unknown>>>;
}

export function dbJsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateRandomBase64Url(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+([A-Za-z0-9_-]{16,256})$/i.exec(header.trim());
  return match ? match[1] : null;
}

export async function authenticateAccount(
  request: Request,
): Promise<{ ok: true; accountId: string; sql: SqlTag } | { ok: false; response: Response }> {
  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: dbJsonResponse({ error: 'Unauthorized' }, 401),
    };
  }

  let sql: SqlTag;
  try {
    sql = getSql();
  } catch {
    return {
      ok: false,
      response: dbJsonResponse({ error: 'Database is not configured' }, 503),
    };
  }

  const tokenHash = await sha256Hex(token);
  const rows = await sql`SELECT id FROM accounts WHERE token_hash = ${tokenHash} LIMIT 1`;
  const accountId = typeof rows[0]?.id === 'string' ? rows[0].id : null;
  if (!accountId) {
    return {
      ok: false,
      response: dbJsonResponse({ error: 'Unauthorized' }, 401),
    };
  }

  return { ok: true, accountId, sql };
}

export function normalizeIsoTimestamp(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }
  return null;
}
