-- Persist a constrained illustrated avatar preference for customer and provider accounts.
-- Does not collect or infer gender identity; the value only chooses a UI illustration.

ALTER TABLE user_accounts
  ADD COLUMN IF NOT EXISTS avatar_preset text NOT NULL DEFAULT 'neutral';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_accounts_avatar_preset_check'
      AND conrelid = 'user_accounts'::regclass
  ) THEN
    ALTER TABLE user_accounts
      ADD CONSTRAINT user_accounts_avatar_preset_check
      CHECK (avatar_preset IN ('male', 'female', 'neutral'));
  END IF;
END
$$;
