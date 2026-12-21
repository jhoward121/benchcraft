#!/usr/bin/env bun
/**
 * Standalone Spotlight Sync Script for GitHub Actions
 * Runs full YouTube sync (Atom RSS + live probe + videos.list) for all enabled channels
 * Writes results to Neon/Postgres (same database as Cloudflare Worker)
 *
 * Usage: npx tsx server/spotlightSync.ts
 * Env vars required: DATABASE_URL, YOUTUBE_API_KEY
 */

import { neon } from '@neondatabase/serverless';
import {
  DEFAULT_SPOTLIGHT_CHANNELS,
  syncSpotlightChannelsData,
  type SpotlightChannelSeed,
} from './services/youtubeSpotlightUtils.js';

const sql = neon(process.env.DATABASE_URL!);
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY!;

interface SpotlightChannelRow {
  id: number;
  channel_id: string;
  handle: string;
  name: string;
  topic_slug: string | null;
  avatar_url: string | null;
  channel_url: string;
  uploads_playlist_id: string;
  enabled: boolean;
  last_checked_at: string | null;
}

async function ensureSpotlightChannels(): Promise<void> {
  const existing = await sql`SELECT COUNT(*) AS cnt FROM spotlight_channels`;
  if (Number(existing[0]?.cnt || 0) > 0) return;

  for (const ch of DEFAULT_SPOTLIGHT_CHANNELS) {
    await sql`
      INSERT INTO spotlight_channels (
        channel_id, handle, name, topic_slug, channel_url, uploads_playlist_id, enabled
      ) VALUES (
        ${ch.channelId}, ${ch.handle}, ${ch.name}, ${ch.topicSlug}, ${ch.channelUrl}, ${ch.uploadsPlaylistId}, 1
      )
      ON CONFLICT (channel_id) DO NOTHING
    `;
  }
  console.log('✓ Seeded default spotlight channels');
}

async function getLastSyncedAt(): Promise<string | null> {
  const row = await sql`SELECT value FROM settings WHERE key = 'spotlight_last_synced_at'`;
  return row[0]?.value || null;
}

async function setLastSyncedAt(iso: string): Promise<void> {
  await sql`
    INSERT INTO settings (key, value, updated_at) VALUES ('spotlight_last_synced_at', ${iso}, NOW())
    ON CONFLICT (key) DO UPDATE SET value = ${iso}, updated_at = NOW()
  `;
}

async function main(): Promise<void> {
  console.log('🚀 Starting Spotlight Sync (GitHub Actions → Neon)');
  const startTime = Date.now();

  try {
    // 1. Ensure channels exist
    await ensureSpotlightChannels();

    // 2. Get all enabled channels
    const channelRows = (await sql`
      SELECT * FROM spotlight_channels WHERE enabled = 1 ORDER BY id ASC
    `) as SpotlightChannelRow[];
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
    const channelsForSync = rotatedRows.map(c => ({
      id: c.id,
      channelId: c.channel_id,
      name: c.name,
      avatarUrl: c.avatar_url,
      uploadsPlaylistId: c.uploads_playlist_id,
      channelUrl: c.channel_url,
    }));

    // 4. Run full sync (with Atom RSS for latest releases)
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

    console.log(`📊 Sync results:`);
    console.log(`   Channels checked: ${synced.checkedChannelIds.length}`);
    console.log(`   Release feeds retrieved: ${discovered.size}`);
    console.log(`   Atom RSS failures: ${synced.atomFailures ?? 0} (API fallback used: ${synced.apiFallbackUsed ?? 0})`);
    console.log(`   Videos found: ${synced.videos.length}`);
    console.log(`   Live: ${synced.liveCount}`);
    console.log(`   Upcoming: ${synced.upcomingCount}`);

    // 5. Update channel avatars/handles & last_checked_at
    const nowIso = new Date().toISOString();
    for (const ch of channelRows) {
      const meta = synced.channelAvatars.get(ch.channel_id);
      if (synced.checkedChannelIds.includes(ch.id)) {
        await sql`
          UPDATE spotlight_channels
          SET avatar_url = COALESCE(${meta?.avatarUrl ?? null}, avatar_url),
              handle = COALESCE(NULLIF(${meta?.handle ?? ''}, ''), handle),
              last_checked_at = ${nowIso}
          WHERE id = ${ch.id}
        `;
      }
    }

    // 6. Upsert videos (reset stale live/upcoming first)
    const activeBroadcastIds = new Set(
      synced.videos.filter(v => v.liveStatus !== 'none').map(v => v.videoId)
    );

    // Clear stale live/upcoming flags (only for channels whose feed was actually retrieved,
    // so a temporary YouTube outage never wipes valid live/upcoming entries)
    for (const ch of channelRows) {
      if (!discovered.has(ch.id)) continue;
      const stale = (await sql`
        SELECT video_id FROM spotlight_videos
        WHERE channel_row_id = ${ch.id} AND live_status != 'none'
      `) as { video_id: string }[];
      for (const s of stale) {
        if (!activeBroadcastIds.has(s.video_id)) {
          await sql`
            UPDATE spotlight_videos
            SET live_status = 'none', concurrent_viewers = NULL, updated_at = ${nowIso}
            WHERE video_id = ${s.video_id}
          `;
        }
      }
    }

    // Upsert all synced videos
    let videosUpserted = 0;
    for (const v of synced.videos) {
      await sql`
        INSERT INTO spotlight_videos (
          video_id, channel_row_id, channel_name, channel_avatar, title, description,
          thumbnail_url, watch_url, embed_url, live_status, scheduled_start_at,
          actual_start_at, concurrent_viewers, duration, published_at, updated_at
        ) VALUES (
          ${v.videoId}, ${v.channelRowId}, ${v.channelName}, ${v.channelAvatar},
          ${v.title}, ${v.description}, ${v.thumbnailUrl}, ${v.watchUrl}, ${v.embedUrl},
          ${v.liveStatus}, ${v.scheduledStartAt}, ${v.actualStartAt},
          ${v.concurrentViewers}, ${v.duration}, ${v.publishedAt}, ${nowIso}
        )
        ON CONFLICT (video_id) DO UPDATE SET
          channel_name = EXCLUDED.channel_name,
          channel_avatar = COALESCE(EXCLUDED.channel_avatar, spotlight_videos.channel_avatar),
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          thumbnail_url = EXCLUDED.thumbnail_url,
          live_status = EXCLUDED.live_status,
          scheduled_start_at = EXCLUDED.scheduled_start_at,
          actual_start_at = EXCLUDED.actual_start_at,
          concurrent_viewers = EXCLUDED.concurrent_viewers,
          duration = COALESCE(EXCLUDED.duration, spotlight_videos.duration),
          published_at = EXCLUDED.published_at,
          updated_at = EXCLUDED.updated_at
      `;
      videosUpserted++;
    }

    // Remove scheduled upcoming streams whose start time has already passed (never went live)
    await sql`
      DELETE FROM spotlight_videos
      WHERE live_status = 'upcoming'
        AND actual_start_at IS NULL
        AND scheduled_start_at IS NOT NULL
        AND scheduled_start_at <= ${nowIso}
    `;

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