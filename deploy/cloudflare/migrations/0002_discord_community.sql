-- BenchCraft Bidirectional Discord Community Bridge Migration
-- Apply with: cf d1 migrations apply <YOUR_D1_DATABASE_UUID> --dir deploy/cloudflare/migrations

CREATE TABLE IF NOT EXISTS community_rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  topic_slug TEXT,
  accent_color TEXT NOT NULL DEFAULT '#B45309',
  discord_channel_id TEXT NOT NULL DEFAULT '',
  discord_channel_name TEXT NOT NULL DEFAULT '',
  discord_webhook_url TEXT NOT NULL DEFAULT '',
  discord_webhook_id TEXT NOT NULL DEFAULT '',
  last_discord_message_id TEXT NOT NULL DEFAULT '',
  last_synced_at TEXT,
  sync_enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS community_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('web', 'discord', 'system')),
  author_name TEXT NOT NULL,
  author_avatar TEXT,
  author_badge TEXT NOT NULL DEFAULT 'Maker',
  content TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  discord_message_id TEXT UNIQUE,
  discord_channel_id TEXT,
  discord_author_id TEXT,
  ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (room_id) REFERENCES community_rooms(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_community_messages_room_created
  ON community_messages(room_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_community_messages_discord_id
  ON community_messages(discord_message_id);

INSERT OR IGNORE INTO community_rooms (slug, name, description, topic_slug, accent_color) VALUES
  ('general', 'General Bench Lounge', 'Open makerspace chat synced with the BenchCraft Discord server — share WIP photos, shop questions, and project updates.', NULL, '#B45309'),
  ('woodworking', 'Woodworking Bench', 'Hand planes, joinery layout, lumber selection, jigs, and hardwood finishes.', 'woodworking', '#B45309'),
  ('3d-printing', '3D Printing Lab', 'CoreXY tuning, PETG/ASA settings, functional CAD enclosures, and print troubleshooting.', '3d-printing', '#0F766E'),
  ('crafting', 'Crafting & Studio DIY', 'Deep-pour epoxy, bookbinding, silicone molds, vinyl cutting, and textile craft.', 'crafting', '#BE185D'),
  ('cnc-laser', 'CNC & Laser Bay', 'Feeds and speeds, LightBurn kerf testing, carbide end mills, and Baltic birch builds.', 'cnc-laser', '#1D4ED8'),
  ('electronics', 'Electronics & Shop Tech', 'ESP32 shop automation, soldering tips, sensors, harnesses, and enclosures.', 'electronics', '#6D28D9'),
  ('metal-leather', 'Metal & Leathercraft', 'Veg-tan saddle stitching, edge burnishing, MIG bench frames, and shop metalworking.', 'metal-leather', '#9A3412');
