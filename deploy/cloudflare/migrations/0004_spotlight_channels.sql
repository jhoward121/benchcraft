-- BenchCraft Saved Creator Channels, Homepage Spotlight & Live/Scheduled Feed
-- Apply with: cf d1 migrations apply <YOUR_D1_DATABASE_UUID> --dir deploy/cloudflare/migrations

CREATE TABLE IF NOT EXISTS spotlight_channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id TEXT NOT NULL UNIQUE,
  handle TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  topic_slug TEXT,
  avatar_url TEXT,
  channel_url TEXT NOT NULL,
  uploads_playlist_id TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS spotlight_videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL UNIQUE,
  channel_row_id INTEGER NOT NULL,
  channel_name TEXT NOT NULL,
  channel_avatar TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT NOT NULL,
  watch_url TEXT NOT NULL,
  embed_url TEXT NOT NULL,
  live_status TEXT NOT NULL DEFAULT 'none' CHECK (live_status IN ('live', 'upcoming', 'none')),
  scheduled_start_at TEXT,
  actual_start_at TEXT,
  concurrent_viewers INTEGER,
  duration TEXT,
  published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (channel_row_id) REFERENCES spotlight_channels(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spotlight_videos_live
  ON spotlight_videos(live_status, scheduled_start_at, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_spotlight_videos_channel
  ON spotlight_videos(channel_row_id, published_at DESC);

INSERT OR IGNORE INTO spotlight_channels (channel_id, handle, name, topic_slug, channel_url, uploads_playlist_id, enabled) VALUES
  ('UCj4SLNED1DiNPHComZTCbzw', '@RexKrueger', 'Rex Krueger', 'woodworking', 'https://www.youtube.com/channel/UCj4SLNED1DiNPHComZTCbzw', 'UUj4SLNED1DiNPHComZTCbzw', 1),
  ('UCc3EpWncNq5QL0QhwUNQb7w', '@Paul.Sellers', 'Paul Sellers', 'woodworking', 'https://www.youtube.com/channel/UCc3EpWncNq5QL0QhwUNQb7w', 'UUc3EpWncNq5QL0QhwUNQb7w', 1),
  ('UCiczXkzohfZtmEO6PYzohKQ', '@CNCKitchen', 'CNC Kitchen', '3d-printing', 'https://www.youtube.com/channel/UCiczXkzohfZtmEO6PYzohKQ', 'UUiczXkzohfZtmEO6PYzohKQ', 1),
  ('UCxQbYGpbdrh-b2ND-AfIybg', '@MakersMuse', 'Maker''s Muse', '3d-printing', 'https://www.youtube.com/channel/UCxQbYGpbdrh-b2ND-AfIybg', 'UUxQbYGpbdrh-b2ND-AfIybg', 1),
  ('UChtY6O8Ahw2cz05PS2GhUbg', '@Make', 'Make: Magazine', 'crafting', 'https://www.youtube.com/channel/UChtY6O8Ahw2cz05PS2GhUbg', 'UUhtY6O8Ahw2cz05PS2GhUbg', 1);
