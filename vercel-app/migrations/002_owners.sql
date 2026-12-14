BEGIN;
ALTER TABLE products ADD COLUMN IF NOT EXISTS owner_id INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS products_owner_url_idx ON products(owner_id, url);
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_url_key;
COMMIT;
