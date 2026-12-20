-- Shared fixed-window rate limits across all application instances.
-- Client IPs are stored only as SHA-256 digests, not in raw form.

CREATE TABLE IF NOT EXISTS rate_limit_counters (
  bucket text NOT NULL,
  client_key_hash char(64) NOT NULL,
  window_started_at timestamptz NOT NULL,
  hit_count integer NOT NULL CHECK (hit_count > 0),
  expires_at timestamptz NOT NULL,
  CONSTRAINT rate_limit_counters_pkey
    PRIMARY KEY (bucket, client_key_hash, window_started_at)
);

CREATE INDEX IF NOT EXISTS rate_limit_counters_expiry_idx
  ON rate_limit_counters (expires_at);
