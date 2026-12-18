import { db, getSettings, mapAutomationRunRow } from '../db.js';
import type { AutomationRun } from '../types.js';
import { curateTopicContent } from './contentCurator.js';
import { runAutoAffiliateCreation } from './affiliateEngine.js';
import { recomputeContextualMatches, runAdYieldOptimizer } from './adManager.js';

let activeRunPromise: Promise<AutomationRun> | null = null;
let intervalHandle: NodeJS.Timeout | null = null;
let nextScheduledRunAt: string | null = null;

export function getSchedulerStatus(): {
  isRunning: boolean;
  automationEnabled: boolean;
  intervalMinutes: number;
  nextScheduledRunAt: string | null;
} {
  const settings = getSettings();
  return {
    isRunning: activeRunPromise !== null,
    automationEnabled: settings.automationEnabled,
    intervalMinutes: settings.automationIntervalMinutes,
    nextScheduledRunAt: settings.automationEnabled ? nextScheduledRunAt : null,
  };
}

/**
 * Executes the full 5-stage autonomous pipeline:
 * 1. Multi-source Content Curation (YouTube RSS/API, Google News RSS, Open Library/Google Books, Maker Magazines)
 * 2. Entity & Keyword Extraction (inline inside curator)
 * 3. Automated Affiliate Offer & Link Minting (Specific + Topic-General)
 * 4. Automated Contextual Ad Placement & Relevance Scoring
 * 5. Multi-Armed Bandit Ad Yield Optimization & Budget Pacing
 */
export async function runAutomationPipeline(options?: {
  triggerType?: 'scheduled' | 'manual' | 'new_topic';
  topicId?: number;
}): Promise<AutomationRun> {
  if (activeRunPromise) {
    return activeRunPromise;
  }

  const triggerType = options?.triggerType || 'manual';

  activeRunPromise = (async () => {
    const insertRun = db.prepare(`
      INSERT INTO automation_runs (trigger_type, status, summary_log_json, started_at)
      VALUES (?, 'running', '[]', datetime('now'))
    `);
    const runId = Number(insertRun.run(triggerType).lastInsertRowid);
    const logs: string[] = [];

    let topicsProcessed = 0;
    let itemsCurated = 0;
    let affiliatesMinted = 0;
    let matchesUpdated = 0;
    let optimizerActions = 0;

    try {
      const topicRows = (
        options?.topicId
          ? db.prepare('SELECT id, name FROM topics WHERE id = ?').all(options.topicId)
          : db.prepare('SELECT id, name FROM topics WHERE auto_curate = 1').all()
      ) as Array<{ id: number; name: string }>;

      logs.push(
        `[Stage 1/5 • Curation] Starting automated discovery across ${topicRows.length} topic(s)...`
      );

      for (const t of topicRows) {
        const res = await curateTopicContent(t.id);
        topicsProcessed++;
        itemsCurated += res.insertedCount;
        logs.push(...res.notes);
      }

      logs.push('[Stage 2/5 • Entities] Extracted tools, materials, brands, and ISBN metadata for all items.');

      logs.push('[Stage 3/5 • Affiliate Factory] Minting tracked affiliate offers and /go redirect links...');
      const aff = runAutoAffiliateCreation(options?.topicId);
      affiliatesMinted = aff.affiliatesMinted;
      logs.push(...aff.notes);

      logs.push('[Stage 4/5 • Contextual Matcher] Pairing specific & topic-general ads to curated content...');
      const matched = recomputeContextualMatches(options?.topicId);
      matchesUpdated = matched.matchesUpdated;
      logs.push(...matched.notes);

      logs.push('[Stage 5/5 • Yield Optimizer] Rebalancing campaign impression weights by live eRPM/CTR...');
      const opt = runAdYieldOptimizer();
      optimizerActions = opt.optimizerActions;
      logs.push(...opt.notes);

      db.prepare(`
        UPDATE automation_runs
        SET status = 'completed',
            topics_processed = ?,
            items_curated = ?,
            affiliates_minted = ?,
            matches_updated = ?,
            optimizer_actions = ?,
            summary_log_json = ?,
            completed_at = datetime('now')
        WHERE id = ?
      `).run(
        topicsProcessed,
        itemsCurated,
        affiliatesMinted,
        matchesUpdated,
        optimizerActions,
        JSON.stringify(logs),
        runId
      );
    } catch (err) {
      logs.push(`Pipeline error: ${err instanceof Error ? err.message : String(err)}`);
      db.prepare(`
        UPDATE automation_runs
        SET status = 'failed',
            topics_processed = ?,
            items_curated = ?,
            affiliates_minted = ?,
            matches_updated = ?,
            optimizer_actions = ?,
            summary_log_json = ?,
            completed_at = datetime('now')
        WHERE id = ?
      `).run(
        topicsProcessed,
        itemsCurated,
        affiliatesMinted,
        matchesUpdated,
        optimizerActions,
        JSON.stringify(logs),
        runId
      );
    } finally {
      activeRunPromise = null;
    }

    const finalRow = db
      .prepare('SELECT * FROM automation_runs WHERE id = ?')
      .get(runId) as Record<string, unknown>;
    return mapAutomationRunRow(finalRow);
  })();

  return activeRunPromise;
}

export function startAutomationScheduler(): void {
  stopAutomationScheduler();
  const settings = getSettings();
  if (!settings.automationEnabled) {
    nextScheduledRunAt = null;
    return;
  }

  const intervalMs = Math.max(1, settings.automationIntervalMinutes) * 60_000;
  nextScheduledRunAt = new Date(Date.now() + intervalMs).toISOString();

  intervalHandle = setInterval(() => {
    const latest = getSettings();
    if (!latest.automationEnabled) return;
    nextScheduledRunAt = new Date(
      Date.now() + Math.max(1, latest.automationIntervalMinutes) * 60_000
    ).toISOString();
    void runAutomationPipeline({ triggerType: 'scheduled' });
  }, intervalMs);

  intervalHandle.unref?.();
}

export function stopAutomationScheduler(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
