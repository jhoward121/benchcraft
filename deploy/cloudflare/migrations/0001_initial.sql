-- BenchCraft Cloudflare D1 Initial Migration
-- Apply with: cf d1 migrations apply <YOUR_D1_DATABASE_UUID> --dir deploy/cloudflare/migrations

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
