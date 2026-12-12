CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS snapshots (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  schema_version int NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS telegram_links (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  chat_id bigint UNIQUE NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  digest_time text NOT NULL DEFAULT '06:30',
  last_digest_date date,
  linked_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE telegram_links
  ADD COLUMN IF NOT EXISTS digest_time text NOT NULL DEFAULT '06:30';

CREATE TABLE IF NOT EXISTS one_time_codes (
  code_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('link')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
