-- BenchCraft Community Image Attachments Storage (Discord-authenticated uploads)
-- Apply with: cf d1 migrations apply <YOUR_D1_DATABASE_UUID> --dir deploy/cloudflare/migrations

CREATE TABLE IF NOT EXISTS community_media (
  id TEXT PRIMARY KEY,
  room_id INTEGER NOT NULL,
  message_id INTEGER,
  uploader_discord_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (room_id) REFERENCES community_rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (message_id) REFERENCES community_messages(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_community_media_message
  ON community_media(message_id);
