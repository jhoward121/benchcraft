import { db, getSettings, mapContentRow, mapTopicRow, saveSettings } from '../db.js';
import type { AppSettings, DetectedEntity } from '../types.js';
import { recomputeContextualMatches } from './adManager.js';
import { slugify } from './keywordExtractor.js';
import {
  CREALITY_US_HOME_URL,
  DEFAULT_AMAZON_ASSOCIATE_TAG,
  DEFAULT_AWIN_AFFILIATE_ID,
  DEFAULT_NORTHSKY_AWIN_MID,
  NORTHSKY_CURATED_CATALOG,
  PARTNER_3D_PRINTING_CATALOG,
  QIDI_HOME_URL,
  buildAwinNorthSkyUrl,
  buildAwinQidiUrl,
  buildCrealityUsUrl,
  isPlaceholderAffiliateId,
  matchNorthSkyDestination,
  resolveActiveAffiliateMerchant,
  resolveBestTopicForItem,
} from './topicSmartUtils.js';

export interface BuiltAffiliateLink {
  network: string;
  merchant: string;
  destinationUrl: string;
  affiliateUrl: string;
  matchedPrice?: string;
}

function buildAmazonTrackedUrl(rawQueryOrUrl: string, tag: string, isbn?: string | null): {
  destinationUrl: string;
  affiliateUrl: string;
} {
  const trimmed = (rawQueryOrUrl || '').trim();
  if (/^https?:\/\/(?:www\.)?amazon\.com\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      parsed.searchParams.delete('tag');
      const dest = parsed.toString();
      if (!isPlaceholderAffiliateId(tag)) {
        parsed.searchParams.set('tag', tag);
      }
      return { destinationUrl: dest, affiliateUrl: parsed.toString() };
    } catch {
      // fall through to search URL
    }
  }
  const cleanQuery = (isbn || trimmed || 'workshop tools')
    .replace(/\s*\(Print\s*\/\s*Hardcover\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const dest = `https://www.amazon.com/s?k=${encodeURIComponent(cleanQuery)}`;
  const affiliateUrl = isPlaceholderAffiliateId(tag)
    ? dest
    : `${dest}&tag=${encodeURIComponent(tag)}`;
  return { destinationUrl: dest, affiliateUrl };
}

export function buildMerchantAffiliateLink(
  merchant: string,
  searchQuery: string,
  settings: AppSettings,
  campaignSlug: string,
  isbn?: string | null,
  existingDestinationUrl?: string | null,
  isBook = false
): BuiltAffiliateLink {
  const activeMerchant = resolveActiveAffiliateMerchant(
    merchant,
    `${searchQuery} ${existingDestinationUrl || ''}`,
    settings,
    isBook || Boolean(isbn)
  );
  const q = encodeURIComponent(searchQuery);
  const utm = `utm_source=benchcraft&utm_medium=affiliate&utm_campaign=${encodeURIComponent(campaignSlug)}`;

  switch (activeMerchant) {
    case 'NorthSky Supply': {
      const matched = matchNorthSkyDestination(searchQuery, existingDestinationUrl);
      const affiliateUrl = buildAwinNorthSkyUrl(
        matched.destinationUrl,
        settings.awinAffiliateId,
        settings.northskyAwinMid
      );
      return {
        network: 'Awin / NorthSky Supply',
        merchant: 'NorthSky Supply',
        destinationUrl: matched.destinationUrl,
        affiliateUrl,
        matchedPrice: matched.matchedItem?.priceLabel,
      };
    }
    case 'Qidi Tech': {
      return {
        network: 'Awin / Qidi Tech',
        merchant: 'Qidi Tech',
        destinationUrl: QIDI_HOME_URL,
        affiliateUrl: buildAwinQidiUrl(settings.awinAffiliateId),
        matchedPrice: 'Shop Qidi Tech Direct',
      };
    }
    case 'Creality US': {
      return {
        network: 'CJ Affiliate / Creality US',
        merchant: 'Creality US',
        destinationUrl: CREALITY_US_HOME_URL,
        affiliateUrl: buildCrealityUsUrl(),
        matchedPrice: 'Shop Creality US',
      };
    }
    case 'Bookshop.org': {
      const id = (settings.bookshopAffiliateId || '').trim();
      const dest = isbn
        ? `https://bookshop.org/p/books/${encodeURIComponent(isbn)}`
        : `https://bookshop.org/search?keywords=${q}`;
      const sep = dest.includes('?') ? '&' : '?';
      const affiliateUrl = isPlaceholderAffiliateId(id)
        ? `${dest}${sep}${utm}`
        : `${dest}${sep}a_aid=${encodeURIComponent(id)}&${utm}`;
      return {
        network: 'Bookshop Affiliate',
        merchant: 'Bookshop.org',
        destinationUrl: dest,
        affiliateUrl,
      };
    }
    case 'Woodcraft': {
      const id = (settings.woodcraftAffiliateId || '').trim();
      const dest = `https://www.woodcraft.com/search?q=${q}`;
      const affiliateUrl = isPlaceholderAffiliateId(id)
        ? `${dest}&${utm}`
        : `${dest}&affid=${encodeURIComponent(id)}&${utm}`;
      return {
        network: 'CJ Affiliate / Woodcraft',
        merchant: 'Woodcraft',
        destinationUrl: dest,
        affiliateUrl,
      };
    }
    case 'Rockler': {
      const id = (settings.rocklerAffiliateId || '').trim();
      const dest = `https://www.rockler.com/search?q=${q}`;
      const affiliateUrl = isPlaceholderAffiliateId(id)
        ? `${dest}&${utm}`
        : `${dest}&sid=${encodeURIComponent(id)}&${utm}`;
      return {
        network: 'Impact / Rockler',
        merchant: 'Rockler',
        destinationUrl: dest,
        affiliateUrl,
      };
    }
    case 'MatterHackers': {
      const id = (settings.matterhackersAffiliateId || '').trim();
      const dest = `https://www.matterhackers.com/store/c/3d-printer-filament?q=${q}`;
      const affiliateUrl = isPlaceholderAffiliateId(id)
        ? `${dest}&${utm}`
        : `${dest}&rcode=${encodeURIComponent(id)}&${utm}`;
      return {
        network: 'Impact / MatterHackers',
        merchant: 'MatterHackers',
        destinationUrl: dest,
        affiliateUrl,
      };
    }
    case 'Impact Makers':
    case 'xTool / Maker Direct': {
      const id = (settings.impactPartnerId || '').trim();
      const dest = `https://www.xtool.com/search?q=${q}`;
      const affiliateUrl = isPlaceholderAffiliateId(id)
        ? `${dest}&${utm}`
        : `${dest}&irclickid=${encodeURIComponent(id)}&${utm}`;
      return {
        network: 'Impact Partner Network',
        merchant: 'xTool / Maker Direct',
        destinationUrl: dest,
        affiliateUrl,
      };
    }
    default: {
      const tag = (settings.amazonAffiliateTag || '').trim();
      const { destinationUrl, affiliateUrl } = buildAmazonTrackedUrl(searchQuery, tag, isbn);
      return {
        network: 'Amazon Associates',
        merchant: 'Amazon',
        destinationUrl,
        affiliateUrl,
      };
    }
  }
}

function makeUniqueSlug(base: string): string {
  const clean = slugify(base).slice(0, 48) || 'maker-deal';
  const existing = db
    .prepare('SELECT id FROM affiliate_offers WHERE slug = ?')
    .get(clean) as { id: number } | undefined;
  if (!existing) return clean;
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${clean.slice(0, 42)}-${suffix}`;
}

function makeUniqueCampaignSlug(base: string): string {
  const clean = slugify(base).slice(0, 48) || 'ad-slot';
  const existing = db
    .prepare('SELECT id FROM ad_campaigns WHERE tracking_slug = ?')
    .get(clean) as { id: number } | undefined;
  if (!existing) return clean;
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${clean.slice(0, 42)}-${suffix}`;
}

function pickSlotForEntity(entity: DetectedEntity, contentType?: string): 'under_video' | 'sidebar' | 'inline_article' {
  if (contentType === 'youtube') return 'under_video';
  if (entity.category === 'book') return 'sidebar';
  return 'inline_article';
}

/**
 * Amazon Associates Operating Agreement (Section 4) prohibits displaying static
 * hardcoded dollar prices unless pulled live via PA-API 5.0.
 */
export function formatCompliantPriceLabel(merchant: string, rawPrice: string): string {
  if (merchant.toLowerCase().includes('amazon')) {
    return 'Live Price on Amazon';
  }
  const clean = (rawPrice || '').trim();
  if (!clean || clean.toLowerCase().includes('amazon')) {
    return merchant === 'NorthSky Supply' ? 'Shop NorthSky Supply' : '$29.99';
  }
  return clean;
}

export function formatCompliantCta(
  merchant: string,
  category: string,
  priceLabel: string
): string {
  if (merchant.toLowerCase().includes('amazon')) {
    return category === 'book' ? 'Get Book on Amazon' : 'Check Price on Amazon';
  }
  if (category === 'book') return 'Get the Book';
  if (merchant === 'NorthSky Supply') {
    return priceLabel.startsWith('$') ? `Shop NorthSky (${priceLabel})` : 'Shop NorthSky Supply';
  }
  if (merchant === 'Qidi Tech') return 'Shop Qidi Tech Printers';
  if (merchant === 'Creality US') return 'Shop Creality US Deals';
  return priceLabel.startsWith('$') ? `Check Price (${priceLabel})` : `Browse ${merchant}`;
}

function rewriteLegacyMerchantCopy(text: string, activeMerchant: string): string {
  if (!text) return text;
  let out = text
    .replace(/\b(Woodcraft|Rockler|MatterHackers|Bookshop\.org|xTool \/ Maker Direct|Impact Makers)\b/gi, activeMerchant)
    .replace(/and support independent booksellers\.?/gi, `via ${activeMerchant}.`);
  if (activeMerchant === 'Amazon') {
    out = out.replace(/\$\d+(?:\.\d{2})?/g, 'current pricing');
  }
  return out;
}

/**
 * Automatically creates contextual affiliate offers & mirrored ad campaigns
 * for any curated content item that hasn't been monetized yet, plus ensures
 * every topic has topic-general affiliate coverage.
 */
export function runAutoAffiliateCreation(topicIdFilter?: number): {
  affiliatesMinted: number;
  notes: string[];
} {
  const settings = getSettings();
  if (!settings.autoAffiliateCreation) {
    return {
      affiliatesMinted: 0,
      notes: ['Automated affiliate creation is paused in settings.'],
    };
  }

  let affiliatesMinted = 0;
  const notes: string[] = [];

  // 0. Re-link any orphaned affiliate_offers / ad_campaigns (excluding intentional network_wide offers)
  const allTopics = (db.prepare('SELECT * FROM topics').all() as Array<Record<string, unknown>>).map(
    mapTopicRow
  );
  if (allTopics.length > 0) {
    const orphanOffers = db
      .prepare(
        `SELECT o.id, o.title, o.description, o.keywords_json
         FROM affiliate_offers o
         LEFT JOIN ad_campaigns c ON c.offer_id = o.id
         WHERE o.topic_id IS NULL AND COALESCE(c.match_scope, o.match_scope) != 'network_wide'`
      )
      .all() as Array<{ id: number; title: string; description: string; keywords_json: string }>;
    const updOfferTopic = db.prepare('UPDATE affiliate_offers SET topic_id = ? WHERE id = ?');
    const updCampTopicByOffer = db.prepare(
      `UPDATE ad_campaigns SET topic_id = ? WHERE offer_id = ? AND topic_id IS NULL AND match_scope != 'network_wide'`
    );
    let relinked = 0;
    for (const o of orphanOffers) {
      let kws: string[] = [];
      try {
        kws = JSON.parse(o.keywords_json || '[]') as string[];
      } catch {
        kws = [];
      }
      const target = resolveBestTopicForItem(
        { title: o.title, summary: o.description, keywords: kws },
        allTopics
      );
      if (target) {
        updOfferTopic.run(target.id, o.id);
        updCampTopicByOffer.run(target.id, o.id);
        relinked++;
      }
    }
    if (relinked > 0) {
      notes.push(`Re-linked ${relinked} orphaned affiliate offers to your active topics.`);
    }
  }

  // 1. Ensure every topic has at least one topic-general affiliate offer
  const topicRows = (
    topicIdFilter
      ? db.prepare('SELECT * FROM topics WHERE id = ?').all(topicIdFilter)
      : db.prepare('SELECT * FROM topics').all()
  ) as Array<Record<string, unknown>>;

  const insertOffer = db.prepare(`
    INSERT INTO affiliate_offers (
      slug, title, description, merchant, network, destination_url, affiliate_url,
      image_url, price_label, commission_rate, avg_order_value, topic_id,
      content_item_id, keywords_json, match_scope, auto_generated, status, weight
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'active', 1.0)
  `);

  const insertCampaign = db.prepare(`
    INSERT INTO ad_campaigns (
      name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
      destination_url, tracking_slug, image_url, topic_id, keywords_json, match_scope,
      pricing_model, rate_usd, daily_budget_usd, auto_generated, status, weight, offer_id
    ) VALUES (?, ?, 'affiliate', ?, ?, ?, ?, ?, 'Affiliate Pick', ?, ?, ?, ?, ?, ?, 'cpa', ?, 300.0, 1, 'active', 1.0, ?)
  `);

  for (const tRow of topicRows) {
    const topic = mapTopicRow(tRow);
    const generalCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM affiliate_offers WHERE topic_id = ? AND match_scope = 'topic_general'`
        )
        .get(topic.id) as { cnt: number }
    ).cnt;

    if (generalCount === 0) {
      const slug = makeUniqueSlug(`${topic.slug}-essentials-kit`);
      const preferredMerchant =
        /wood|workshop|finishing|metal|tool|cnc/i.test(`${topic.slug} ${topic.name}`)
          ? 'NorthSky Supply'
          : 'Amazon';
      const built = buildMerchantAffiliateLink(
        preferredMerchant,
        `${topic.name} workshop tools starter bundle`,
        settings,
        slug
      );
      const compliantGeneralPrice = formatCompliantPriceLabel(
        built.merchant,
        built.matchedPrice || 'Shop NorthSky Supply'
      );
      const offerRes = insertOffer.run(
        slug,
        `${topic.name} Pro Workshop Essentials`,
        `Curated top-rated tools, consumables, and accessories for ${topic.name.toLowerCase()} makers via ${built.merchant}.`,
        built.merchant,
        built.network,
        built.destinationUrl,
        built.affiliateUrl,
        null,
        compliantGeneralPrice,
        built.merchant === 'NorthSky Supply' ? 0.06 : 0.05,
        88,
        topic.id,
        null,
        JSON.stringify([...topic.keywords.slice(0, 8), topic.name.toLowerCase()]),
        'topic_general'
      );
      const offerId = Number(offerRes.lastInsertRowid);
      const cSlug = makeUniqueCampaignSlug(`aff-${slug}`);
      insertCampaign.run(
        `Auto Affiliate: ${topic.name} Essentials`,
        built.merchant,
        built.network,
        'sidebar',
        `Top-Rated ${topic.name} Gear`,
        `Shop verified workshop tools and supplies for ${topic.name.toLowerCase()} projects on ${built.merchant}.`,
        formatCompliantCta(built.merchant, 'tool', compliantGeneralPrice),
        built.affiliateUrl,
        cSlug,
        null,
        topic.id,
        JSON.stringify([...topic.keywords.slice(0, 8), topic.name.toLowerCase()]),
        'topic_general',
        Number((88 * (built.merchant === 'NorthSky Supply' ? 0.06 : 0.05)).toFixed(2)),
        offerId
      );
      affiliatesMinted++;
      notes.push(`Minted topic-general affiliate offer & ad campaign for "${topic.name}" via ${built.merchant}.`);
    }
  }

  // 2. Mint content-specific affiliate offers for unmonetized content items
  const contentRows = (
    topicIdFilter
      ? db
          .prepare('SELECT * FROM content_items WHERE affiliate_ready = 0 AND topic_id = ?')
          .all(topicIdFilter)
      : db.prepare('SELECT * FROM content_items WHERE affiliate_ready = 0').all()
  ) as Array<Record<string, unknown>>;

  const markReady = db.prepare('UPDATE content_items SET affiliate_ready = 1 WHERE id = ?');

  for (const cRow of contentRows) {
    const item = mapContentRow(cRow);
    const primaryEntity = item.detectedEntities[0];
    if (!primaryEntity) {
      markReady.run(item.id);
      continue;
    }

    const existingOffer = db
      .prepare(
        `SELECT id FROM affiliate_offers
         WHERE title = ? AND (topic_id = ? OR content_item_id = ?)`
      )
      .get(primaryEntity.term, item.topicId, item.id) as { id: number } | undefined;

    if (!existingOffer) {
      const baseSlug =
        primaryEntity.category === 'book'
          ? `book-${slugify(item.title).slice(0, 32)}`
          : `${slugify(primaryEntity.term).slice(0, 36)}`;
      const slug = makeUniqueSlug(baseSlug);
      const built = buildMerchantAffiliateLink(
        primaryEntity.suggestedMerchant,
        primaryEntity.searchQuery,
        settings,
        slug,
        item.isbn,
        null,
        primaryEntity.category === 'book'
      );
      const mergedKeywords = Array.from(
        new Set([
          ...item.keywords.slice(0, 8),
          ...primaryEntity.term
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length > 2),
        ])
      ).slice(0, 12);

      const description =
        primaryEntity.category === 'book'
          ? `Order the print edition of "${item.title}" by ${item.author} via ${built.merchant}.`
          : `Featured gear detected in "${item.title.slice(0, 72)}" — tracked via ${built.merchant}.`;

      const compliantPrice = formatCompliantPriceLabel(
        built.merchant,
        built.matchedPrice || primaryEntity.estimatedPrice
      );
      const compliantCta = formatCompliantCta(
        built.merchant,
        primaryEntity.category,
        compliantPrice
      );

      const offerRes = insertOffer.run(
        slug,
        primaryEntity.term,
        description,
        built.merchant,
        built.network,
        built.destinationUrl,
        built.affiliateUrl,
        item.contentType === 'book' ? item.thumbnailUrl : null,
        compliantPrice,
        primaryEntity.commissionRate,
        primaryEntity.avgOrderValue,
        item.topicId,
        item.id,
        JSON.stringify(mergedKeywords),
        'specific'
      );
      const offerId = Number(offerRes.lastInsertRowid);
      const cSlug = makeUniqueCampaignSlug(`aff-${slug}`);
      const slotType = pickSlotForEntity(primaryEntity, item.contentType);
      const estPayout = Number(
        (primaryEntity.avgOrderValue * primaryEntity.commissionRate).toFixed(2)
      );

      const topicLabel =
        (
          db.prepare('SELECT name FROM topics WHERE id = ?').get(item.topicId) as
            | { name: string }
            | undefined
        )?.name || 'Maker';

      insertCampaign.run(
        `Auto Specific (${topicLabel}): ${primaryEntity.term.slice(0, 44)}`,
        built.merchant,
        built.network,
        slotType,
        primaryEntity.term,
        description,
        compliantCta,
        built.affiliateUrl,
        cSlug,
        item.contentType === 'book' ? item.thumbnailUrl : null,
        item.topicId,
        JSON.stringify(mergedKeywords),
        'specific',
        estPayout,
        offerId
      );

      affiliatesMinted++;
    }

    markReady.run(item.id);
  }

  if (affiliatesMinted > 0) {
    notes.push(`Auto-Affiliate Factory minted ${affiliatesMinted} tracked affiliate offers and linked campaigns.`);
  }
  return { affiliatesMinted, notes };
}

/**
 * Rebuilds every stored affiliate URL & merchant routing whenever Settings change.
 * Automatically remaps any unapproved merchants to active approved programs (NorthSky Supply via Awin or Amazon Associates).
 */
export function refreshAllAffiliateLinks(): number {
  const settings = getSettings();
  const offers = db
    .prepare(
      `SELECT o.id, o.slug, o.title, o.description, o.merchant, o.destination_url, o.price_label,
              o.content_item_id, c.isbn, c.content_type
       FROM affiliate_offers o
       LEFT JOIN content_items c ON c.id = o.content_item_id`
    )
    .all() as Array<{
    id: number;
    slug: string;
    title: string;
    description: string;
    merchant: string;
    destination_url: string;
    price_label: string;
    content_item_id: number | null;
    isbn: string | null;
    content_type: string | null;
  }>;

  const updateOffer = db.prepare(
    `UPDATE affiliate_offers
     SET merchant = ?, network = ?, destination_url = ?, affiliate_url = ?,
         price_label = ?, description = ?, updated_at = datetime('now')
     WHERE id = ?`
  );
  const selectCamp = db.prepare('SELECT id, body FROM ad_campaigns WHERE offer_id = ?');
  const updateCamp = db.prepare(
    `UPDATE ad_campaigns
     SET advertiser = ?, network = ?, destination_url = ?, cta_text = ?, body = ?, updated_at = datetime('now')
     WHERE id = ?`
  );

  let updated = 0;
  for (const offer of offers) {
    const isBook =
      offer.content_type === 'book' ||
      offer.slug.startsWith('book-') ||
      /\(print\s*\/\s*hardcover\)/i.test(offer.title);
    const built = buildMerchantAffiliateLink(
      offer.merchant,
      offer.title,
      settings,
      offer.slug,
      offer.isbn,
      offer.destination_url,
      isBook
    );
    const safePrice = formatCompliantPriceLabel(
      built.merchant,
      built.matchedPrice || (built.merchant === offer.merchant ? offer.price_label : 'Shop NorthSky Supply')
    );
    const safeDesc = rewriteLegacyMerchantCopy(offer.description, built.merchant);
    const safeCta = formatCompliantCta(built.merchant, isBook ? 'book' : 'tool', safePrice);

    updateOffer.run(
      built.merchant,
      built.network,
      built.destinationUrl,
      built.affiliateUrl,
      safePrice,
      safeDesc,
      offer.id
    );

    const camps = selectCamp.all(offer.id) as Array<{ id: number; body: string }>;
    for (const c of camps) {
      updateCamp.run(
        built.merchant,
        built.network,
        built.affiliateUrl,
        safeCta,
        rewriteLegacyMerchantCopy(c.body, built.merchant),
        c.id
      );
    }
    updated++;
  }

  if (settings.thirdPartyMode === 'affiliate_only') {
    db.prepare(
      `UPDATE ad_campaigns SET status = 'paused', updated_at = datetime('now') WHERE ad_type != 'affiliate' AND status != 'paused'`
    ).run();
  }

  return updated;
}

const AFFILIATE_MIGRATION_VERSION = 'northsky_qidi_creality_v2';

/**
 * Idempotent one-time migration to activate NorthSky Supply (Awin 119387 / 3178841)
 * and Amazon Associates (benchcraft20-20) across the entire BenchCraft site,
 * seeding the 15 verified NorthSky Supply product deep links and remapping all
 * unapproved/pending merchant offers cleanly.
 */
export function ensureNorthSkyAndAmazonMigration(): {
  migrated: boolean;
  northskyInserted: number;
  refreshedOffers: number;
} {
  const marker = db
    .prepare(`SELECT value FROM settings WHERE key = 'affiliate_migration_version'`)
    .get() as { value: string } | undefined;
  if (marker?.value === AFFILIATE_MIGRATION_VERSION) {
    return { migrated: false, northskyInserted: 0, refreshedOffers: 0 };
  }

  const current = getSettings();
  const nextSettings: Partial<AppSettings> = {
    amazonAffiliateTag: isPlaceholderAffiliateId(current.amazonAffiliateTag)
      ? DEFAULT_AMAZON_ASSOCIATE_TAG
      : current.amazonAffiliateTag,
    awinAffiliateId: isPlaceholderAffiliateId(current.awinAffiliateId)
      ? DEFAULT_AWIN_AFFILIATE_ID
      : current.awinAffiliateId,
    northskyAwinMid: current.northskyAwinMid?.trim() || DEFAULT_NORTHSKY_AWIN_MID,
    bookshopAffiliateId: isPlaceholderAffiliateId(current.bookshopAffiliateId)
      ? ''
      : current.bookshopAffiliateId,
    woodcraftAffiliateId: isPlaceholderAffiliateId(current.woodcraftAffiliateId)
      ? ''
      : current.woodcraftAffiliateId,
    rocklerAffiliateId: isPlaceholderAffiliateId(current.rocklerAffiliateId)
      ? ''
      : current.rocklerAffiliateId,
    matterhackersAffiliateId: isPlaceholderAffiliateId(current.matterhackersAffiliateId)
      ? ''
      : current.matterhackersAffiliateId,
    impactPartnerId: isPlaceholderAffiliateId(current.impactPartnerId)
      ? ''
      : current.impactPartnerId,
    thirdPartyMode: 'affiliate_only',
  };
  const activeSettings = saveSettings(nextSettings);

  // Pause unconfigured third-party/sponsor placeholder campaigns
  db.prepare(
    `UPDATE ad_campaigns SET status = 'paused', updated_at = datetime('now') WHERE ad_type != 'affiliate'`
  ).run();

  // Upsert all 15 verified NorthSky Supply real product deep-linked offers & campaigns
  const allTopics = (db.prepare('SELECT * FROM topics').all() as Array<Record<string, unknown>>).map(
    mapTopicRow
  );
  const insertOffer = db.prepare(`
    INSERT INTO affiliate_offers (
      slug, title, description, merchant, network, destination_url, affiliate_url,
      image_url, price_label, commission_rate, avg_order_value, topic_id,
      content_item_id, keywords_json, match_scope, auto_generated, status, weight
    ) VALUES (?, ?, ?, 'NorthSky Supply', 'Awin / NorthSky Supply', ?, ?, NULL, ?, ?, ?, ?, NULL, ?, ?, 0, 'active', ?)
  `);
  const insertCampaign = db.prepare(`
    INSERT INTO ad_campaigns (
      name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
      destination_url, tracking_slug, image_url, topic_id, keywords_json, match_scope,
      pricing_model, rate_usd, daily_budget_usd, auto_generated, status, weight, offer_id
    ) VALUES (?, 'NorthSky Supply', 'affiliate', 'Awin / NorthSky Supply', ?, ?, ?, ?, 'NorthSky Supply', ?, ?, NULL, ?, ?, ?, 'cpa', ?, 350.0, 0, 'active', ?, ?)
  `);

  let northskyInserted = 0;
  for (const prod of NORTHSKY_CURATED_CATALOG) {
    const existing = db
      .prepare('SELECT id FROM affiliate_offers WHERE slug = ?')
      .get(prod.slug) as { id: number } | undefined;
    if (existing) continue;

    const targetTopic =
      prod.matchScope === 'network_wide'
        ? null
        : resolveBestTopicForItem(
            {
              topicSlug: prod.topicHintSlug,
              title: prod.title,
              summary: prod.description,
              keywords: prod.keywords,
            },
            allTopics
          );
    const topicId = targetTopic?.id ?? null;
    const affiliateUrl = buildAwinNorthSkyUrl(
      prod.productUrl,
      activeSettings.awinAffiliateId,
      activeSettings.northskyAwinMid
    );
    const offerScope = prod.matchScope === 'specific' ? 'specific' : 'topic_general';
    const kwJson = JSON.stringify(prod.keywords);

    const offerRes = insertOffer.run(
      prod.slug,
      prod.title,
      prod.description,
      prod.productUrl,
      affiliateUrl,
      prod.priceLabel,
      prod.commissionRate,
      prod.avgOrderValue,
      topicId,
      kwJson,
      offerScope,
      prod.weight
    );
    const offerId = Number(offerRes.lastInsertRowid);
    const ctaText = formatCompliantCta('NorthSky Supply', 'tool', prod.priceLabel);

    insertCampaign.run(
      `NorthSky Featured: ${prod.title.slice(0, 48)}`,
      prod.slotType,
      prod.headline,
      prod.description,
      ctaText,
      affiliateUrl,
      `aff-${prod.slug}`,
      topicId,
      kwJson,
      prod.matchScope,
      Number((prod.avgOrderValue * prod.commissionRate).toFixed(2)),
      prod.weight,
      offerId
    );
    northskyInserted++;
  }

  // Upsert newly approved 3D Printing Partners: Qidi Tech (Awin 33397) & Creality US (CJ)
  const insertPartnerOffer = db.prepare(`
    INSERT INTO affiliate_offers (
      slug, title, description, merchant, network, destination_url, affiliate_url,
      image_url, price_label, commission_rate, avg_order_value, topic_id,
      content_item_id, keywords_json, match_scope, auto_generated, status, weight
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, ?, ?, 0, 'active', ?)
  `);
  const insertPartnerCampaign = db.prepare(`
    INSERT INTO ad_campaigns (
      name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
      destination_url, tracking_slug, image_url, topic_id, keywords_json, match_scope,
      pricing_model, rate_usd, daily_budget_usd, auto_generated, status, weight, offer_id
    ) VALUES (?, ?, 'affiliate', ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'cpa', ?, 400.0, 0, 'active', ?, ?)
  `);

  for (const prod of PARTNER_3D_PRINTING_CATALOG) {
    const existing = db
      .prepare('SELECT id FROM affiliate_offers WHERE slug = ?')
      .get(prod.slug) as { id: number } | undefined;
    if (existing) continue;

    const targetTopic = resolveBestTopicForItem(
      {
        topicSlug: prod.topicHintSlug,
        title: prod.title,
        summary: prod.description,
        keywords: prod.keywords,
      },
      allTopics
    );
    const topicId = targetTopic?.id ?? null;
    const affiliateUrl =
      prod.merchant === 'Qidi Tech'
        ? buildAwinQidiUrl(activeSettings.awinAffiliateId)
        : buildCrealityUsUrl();
    const offerScope = prod.matchScope === 'specific' ? 'specific' : 'topic_general';
    const kwJson = JSON.stringify(prod.keywords);

    const offerRes = insertPartnerOffer.run(
      prod.slug,
      prod.title,
      prod.description,
      prod.merchant,
      prod.network,
      prod.destinationUrl,
      affiliateUrl,
      prod.priceLabel,
      prod.commissionRate,
      prod.avgOrderValue,
      topicId,
      kwJson,
      offerScope,
      prod.weight
    );
    const offerId = Number(offerRes.lastInsertRowid);
    insertPartnerCampaign.run(
      `${prod.merchant}: ${prod.title.slice(0, 48)}`,
      prod.merchant,
      prod.network,
      prod.slotType,
      prod.headline,
      prod.description,
      prod.ctaText,
      prod.badgeText,
      affiliateUrl,
      `aff-${prod.slug}`,
      topicId,
      kwJson,
      prod.matchScope,
      Number((prod.avgOrderValue * prod.commissionRate).toFixed(2)),
      prod.weight,
      offerId
    );
    northskyInserted++;
  }

  // Replace any leftover bookshop.org fallback content URLs with Amazon Associates search links
  const bookshopContent = db
    .prepare(`SELECT id, title, isbn FROM content_items WHERE LOWER(url) LIKE '%bookshop.org%'`)
    .all() as Array<{ id: number; title: string; isbn: string | null }>;
  const updContentUrl = db.prepare('UPDATE content_items SET url = ? WHERE id = ?');
  for (const bc of bookshopContent) {
    const { affiliateUrl } = buildAmazonTrackedUrl(
      bc.title,
      activeSettings.amazonAffiliateTag,
      bc.isbn
    );
    updContentUrl.run(affiliateUrl, bc.id);
  }

  // Refresh every existing offer & campaign strictly onto NorthSky Supply (Awin) or Amazon Associates
  const refreshedOffers = refreshAllAffiliateLinks();
  recomputeContextualMatches();

  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('affiliate_migration_version', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(AFFILIATE_MIGRATION_VERSION);

  return { migrated: true, northskyInserted, refreshedOffers };
}
