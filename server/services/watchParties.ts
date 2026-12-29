import type express from 'express';
import { db } from '../db.js';
import type {
  WatchParty,
  WatchPartyVideo,
  WatchPartyChatMessage,
} from '../types.js';
import { checkAdminRequest, requireAdminAuth } from './auth.js';
import { slugify } from './keywordExtractor.js';
import {
  postToDiscordChannel,
  getDiscordBridgeConfig,
  fetchNewDiscordMessages,
} from './discordUtils.js';

/**
 * Watch Party Service
 *
 * Scheduled watch-party events where the latest 100 videos from all tracked
 * creators are played in succession on the site, with a Discord-linked text
 * chat and an associated Discord voice channel for live voice interaction.
 *
 * Parties are event-based and scheduled only — they do not run continuously.
 * A background scheduler checks for parties whose scheduled start time has
 * arrived and flips them to "live" status, seeding their video queue from
 * spotlight_videos.
 */

// ---------------------------------------------------------------------------
// In-memory scheduler state (process-local, matches the existing automation
// scheduler pattern in server/services/scheduler.ts)
// ---------------------------------------------------------------------------

let watchPartyInterval: NodeJS.Timeout | null = null;
let nextWatchPartyCheckAt: string | null = null;

export function getWatchPartySchedulerStatus(): {
  isRunning: boolean;
  nextCheckAt: string | null;
} {
  return {
    isRunning: watchPartyInterval !== null,
    nextCheckAt: nextWatchPartyCheckAt,
  };
}

export function startWatchPartyScheduler(): void {
  stopWatchPartyScheduler();
  // Check every 60 seconds for parties that should go live
  const intervalMs = 60_000;
  nextWatchPartyCheckAt = new Date(Date.now() + intervalMs).toISOString();

  watchPartyInterval = setInterval(() => {
    void processDueWatchParties();
    nextWatchPartyCheckAt = new Date(Date.now() + intervalMs).toISOString();
  }, intervalMs);

  watchPartyInterval.unref?.();
}

export function stopWatchPartyScheduler(): void {
  if (watchPartyInterval) {
    clearInterval(watchPartyInterval);
    watchPartyInterval = null;
  }
  nextWatchPartyCheckAt = null;
}

/**
 * Find scheduled watch parties whose start time has arrived and flip them
 * to "live", seeding the video queue from the latest spotlight videos.
 */
export async function processDueWatchParties(): Promise<{
  started: number;
  errors: string[];
}> {
  const now = new Date().toISOString();
  const due = db
    .prepare(
      `SELECT * FROM watch_parties
       WHERE status = 'scheduled' AND scheduled_start_at <= ?`
    )
    .all(now) as Array<Record<string, unknown>>;

  const errors: string[] = [];
  let started = 0;

  for (const row of due) {
    try {
      const partyId = Number(row.id);
      await startWatchParty(partyId);
      started++;
    } catch (err) {
      errors.push(
        `Watch party ${String(row.slug)}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return { started, errors };
}

/**
 * Start a watch party: flip status to 'live' and populate the video queue
 * with the latest 100 videos from all enabled spotlight channels.
 */
export function startWatchParty(partyId: number): void {
  const party = db
    .prepare('SELECT * FROM watch_parties WHERE id = ?')
    .get(partyId) as Record<string, unknown> | undefined;
  if (!party) {
    throw new Error(`Watch party ${partyId} not found`);
  }
  if (String(party.status) !== 'scheduled') {
    throw new Error(`Watch party ${partyId} is not in 'scheduled' status`);
  }

  // Fetch the latest 100 videos from all enabled spotlight channels, ordered by published_at DESC
  const latestVideos = db
    .prepare(
      `SELECT sv.video_id, sv.channel_name, sv.title, sv.thumbnail_url,
              sv.watch_url, sv.embed_url, sv.duration, sv.published_at
       FROM spotlight_videos sv
       JOIN spotlight_channels sc ON sc.id = sv.channel_row_id
       WHERE sc.enabled = 1
       ORDER BY sv.published_at DESC
       LIMIT 100`
    )
    .all() as Array<{
      video_id: string;
      channel_name: string;
      title: string;
      thumbnail_url: string;
      watch_url: string;
      embed_url: string;
      duration: string | null;
      published_at: string;
    }>;

  const insertVideo = db.prepare(
    `INSERT INTO watch_party_videos (
      watch_party_id, video_id, channel_name, title, thumbnail_url,
      watch_url, embed_url, duration, published_at, queue_position, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  );

  let pos = 0;
  for (const v of latestVideos) {
    insertVideo.run(
      partyId,
      v.video_id,
      v.channel_name,
      v.title,
      v.thumbnail_url,
      v.watch_url,
      v.embed_url,
      v.duration ?? null,
      v.published_at,
      pos
    );
    pos++;
  }

  db.prepare(
    `UPDATE watch_parties
     SET status = 'live', video_count = ?, current_video_index = 0,
         current_video_started_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
         last_synced_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
         updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
     WHERE id = ?`
  ).run(pos, partyId);

  // System chat message announcing the party start
  db.prepare(
    `INSERT INTO watch_party_chat (
      watch_party_id, source, author_name, content, created_at
    ) VALUES (?, 'system', 'BenchCraft Desk',
      'Watch party started — enjoying the latest creator videos together!', datetime('now'))`
  ).run(partyId);
}

/**
 * Advance the watch party to the next video in the queue.
 */
export function advanceVideo(partyId: number): {
  currentVideo: WatchPartyVideo | null;
  nextVideo: WatchPartyVideo | null;
} {
  const party = db
    .prepare('SELECT * FROM watch_parties WHERE id = ?')
    .get(partyId) as Record<string, unknown> | undefined;
  if (!party) {
    throw new Error(`Watch party ${partyId} not found`);
  }
  if (String(party.status) !== 'live') {
    throw new Error(`Watch party ${partyId} is not live`);
  }

  const currentIdx = Number(party.current_video_index);
  const nextIdx = currentIdx + 1;

  const currentVideo = db
    .prepare(
      `SELECT * FROM watch_party_videos
       WHERE watch_party_id = ? AND queue_position = ?`
    )
    .get(partyId, currentIdx) as Record<string, unknown> | undefined;

  const nextVideo = db
    .prepare(
      `SELECT * FROM watch_party_videos
       WHERE watch_party_id = ? AND queue_position = ?`
    )
    .get(partyId, nextIdx) as Record<string, unknown> | undefined;

  // Mark current as played
  if (currentVideo) {
    db.prepare(
      `UPDATE watch_party_videos SET played_at = datetime('now') WHERE id = ?`
    ).run(Number(currentVideo.id));
  }

  if (nextVideo) {
    db.prepare(
      `UPDATE watch_parties
       SET current_video_index = ?, current_video_started_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
       WHERE id = ?`
    ).run(nextIdx, partyId);

    // System message announcing next video
    db.prepare(
      `INSERT INTO watch_party_chat (
        watch_party_id, source, author_name, content, created_at
      ) VALUES (?, 'system', 'BenchCraft Desk',
        'Up next: ' || ?, datetime('now'))`
    ).run(partyId, String((nextVideo as Record<string, unknown>).title));
  } else {
    // Queue exhausted — end the party
    db.prepare(
      `UPDATE watch_parties
       SET status = 'ended', updated_at = datetime('now')
       WHERE id = ?`
    ).run(partyId);

    db.prepare(
      `INSERT INTO watch_party_chat (
        watch_party_id, source, author_name, content, created_at
      ) VALUES (?, 'system', 'BenchCraft Desk',
        'That wraps up this watch party! Thanks for watching with us.', datetime('now'))`
    ).run(partyId);
  }

  return {
    currentVideo: currentVideo ? (mapWatchPartyVideoRow(currentVideo) as WatchPartyVideo) : null,
    nextVideo: nextVideo ? (mapWatchPartyVideoRow(nextVideo) as WatchPartyVideo) : null,
  };
}

/**
 * End a watch party early.
 */
export function endWatchParty(partyId: number): void {
  db.prepare(
    `UPDATE watch_parties
     SET status = 'ended', updated_at = datetime('now')
     WHERE id = ?`
  ).run(partyId);

  db.prepare(
    `INSERT INTO watch_party_chat (
      watch_party_id, source, author_name, content, created_at
    ) VALUES (?, 'system', 'BenchCraft Desk',
      'Watch party ended by the host.', datetime('now'))`
  ).run(partyId);
}

// ---------------------------------------------------------------------------
// Discord → web chat sync for watch parties
// ---------------------------------------------------------------------------

/**
 * Pulls new messages from a watch party's Discord text channel and inserts
 * them into watch_party_chat so they appear on the website. Requires
 * DISCORD_BRIDGE_SYNC_MODE=bidirectional.
 */
export async function syncWatchPartyFromDiscord(partyId: number): Promise<{
  synced: boolean;
  inserted: number;
  error?: string;
}> {
  const bridge = getDiscordBridgeConfig();
  const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
  const party = db
    .prepare('SELECT * FROM watch_parties WHERE id = ?')
    .get(partyId) as Record<string, unknown> | undefined;
  if (!party) {
    return { synced: false, inserted: 0, error: 'Watch party not found' };
  }
  if (bridge.syncMode !== 'bidirectional') {
    return { synced: false, inserted: 0 };
  }
  const channelId = String(party.discord_text_channel_id || '').trim();
  if (!channelId || !botToken) {
    return { synced: false, inserted: 0 };
  }

  // Throttle live polling to at most once every 4 seconds per party
  if (party.last_synced_at) {
    const lastMs = Date.parse(String(party.last_synced_at));
    if (!Number.isNaN(lastMs) && Date.now() - lastMs < 4000) {
      return { synced: false, inserted: 0 };
    }
  }

  const pulled = await fetchNewDiscordMessages({
    botToken,
    channelId,
    afterMessageId: String(party.last_discord_message_id || ''),
    limit: 35,
  });

  if (!pulled.ok) {
    db.prepare(
      `UPDATE watch_parties SET last_synced_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?`
    ).run(partyId);
    return { synced: false, inserted: 0, error: pulled.error };
  }

  let inserted = 0;
  let newestId = String(party.last_discord_message_id || '');
  const nowIso = new Date().toISOString();

  const insertStmt = db.prepare(
    `INSERT OR IGNORE INTO watch_party_chat (
      watch_party_id, source, author_name, author_avatar, author_discord_id,
      content, discord_message_id, discord_channel_id, created_at
    ) VALUES (?, 'discord', ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const m of pulled.messages) {
    const res = insertStmt.run(
      partyId,
      m.authorName,
      m.authorAvatar || null,
      m.discordAuthorId || null,
      m.content,
      m.discordMessageId,
      m.discordChannelId,
      m.createdAt
    );
    if (Number(res.changes || 0) > 0) inserted++;
    if (m.discordMessageId && (!newestId || BigInt(m.discordMessageId) > BigInt(newestId))) {
      newestId = m.discordMessageId;
    }
  }

  const updateFields: string[] = [];
  const updateValues: (string | number | null)[] = [];
  if (inserted > 0 || newestId !== String(party.last_discord_message_id || '')) {
    updateFields.push('last_discord_message_id = ?');
    updateValues.push(newestId || null);
  }
  updateFields.push('last_synced_at = ?');
  updateValues.push(nowIso);
  updateValues.push(partyId);

  db.prepare(
    `UPDATE watch_parties SET ${updateFields.join(', ')} WHERE id = ?`
  ).run(...updateValues);

  return { synced: true, inserted };
}

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

function mapWatchPartyRow(row: Record<string, unknown>): WatchParty {
  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description || ''),
    scheduledStartAt: String(row.scheduled_start_at),
    scheduledEndAt: String(row.scheduled_end_at),
    status: String(row.status) as WatchParty['status'],
    discordVoiceChannelId: String(row.discord_voice_channel_id || ''),
    discordVoiceChannelName: String(row.discord_voice_channel_name || ''),
    discordTextChannelId: String(row.discord_text_channel_id || ''),
    discordTextChannelName: String(row.discord_text_channel_name || ''),
    videoCount: Number(row.video_count || 0),
    currentVideoIndex: Number(row.current_video_index || 0),
    currentVideoStartedAt: row.current_video_started_at
      ? String(row.current_video_started_at)
      : null,
    lastDiscordMessageId: row.last_discord_message_id
      ? String(row.last_discord_message_id)
      : null,
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    createdByDiscordId: row.created_by_discord_id ? String(row.created_by_discord_id) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapWatchPartyVideoRow(row: Record<string, unknown>): WatchPartyVideo {
  return {
    id: Number(row.id),
    watchPartyId: Number(row.watch_party_id),
    videoId: String(row.video_id),
    channelName: String(row.channel_name),
    title: String(row.title),
    thumbnailUrl: String(row.thumbnail_url),
    watchUrl: String(row.watch_url),
    embedUrl: String(row.embed_url),
    duration: row.duration ? String(row.duration) : null,
    publishedAt: String(row.published_at),
    queuePosition: Number(row.queue_position),
    playedAt: row.played_at ? String(row.played_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapWatchPartyChatRow(row: Record<string, unknown>): WatchPartyChatMessage {
  return {
    id: Number(row.id),
    watchPartyId: Number(row.watch_party_id),
    source: String(row.source) as WatchPartyChatMessage['source'],
    authorName: String(row.author_name),
    authorAvatar: row.author_avatar ? String(row.author_avatar) : null,
    authorDiscordId: row.author_discord_id ? String(row.author_discord_id) : null,
    content: String(row.content),
    discordMessageId: row.discord_message_id ? String(row.discord_message_id) : null,
    createdAt: String(row.created_at),
  };
}

// ---------------------------------------------------------------------------
// Express route registration
// ---------------------------------------------------------------------------

export function registerWatchPartyRoutes(app: express.Express): void {
  // Start the background scheduler on first registration
  startWatchPartyScheduler();

  // ========================================================================
  // PUBLIC: List watch parties
  // ========================================================================
  app.get('/api/watch-parties', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT * FROM watch_parties
         ORDER BY
           CASE status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
           scheduled_start_at ASC`
      )
      .all() as Array<Record<string, unknown>>;
    res.json({ watchParties: rows.map(mapWatchPartyRow) });
  });

  // ========================================================================
  // PUBLIC: Get a single watch party with its video queue
  // ========================================================================
  app.get('/api/watch-parties/:slug', async (req, res) => {
    const slug = String(req.params.slug || '');
    const party = db
      .prepare('SELECT * FROM watch_parties WHERE slug = ?')
      .get(slug) as Record<string, unknown> | undefined;
    if (!party) {
      res.status(404).json({ error: 'Watch party not found' });
      return;
    }

    // Discord → web chat sync (bidirectional mode only, throttled server-side)
    const forceSync = String(req.query.sync || '') === '1';
    if (String(party.status) === 'live' || forceSync) {
      const syncResult = await syncWatchPartyFromDiscord(Number(party.id));
      if (!syncResult.synced && syncResult.error) {
        // Non-fatal; continue serving cached chat
      }
      // Re-fetch party row so last_discord_message_id / last_synced_at are fresh
      const refreshed = db
        .prepare('SELECT * FROM watch_parties WHERE slug = ?')
        .get(slug) as Record<string, unknown>;
      Object.assign(party, refreshed);
    }

    const videos = db
      .prepare(
        `SELECT * FROM watch_party_videos
         WHERE watch_party_id = ?
         ORDER BY queue_position ASC`
      )
      .all(Number(party.id)) as Array<Record<string, unknown>>;

    const chat = db
      .prepare(
        `SELECT * FROM watch_party_chat
         WHERE watch_party_id = ?
         ORDER BY created_at ASC, id ASC
         LIMIT 100`
      )
      .all(Number(party.id)) as Array<Record<string, unknown>>;

    res.json({
      watchParty: mapWatchPartyRow(party),
      videos: videos.map(mapWatchPartyVideoRow),
      chat: chat.map(mapWatchPartyChatRow),
    });
  });

  // ========================================================================
  // ADMIN: Create a watch party
  // ========================================================================
  app.post('/api/watch-parties', requireAdminAuth, (req, res) => {
    try {
      const {
        name,
        description,
        scheduledStartAt,
        scheduledEndAt,
        discordVoiceChannelId,
        discordVoiceChannelName,
        discordTextChannelId,
        discordTextChannelName,
        createdByDiscordId,
      } = req.body as {
        name?: string;
        description?: string;
        scheduledStartAt?: string;
        scheduledEndAt?: string;
        discordVoiceChannelId?: string;
        discordVoiceChannelName?: string;
        discordTextChannelId?: string;
        discordTextChannelName?: string;
        createdByDiscordId?: string;
      };

      if (!name || !name.trim()) {
        res.status(400).json({ error: 'Watch party name is required.' });
        return;
      }
      if (!scheduledStartAt || !scheduledEndAt) {
        res.status(400).json({ error: 'Start and end times are required.' });
        return;
      }
      if (new Date(scheduledEndAt) <= new Date(scheduledStartAt)) {
        res.status(400).json({ error: 'End time must be after start time.' });
        return;
      }

      const cleanName = name.trim();
      const slug = `${slugify(cleanName)}-${Date.now().toString(36).slice(-4)}`;

      const insert = db.prepare(
        `INSERT INTO watch_parties (
          slug, name, description, scheduled_start_at, scheduled_end_at,
          discord_voice_channel_id, discord_voice_channel_name,
          discord_text_channel_id, discord_text_channel_name,
          created_by_discord_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
      );
      const result = insert.run(
        slug,
        cleanName,
        description?.trim() || '',
        scheduledStartAt,
        scheduledEndAt,
        discordVoiceChannelId?.trim() || '',
        discordVoiceChannelName?.trim() || '',
        discordTextChannelId?.trim() || '',
        discordTextChannelName?.trim() || '',
        createdByDiscordId?.trim() || null
      );

      const row = db
        .prepare('SELECT * FROM watch_parties WHERE id = ?')
        .get(Number(result.lastInsertRowid)) as Record<string, unknown>;
      res.status(201).json({ watchParty: mapWatchPartyRow(row) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create watch party',
      });
    }
  });

  // ========================================================================
  // ADMIN: Start a scheduled watch party immediately
  // ========================================================================
  app.post('/api/watch-parties/:slug/start', requireAdminAuth, (req, res) => {
    const slug = String(req.params.slug || '');
    const party = db
      .prepare('SELECT * FROM watch_parties WHERE slug = ?')
      .get(slug) as Record<string, unknown> | undefined;
    if (!party) {
      res.status(404).json({ error: 'Watch party not found' });
      return;
    }
    try {
      startWatchParty(Number(party.id));
      const updated = db
        .prepare('SELECT * FROM watch_parties WHERE id = ?')
        .get(Number(party.id)) as Record<string, unknown>;
      res.json({ watchParty: mapWatchPartyRow(updated) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to start watch party',
      });
    }
  });

  // ========================================================================
  // ADMIN: End a watch party early
  // ========================================================================
  app.post('/api/watch-parties/:slug/end', requireAdminAuth, (req, res) => {
    const slug = String(req.params.slug || '');
    const party = db
      .prepare('SELECT * FROM watch_parties WHERE slug = ?')
      .get(slug) as Record<string, unknown> | undefined;
    if (!party) {
      res.status(404).json({ error: 'Watch party not found' });
      return;
    }
    endWatchParty(Number(party.id));
    const updated = db
      .prepare('SELECT * FROM watch_parties WHERE id = ?')
      .get(Number(party.id)) as Record<string, unknown>;
    res.json({ watchParty: mapWatchPartyRow(updated) });
  });

  // ========================================================================
  // ADMIN: Advance to next video
  // ========================================================================
  app.post('/api/watch-parties/:slug/next-video', requireAdminAuth, (req, res) => {
    const slug = String(req.params.slug || '');
    const party = db
      .prepare('SELECT * FROM watch_parties WHERE slug = ?')
      .get(slug) as Record<string, unknown> | undefined;
    if (!party) {
      res.status(404).json({ error: 'Watch party not found' });
      return;
    }
    try {
      const { currentVideo, nextVideo } = advanceVideo(Number(party.id));
      res.json({ currentVideo, nextVideo });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to advance video',
      });
    }
  });

  // ========================================================================
  // PUBLIC: Get chat messages for a watch party
  // ========================================================================
  app.get('/api/watch-parties/:slug/chat', (req, res) => {
    const slug = String(req.params.slug || '');
    const party = db
      .prepare('SELECT id FROM watch_parties WHERE slug = ?')
      .get(slug) as { id: number } | undefined;
    if (!party) {
      res.status(404).json({ error: 'Watch party not found' });
      return;
    }

    const messages = db
      .prepare(
        `SELECT * FROM watch_party_chat
         WHERE watch_party_id = ?
         ORDER BY created_at ASC, id ASC
         LIMIT 100`
      )
      .all(party.id) as Array<Record<string, unknown>>;

    res.json({ messages: messages.map(mapWatchPartyChatRow) });
  });

  // ========================================================================
  // PUBLIC: Post a chat message to a watch party
  // ========================================================================
  app.post('/api/watch-parties/:slug/chat', async (req, res) => {
    const slug = String(req.params.slug || '');
    const party = db
      .prepare('SELECT * FROM watch_parties WHERE slug = ?')
      .get(slug) as Record<string, unknown> | undefined;
    if (!party) {
      res.status(404).json({ error: 'Watch party not found' });
      return;
    }

    const body = req.body as {
      authorName?: string;
      content?: string;
      authorDiscordId?: string;
    };

    const authorName = (body.authorName || 'Maker').trim().slice(0, 80);
    const content = (body.content || '').trim().slice(0, 1000);
    if (!content) {
      res.status(400).json({ error: 'Message content is required.' });
      return;
    }

    const nowIso = new Date().toISOString();

    // Insert into local chat table
    const insert = db.prepare(
      `INSERT INTO watch_party_chat (
        watch_party_id, source, author_name, author_avatar, author_discord_id,
        content, created_at
      ) VALUES (?, 'web', ?, NULL, ?, ?, ?)`
    );
    const result = insert.run(
      Number(party.id),
      authorName,
      body.authorDiscordId || null,
      content,
      nowIso
    );

    const newMessage: WatchPartyChatMessage = {
      id: Number(result.lastInsertRowid),
      watchPartyId: Number(party.id),
      source: 'web',
      authorName,
      authorAvatar: null,
      authorDiscordId: body.authorDiscordId || null,
      content,
      discordMessageId: null,
      createdAt: nowIso,
    };

    // Relay to Discord text channel if configured
    const bridge = getDiscordBridgeConfig();
    const textChannelId = String(party.discord_text_channel_id || '').trim();
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    if (bridge.syncMode !== 'disabled' && textChannelId && botToken) {
      try {
        await postToDiscordChannel({
          webhookUrl: String(party.discord_text_channel_id || ''), // will use channelId path
          channelId: textChannelId,
          botToken,
          authorName,
          authorAvatar: undefined,
          content: `[Watch Party: ${String(party.name)}] ${content}`,
          roomName: String(party.name),
        });
      } catch {
        // Discord relay failure should not fail the web chat post
      }
    }

    res.status(201).json({ message: newMessage });
  });

  // ========================================================================
  // ADMIN STUDIO: Overview of all watch parties
  // ========================================================================
  app.get('/api/studio/watch-parties', requireAdminAuth, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT wp.*, COUNT(wpv.id) AS queued_videos
         FROM watch_parties wp
         LEFT JOIN watch_party_videos wpv ON wpv.watch_party_id = wp.id
         GROUP BY wp.id
         ORDER BY
           CASE wp.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
           wp.scheduled_start_at ASC`
      )
      .all() as Array<Record<string, unknown> & { queued_videos: number }>;
    res.json({
      watchParties: rows.map((r) => ({
        ...mapWatchPartyRow(r),
        queuedVideos: Number(r.queued_videos || 0),
      })),
      scheduler: getWatchPartySchedulerStatus(),
    });
  });
}
