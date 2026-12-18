import { db, getSettings, mapCampaignRow, mapContentRow } from '../db.js';
import type { AdCampaign, AdSlotType, MatchedAdView } from '../types.js';

/**
 * Automatically pairs every curated content item with its highest-scoring
 * content-specific affiliate offers AND topic-general / third-party ad campaigns.
 */
export function recomputeContextualMatches(topicIdFilter?: number): {
  matchesUpdated: number;
  notes: string[];
} {
  const settings = getSettings();
  const contentRows = (
    topicIdFilter
      ? db.prepare('SELECT * FROM content_items WHERE topic_id = ?').all(topicIdFilter)
      : db.prepare('SELECT * FROM content_items').all()
  ) as Array<Record<string, unknown>>;

  const campaignRows = db
    .prepare(`SELECT * FROM ad_campaigns WHERE status IN ('active', 'optimizing')`)
    .all() as Array<Record<string, unknown>>;

  const campaigns = campaignRows.map(mapCampaignRow).filter((c) => {
    if (c.spentTodayUsd >= c.dailyBudgetUsd) return false;
    if (settings.thirdPartyMode === 'affiliate_only' && c.adType !== 'affiliate') {
      return false;
    }
    return true;
  });

  // Lookup offer -> contentItemId mapping for exact content-item attribution
  const offerContentRows = db
    .prepare('SELECT id, content_item_id FROM affiliate_offers WHERE content_item_id IS NOT NULL')
    .all() as Array<{ id: number; content_item_id: number }>;
  const offerContentMap = new Map(offerContentRows.map((r) => [r.id, r.content_item_id]));

  const deleteMatches = db.prepare('DELETE FROM content_ad_matches WHERE content_item_id = ?');
  const insertMatch = db.prepare(`
    INSERT OR REPLACE INTO content_ad_matches (
      content_item_id, campaign_id, match_type, relevance_score,
      matched_keywords_json, reason, slot_type, rank_order, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `);

  let matchesUpdated = 0;

  for (const row of contentRows) {
    const item = mapContentRow(row);
    const itemKeywords = new Set(item.keywords.map((k) => k.toLowerCase()));
    const titleLower = `${item.title} ${item.summary}`.toLowerCase();

    const scored = campaigns
      .map((camp) => {
        let score = 0;
        const matchedKeywords: string[] = [];
        let isSpecific = false;

        // 1. Direct content-item minted affiliate match
        if (camp.offerId && offerContentMap.get(camp.offerId) === item.id) {
          score += 52;
          isSpecific = true;
        }

        // 2. Keyword & phrase overlap
        for (const kw of camp.keywords) {
          const clean = kw.toLowerCase().trim();
          if (!clean) continue;
          if (itemKeywords.has(clean) || titleLower.includes(clean)) {
            matchedKeywords.push(clean);
            score += 12;
          }
        }
        if (matchedKeywords.length >= 2) {
          isSpecific = true;
        }

        // 3. Topic alignment
        if (camp.topicId === item.topicId) {
          score += 24;
        } else if (camp.matchScope === 'network_wide') {
          score += 14;
        } else if (camp.topicId !== null && camp.topicId !== item.topicId) {
          // Cross-topic penalty unless very strong keyword match
          score -= 18;
        }

        // 4. Third-party priority boost if configured
        if (
          settings.thirdPartyMode === 'adsense_priority' &&
          camp.adType !== 'affiliate'
        ) {
          score += 12;
        }

        // 5. Bandit performance weight multiplier
        const weighted = Math.max(0, Math.min(99, Math.round(score * (0.75 + camp.weight * 0.25))));
        const matchType: 'specific' | 'topic_general' =
          isSpecific || (camp.matchScope === 'specific' && matchedKeywords.length >= 1)
            ? 'specific'
            : 'topic_general';

        const reason =
          matchType === 'specific'
            ? matchedKeywords.length > 0
              ? `Specific content match on ${matchedKeywords.slice(0, 3).join(', ')} (${camp.advertiser})`
              : `Auto-minted specifically for this ${item.contentType} (${camp.advertiser})`
            : camp.adType === 'affiliate'
              ? `Topic-general affiliate recommendation (${camp.advertiser})`
              : `Third-party contextual ${camp.adType.replace('third_party_', '')} ad (${camp.network})`;

        return {
          campaign: camp,
          score: weighted,
          matchType,
          matchedKeywords: matchedKeywords.slice(0, 5),
          reason,
        };
      })
      .filter((x) => x.score >= 16)
      .sort((a, b) => b.score - a.score);

    // Pick balanced mix: top 2 specific matches + top 2 topic-general / third-party matches
    const specificPicks = scored.filter((s) => s.matchType === 'specific').slice(0, 2);
    const generalPicks = scored
      .filter((s) => s.matchType === 'topic_general' || s.campaign.adType !== 'affiliate')
      .filter((s) => !specificPicks.some((sp) => sp.campaign.id === s.campaign.id))
      .slice(0, 2);

    const combined = [...specificPicks, ...generalPicks].slice(0, 4);

    deleteMatches.run(item.id);
    combined.forEach((pick, idx) => {
      const slotType: AdSlotType =
        idx === 0 && item.contentType === 'youtube'
          ? 'under_video'
          : idx === 0
            ? 'inline_article'
            : 'sidebar';
      insertMatch.run(
        item.id,
        pick.campaign.id,
        pick.matchType,
        pick.score,
        JSON.stringify(pick.matchedKeywords),
        pick.reason,
        slotType,
        idx + 1
      );
      matchesUpdated++;
    });
  }

  return {
    matchesUpdated,
    notes: [
      `Contextual Ad Matcher scored ${contentRows.length} items against ${campaigns.length} active campaigns (${matchesUpdated} placements updated).`,
    ],
  };
}

/**
 * Multi-armed bandit / eRPM yield auto-optimizer.
 * Automatically promotes high-eRPM creatives, graduates exploring creatives,
 * and throttles/pauses underperformers or budget-capped campaigns.
 */
export function runAdYieldOptimizer(): {
  optimizerActions: number;
  notes: string[];
} {
  const settings = getSettings();
  if (!settings.autoAdOptimization) {
    return {
      optimizerActions: 0,
      notes: ['Automated ad yield optimizer is disabled in settings.'],
    };
  }

  const rows = db
    .prepare(`SELECT * FROM ad_campaigns WHERE status IN ('active', 'optimizing')`)
    .all() as Array<Record<string, unknown>>;
  const campaigns = rows.map(mapCampaignRow);
  if (campaigns.length === 0) {
    return { optimizerActions: 0, notes: [] };
  }

  const erpms = campaigns
    .filter((c) => c.impressions >= 20)
    .map((c) => (c.estimatedRevenue / Math.max(1, c.impressions)) * 1000)
    .sort((a, b) => a - b);

  const medianErpm = erpms.length > 0 ? erpms[Math.floor(erpms.length / 2)] : 8.5;

  const updateCamp = db.prepare(
    `UPDATE ad_campaigns SET weight = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
  );
  const updateOfferWeight = db.prepare(
    `UPDATE affiliate_offers SET weight = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
  );

  let optimizerActions = 0;
  const notes: string[] = [];

  for (const camp of campaigns) {
    // Budget cap guard
    if (camp.spentTodayUsd >= camp.dailyBudgetUsd) {
      updateCamp.run(camp.weight, 'paused', camp.id);
      optimizerActions++;
      notes.push(`Auto-paused "${camp.name}" — reached daily budget cap ($${camp.dailyBudgetUsd}).`);
      continue;
    }

    // Exploration graduation
    if (camp.status === 'optimizing' && camp.impressions >= 25) {
      updateCamp.run(Math.min(1.8, Number((camp.weight + 0.1).toFixed(2))), 'active', camp.id);
      optimizerActions++;
      notes.push(`Graduated "${camp.name}" from exploration to active serving.`);
      continue;
    }

    if (camp.impressions < 25) continue;

    const ctr = camp.clicks / camp.impressions;
    const erpm = (camp.estimatedRevenue / camp.impressions) * 1000;

    if (erpm >= medianErpm * 1.18 || ctr >= 0.045) {
      const nextWeight = Math.min(2.0, Number((camp.weight + 0.12).toFixed(2)));
      if (nextWeight !== camp.weight) {
        updateCamp.run(nextWeight, 'active', camp.id);
        if (camp.offerId) updateOfferWeight.run(nextWeight, 'active', camp.offerId);
        optimizerActions++;
        notes.push(
          `Boosted "${camp.name}" share weight to ${nextWeight}x (eRPM $${erpm.toFixed(2)}, CTR ${(ctr * 100).toFixed(1)}%).`
        );
      }
    } else if (camp.impressions >= 140 && ctr < 0.005 && erpm < medianErpm * 0.4) {
      updateCamp.run(0.45, 'paused', camp.id);
      if (camp.offerId) updateOfferWeight.run(0.45, 'paused', camp.offerId);
      optimizerActions++;
      notes.push(
        `Auto-paused low-yield creative "${camp.name}" (CTR ${(ctr * 100).toFixed(2)}%, eRPM $${erpm.toFixed(2)}).`
      );
    } else if (erpm < medianErpm * 0.72) {
      const nextWeight = Math.max(0.55, Number((camp.weight - 0.08).toFixed(2)));
      if (nextWeight !== camp.weight) {
        updateCamp.run(nextWeight, 'active', camp.id);
        if (camp.offerId) updateOfferWeight.run(nextWeight, 'active', camp.offerId);
        optimizerActions++;
      }
    }
  }

  if (optimizerActions === 0) {
    notes.push(
      `Yield Optimizer evaluated ${campaigns.length} active campaigns (median eRPM $${medianErpm.toFixed(2)}); portfolio balanced.`
    );
  }

  return { optimizerActions, notes };
}

export function getMatchedAdsForContent(contentItemIds: number[]): Map<number, MatchedAdView[]> {
  const result = new Map<number, MatchedAdView[]>();
  if (contentItemIds.length === 0) return result;

  const placeholders = contentItemIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT
         m.id AS match_id,
         m.content_item_id,
         m.campaign_id,
         m.match_type,
         m.relevance_score,
         m.matched_keywords_json,
         m.reason,
         m.slot_type AS match_slot_type,
         m.rank_order,
         c.*,
         t.name AS topic_name
       FROM content_ad_matches m
       JOIN ad_campaigns c ON c.id = m.campaign_id
       LEFT JOIN topics t ON t.id = c.topic_id
       WHERE m.content_item_id IN (${placeholders})
         AND c.status IN ('active', 'optimizing')
       ORDER BY m.content_item_id, m.rank_order ASC`
    )
    .all(...contentItemIds) as Array<Record<string, unknown>>;

  for (const r of rows) {
    const itemId = Number(r.content_item_id);
    const camp = mapCampaignRow(r);
    let matchedKeywords: string[] = [];
    try {
      matchedKeywords = JSON.parse(String(r.matched_keywords_json || '[]'));
    } catch {
      matchedKeywords = [];
    }
    const view: MatchedAdView = {
      matchId: Number(r.match_id),
      campaignId: camp.id,
      matchType: String(r.match_type) as 'specific' | 'topic_general',
      relevanceScore: Number(r.relevance_score || 50),
      matchedKeywords,
      reason: String(r.reason || ''),
      slotType: String(r.match_slot_type || camp.slotType) as AdSlotType,
      rankOrder: Number(r.rank_order || 1),
      campaign: camp,
    };
    const list = result.get(itemId) || [];
    list.push(view);
    result.set(itemId, list);
  }
  return result;
}

export function selectSlotAds(params: {
  slotType: AdSlotType;
  topicId?: number | null;
  limit?: number;
}): AdCampaign[] {
  const settings = getSettings();
  const limit = params.limit || 2;
  const rows = db
    .prepare(
      `SELECT c.*, t.name AS topic_name
       FROM ad_campaigns c
       LEFT JOIN topics t ON t.id = c.topic_id
       WHERE c.status IN ('active', 'optimizing')
         AND c.spent_today_usd < c.daily_budget_usd`
    )
    .all() as Array<Record<string, unknown>>;

  const candidates = rows
    .map(mapCampaignRow)
    .filter((c) => {
      if (settings.thirdPartyMode === 'affiliate_only' && c.adType !== 'affiliate') {
        return false;
      }
      // Keep topic-filtered views strictly relevant to the chosen topic or network-wide sponsors
      if (params.topicId && c.topicId !== null && c.topicId !== params.topicId) {
        return false;
      }
      return true;
    })
    .map((c) => {
      let score = c.weight * 30;
      if (c.slotType === params.slotType) score += 28;
      if (params.topicId && c.topicId === params.topicId) score += 35;
      if (c.matchScope === 'network_wide') score += 12;
      if (
        (params.slotType === 'leaderboard' || params.slotType === 'in_feed') &&
        c.adType !== 'affiliate'
      ) {
        score += 18;
      }
      if (settings.thirdPartyMode === 'adsense_priority' && c.adType !== 'affiliate') {
        score += 15;
      }
      // Small deterministic jitter for balanced rotation
      score += Math.random() * 8;
      return { campaign: c, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.campaign);

  return candidates;
}

export function recordAdEvent(params: {
  campaignId?: number | null;
  offerId?: number | null;
  contentItemId?: number | null;
  topicId?: number | null;
  eventType: 'impression' | 'click' | 'conversion';
  slotType?: string;
  referrerPath?: string;
}): { revenueDelta: number } {
  let camp: AdCampaign | null = null;
  if (params.campaignId) {
    const row = db
      .prepare('SELECT * FROM ad_campaigns WHERE id = ?')
      .get(params.campaignId) as Record<string, unknown> | undefined;
    if (row) camp = mapCampaignRow(row);
  }

  let revenueDelta = 0;
  if (camp) {
    if (params.eventType === 'impression' && camp.pricingModel === 'cpm') {
      revenueDelta = Number((camp.rateUsd / 1000).toFixed(4));
    } else if (params.eventType === 'click') {
      if (camp.pricingModel === 'cpc') {
        revenueDelta = camp.rateUsd;
      } else if (camp.pricingModel === 'cpa') {
        // Expected affiliate EPC (assumes ~8.5% qualified checkout conversion on high-intent maker gear clicks)
        revenueDelta = Number((camp.rateUsd * 0.085).toFixed(4));
      } else {
        revenueDelta = 0.12;
      }
    } else if (params.eventType === 'conversion') {
      revenueDelta = camp.rateUsd;
    }

    if (params.eventType === 'impression') {
      db.prepare(
        `UPDATE ad_campaigns
         SET impressions = impressions + 1,
             estimated_revenue = ROUND(estimated_revenue + ?, 4),
             spent_today_usd = ROUND(spent_today_usd + ?, 4),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(revenueDelta, revenueDelta, camp.id);
    } else if (params.eventType === 'click') {
      db.prepare(
        `UPDATE ad_campaigns
         SET clicks = clicks + 1,
             estimated_revenue = ROUND(estimated_revenue + ?, 4),
             spent_today_usd = ROUND(spent_today_usd + ?, 4),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(revenueDelta, revenueDelta, camp.id);
    }
  }

  const effectiveOfferId = params.offerId ?? camp?.offerId ?? null;
  if (effectiveOfferId) {
    if (params.eventType === 'impression') {
      db.prepare(
        `UPDATE affiliate_offers SET impressions = impressions + 1, updated_at = datetime('now') WHERE id = ?`
      ).run(effectiveOfferId);
    } else if (params.eventType === 'click') {
      db.prepare(
        `UPDATE affiliate_offers
         SET clicks = clicks + 1,
             estimated_revenue = ROUND(estimated_revenue + ?, 4),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(revenueDelta || 0.45, effectiveOfferId);
    }
  }

  db.prepare(
    `INSERT INTO ad_events (
      campaign_id, offer_id, content_item_id, topic_id, event_type, slot_type, revenue_delta_usd, referrer_path
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    camp?.id ?? null,
    effectiveOfferId,
    params.contentItemId ?? null,
    params.topicId ?? camp?.topicId ?? null,
    params.eventType,
    params.slotType || camp?.slotType || 'in_feed',
    revenueDelta,
    params.referrerPath || '/'
  );

  return { revenueDelta };
}
