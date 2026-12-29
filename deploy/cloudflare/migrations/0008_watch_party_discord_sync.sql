-- 0008_watch_party_discord_sync.sql
-- Add Discord ↔ web chat sync tracking columns to watch_parties.
ALTER TABLE watch_parties ADD COLUMN last_discord_message_id TEXT;
ALTER TABLE watch_parties ADD COLUMN last_synced_at TEXT;
