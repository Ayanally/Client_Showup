-- One4All Cloudflare R2 Media Assets Metadata

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  cafe_id TEXT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  public_url TEXT NOT NULL,
  media_kind TEXT NOT NULL, -- 'dish_photo' | 'category_video' | 'category_poster' | 'general'
  target_type TEXT,         -- 'item' | 'category' | null
  target_id TEXT,
  original_filename TEXT NOT NULL DEFAULT '',
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_media_cafe ON media_assets (cafe_id, created_at);
CREATE INDEX IF NOT EXISTS idx_media_target ON media_assets (cafe_id, target_type, target_id);
