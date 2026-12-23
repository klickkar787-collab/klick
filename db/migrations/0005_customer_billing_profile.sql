-- Preserve optional customer billing profile fields collected at registration.
-- Safe for existing databases: existing accounts receive NULL values.
ALTER TABLE user_accounts
  ADD COLUMN IF NOT EXISTS gstin text,
  ADD COLUMN IF NOT EXISTS address text;

ALTER TABLE user_accounts
  ADD CONSTRAINT user_accounts_gstin_length_check
    CHECK (gstin IS NULL OR char_length(gstin) <= 30),
  ADD CONSTRAINT user_accounts_address_length_check
    CHECK (address IS NULL OR char_length(address) <= 300);
