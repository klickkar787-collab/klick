-- Preserve complete application-level quotation, invoice, and payment snapshots.
-- Existing normalized columns remain authoritative for relationships, totals, and status.
-- This migration is additive and does not rewrite or delete existing records.

ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE payment_records
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'quotations_metadata_check'
      AND conrelid = 'public.quotations'::regclass
  ) THEN
    ALTER TABLE quotations
      ADD CONSTRAINT quotations_metadata_check
      CHECK (jsonb_typeof(metadata) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'invoices_metadata_check'
      AND conrelid = 'public.invoices'::regclass
  ) THEN
    ALTER TABLE invoices
      ADD CONSTRAINT invoices_metadata_check
      CHECK (jsonb_typeof(metadata) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payment_records_metadata_check'
      AND conrelid = 'public.payment_records'::regclass
  ) THEN
    ALTER TABLE payment_records
      ADD CONSTRAINT payment_records_metadata_check
      CHECK (jsonb_typeof(metadata) = 'object');
  END IF;
END $$;
