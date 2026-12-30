-- One4All Multi-Tenant D1 Schema (SQLite)

CREATE TABLE IF NOT EXISTS cafes (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT 'Stop paying the wait tax.',
  google_place_id TEXT DEFAULT '',
  whatsapp_number TEXT DEFAULT '',
  admin_password_hash TEXT NOT NULL,
  booking_enabled INTEGER NOT NULL DEFAULT 0,
  nutrition_enabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  cafe_id TEXT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  italic_subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  section_label TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  video_duration_label TEXT NOT NULL DEFAULT '0:12',
  poster_url TEXT NOT NULL DEFAULT '',
  default_item_id TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (cafe_id, slug)
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  cafe_id TEXT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  is_available INTEGER NOT NULL DEFAULT 1,
  is_bestseller INTEGER NOT NULL DEFAULT 0,
  is_chef_special INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  serving_size TEXT NOT NULL DEFAULT '',
  nutrition_json TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  cafe_id TEXT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  short_code TEXT NOT NULL,
  table_label TEXT,
  items_json TEXT NOT NULL,
  ratings_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  rated_at TEXT
);

CREATE TABLE IF NOT EXISTS private_feedback (
  id TEXT PRIMARY KEY,
  cafe_id TEXT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  session_id TEXT,
  guest_name TEXT,
  guest_contact TEXT,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cafe_id TEXT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  table_label TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS client_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cafe_slug TEXT,
  message TEXT NOT NULL,
  stack TEXT,
  url TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reservations (
  id TEXT PRIMARY KEY,
  cafe_id TEXT NOT NULL REFERENCES cafes(id) ON DELETE CASCADE,
  guest_name TEXT NOT NULL,
  guest_phone TEXT,
  party_size INTEGER NOT NULL,
  reservation_date TEXT NOT NULL,
  slot_time TEXT NOT NULL,
  seating TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_categories_cafe ON categories (cafe_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_items_cafe_cat ON items (cafe_id, category_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_sessions_cafe_created ON sessions (cafe_id, created_at);
CREATE INDEX IF NOT EXISTS idx_events_cafe_type ON analytics_events (cafe_id, event_type, created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_cafe ON private_feedback (cafe_id, created_at);
