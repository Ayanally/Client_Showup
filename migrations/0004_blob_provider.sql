-- Track Upstash Blob provider and cafe_slug directly in media_assets (non-destructive)

ALTER TABLE media_assets ADD COLUMN cafe_slug TEXT NOT NULL DEFAULT '';
ALTER TABLE media_assets ADD COLUMN storage_provider TEXT NOT NULL DEFAULT 'upstash_blob';

UPDATE media_assets
SET cafe_slug = COALESCE(
  (SELECT slug FROM cafes WHERE cafes.id = media_assets.cafe_id),
  ''
)
WHERE cafe_slug = '';

CREATE INDEX IF NOT EXISTS idx_media_slug ON media_assets (cafe_slug, created_at);
