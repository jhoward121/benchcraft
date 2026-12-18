-- BenchCraft Discord OAuth Community Member Profiles & Handle Sync
-- Apply with: cf d1 migrations apply <YOUR_D1_DATABASE_UUID> --dir deploy/cloudflare/migrations

CREATE TABLE IF NOT EXISTS community_users (
  discord_user_id TEXT PRIMARY KEY,
  discord_username TEXT NOT NULL,
  discord_global_name TEXT NOT NULL DEFAULT '',
  display_handle TEXT NOT NULL,
  avatar_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_community_users_handle
  ON community_users(display_handle);
