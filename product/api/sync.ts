import { validateBackupJson } from '../src/store/persistence.js';
import {
  authenticateAccount,
  dbJsonResponse,
  normalizeIsoTimestamp,
} from './_lib/db.js';

const MAX_SYNC_BODY_BYTES = 4 * 1024 * 1024;

export async function GET(request: Request): Promise<Response> {
  const auth = await authenticateAccount(request);
  if (!auth.ok) return auth.response;

  try {
    const rows = await auth.sql`
      SELECT payload, updated_at
      FROM snapshots
      WHERE account_id = ${auth.accountId}
      LIMIT 1
    `;
    const row = rows[0];
    if (!row || !row.payload) {
      return dbJsonResponse({ exists: false, updatedAt: null, payload: null }, 200);
    }
    const updatedAt = normalizeIsoTimestamp(row.updated_at);
    return dbJsonResponse(
      {
        exists: true,
        updatedAt,
        payload: row.payload,
      },
      200,
    );
  } catch {
    return dbJsonResponse({ error: 'Failed to fetch snapshot' }, 500);
  }
}

export async function PUT(request: Request): Promise<Response> {
  const auth = await authenticateAccount(request);
  if (!auth.ok) return auth.response;

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_SYNC_BODY_BYTES) {
      return dbJsonResponse({ error: 'Payload too large (max 4 MB)' }, 413);
    }
  }

  let rawBuffer: ArrayBuffer;
  try {
    rawBuffer = await request.arrayBuffer();
  } catch {
    return dbJsonResponse({ error: 'Unable to read request body' }, 400);
  }

  if (rawBuffer.byteLength > MAX_SYNC_BODY_BYTES) {
    return dbJsonResponse({ error: 'Payload too large (max 4 MB)' }, 413);
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(new TextDecoder('utf-8').decode(rawBuffer));
  } catch {
    return dbJsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (typeof parsedBody !== 'object' || parsedBody === null) {
    return dbJsonResponse({ error: 'Invalid request body' }, 400);
  }

  const record = parsedBody as Record<string, unknown>;
  if (!record.payload || typeof record.payload !== 'object') {
    return dbJsonResponse({ error: 'Missing payload object' }, 400);
  }

  const serializedPayload = JSON.stringify(record.payload);
  const validation = validateBackupJson(serializedPayload);
  if (!validation.ok) {
    return dbJsonResponse({ error: validation.error }, 400);
  }

  const baseUpdatedAt =
    record.baseUpdatedAt === null || record.baseUpdatedAt === undefined
      ? null
      : normalizeIsoTimestamp(record.baseUpdatedAt);

  if (
    record.baseUpdatedAt !== null &&
    record.baseUpdatedAt !== undefined &&
    baseUpdatedAt === null
  ) {
    return dbJsonResponse({ error: 'Invalid baseUpdatedAt timestamp' }, 400);
  }

  try {
    const existingRows = await auth.sql`
      SELECT payload, updated_at
      FROM snapshots
      WHERE account_id = ${auth.accountId}
      LIMIT 1
    `;
    const existing = existingRows[0];
    const currentUpdatedAt = existing ? normalizeIsoTimestamp(existing.updated_at) : null;

    if (currentUpdatedAt && baseUpdatedAt !== currentUpdatedAt) {
      return dbJsonResponse(
        {
          error: 'CONFLICT',
          updatedAt: currentUpdatedAt,
          payload: existing.payload,
        },
        409,
      );
    }

    const nextUpdatedAt = new Date().toISOString();
    const cleanPayloadJson = JSON.stringify(validation.data);

    await auth.sql`
      INSERT INTO snapshots (account_id, payload, schema_version, updated_at)
      VALUES (${auth.accountId}, ${cleanPayloadJson}::jsonb, ${validation.data.schemaVersion}, ${nextUpdatedAt}::timestamptz)
      ON CONFLICT (account_id)
      DO UPDATE SET
        payload = EXCLUDED.payload,
        schema_version = EXCLUDED.schema_version,
        updated_at = EXCLUDED.updated_at
    `;

    return dbJsonResponse({ updatedAt: nextUpdatedAt }, 200);
  } catch {
    return dbJsonResponse({ error: 'Failed to save snapshot' }, 500);
  }
}
