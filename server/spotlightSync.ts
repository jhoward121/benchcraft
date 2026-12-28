#!/usr/bin/env bun
/**
 * Standalone Spotlight Sync Script for GitHub Actions
 * Runs full YouTube sync (Atom RSS + live probe + videos.list) for all enabled channels
 * Writes results to Cloudflare D1 via the `cf d1 query` CLI (no Neon dependency)
 *
 * Usage:
 *   $env:D1_DATABASE_ID="645a1813-2baf-434b-98ba-05fe7098d415"   (prod, dev, or test D1 database ID)
 *   $env:CLOUDFLARE_API_TOKEN="..."
 *   $env:CLOUDFLARE_ACCOUNT_ID="..."
 *   $env:YOUTUBE_API_KEY="..."
 *   npx tsx server/spotlightSync.ts
 */

import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  DEFAULT_SPOTLIGHT_CHANNELS,
  syncSpotlightChannelsData,
} from './services/youtubeSpotlightUtils.js';

const D1_DATABASE_ID = process.env.D1_DATABASE_ID || process.env.CF_D1_DATABASE_ID || '';

if (!D1_DATABASE_ID) {
  console.error('ERROR: Set D1_DATABASE_ID (or CF_D1_DATABASE_ID) to your Cloudflare D1 database ID first.');
  process.exit(1);
}

const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY!;

if (!YOUTUBE_API_KEY) {
  console.error('ERROR: Set YOUTUBE_API_KEY first.');
  process.exit(1);
}

type D1Row = Record<string, unknown>;

/**
 * Execute one or more SQL statements against the target D1 database via the `cf d1 query` CLI.
 * Returns an array of result blocks (one per statement), each containing a `results` array of rows.
 */
function runD1Sql(sqlStatements: string[]): Array<Array<D1Row>> {
  if (sqlStatements.length === 0) return [];
  const combinedSql = sqlStatements.join('; ');
  const localCfScript = path.resolve(process.cwd(), 'node_modules', 'cf', 'bin', 'cf');
  const raw = fs.existsSync(localCfScript)
    ? execFileSync(
        process.execPath,
        [localCfScript, 'd1', 'query', D1_DATABASE_ID, '-q', '--sql', combinedSql],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: false }
      )
    : execFileSync(
        process.platform === 'win32' ? 'npx.cmd' : 'npx',
        ['cf', 'd1', 'query', D1_DATABASE_ID, '-q', '--sql', combinedSql],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' }
      );
  const firstBracket = raw.indexOf('[');
  const firstBrace = raw.indexOf('{');
  const start =
    firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)
      ? firstBracket
      : firstBrace;
  if (start === -1) {
    throw new Error(`Unexpected cf d1 query output (no JSON): ${raw.slice(0, 300)}`);
  }
  const parsed = JSON.parse(raw.slice(start)) as
    | Array<{ results?: D1Row[] }>
    | { result?: Array<{ results?: D1Row[] }>; results?: D1Row[] };
  if (Array.isArray(parsed)) {
    return parsed.map((block) => block?.results || []);
  }
  if (Array.isArray(parsed.result)) {
    return parsed.result.map((block) => block?.results || []);
  }
  if (Array.isArray(parsed.results)) {
    return [parsed.results];
  }
  return [];
}

/** Escape a value for inline use in a SQL string literal (D1 has no parameter binding via the CLI). */
function escapeSql(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  const s = String(val);
  return `'${s.replace(/'/g, "''")}'`;
}

interface SpotlightChannelRow {
  id: number;
  channel_id: string;
  handle: string;
  name: string;
  topic_slug: string | null;
  avatar_url: string | null;
  channel_url: string;
  uploads_playlist_id: string;
  enabled: number;
  last_checked_at: string | null;
}

interface ChannelAvatarMeta {
  avatarUrl: string | null;
  handle?: string;
  name?: string;
}

async function ensureSpotlightChannels(): Promise<void> {
  const existing = runD1Sql([`SELECT COUNT(*) AS cnt FROM spotlight_channels`]);
  const cnt = Number(existing[0]?.[0]?.cnt || 0);
  if (cnt > 0) return;

  const statements = DEFAULT_SPOTLIGHT_CHANNELS.map((ch) =>
    `INSERT INTO spotlight_channels (channel_id, handle, name, topic_slug, channel_url, uploads_playlist_id, enabled)
     VALUES (
       ${escapeSql(ch.channelId)}, ${escapeSql(ch.handle)}, ${escapeSql(ch.name)},
       ${escapeSql(ch.topicSlug)}, ${escapeSql(ch.channelUrl)}, ${escapeSql(ch.uploadsPlaylistId)}, 1
     )
     ON CONFLICT (channel_id) DO NOTHING`
  );
  runD1Sql(statements);
  console.log('✓ Seeded default spotlight channels');
}

async function getLastSyncedAt(): Promise<string | null> {
  const row = runD1Sql([`SELECT value FROM settings WHERE key = 'spotlight_last_synced_at'`]);
  return (row[0]?.[0]?.value as string | undefined) || null;
}

async function setLastSyncedAt(iso: string): Promise<void> {
  runD1Sql([
    `INSERT INTO settings (key, value, updated_at)
     VALUES ('spotlight_last_synced_at', ${escapeSql(iso)}, datetime('now'))
     ON CONFLICT (key) DO UPDATE SET value = ${escapeSql(iso)}, updated_at = datetime('now')`
  ]);
}

async function main(): Promise<void> {
  console.log('🚀 Starting Spotlight Sync (GitHub Actions → D1)');
  const startTime = Date.now();

  try {
    // 1. Ensure channels exist
    await ensureSpotlightChannels();

    // 2. Get all enabled channels
    const channelRows = (runD1Sql([
      `SELECT * FROM spotlight_channels WHERE enabled = 1 ORDER BY id ASC`
    ])[0] as unknown as SpotlightChannelRow[]);
    console.log(`📺 Found ${channelRows.length} enabled channels`);

    if (channelRows.length === 0) {
      console.log('No channels to sync');
      return;
    }

    // 3. Prepare channels for sync (rotate order each 5-min run so the Data API fallback
    //    budget covers a different slice of channels whenever the free Atom feed is down)
    const API_FALLBACK_PER_RUN = 12; // 12 units x 288 runs/day ~= 3,456 of the 10,000 daily quota
    const slot = Math.floor(Date.now() / (5 * 60_000));
    const offset = (slot * API_FALLBACK_PER_RUN) % channelRows.length;
    const rotatedRows = [...channelRows.slice(offset), ...channelRows.slice(0, offset)];
    const channelsForSync = rotatedRows.map((c) => ({
      id: c.id,
      channelId: c.channel_id,
      name: c.name,
      avatarUrl: c.avatar_url,
      uploadsPlaylistId: c.uploads_playlist_id,
      channelUrl: c.channel_url,
    }));

    // 4. Run full sync (Atom RSS + live probe + videos.list)
    console.log('🔄 Running full sync (Atom RSS + live probe + videos.list)...');
    const synced = await syncSpotlightChannelsData(
      channelsForSync,
      YOUTUBE_API_KEY,
      {
        maxChannelsPerSync: channelsForSync.length,
        skipAtomRss: false,
        apiFallbackMaxChannels: API_FALLBACK_PER_RUN,
      }
    );

    const discovered = new Set(synced.discoveredChannelIds ?? synced.checkedChannelIds);
    const checkedIds = new Set(synced.checkedChannelIds);
    const channelAvatars = synced.channelAvatars as Map<string, ChannelAvatarMeta>;

    console.log(`📊 Sync results:`);
    console.log(`   Channels checked: ${synced.checkedChannelIds.length}`);
    console.log(`   Release feeds retrieved: ${discovered.size}`);
    console.log(`   Atom RSS failures: ${synced.atomFailures ?? 0} (API fallback used: ${synced.apiFallbackUsed ?? 0})`);
    console.log(`   Videos found: ${synced.videos.length}`);
    console.log(`   Live: ${synced.liveCount}`);
    console.log(`   Upcoming: ${synced.upcomingCount}`);

    // 5. Update channel avatars/handles & last_checked_at
    const nowIso = new Date().toISOString();
    const channelUpdateStatements: string[] = [];
    for (const ch of channelRows) {
      if (!checkedIds.has(ch.id)) continue;
      const meta = channelAvatars.get(ch.channel_id);
      const avatarUrl = meta?.avatarUrl ?? null;
      const handle = meta?.handle ?? null;
      channelUpdateStatements.push(
        `UPDATE spotlight_channels
         SET avatar_url = COALESCE(${escapeSql(avatarUrl)}, avatar_url),
             handle = COALESCE(NULLIF(${escapeSql(handle ?? ''), ''}, handle), handle),
             last_checked_at = ${escapeSql(nowIso)}
         WHERE id = ${ch.id}`
      );
    }
    if (channelUpdateStatements.length > 0) {
      runD1Sql(channelUpdateStatements);
    }

    // 6. Upsert videos (reset stale live/upcoming first)
    const activeBroadcastIds = new Set(
      synced.videos.filter((v) => v.liveStatus !== 'none').map((v) => v.videoId)
    );

    // Clear stale live/upcoming flags (only for channels whose feed was actually retrieved,
    // so a temporary YouTube outage never wipes valid live/upcoming entries)
    for (const ch of channelRows) {
      if (!discovered.has(ch.id)) continue;
      const stale = runD1Sql([
        `SELECT video_id FROM spotlight_videos WHERE channel_row_id = ${ch.id} AND live_status != 'none'`
      ])[0] as { video_id: string }[];
      for (const s of stale) {
        if (!activeBroadcastIds.has(s.video_id)) {
          runD1Sql([
            `UPDATE spotlight_videos
             SET live_status = 'none', concurrent_viewers = NULL, updated_at = ${escapeSql(nowIso)}
             WHERE video_id = ${escapeSql(s.video_id)}`
          ]);
        }
      }
    }

    // Upsert all synced videos — batched to stay well under D1 response limits
    let videosUpserted = 0;
    const videoBatchSize = 50;
    for (let i = 0; i < synced.videos.length; i += videoBatchSize) {
      const batch = synced.videos.slice(i, i + videoBatchSize);
      const statements: string[] = [];
      for (const v of batch) {
        statements.push(
          `INSERT INTO spotlight_videos (
             video_id, channel_row_id, channel_name, channel_avatar, title, description,
             thumbnail_url, watch_url, embed_url, live_status, scheduled_start_at,
             actual_start_at, concurrent_viewers, duration, published_at, updated_at
           ) VALUES (
             ${escapeSql(v.videoId)}, ${v.channelRowId}, ${escapeSql(v.channelName)}, ${escapeSql(v.channelAvatar)},
             ${escapeSql(v.title)}, ${escapeSql(v.description)}, ${escapeSql(v.thumbnailUrl)}, ${escapeSql(v.watchUrl)},
             ${escapeSql(v.embedUrl)}, ${escapeSql(v.liveStatus)}, ${escapeSql(v.scheduledStartAt)},
             ${escapeSql(v.actualStartAt)}, ${v.concurrentViewers === null || v.concurrentViewers === undefined ? 'NULL' : String(v.concurrentViewers)},
             ${escapeSql(v.duration)}, ${escapeSql(v.publishedAt)}, ${escapeSql(nowIso)}
           )
           ON CONFLICT (video_id) DO UPDATE SET
             channel_name = EXCLUDED.channel_name,
             channel_avatar = COALESCE(EXCLUDED.channel_avatar, spotlight_videos.channel_avatar),
             title = EXCLUDED.title,
             description = EXCLUDED.description,
             thumbnail_url = EXCLUDED.thumbnail_url,
             watch_url = EXCLUDED.watch_url,
             embed_url = EXCLUDED.embed_url,
             live_status = EXCLUDED.live_status,
             scheduled_start_at = EXCLUDED.scheduled_start_at,
             actual_start_at = EXCLUDED.actual_start_at,
             concurrent_viewers = COALESCE(EXCLUDED.concurrent_viewers, spotlight_videos.concurrent_viewers),
             duration = COALESCE(EXCLUDED.duration, spotlight_videos.duration),
             published_at = EXCLUDED.published_at,
             updated_at = EXCLUDED.updated_at`
        );
      }
      runD1Sql(statements);
      videosUpserted += batch.length;
    }

    // Remove scheduled upcoming streams whose start time has already passed (never went live)
    runD1Sql([
      `DELETE FROM spotlight_videos
       WHERE live_status = 'upcoming'
         AND actual_start_at IS NULL
         AND scheduled_start_at IS NOT NULL
         AND scheduled_start_at <= ${escapeSql(nowIso)}`
    ]);

    // 7. Update last synced timestamp
    await setLastSyncedAt(nowIso);

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`✅ Sync complete in ${duration}s`);
    console.log(`   Videos upserted: ${videosUpserted}`);
    console.log(`   Last synced: ${nowIso}`);

  } catch (error) {
    console.error('❌ Sync failed:', error);
    process.exit(1);
  }
}

main();
