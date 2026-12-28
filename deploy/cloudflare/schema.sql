-- BenchCraft Cloudflare D1 Schema
-- Apply with: cf d1 execute benchcraft-db --file=deploy/cloudflare/schema.sql --remote

CREATE TABLE IF NOT EXISTS topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'Hammer',
  accent_color TEXT NOT NULL DEFAULT '#B45309',
  keywords_json TEXT NOT NULL DEFAULT '[]',
  youtube_channels_json TEXT NOT NULL DEFAULT '[]',
  magazine_feeds_json TEXT NOT NULL DEFAULT '[]',
  news_query TEXT NOT NULL DEFAULT '',
  book_query TEXT NOT NULL DEFAULT '',
  auto_curate INTEGER NOT NULL DEFAULT 1,
  last_curated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS content_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  external_id TEXT NOT NULL UNIQUE,
  topic_id INTEGER NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('youtube', 'news', 'book', 'magazine')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  excerpt TEXT,
  url TEXT NOT NULL,
  embed_url TEXT,
  thumbnail_url TEXT,
  author TEXT NOT NULL DEFAULT 'Editorial Desk',
  publisher TEXT NOT NULL DEFAULT 'BenchCraft Wire',
  published_at TEXT NOT NULL DEFAULT (datetime('now')),
  isbn TEXT,
  duration TEXT,
  keywords_json TEXT NOT NULL DEFAULT '[]',
  detected_entities_json TEXT NOT NULL DEFAULT '[]',
  affiliate_ready INTEGER NOT NULL DEFAULT 0,
  view_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_content_topic ON content_items(topic_id);
CREATE INDEX IF NOT EXISTS idx_content_type ON content_items(content_type);
CREATE INDEX IF NOT EXISTS idx_content_published ON content_items(published_at DESC);

CREATE TABLE IF NOT EXISTS affiliate_offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  merchant TEXT NOT NULL,
  network TEXT NOT NULL,
  destination_url TEXT NOT NULL,
  affiliate_url TEXT NOT NULL,
  image_url TEXT,
  price_label TEXT NOT NULL DEFAULT 'Live Price on Amazon',
  commission_rate REAL NOT NULL DEFAULT 0.06,
  avg_order_value REAL NOT NULL DEFAULT 48.0,
  topic_id INTEGER,
  content_item_id INTEGER,
  keywords_json TEXT NOT NULL DEFAULT '[]',
  match_scope TEXT NOT NULL DEFAULT 'specific' CHECK (match_scope IN ('specific', 'topic_general')),
  auto_generated INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  weight REAL NOT NULL DEFAULT 1.0,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  estimated_revenue REAL NOT NULL DEFAULT 0.0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE SET NULL,
  FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ad_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  advertiser TEXT NOT NULL,
  ad_type TEXT NOT NULL CHECK (ad_type IN ('affiliate', 'third_party_display', 'third_party_native', 'direct_sponsor')),
  network TEXT NOT NULL,
  slot_type TEXT NOT NULL CHECK (slot_type IN ('leaderboard', 'sidebar', 'in_feed', 'under_video', 'inline_article')),
  headline TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  cta_text TEXT NOT NULL DEFAULT 'Shop Now',
  badge_text TEXT NOT NULL DEFAULT 'Sponsored',
  destination_url TEXT NOT NULL,
  tracking_slug TEXT NOT NULL UNIQUE,
  image_url TEXT,
  topic_id INTEGER,
  keywords_json TEXT NOT NULL DEFAULT '[]',
  match_scope TEXT NOT NULL DEFAULT 'topic_general' CHECK (match_scope IN ('specific', 'topic_general', 'network_wide')),
  pricing_model TEXT NOT NULL DEFAULT 'cpa' CHECK (pricing_model IN ('cpm', 'cpc', 'cpa')),
  rate_usd REAL NOT NULL DEFAULT 0.85,
  daily_budget_usd REAL NOT NULL DEFAULT 250.0,
  spent_today_usd REAL NOT NULL DEFAULT 0.0,
  auto_generated INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'optimizing')),
  weight REAL NOT NULL DEFAULT 1.0,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  estimated_revenue REAL NOT NULL DEFAULT 0.0,
  offer_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE SET NULL,
  FOREIGN KEY (offer_id) REFERENCES affiliate_offers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_campaigns_topic ON ad_campaigns(topic_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON ad_campaigns(status);

CREATE TABLE IF NOT EXISTS content_ad_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content_item_id INTEGER NOT NULL,
  campaign_id INTEGER NOT NULL,
  match_type TEXT NOT NULL CHECK (match_type IN ('specific', 'topic_general')),
  relevance_score REAL NOT NULL DEFAULT 50.0,
  matched_keywords_json TEXT NOT NULL DEFAULT '[]',
  reason TEXT NOT NULL DEFAULT '',
  slot_type TEXT NOT NULL DEFAULT 'sidebar',
  rank_order INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(content_item_id, campaign_id),
  FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE,
  FOREIGN KEY (campaign_id) REFERENCES ad_campaigns(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_matches_content ON content_ad_matches(content_item_id);

CREATE TABLE IF NOT EXISTS ad_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id INTEGER,
  offer_id INTEGER,
  content_item_id INTEGER,
  topic_id INTEGER,
  event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click', 'conversion')),
  slot_type TEXT NOT NULL DEFAULT 'in_feed',
  revenue_delta_usd REAL NOT NULL DEFAULT 0.0,
  referrer_path TEXT NOT NULL DEFAULT '/',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_events_created ON ad_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_campaign ON ad_events(campaign_id);

CREATE TABLE IF NOT EXISTS automation_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('scheduled', 'manual', 'new_topic')),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'partial', 'failed')),
  topics_processed INTEGER NOT NULL DEFAULT 0,
  items_curated INTEGER NOT NULL DEFAULT 0,
  affiliates_minted INTEGER NOT NULL DEFAULT 0,
  matches_updated INTEGER NOT NULL DEFAULT 0,
  optimizer_actions INTEGER NOT NULL DEFAULT 0,
  summary_log_json TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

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

CREATE TABLE IF NOT EXISTS community_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  organizer TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  date_confirmed INTEGER NOT NULL DEFAULT 1,
  application_deadline TEXT NOT NULL DEFAULT '',
  venue TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL,
  state_province TEXT NOT NULL,
  country TEXT NOT NULL CHECK (country IN ('US', 'CA')),
  region TEXT NOT NULL DEFAULT '',
  categories_json TEXT NOT NULL DEFAULT '[]',
  event_type TEXT NOT NULL DEFAULT 'indie_craft_market',
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'CAD')),
  booth_fee_min INTEGER,
  booth_fee_max INTEGER,
  booth_fee_summary TEXT NOT NULL DEFAULT '',
  application_fee TEXT NOT NULL DEFAULT '',
  commission_notes TEXT NOT NULL DEFAULT '0% sales commission',
  cost_breakdown_json TEXT NOT NULL DEFAULT '[]',
  inclusions TEXT NOT NULL DEFAULT '',
  emerging_discount TEXT NOT NULL DEFAULT '',
  expected_attendance TEXT NOT NULL DEFAULT '',
  juried INTEGER NOT NULL DEFAULT 1,
  website_url TEXT NOT NULL,
  vendor_apply_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending')),
  submitted_by TEXT,
  submitted_by_discord_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_community_events_dates
  ON community_events(status, start_date ASC);

CREATE INDEX IF NOT EXISTS idx_community_events_country
  ON community_events(country, state_province);

CREATE TABLE IF NOT EXISTS creator_profiles (
  channel_row_id INTEGER PRIMARY KEY,
  owner_discord_user_id TEXT,
  owner_discord_handle TEXT,
  verified_owner INTEGER NOT NULL DEFAULT 0,
  banner_url TEXT NOT NULL DEFAULT '',
  cover_theme TEXT NOT NULL DEFAULT 'workshop_amber',
  tagline TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  location_city TEXT NOT NULL DEFAULT '',
  location_state TEXT NOT NULL DEFAULT '',
  location_country TEXT NOT NULL DEFAULT '',
  shop_name TEXT NOT NULL DEFAULT '',
  craft_specialties_json TEXT NOT NULL DEFAULT '[]',
  open_for_commissions INTEGER NOT NULL DEFAULT 0,
  local_pickup_available INTEGER NOT NULL DEFAULT 0,
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL DEFAULT '',
  shop_url TEXT NOT NULL DEFAULT '',
  social_links_json TEXT NOT NULL DEFAULT '{}',
  business_hours TEXT NOT NULL DEFAULT '',
  gear_tools_json TEXT NOT NULL DEFAULT '[]',
  featured_projects_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (channel_row_id) REFERENCES spotlight_channels(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS creator_claim_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_row_id INTEGER NOT NULL,
  discord_user_id TEXT NOT NULL,
  discord_username TEXT NOT NULL,
  discord_display_handle TEXT NOT NULL,
  discord_avatar_url TEXT,
  contact_email TEXT NOT NULL DEFAULT '',
  proof_note TEXT NOT NULL DEFAULT '',
  verification_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (channel_row_id) REFERENCES spotlight_channels(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_creator_claims_status
  ON creator_claim_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS creator_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_row_id INTEGER NOT NULL,
  author_discord_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_avatar TEXT,
  post_type TEXT NOT NULL DEFAULT 'update',
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  image_url TEXT,
  link_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (channel_row_id) REFERENCES spotlight_channels(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_creator_posts_channel
  ON creator_posts(channel_row_id, created_at DESC, id DESC);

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

CREATE INDEX IF NOT EXISTS idx_watch_party_videos_party ON watch_party_videos(watch_party_id, queue_position);
CREATE INDEX IF NOT EXISTS idx_watch_parties_status ON watch_parties(status, scheduled_start_at);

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

CREATE INDEX IF NOT EXISTS idx_watch_party_chat_party ON watch_party_chat(watch_party_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS page_visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_hash TEXT NOT NULL,
  session_id TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL,
  page_group TEXT NOT NULL DEFAULT 'other',
  referrer_host TEXT NOT NULL DEFAULT 'direct',
  referrer_path TEXT NOT NULL DEFAULT '',
  utm_source TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT '',
  device_type TEXT NOT NULL DEFAULT 'desktop',
  browser TEXT NOT NULL DEFAULT 'Other',
  os TEXT NOT NULL DEFAULT 'Other',
  viewport TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  is_member INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_page_visits_created ON page_visits(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_visits_path ON page_visits(path, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_visits_visitor ON page_visits(visitor_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_visits_group ON page_visits(page_group, created_at DESC);
