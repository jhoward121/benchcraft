-- BenchCraft Neon Serverless PostgreSQL Schema
-- Complete parity with D1 + all creator, multi-owner, community, events & suggestion tables

CREATE TABLE IF NOT EXISTS topics (
  id BIGSERIAL PRIMARY KEY,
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
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE TABLE IF NOT EXISTS content_items (
  id BIGSERIAL PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  topic_id BIGINT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('youtube', 'news', 'book', 'magazine')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  excerpt TEXT,
  url TEXT NOT NULL,
  embed_url TEXT,
  thumbnail_url TEXT,
  author TEXT NOT NULL DEFAULT 'Editorial Desk',
  publisher TEXT NOT NULL DEFAULT 'BenchCraft Wire',
  published_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
  isbn TEXT,
  duration TEXT,
  keywords_json TEXT NOT NULL DEFAULT '[]',
  detected_entities_json TEXT NOT NULL DEFAULT '[]',
  affiliate_ready INTEGER NOT NULL DEFAULT 0,
  view_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_content_topic ON content_items(topic_id);
CREATE INDEX IF NOT EXISTS idx_content_type ON content_items(content_type);
CREATE INDEX IF NOT EXISTS idx_content_published ON content_items(published_at DESC);

CREATE TABLE IF NOT EXISTS affiliate_offers (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  merchant TEXT NOT NULL,
  network TEXT NOT NULL,
  destination_url TEXT NOT NULL,
  affiliate_url TEXT NOT NULL,
  image_url TEXT,
  price_label TEXT NOT NULL DEFAULT 'Live Price on Amazon',
  commission_rate DOUBLE PRECISION NOT NULL DEFAULT 0.06,
  avg_order_value DOUBLE PRECISION NOT NULL DEFAULT 48.0,
  topic_id BIGINT REFERENCES topics(id) ON DELETE SET NULL,
  content_item_id BIGINT REFERENCES content_items(id) ON DELETE SET NULL,
  keywords_json TEXT NOT NULL DEFAULT '[]',
  match_scope TEXT NOT NULL DEFAULT 'specific' CHECK (match_scope IN ('specific', 'topic_general')),
  auto_generated INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  estimated_revenue DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE TABLE IF NOT EXISTS ad_campaigns (
  id BIGSERIAL PRIMARY KEY,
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
  topic_id BIGINT REFERENCES topics(id) ON DELETE SET NULL,
  keywords_json TEXT NOT NULL DEFAULT '[]',
  match_scope TEXT NOT NULL DEFAULT 'topic_general' CHECK (match_scope IN ('specific', 'topic_general', 'network_wide')),
  pricing_model TEXT NOT NULL DEFAULT 'cpa' CHECK (pricing_model IN ('cpm', 'cpc', 'cpa')),
  rate_usd DOUBLE PRECISION NOT NULL DEFAULT 0.85,
  daily_budget_usd DOUBLE PRECISION NOT NULL DEFAULT 250.0,
  spent_today_usd DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  auto_generated INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'optimizing')),
  weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  estimated_revenue DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  offer_id BIGINT REFERENCES affiliate_offers(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_campaigns_topic ON ad_campaigns(topic_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON ad_campaigns(status);

CREATE TABLE IF NOT EXISTS content_ad_matches (
  id BIGSERIAL PRIMARY KEY,
  content_item_id BIGINT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  campaign_id BIGINT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  match_type TEXT NOT NULL CHECK (match_type IN ('specific', 'topic_general')),
  relevance_score DOUBLE PRECISION NOT NULL DEFAULT 50.0,
  matched_keywords_json TEXT NOT NULL DEFAULT '[]',
  reason TEXT NOT NULL DEFAULT '',
  slot_type TEXT NOT NULL DEFAULT 'sidebar',
  rank_order INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
  UNIQUE(content_item_id, campaign_id)
);

CREATE INDEX IF NOT EXISTS idx_matches_content ON content_ad_matches(content_item_id);

CREATE TABLE IF NOT EXISTS ad_events (
  id BIGSERIAL PRIMARY KEY,
  campaign_id BIGINT,
  offer_id BIGINT,
  content_item_id BIGINT,
  topic_id BIGINT,
  event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click', 'conversion')),
  slot_type TEXT NOT NULL DEFAULT 'in_feed',
  revenue_delta_usd DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  referrer_path TEXT NOT NULL DEFAULT '/',
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_events_created ON ad_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_campaign ON ad_events(campaign_id);

CREATE TABLE IF NOT EXISTS automation_runs (
  id BIGSERIAL PRIMARY KEY,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('scheduled', 'manual', 'new_topic')),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'partial', 'failed')),
  topics_processed INTEGER NOT NULL DEFAULT 0,
  items_curated INTEGER NOT NULL DEFAULT 0,
  affiliates_minted INTEGER NOT NULL DEFAULT 0,
  matches_updated INTEGER NOT NULL DEFAULT 0,
  optimizer_actions INTEGER NOT NULL DEFAULT 0,
  summary_log_json TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE TABLE IF NOT EXISTS community_rooms (
  id BIGSERIAL PRIMARY KEY,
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
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE TABLE IF NOT EXISTS community_messages (
  id BIGSERIAL PRIMARY KEY,
  room_id BIGINT NOT NULL REFERENCES community_rooms(id) ON DELETE CASCADE,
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
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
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
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_community_users_handle
  ON community_users(display_handle);

CREATE TABLE IF NOT EXISTS spotlight_channels (
  id BIGSERIAL PRIMARY KEY,
  channel_id TEXT NOT NULL UNIQUE,
  handle TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  topic_slug TEXT,
  avatar_url TEXT,
  channel_url TEXT NOT NULL,
  uploads_playlist_id TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_spotlight_channels_lower_name
  ON spotlight_channels(LOWER(name));

CREATE TABLE IF NOT EXISTS spotlight_videos (
  id BIGSERIAL PRIMARY KEY,
  video_id TEXT NOT NULL UNIQUE,
  channel_row_id BIGINT NOT NULL REFERENCES spotlight_channels(id) ON DELETE CASCADE,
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
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_spotlight_videos_live
  ON spotlight_videos(live_status, scheduled_start_at, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_spotlight_videos_channel
  ON spotlight_videos(channel_row_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_spotlight_videos_channel_status
  ON spotlight_videos(channel_row_id, live_status);

CREATE TABLE IF NOT EXISTS community_media (
  id TEXT PRIMARY KEY,
  room_id BIGINT NOT NULL REFERENCES community_rooms(id) ON DELETE CASCADE,
  message_id BIGINT REFERENCES community_messages(id) ON DELETE CASCADE,
  uploader_discord_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_community_media_message
  ON community_media(message_id);

CREATE TABLE IF NOT EXISTS community_events (
  id BIGSERIAL PRIMARY KEY,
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
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_community_events_dates
  ON community_events(status, start_date ASC);
CREATE INDEX IF NOT EXISTS idx_community_events_country
  ON community_events(country, state_province);

CREATE TABLE IF NOT EXISTS creator_profiles (
  channel_row_id BIGINT PRIMARY KEY REFERENCES spotlight_channels(id) ON DELETE CASCADE,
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
  updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE TABLE IF NOT EXISTS creator_channel_owners (
  channel_row_id BIGINT NOT NULL REFERENCES spotlight_channels(id) ON DELETE CASCADE,
  discord_user_id TEXT NOT NULL,
  discord_handle TEXT NOT NULL DEFAULT '',
  added_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
  PRIMARY KEY (channel_row_id, discord_user_id)
);

CREATE INDEX IF NOT EXISTS idx_creator_channel_owners_user
  ON creator_channel_owners(discord_user_id);

CREATE TABLE IF NOT EXISTS creator_claim_requests (
  id BIGSERIAL PRIMARY KEY,
  channel_row_id BIGINT NOT NULL REFERENCES spotlight_channels(id) ON DELETE CASCADE,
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
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_creator_claims_status
  ON creator_claim_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS creator_posts (
  id BIGSERIAL PRIMARY KEY,
  channel_row_id BIGINT NOT NULL REFERENCES spotlight_channels(id) ON DELETE CASCADE,
  author_discord_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_avatar TEXT,
  post_type TEXT NOT NULL DEFAULT 'update',
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  image_url TEXT,
  link_url TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_creator_posts_channel
  ON creator_posts(channel_row_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS channel_suggestions (
  id BIGSERIAL PRIMARY KEY,
  channel_input TEXT NOT NULL,
  topic_slug TEXT,
  submitted_by TEXT NOT NULL DEFAULT '',
  contact_info TEXT NOT NULL DEFAULT '',
  is_owner INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  added_channel_id BIGINT,
  admin_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_channel_suggestions_status
  ON channel_suggestions(status, created_at DESC);

CREATE TABLE IF NOT EXISTS page_visits (
  id BIGSERIAL PRIMARY KEY,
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
  created_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);

CREATE INDEX IF NOT EXISTS idx_page_visits_created
  ON page_visits(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_visits_path
  ON page_visits(path, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_visits_visitor
  ON page_visits(visitor_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_visits_group
  ON page_visits(page_group, created_at DESC);
