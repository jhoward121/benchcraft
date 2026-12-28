import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import {
  db,
  ensureWatchPartySyncMigration,
  getSettings,
  initSchema,
  mapAffiliateOfferRow,
  mapAutomationRunRow,
  mapCampaignRow,
  mapContentRow,
  mapTopicRow,
  saveSettings,
} from './db.js';
import { seedDatabaseIfEmpty } from './seed.js';
import { ensureCraftRelevanceMigration } from './services/contentCurator.js';
import {
  buildMerchantAffiliateLink,
  formatCompliantCta,
  formatCompliantPriceLabel,
  refreshAllAffiliateLinks,
  runAutoAffiliateCreation,
} from './services/affiliateEngine.js';
import {
  checkAdminRequest,
  clearAdminSessionCookie,
  getAdminUsername,
  isAuthRequired,
  requireAdminAuth,
  setAdminSessionCookie,
  verifyLoginCredentials,
} from './services/auth.js';
import {
  getMatchedAdsForContent,
  recomputeContextualMatches,
  recordAdEvent,
  runAdYieldOptimizer,
  selectSlotAds,
} from './services/adManager.js';
import { slugify } from './services/keywordExtractor.js';
import {
  buildSmartBookQuery,
  buildSmartNewsQuery,
  isPlaceholderAffiliateId,
  pickDefaultHighTrafficYouTubeChannels,
  pickDefaultMagazineFeeds,
} from './services/topicSmartUtils.js';
import {
  getSchedulerStatus,
  runAutomationPipeline,
  startAutomationScheduler,
} from './services/scheduler.js';
import { MAKER_TOOLS, TOOL_BY_SLUG } from './data/toolsCatalog.js';
import { DOC_GUIDES } from './data/docsCatalog.js';
import { registerDiscordCommunityRoutes } from './services/discordCommunity.js';
import { registerSpotlightChannelRoutes } from './services/spotlightChannels.js';
import { registerWatchPartyRoutes } from './services/watchParties.js';
import { getCreatorRouteSlug } from './services/youtubeSpotlightUtils.js';
import type { AdSlotType, AppSettings } from './types.js';

// Bootstrap database schema & initial makerspace catalog
initSchema();
seedDatabaseIfEmpty();
ensureCraftRelevanceMigration();
ensureWatchPartySyncMigration();

const app = express();
app.use(cors());
app.use(express.json({ limit: '3mb' }));
registerDiscordCommunityRoutes(app);
registerSpotlightChannelRoutes(app);
registerWatchPartyRoutes(app);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'BenchCraft Automation API',
    authProtected: isAuthRequired(),
    scheduler: getSchedulerStatus(),
    timestamp: new Date().toISOString(),
  });
});

// ============================================================
// OWNER STUDIO AUTHENTICATION
// ============================================================
app.get('/api/auth/status', (req, res) => {
  res.json(checkAdminRequest(req));
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body as { username?: string; password?: string };
  if (!isAuthRequired()) {
    res.json({ ok: true, authRequired: false, authenticated: true, username: getAdminUsername() });
    return;
  }
  if (!password || !verifyLoginCredentials(username || getAdminUsername(), password)) {
    res.status(401).json({ error: 'Invalid owner credentials.' });
    return;
  }
  const user = (username || getAdminUsername()).trim();
  setAdminSessionCookie(res, user);
  res.json({ ok: true, authRequired: true, authenticated: true, username: user });
});

app.post('/api/auth/logout', (_req, res) => {
  clearAdminSessionCookie(res);
  res.json({ ok: true });
});

// ============================================================
// PUBLIC CONTACT FORM & PRE-APPROVAL COMPLIANCE CHECKS
// ============================================================
app.post('/api/contact', (req, res) => {
  const { name, email, category, message } = req.body as {
    name?: string;
    email?: string;
    category?: string;
    message?: string;
  };
  if (!name?.trim() || !email?.trim() || !email.includes('@') || !message?.trim()) {
    res.status(400).json({ error: 'Please provide your name, a valid email address, and a message.' });
    return;
  }
  db.prepare(
    `INSERT INTO contact_messages (name, email, category, message) VALUES (?, ?, ?, ?)`
  ).run(name.trim(), email.trim(), (category || 'general').trim(), message.trim().slice(0, 4000));
  res.status(201).json({ ok: true, message: 'Thank you — your message has been received by the BenchCraft editorial desk.' });
});

app.get('/api/compliance/readiness', requireAdminAuth, (_req, res) => {
  const settings = getSettings();
  const amazonStaticPrices = (
    db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM affiliate_offers
         WHERE LOWER(merchant) LIKE '%amazon%' AND price_label LIKE '%$%'`
      )
      .get() as { cnt: number }
  ).cnt;
  const totalContent = (
    db.prepare('SELECT COUNT(*) AS cnt FROM content_items').get() as { cnt: number }
  ).cnt;
  const hasAmazonTag = !isPlaceholderAffiliateId(settings.amazonAffiliateTag);
  const hasAwinId = !isPlaceholderAffiliateId(settings.awinAffiliateId);
  const activeAffiliatePrograms: string[] = [];
  if (hasAwinId) activeAffiliatePrograms.push(`NorthSky Supply / Awin (${settings.awinAffiliateId})`);
  if (hasAmazonTag) activeAffiliatePrograms.push(`Amazon Associates (${settings.amazonAffiliateTag})`);
  const customTagsSet = hasAmazonTag && hasAwinId;

  res.json({
    checks: [
      {
        id: 'trust_pages',
        label: 'Mandatory Trust Pages (/about, /contact, /privacy-policy, /affiliate-disclosure, /terms)',
        status: 'pass',
        detail: 'All five AdSense & FTC trust pages are live and linked in the public footer.',
      },
      {
        id: 'amazon_disclosure',
        label: 'Amazon Associates Verbatim Disclosure',
        status: settings.ftcDisclosureEnabled ? 'pass' : 'warn',
        detail: settings.ftcDisclosureEnabled
          ? 'Exact required statement ("As an Amazon Associate I earn from qualifying purchases.") is rendered site-wide.'
          : 'Enable FTC Affiliate Disclosure in Settings before applying to Amazon Associates.',
      },
      {
        id: 'amazon_no_static_prices',
        label: 'Amazon Operating Agreement — Zero Static Hardcoded Prices',
        status: amazonStaticPrices === 0 ? 'pass' : 'warn',
        detail:
          amazonStaticPrices === 0
            ? 'All Amazon affiliate cards use PA-API-safe "Check Price on Amazon" CTAs.'
            : `${amazonStaticPrices} Amazon offer(s) still contain static dollar amounts; click Save Settings to normalize.`,
      },
      {
        id: 'seo_ads_txt',
        label: 'Machine Endpoints (/ads.txt, /robots.txt, /sitemap.xml)',
        status: 'pass',
        detail: settings.adsenseClientId
          ? `/ads.txt serving active Google AdSense record for ${settings.adsenseClientId}.`
          : '/ads.txt, /robots.txt, and dynamic /sitemap.xml are live (add your AdSense ca-pub ID to activate /ads.txt).',
      },
      {
        id: 'studio_auth',
        label: 'Owner Studio & Admin API Protection',
        status: isAuthRequired() ? 'pass' : 'warn',
        detail: isAuthRequired()
          ? 'ADMIN_PASSWORD is active — /studio and admin APIs require signed session cookie or Bearer token.'
          : 'Running in open local dev mode. Set ADMIN_PASSWORD in .env (or enable Cloudflare Access) before public launch.',
      },
      {
        id: 'network_ids',
        label: 'Live Approved Affiliate IDs Configured',
        status: customTagsSet ? 'pass' : 'warn',
        detail: customTagsSet
          ? `Active approved programs: ${activeAffiliatePrograms.join(' + ')}.${settings.adsenseClientId ? ` AdSense: ${settings.adsenseClientId}.` : ' (AdSense & additional networks optional while growing traffic.)'}`
          : 'Configure your approved NorthSky Supply (Awin) and Amazon Associates IDs below.',
      },
      {
        id: 'content_inventory',
        label: 'Curated Content & Editorial Inventory',
        status: totalContent >= 20 ? 'pass' : 'warn',
        detail: `${totalContent} multi-format items indexed in /sitemap.xml. Pair with 15–25 original maker guides before applying to Google AdSense.`,
      },
    ],
  });
});

// ============================================================
// TOPICS & DYNAMIC MAKERSPACE DISCOVERY
// ============================================================
app.get('/api/topics', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT t.*, COUNT(c.id) AS item_count
       FROM topics t
       LEFT JOIN content_items c ON c.topic_id = t.id
       GROUP BY t.id
       ORDER BY t.id ASC`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ topics: rows.map(mapTopicRow) });
});

app.post('/api/topics', async (req, res) => {
  try {
    const { name, description, accentColor, keywords, youtubeChannels, magazineFeeds } = req.body as {
      name?: string;
      description?: string;
      accentColor?: string;
      keywords?: string[] | string;
      youtubeChannels?: Array<{ name: string; channelId: string }>;
      magazineFeeds?: Array<{ name: string; url: string }>;
    };

    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Topic name is required.' });
      return;
    }

    const cleanName = name.trim();
    const slug = slugify(cleanName);
    const existing = db.prepare('SELECT id FROM topics WHERE slug = ?').get(slug) as
      | { id: number }
      | undefined;
    if (existing) {
      res.status(409).json({ error: `Topic "${cleanName}" already exists.` });
      return;
    }

    const parsedKeywords = Array.isArray(keywords)
      ? keywords.map((k) => k.trim()).filter(Boolean)
      : typeof keywords === 'string'
        ? keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
        : [cleanName.toLowerCase(), 'makerspace', 'workshop', 'tools', 'diy'];

    const defaultMagFeeds =
      magazineFeeds && magazineFeeds.length > 0
        ? magazineFeeds
        : pickDefaultMagazineFeeds(cleanName, parsedKeywords);

    const insertRes = db
      .prepare(
        `INSERT INTO topics (
          slug, name, description, icon, accent_color, keywords_json,
          youtube_channels_json, magazine_feeds_json, news_query, book_query, auto_curate
        ) VALUES (?, ?, ?, 'Sparkles', ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        slug,
        cleanName,
        description?.trim() ||
          `Automated makerspace curation & contextual monetization hub for ${cleanName}.`,
        accentColor || '#B45309',
        JSON.stringify(parsedKeywords),
        JSON.stringify(
          youtubeChannels && youtubeChannels.length > 0
            ? youtubeChannels
            : pickDefaultHighTrafficYouTubeChannels(cleanName, parsedKeywords)
        ),
        JSON.stringify(defaultMagFeeds),
        buildSmartNewsQuery(cleanName, parsedKeywords),
        buildSmartBookQuery(cleanName, parsedKeywords)
      );

    const topicId = Number(insertRes.lastInsertRowid);

    // Immediately trigger the 5-stage automation pipeline for this new makerspace topic!
    const automationRun = await runAutomationPipeline({
      triggerType: 'new_topic',
      topicId,
    });

    const row = db
      .prepare(
        `SELECT t.*, COUNT(c.id) AS item_count
         FROM topics t
         LEFT JOIN content_items c ON c.topic_id = t.id
         WHERE t.id = ?
         GROUP BY t.id`
      )
      .get(topicId) as Record<string, unknown>;

    res.status(201).json({
      topic: mapTopicRow(row),
      automationRun,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to create topic',
    });
  }
});

app.patch('/api/topics/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  const { autoCurate, keywords, newsQuery, bookQuery } = req.body as {
    autoCurate?: boolean;
    keywords?: string[];
    newsQuery?: string;
    bookQuery?: string;
  };
  const existing = db.prepare('SELECT * FROM topics WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Topic not found' });
    return;
  }
  db.prepare(
    `UPDATE topics
     SET auto_curate = COALESCE(?, auto_curate),
         keywords_json = COALESCE(?, keywords_json),
         news_query = COALESCE(?, news_query),
         book_query = COALESCE(?, book_query)
     WHERE id = ?`
  ).run(
    autoCurate !== undefined ? (autoCurate ? 1 : 0) : null,
    keywords ? JSON.stringify(keywords) : null,
    newsQuery ?? null,
    bookQuery ?? null,
    id
  );
  const updated = db
    .prepare(
      `SELECT t.*, COUNT(c.id) AS item_count
       FROM topics t
       LEFT JOIN content_items c ON c.topic_id = t.id
       WHERE t.id = ?
       GROUP BY t.id`
    )
    .get(id) as Record<string, unknown>;
  res.json({ topic: mapTopicRow(updated) });
});

app.delete('/api/topics/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, slug, name FROM topics WHERE id = ?')
    .get(id) as { id: number; slug: string; name: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Topic not found' });
    return;
  }

  const totalRow = db.prepare('SELECT COUNT(*) AS cnt FROM topics').get() as { cnt: number };
  if (Number(totalRow?.cnt || 0) <= 1) {
    res.status(400).json({ error: 'Cannot remove the last remaining topic. Add another topic first.' });
    return;
  }

  const itemCountRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM content_items WHERE topic_id = ?')
    .get(id) as { cnt: number };
  const deletedItemsCount = Number(itemCountRow?.cnt || 0);

  db.prepare(
    'DELETE FROM content_ad_matches WHERE content_item_id IN (SELECT id FROM content_items WHERE topic_id = ?)'
  ).run(id);
  db.prepare('UPDATE affiliate_offers SET topic_id = NULL, content_item_id = NULL WHERE topic_id = ?').run(id);
  db.prepare(
    'UPDATE affiliate_offers SET content_item_id = NULL WHERE content_item_id IN (SELECT id FROM content_items WHERE topic_id = ?)'
  ).run(id);
  db.prepare('UPDATE ad_campaigns SET topic_id = NULL WHERE topic_id = ?').run(id);
  db.prepare('DELETE FROM content_items WHERE topic_id = ?').run(id);
  db.prepare('UPDATE spotlight_channels SET topic_slug = NULL WHERE topic_slug = ?').run(existing.slug);
  db.prepare('UPDATE community_rooms SET topic_slug = NULL WHERE topic_slug = ?').run(existing.slug);
  db.prepare('DELETE FROM topics WHERE id = ?').run(id);

  res.json({
    ok: true,
    deletedId: id,
    deletedSlug: existing.slug,
    deletedName: existing.name,
    deletedItemsCount,
  });
});

// ============================================================
// CURATED CONTENT FEED & DETAIL (WITH MATCHED CONTEXTUAL ADS)
// ============================================================
app.get('/api/content', (req, res) => {
  const topicSlug = typeof req.query.topic === 'string' ? req.query.topic : '';
  const type = typeof req.query.type === 'string' ? req.query.type : '';
  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const isFrontpage = req.query.frontpage === '1' && (!topicSlug || topicSlug === 'all');
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 60)));

  const where: string[] = [];
  const params: Array<string | number> = [];

  if (topicSlug && topicSlug !== 'all') {
    where.push('t.slug = ?');
    params.push(topicSlug);
  }

  // On the front page, never duplicate Spotlight channel videos into the article/news section below
  if (isFrontpage) {
    where.push(
      `NOT (c.content_type = 'youtube' AND (EXISTS (SELECT 1 FROM spotlight_videos sv WHERE ('yt-' || sv.video_id) = c.external_id) OR LOWER(c.author) IN (SELECT LOWER(name) FROM spotlight_channels)))`
    );
    where.push(
      `LOWER(c.publisher) NOT IN ('pei private equity', 'mealey''s', 'los alamos reporter', 'south oc beaches', 'patch', 'car and driver', 'capeandislands.org')`
    );
  }

  if (type === 'editorial') {
    where.push(`(c.external_id LIKE 'editorial-%' OR c.publisher = 'BenchCraft Editorial')`);
  } else if (type === 'current_news') {
    where.push(
      `(c.content_type = 'news' OR (c.content_type = 'magazine' AND c.external_id NOT LIKE 'editorial-%' AND c.publisher != 'BenchCraft Editorial'))`
    );
  } else if (type && type !== 'all') {
    where.push('c.content_type = ?');
    params.push(type);
  } else if (isFrontpage && !search) {
    // Default frontpage mix: actual current news, high-traffic trade press & high-traffic non-Spotlight videos
    where.push(
      `(c.content_type IN ('youtube', 'news') OR (c.content_type = 'magazine' AND c.external_id NOT LIKE 'editorial-%' AND c.publisher != 'BenchCraft Editorial'))`
    );
  }
  if (search) {
    where.push('(c.title LIKE ? OR c.summary LIKE ? OR c.keywords_json LIKE ? OR c.author LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const sql = `
    SELECT c.*, t.name AS topic_name, t.slug AS topic_slug, t.accent_color AS topic_accent
    FROM content_items c
    JOIN topics t ON t.id = c.topic_id
    ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY
      ${isFrontpage ? 'c.published_at DESC, c.id DESC' : `CASE WHEN c.external_id LIKE 'seed-%' THEN 1 ELSE 0 END, CASE WHEN c.thumbnail_url IS NOT NULL THEN 0 ELSE 1 END, c.published_at DESC, c.id DESC`}
    LIMIT ?
  `;
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  const items = rows.map(mapContentRow);
  const matchMap = getMatchedAdsForContent(items.map((i) => i.id));
  for (const item of items) {
    item.matchedAds = matchMap.get(item.id) || [];
  }

  // Prevent caching of front page feed - always serve fresh content
  if (isFrontpage) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  }

  // Also return topic-aware third-party & native slot ads for feed injection
  const topicId =
    topicSlug && topicSlug !== 'all'
      ? (
          db.prepare('SELECT id FROM topics WHERE slug = ?').get(topicSlug) as
            | { id: number }
            | undefined
        )?.id ?? null
      : null;

  const settings = getSettings();
  const leaderboardAds = selectSlotAds({ slotType: 'leaderboard', topicId, limit: 1 });
  const inFeedAds = selectSlotAds({ slotType: 'in_feed', topicId, limit: 4 });
  const sidebarAds = selectSlotAds({ slotType: 'sidebar', topicId, limit: 3 });

  res.json({
    items,
    slots: {
      leaderboard: leaderboardAds[0] || null,
      inFeed: inFeedAds,
      sidebar: sidebarAds,
      inFeedFrequency: settings.inFeedAdFrequency,
    },
    compliance: {
      ftcDisclosureEnabled: settings.ftcDisclosureEnabled,
      adsenseClientId: settings.adsenseClientId,
      thirdPartyMode: settings.thirdPartyMode,
    },
  });
});

app.get('/api/content/:id', (req, res) => {
  const id = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT c.*, t.name AS topic_name, t.slug AS topic_slug, t.accent_color AS topic_accent
       FROM content_items c
       JOIN topics t ON t.id = c.topic_id
       WHERE c.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Content item not found' });
    return;
  }

  db.prepare('UPDATE content_items SET view_count = view_count + 1 WHERE id = ?').run(id);
  const item = mapContentRow(row);
  item.viewCount += 1;
  item.matchedAds = getMatchedAdsForContent([item.id]).get(item.id) || [];

  const relatedRows = db
    .prepare(
      `SELECT c.*, t.name AS topic_name, t.slug AS topic_slug, t.accent_color AS topic_accent
       FROM content_items c
       JOIN topics t ON t.id = c.topic_id
       WHERE c.id != ?
       ORDER BY
         CASE WHEN c.topic_id = ? THEN 0 ELSE 1 END,
         CASE WHEN c.content_type = ? THEN 0 ELSE 1 END,
         c.published_at DESC
       LIMIT 6`
    )
    .all(item.id, item.topicId, item.contentType) as Array<Record<string, unknown>>;
  const related = relatedRows.map(mapContentRow);
  const relMatches = getMatchedAdsForContent(related.map((r) => r.id));
  for (const r of related) {
    r.matchedAds = relMatches.get(r.id) || [];
  }

  const sidebarAds = selectSlotAds({ slotType: 'sidebar', topicId: item.topicId, limit: 2 });
  const settings = getSettings();

  res.json({
    item,
    related,
    sidebarAds,
    compliance: {
      ftcDisclosureEnabled: settings.ftcDisclosureEnabled,
    },
  });
});

// ============================================================
// AFFILIATE FACTORY & CLOAKED REDIRECT (/go/:slug)
// ============================================================
app.get('/api/affiliates', requireAdminAuth, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT o.*, t.name AS topic_name
       FROM affiliate_offers o
       LEFT JOIN topics t ON t.id = o.topic_id
       ORDER BY o.estimated_revenue DESC, o.id DESC`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ offers: rows.map(mapAffiliateOfferRow) });
});

app.post('/api/affiliates/auto-mint', requireAdminAuth, (_req, res) => {
  const minted = runAutoAffiliateCreation();
  const matched = recomputeContextualMatches();
  res.json({
    affiliatesMinted: minted.affiliatesMinted,
    matchesUpdated: matched.matchesUpdated,
    notes: [...minted.notes, ...matched.notes],
  });
});

app.post('/api/affiliates', requireAdminAuth, (req, res) => {
  try {
    const {
      title,
      description,
      merchant,
      searchQuery,
      priceLabel,
      commissionRate,
      avgOrderValue,
      topicId,
      keywords,
      matchScope,
    } = req.body as {
      title?: string;
      description?: string;
      merchant?: string;
      searchQuery?: string;
      priceLabel?: string;
      commissionRate?: number;
      avgOrderValue?: number;
      topicId?: number | null;
      keywords?: string[] | string;
      matchScope?: 'specific' | 'topic_general';
    };

    if (!title?.trim()) {
      res.status(400).json({ error: 'Offer title is required' });
      return;
    }

    const settings = getSettings();
    const slug = `${slugify(title)}-${Math.random().toString(36).slice(2, 6)}`;
    const built = buildMerchantAffiliateLink(
      merchant || 'NorthSky Supply',
      searchQuery || title,
      settings,
      slug
    );
    const kwList = Array.isArray(keywords)
      ? keywords
      : typeof keywords === 'string'
        ? keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
        : [title.toLowerCase()];

    const rate = Number(commissionRate || 0.06);
    const aov = Number(avgOrderValue || 65);
    const safePriceLabel = formatCompliantPriceLabel(
      built.merchant,
      built.matchedPrice || priceLabel || 'Shop NorthSky Supply'
    );
    const safeCta = formatCompliantCta(built.merchant, 'tool', safePriceLabel);

    const offerRes = db
      .prepare(
        `INSERT INTO affiliate_offers (
          slug, title, description, merchant, network, destination_url, affiliate_url,
          price_label, commission_rate, avg_order_value, topic_id, keywords_json,
          match_scope, auto_generated, status, weight
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', 1.1)`
      )
      .run(
        slug,
        title.trim(),
        description?.trim() || `Curated makerspace gear via ${built.merchant}.`,
        built.merchant,
        built.network,
        built.destinationUrl,
        built.affiliateUrl,
        safePriceLabel,
        rate,
        aov,
        topicId ?? null,
        JSON.stringify(kwList),
        matchScope || 'specific'
      );

    const offerId = Number(offerRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO ad_campaigns (
        name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
        destination_url, tracking_slug, topic_id, keywords_json, match_scope, pricing_model,
        rate_usd, daily_budget_usd, auto_generated, status, weight, offer_id
      ) VALUES (?, ?, 'affiliate', ?, 'sidebar', ?, ?, ?, 'Affiliate Pick', ?, ?, ?, ?, ?, 'cpa', ?, 300, 0, 'active', 1.1, ?)`
    ).run(
      `Affiliate: ${title.trim()}`,
      built.merchant,
      built.network,
      title.trim(),
      description?.trim() || `Recommended makerspace tool from ${built.merchant}.`,
      safeCta,
      built.affiliateUrl,
      `aff-${slug}`,
      topicId ?? null,
      JSON.stringify(kwList),
      matchScope || 'specific',
      Number((aov * rate).toFixed(2)),
      offerId
    );

    recomputeContextualMatches();
    const row = db
      .prepare(
        `SELECT o.*, t.name AS topic_name FROM affiliate_offers o LEFT JOIN topics t ON t.id = o.topic_id WHERE o.id = ?`
      )
      .get(offerId) as Record<string, unknown>;
    res.status(201).json({ offer: mapAffiliateOfferRow(row) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create offer' });
  }
});

// Cloaked affiliate & ad tracking redirector (/go/:slug)
app.get('/go/:slug', (req, res) => {
  const slug = String(req.params.slug || '');
  const contentItemId = req.query.cid ? Number(req.query.cid) : null;
  const slotType = typeof req.query.slot === 'string' ? req.query.slot : 'redirect';

  const campRow = db
    .prepare('SELECT * FROM ad_campaigns WHERE tracking_slug = ?')
    .get(slug) as Record<string, unknown> | undefined;

  if (campRow) {
    const camp = mapCampaignRow(campRow);
    recordAdEvent({
      campaignId: camp.id,
      offerId: camp.offerId,
      contentItemId,
      topicId: camp.topicId,
      eventType: 'click',
      slotType,
      referrerPath: req.get('referer') || '/',
    });
    res.redirect(302, camp.destinationUrl);
    return;
  }

  const offerRow = db
    .prepare('SELECT * FROM affiliate_offers WHERE slug = ?')
    .get(slug) as Record<string, unknown> | undefined;

  if (offerRow) {
    const offer = mapAffiliateOfferRow(offerRow);
    const linkedCamp = db
      .prepare('SELECT id FROM ad_campaigns WHERE offer_id = ?')
      .get(offer.id) as { id: number } | undefined;
    recordAdEvent({
      campaignId: linkedCamp?.id ?? null,
      offerId: offer.id,
      contentItemId,
      topicId: offer.topicId,
      eventType: 'click',
      slotType,
      referrerPath: req.get('referer') || '/',
    });
    res.redirect(302, offer.affiliateUrl);
    return;
  }

  res.status(404).send('Tracked affiliate link not found.');
});

// ============================================================
// AD CAMPAIGNS, PLACEMENTS & TELEMETRY
// ============================================================
app.get('/api/campaigns', requireAdminAuth, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, t.name AS topic_name
       FROM ad_campaigns c
       LEFT JOIN topics t ON t.id = c.topic_id
       ORDER BY c.estimated_revenue DESC, c.id DESC`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ campaigns: rows.map(mapCampaignRow) });
});

app.post('/api/campaigns', requireAdminAuth, (req, res) => {
  try {
    const {
      name,
      advertiser,
      adType,
      network,
      slotType,
      headline,
      body,
      ctaText,
      badgeText,
      destinationUrl,
      topicId,
      keywords,
      matchScope,
      pricingModel,
      rateUsd,
      dailyBudgetUsd,
    } = req.body as {
      name?: string;
      advertiser?: string;
      adType?: 'affiliate' | 'third_party_display' | 'third_party_native' | 'direct_sponsor';
      network?: string;
      slotType?: AdSlotType;
      headline?: string;
      body?: string;
      ctaText?: string;
      badgeText?: string;
      destinationUrl?: string;
      topicId?: number | null;
      keywords?: string[] | string;
      matchScope?: 'specific' | 'topic_general' | 'network_wide';
      pricingModel?: 'cpm' | 'cpc' | 'cpa';
      rateUsd?: number;
      dailyBudgetUsd?: number;
    };

    if (!headline?.trim() || !destinationUrl?.trim()) {
      res.status(400).json({ error: 'Headline and destination URL are required.' });
      return;
    }

    const slug = `ad-${slugify(name || headline).slice(0, 34)}-${Math.random().toString(36).slice(2, 6)}`;
    const kwList = Array.isArray(keywords)
      ? keywords
      : typeof keywords === 'string'
        ? keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
        : [];

    const insertRes = db
      .prepare(
        `INSERT INTO ad_campaigns (
          name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
          destination_url, tracking_slug, topic_id, keywords_json, match_scope, pricing_model,
          rate_usd, daily_budget_usd, auto_generated, status, weight
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', 1.0)`
      )
      .run(
        name?.trim() || headline.trim(),
        advertiser?.trim() || 'Third-Party Sponsor',
        adType || 'third_party_display',
        network?.trim() || 'Programmatic Display',
        slotType || 'in_feed',
        headline.trim(),
        body?.trim() || '',
        ctaText?.trim() || 'Learn More',
        badgeText?.trim() || 'Sponsored',
        destinationUrl.trim(),
        slug,
        topicId ?? null,
        JSON.stringify(kwList),
        matchScope || (topicId ? 'topic_general' : 'network_wide'),
        pricingModel || 'cpm',
        Number(rateUsd || 14.0),
        Number(dailyBudgetUsd || 200.0)
      );

    recomputeContextualMatches();
    const row = db
      .prepare(
        `SELECT c.*, t.name AS topic_name FROM ad_campaigns c LEFT JOIN topics t ON t.id = c.topic_id WHERE c.id = ?`
      )
      .get(Number(insertRes.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({ campaign: mapCampaignRow(row) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create campaign' });
  }
});

app.patch('/api/campaigns/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  const { status, weight, dailyBudgetUsd } = req.body as {
    status?: 'active' | 'paused' | 'optimizing';
    weight?: number;
    dailyBudgetUsd?: number;
  };
  const existing = db.prepare('SELECT id, offer_id FROM ad_campaigns WHERE id = ?').get(id) as
    | { id: number; offer_id: number | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }

  db.prepare(
    `UPDATE ad_campaigns
     SET status = COALESCE(?, status),
         weight = COALESCE(?, weight),
         daily_budget_usd = COALESCE(?, daily_budget_usd),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(status ?? null, weight ?? null, dailyBudgetUsd ?? null, id);

  if (existing.offer_id && (status === 'active' || status === 'paused')) {
    db.prepare(`UPDATE affiliate_offers SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
      status,
      existing.offer_id
    );
  }

  recomputeContextualMatches();
  const row = db
    .prepare(
      `SELECT c.*, t.name AS topic_name FROM ad_campaigns c LEFT JOIN topics t ON t.id = c.topic_id WHERE c.id = ?`
    )
    .get(id) as Record<string, unknown>;
  res.json({ campaign: mapCampaignRow(row) });
});

app.post('/api/ads/track', (req, res) => {
  const { campaignId, offerId, contentItemId, topicId, eventType, slotType, referrerPath } =
    req.body as {
      campaignId?: number;
      offerId?: number;
      contentItemId?: number;
      topicId?: number;
      eventType?: 'impression' | 'click' | 'conversion';
      slotType?: string;
      referrerPath?: string;
    };

  if (!eventType || !['impression', 'click', 'conversion'].includes(eventType)) {
    res.status(400).json({ error: 'Invalid eventType' });
    return;
  }

  const out = recordAdEvent({
    campaignId: campaignId ?? null,
    offerId: offerId ?? null,
    contentItemId: contentItemId ?? null,
    topicId: topicId ?? null,
    eventType,
    slotType,
    referrerPath,
  });
  res.json({ ok: true, revenueDelta: out.revenueDelta });
});

app.post('/api/ads/optimize', requireAdminAuth, (_req, res) => {
  const opt = runAdYieldOptimizer();
  const matched = recomputeContextualMatches();
  res.json({
    optimizerActions: opt.optimizerActions,
    matchesUpdated: matched.matchesUpdated,
    notes: [...opt.notes, ...matched.notes],
  });
});

// ============================================================
// AUTOMATION PIPELINE & SCHEDULER
// ============================================================
app.get('/api/automation/status', requireAdminAuth, (_req, res) => {
  const runs = db
    .prepare('SELECT * FROM automation_runs ORDER BY id DESC LIMIT 15')
    .all() as Array<Record<string, unknown>>;
  res.json({
    scheduler: getSchedulerStatus(),
    runs: runs.map(mapAutomationRunRow),
  });
});

app.post('/api/automation/run', requireAdminAuth, async (req, res) => {
  const topicId = req.body?.topicId ? Number(req.body.topicId) : undefined;
  const run = await runAutomationPipeline({
    triggerType: 'manual',
    topicId,
  });
  res.json({ run, scheduler: getSchedulerStatus() });
});

// ============================================================
// MONETIZATION ANALYTICS
// ============================================================
app.get('/api/analytics', requireAdminAuth, (_req, res) => {
  const totals = db
    .prepare(
      `SELECT
         COALESCE(SUM(impressions), 0) AS total_impressions,
         COALESCE(SUM(clicks), 0) AS total_clicks,
         COALESCE(SUM(estimated_revenue), 0) AS total_revenue,
         COALESCE(SUM(CASE WHEN ad_type = 'affiliate' THEN estimated_revenue ELSE 0 END), 0) AS affiliate_revenue,
         COALESCE(SUM(CASE WHEN ad_type != 'affiliate' THEN estimated_revenue ELSE 0 END), 0) AS display_revenue,
         COUNT(*) AS total_campaigns,
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_campaigns
       FROM ad_campaigns`
    )
    .get() as Record<string, number>;

  const contentCounts = db
    .prepare(
      `SELECT content_type, COUNT(*) AS cnt, SUM(view_count) AS views
       FROM content_items
       GROUP BY content_type`
    )
    .all() as Array<{ content_type: string; cnt: number; views: number }>;

  const byTopic = db
    .prepare(
      `SELECT
         t.id,
         t.name,
         t.slug,
         t.accent_color,
         (SELECT COUNT(*) FROM content_items ci WHERE ci.topic_id = t.id) AS content_count,
         (SELECT COUNT(*) FROM affiliate_offers ao WHERE ao.topic_id = t.id) AS offer_count,
         COALESCE(SUM(c.impressions), 0) AS impressions,
         COALESCE(SUM(c.clicks), 0) AS clicks,
         COALESCE(SUM(c.estimated_revenue), 0) AS revenue
       FROM topics t
       LEFT JOIN ad_campaigns c ON c.topic_id = t.id
       GROUP BY t.id
       ORDER BY revenue DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const byAdType = db
    .prepare(
      `SELECT
         ad_type,
         COUNT(*) AS campaign_count,
         COALESCE(SUM(impressions), 0) AS impressions,
         COALESCE(SUM(clicks), 0) AS clicks,
         COALESCE(SUM(estimated_revenue), 0) AS revenue
       FROM ad_campaigns
       GROUP BY ad_type
       ORDER BY revenue DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const totalImpressions = Number(totals.total_impressions || 0);
  const totalClicks = Number(totals.total_clicks || 0);
  const totalRevenue = Number(totals.total_revenue || 0);
  const ctr = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;
  const erpm = totalImpressions > 0 ? (totalRevenue / totalImpressions) * 1000 : 0;

  const totalOffers = (
    db.prepare('SELECT COUNT(*) AS cnt FROM affiliate_offers').get() as { cnt: number }
  ).cnt;
  const totalContent = (
    db.prepare('SELECT COUNT(*) AS cnt FROM content_items').get() as { cnt: number }
  ).cnt;
  const totalMatches = (
    db.prepare('SELECT COUNT(*) AS cnt FROM content_ad_matches').get() as { cnt: number }
  ).cnt;

  res.json({
    summary: {
      totalImpressions,
      totalClicks,
      totalRevenue: Number(totalRevenue.toFixed(2)),
      affiliateRevenue: Number(Number(totals.affiliate_revenue || 0).toFixed(2)),
      displayRevenue: Number(Number(totals.display_revenue || 0).toFixed(2)),
      ctr: Number(ctr.toFixed(2)),
      erpm: Number(erpm.toFixed(2)),
      totalCampaigns: Number(totals.total_campaigns || 0),
      activeCampaigns: Number(totals.active_campaigns || 0),
      totalOffers,
      totalContent,
      totalMatches,
    },
    contentByType: contentCounts,
    byTopic: byTopic.map((r) => {
      const imp = Number(r.impressions || 0);
      const clk = Number(r.clicks || 0);
      const rev = Number(r.revenue || 0);
      return {
        id: Number(r.id),
        name: String(r.name),
        slug: String(r.slug),
        accentColor: String(r.accent_color),
        contentCount: Number(r.content_count || 0),
        offerCount: Number(r.offer_count || 0),
        impressions: imp,
        clicks: clk,
        revenue: Number(rev.toFixed(2)),
        erpm: imp > 0 ? Number(((rev / imp) * 1000).toFixed(2)) : 0,
      };
    }),
    byAdType: byAdType.map((r) => ({
      adType: String(r.ad_type),
      campaignCount: Number(r.campaign_count || 0),
      impressions: Number(r.impressions || 0),
      clicks: Number(r.clicks || 0),
      revenue: Number(Number(r.revenue || 0).toFixed(2)),
    })),
  });
});

// ============================================================
// SETTINGS & AFFILIATE NETWORK CONFIGURATION
// ============================================================
app.get('/api/settings', requireAdminAuth, (_req, res) => {
  res.json({ settings: getSettings(), scheduler: getSchedulerStatus() });
});

app.put('/api/settings', requireAdminAuth, (req, res) => {
  const incoming = req.body as Partial<AppSettings>;
  const updated = saveSettings(incoming);
  const refreshedLinks = refreshAllAffiliateLinks();
  recomputeContextualMatches();
  startAutomationScheduler();
  res.json({
    settings: updated,
    refreshedLinks,
    scheduler: getSchedulerStatus(),
  });
});

// Public contextual NorthSky Supply & Amazon gear for Free Maker Calculators (/api/tools/:slug/gear)
app.get('/api/tools/:slug/gear', (req, res) => {
  const tool = TOOL_BY_SLUG.get(String(req.params.slug || ''));
  const preferredSlugs = tool?.recommendedSlugs || [];
  const picked: Array<ReturnType<typeof mapCampaignRow>> = [];
  const seenIds = new Set<number>();

  for (const slug of preferredSlugs) {
    const row = db
      .prepare(
        `SELECT c.*, t.name AS topic_name FROM ad_campaigns c LEFT JOIN topics t ON t.id = c.topic_id
         WHERE c.tracking_slug = ? AND c.status IN ('active', 'optimizing') AND c.ad_type = 'affiliate'`
      )
      .get(slug) as Record<string, unknown> | undefined;
    if (row) {
      const camp = mapCampaignRow(row);
      if (!seenIds.has(camp.id)) {
        seenIds.add(camp.id);
        picked.push(camp);
      }
    }
  }

  if (picked.length < 4) {
    const topicId = tool?.recommendedTopicSlug
      ? ((
          db.prepare('SELECT id FROM topics WHERE slug = ?').get(tool.recommendedTopicSlug) as
            | { id: number }
            | undefined
        )?.id ?? null)
      : null;
    for (const extra of selectSlotAds({ slotType: 'sidebar', topicId, limit: 6 })) {
      if (!seenIds.has(extra.id) && picked.length < 4) {
        seenIds.add(extra.id);
        picked.push(extra);
      }
    }
  }

  res.json({ campaigns: picked });
});

// ============================================================
// ADSENSE / SEO MACHINE ENDPOINTS (/ads.txt, /robots.txt, /sitemap.xml, /rss.xml)
// ============================================================
function resolvePublicOrigin(req: express.Request): string {
  if (process.env.SITE_URL && /^https?:\/\//i.test(process.env.SITE_URL)) {
    return process.env.SITE_URL.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || '127.0.0.1:4100';
  return `${proto}://${host}`;
}

app.get('/ads.txt', (_req, res) => {
  const settings = getSettings();
  res.type('text/plain; charset=utf-8');
  if (settings.adsenseClientId && settings.adsenseClientId.trim()) {
    const pubId = settings.adsenseClientId.trim().replace(/^ca-/i, '');
    res.send(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`);
    return;
  }
  res.send(
    `# BenchCraft ads.txt\n# Add your Google AdSense Publisher ID (ca-pub-xxxxxxxxxxxxxxxx) in /studio -> Settings to auto-populate this file.\n`
  );
});

app.get('/robots.txt', (req, res) => {
  const origin = resolvePublicOrigin(req);
  res.type('text/plain; charset=utf-8');
  res.send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /studio',
      'Disallow: /api/',
      'Disallow: /go/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
      '',
    ].join('\n')
  );
});

app.get('/rss.xml', (req, res) => {
  const origin = resolvePublicOrigin(req);
  const rows = db
    .prepare(
      `SELECT c.id, c.content_type, c.title, c.summary, c.author, c.publisher, c.published_at,
              c.thumbnail_url, t.name AS topic_name
       FROM content_items c
       JOIN topics t ON t.id = c.topic_id
       ORDER BY CASE WHEN c.external_id LIKE 'editorial-%' THEN 0 ELSE 1 END, c.published_at DESC
       LIMIT 40`
    )
    .all() as Array<Record<string, unknown>>;

  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const itemsXml = rows
    .map((r) => {
      const id = Number(r.id);
      const seg = String(r.content_type) === 'youtube' ? 'watch' : 'read';
      const link = `${origin}/${seg}/${id}`;
      const pubDate = new Date(String(r.published_at || new Date().toISOString())).toUTCString();
      const thumb = r.thumbnail_url ? String(r.thumbnail_url) : '';
      const absThumb = thumb ? (thumb.startsWith('http') ? thumb : `${origin}${thumb}`) : '';
      return [
        '    <item>',
        `      <title>${esc(String(r.title || ''))}</title>`,
        `      <link>${esc(link)}</link>`,
        `      <guid isPermaLink="true">${esc(link)}</guid>`,
        `      <description>${esc(String(r.summary || ''))}</description>`,
        `      <category>${esc(String(r.topic_name || 'Makerspace'))}</category>`,
        `      <pubDate>${esc(pubDate)}</pubDate>`,
        ...(absThumb ? [`      <enclosure url="${esc(absThumb)}" type="image/jpeg" length="0" />`] : []),
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  res.type('application/rss+xml; charset=utf-8');
  res.send(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
      '  <channel>',
      '    <title>BenchCraft — Woodworking, 3D Printing, Craft &amp; Makerspace Magazine</title>',
      `    <link>${esc(origin)}/</link>`,
      `    <atom:link href="${esc(origin)}/rss.xml" rel="self" type="application/rss+xml" />`,
      '    <description>Original workshop guides, curated maker videos, free shop calculators, and live creator directories.</description>',
      '    <language>en-us</language>',
      `    <lastBuildDate>${esc(new Date().toUTCString())}</lastBuildDate>`,
      itemsXml,
      '  </channel>',
      '</rss>',
      '',
    ].join('\n')
  );
});

app.get('/sitemap.xml', (req, res) => {
  const origin = resolvePublicOrigin(req);
  const topics = db.prepare('SELECT slug, last_curated_at FROM topics ORDER BY id ASC').all() as Array<{
    slug: string;
    last_curated_at: string | null;
  }>;
  const items = db
    .prepare('SELECT id, content_type, published_at FROM content_items ORDER BY published_at DESC LIMIT 500')
    .all() as Array<{ id: number; content_type: string; published_at: string }>;
  const creators = db
    .prepare('SELECT channel_id, handle, name, last_checked_at FROM spotlight_channels WHERE enabled = 1 ORDER BY id ASC')
    .all() as Array<{ channel_id: string; handle: string; name: string; last_checked_at: string | null }>;

  const today = new Date().toISOString().slice(0, 10);
  const urls: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [
    { loc: `${origin}/`, lastmod: today, changefreq: 'hourly', priority: '1.0' },
    { loc: `${origin}/cad`, lastmod: today, changefreq: 'weekly', priority: '0.95' },
    { loc: `${origin}/cut`, lastmod: today, changefreq: 'weekly', priority: '0.95' },
    { loc: `${origin}/docs`, lastmod: today, changefreq: 'weekly', priority: '0.9' },
    ...DOC_GUIDES.map((g) => ({
      loc: `${origin}/docs/${encodeURIComponent(g.slug)}`,
      lastmod: today,
      changefreq: 'monthly',
      priority: '0.85',
    })),
    { loc: `${origin}/tools`, lastmod: today, changefreq: 'weekly', priority: '0.9' },
    ...MAKER_TOOLS.map((t) => ({
      loc: `${origin}/tools/${encodeURIComponent(t.slug)}`,
      lastmod: today,
      changefreq: 'weekly',
      priority: '0.9',
    })),
    { loc: `${origin}/live`, lastmod: today, changefreq: 'hourly', priority: '0.9' },
    { loc: `${origin}/community`, lastmod: today, changefreq: 'daily', priority: '0.7' },
    { loc: `${origin}/about`, lastmod: today, changefreq: 'monthly', priority: '0.5' },
    { loc: `${origin}/contact`, lastmod: today, changefreq: 'monthly', priority: '0.5' },
    { loc: `${origin}/privacy-policy`, lastmod: today, changefreq: 'monthly', priority: '0.4' },
    { loc: `${origin}/affiliate-disclosure`, lastmod: today, changefreq: 'monthly', priority: '0.4' },
    { loc: `${origin}/terms`, lastmod: today, changefreq: 'monthly', priority: '0.4' },
  ];

  for (const t of topics) {
    urls.push({
      loc: `${origin}/topic/${encodeURIComponent(t.slug)}`,
      lastmod: (t.last_curated_at || today).slice(0, 10),
      changefreq: 'daily',
      priority: '0.8',
    });
  }

  for (const ch of creators) {
    const slug = getCreatorRouteSlug({
      handle: ch.handle,
      name: ch.name,
      channelId: ch.channel_id,
    });
    urls.push({
      loc: `${origin}/creator/${encodeURIComponent(slug)}`,
      lastmod: (ch.last_checked_at || today).slice(0, 10),
      changefreq: 'daily',
      priority: '0.75',
    });
  }

  for (const item of items) {
    const pathSeg = item.content_type === 'youtube' ? 'watch' : 'read';
    urls.push({
      loc: `${origin}/${pathSeg}/${item.id}`,
      lastmod: (item.published_at || today).slice(0, 10),
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  const xmlBody = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');

  res.type('application/xml; charset=utf-8');
  res.send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlBody}\n</urlset>\n`
  );
});

// Serve built frontend in production
const DIST_DIR = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const PORT = Number(process.env.PORT || 4100);
const HOST = process.env.HOST || '127.0.0.1';
app.listen(PORT, HOST, () => {
  console.log(`[BenchCraft] API server listening on http://${HOST}:${PORT}`);
  startAutomationScheduler();

  // If this is a fresh seeded database and live fetch is enabled, run one live ingestion cycle on startup
  const runCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM automation_runs').get() as { cnt: number }
  ).cnt;
  const settings = getSettings();
  if (runCount <= 1 && settings.liveNetworkFetch && !process.env.SKIP_BOOT_CURATION) {
    console.log('[BenchCraft] Running initial live makerspace content curation...');
    void runAutomationPipeline({ triggerType: 'scheduled' });
  }
});
