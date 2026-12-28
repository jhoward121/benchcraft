-- BenchCraft Watch Parties (Discord voice/text relay)
-- Apply with: cf d1 migrations apply <YOUR_D1_DATABASE_UUID> --dir deploy/cloudflare/migrations

CREATE TABLE IF NOT EXISTS watch_parties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  scheduled_start_at TEXT NOT NULL,
  scheduled_end_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'ended', 'cancelled')),
  discord_voice_channel_id TEXT NOT NULL DEFAULT '',
  discord_voice_channel_name TEXT NOT NULL DEFAULT '',
  discord_text_channel_id TEXT NOT NULL DEFAULT '',
  discord_text_channel_name TEXT NOT NULL DEFAULT '',
  video_count INTEGER NOT NULL DEFAULT 0,
  current_video_index INTEGER NOT NULL DEFAULT 0,
  current_video_started_at TEXT,
  created_by_discord_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS watch_party_videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  watch_party_id INTEGER NOT NULL,
  video_id TEXT NOT NULL,
  channel_name TEXT NOT NULL,
  title TEXT NOT NULL,
  thumbnail_url TEXT NOT NULL,
  watch_url TEXT NOT NULL,
  embed_url TEXT NOT NULL,
  duration TEXT,
  published_at TEXT NOT NULL,
  queue_position INTEGER NOT NULL,
  played_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (watch_party_id) REFERENCES watch_parties(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS watch_party_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  watch_party_id INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('web', 'discord', 'system')),
  author_name TEXT NOT NULL,
  author_avatar TEXT,
  author_discord_id TEXT,
  content TEXT NOT NULL,
  discord_message_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (watch_party_id) REFERENCES watch_parties(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_watch_party_videos_party ON watch_party_videos(watch_party_id, queue_position);
CREATE INDEX IF NOT EXISTS idx_watch_parties_status ON watch_parties(status, scheduled_start_at);
CREATE INDEX IF NOT EXISTS idx_watch_party_chat_party ON watch_party_chat(watch_party_id, created_at DESC, id DESC);
