-- Dedicated KlickKar property inventory.
-- Apply only to the development database after review; this file is not executed by CI.
CREATE TABLE IF NOT EXISTS property_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 180),
  category text NOT NULL CHECK (category IN (
    'Residential Property',
    'Commercial Property',
    'Industrial Property',
    'Farm House',
    'Agricultural Property'
  )),
  location text NOT NULL CHECK (length(trim(location)) BETWEEN 1 AND 240),
  plot_area text,
  built_up_area text,
  asking_price numeric(14,2) CHECK (asking_price IS NULL OR asking_price >= 0),
  availability text NOT NULL DEFAULT 'Available for Sale'
    CHECK (availability = 'Available for Sale'),
  image_url text,
  additional_images jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(additional_images) = 'array'),
  description text NOT NULL DEFAULT '',
  features jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(features) = 'array'),
  is_sample boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES user_accounts(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES user_accounts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS property_listings_public_idx
  ON property_listings(is_published, availability, updated_at DESC);
CREATE INDEX IF NOT EXISTS property_listings_location_idx
  ON property_listings USING gin (to_tsvector('simple', location));
