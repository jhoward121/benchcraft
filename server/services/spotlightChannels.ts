import type express from 'express';
import { db, getSettings } from '../db.js';
import type { CreatorChannelOwner, CreatorProfile, SpotlightChannel, SpotlightVideo } from '../types.js';
import { selectSlotAds } from './adManager.js';
import { checkAdminRequest, requireAdminAuth } from './auth.js';
import {
  generateClaimVerificationCode,
  parseCreatorClaimRow,
  parseCreatorPostRow,
  parseCreatorProfileRow,
  sanitizeCreatorProfileUpdate,
  sanitizeHttpUrl,
} from './creatorProfileUtils.js';
import { getDiscordBridgeConfig, getMemberSession } from './discordCommunity.js';
import {
  DEFAULT_SPOTLIGHT_CHANNELS,
  getCreatorRouteSlug,
  matchesCreatorSlug,
  resolveYouTubeChannel,
  syncSpotlightChannelsData,
} from './youtubeSpotlightUtils.js';

function mapChannel(row: Record<string, unknown>): SpotlightChannel {
  return {
    id: Number(row.id),
    channelId: String(row.channel_id),
    handle: String(row.handle || ''),
    name: String(row.name || ''),
    topicSlug: row.topic_slug ? String(row.topic_slug) : null,
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    channelUrl: String(row.channel_url || ''),
    uploadsPlaylistId: String(row.uploads_playlist_id || ''),
    enabled: Boolean(row.enabled),
    lastCheckedAt: row.last_checked_at ? String(row.last_checked_at) : null,
    createdAt: String(row.created_at || ''),
    videoCount: row.video_count !== undefined ? Number(row.video_count) : undefined,
    liveCount: row.live_count !== undefined ? Number(row.live_count) : undefined,
    upcomingCount: row.upcoming_count !== undefined ? Number(row.upcoming_count) : undefined,
    ownerDiscordUserId: row.owner_discord_user_id ? String(row.owner_discord_user_id) : null,
    ownerDiscordHandle: row.owner_discord_handle ? String(row.owner_discord_handle) : null,
    verifiedOwner: row.verified_owner !== undefined ? Boolean(row.verified_owner) : false,
  };
}

function mapVideo(row: Record<string, unknown>): SpotlightVideo {
  return {
    id: Number(row.id),
    videoId: String(row.video_id),
    channelRowId: Number(row.channel_row_id),
    channelName: String(row.channel_name || ''),
    channelAvatar: row.channel_avatar ? String(row.channel_avatar) : null,
    title: String(row.title || ''),
    description: String(row.description || ''),
    thumbnailUrl: String(row.thumbnail_url || ''),
    watchUrl: String(row.watch_url || ''),
    embedUrl: String(row.embed_url || ''),
    liveStatus: (String(row.live_status || 'none') as 'live' | 'upcoming' | 'none'),
    scheduledStartAt: row.scheduled_start_at ? String(row.scheduled_start_at) : null,
    actualStartAt: row.actual_start_at ? String(row.actual_start_at) : null,
    concurrentViewers:
      row.concurrent_viewers !== null && row.concurrent_viewers !== undefined
        ? Number(row.concurrent_viewers)
        : null,
    duration: row.duration ? String(row.duration) : null,
    publishedAt: String(row.published_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export function ensureSpotlightChannels(): void {
  const existing = (
    db.prepare('SELECT COUNT(*) AS cnt FROM spotlight_channels').get() as { cnt: number }
  ).cnt;
  if (existing > 0) return;

  const ins = db.prepare(
    `INSERT OR IGNORE INTO spotlight_channels (
      channel_id, handle, name, topic_slug, channel_url, uploads_playlist_id, enabled
    ) VALUES (?, ?, ?, ?, ?, ?, 1)`
  );
  for (const ch of DEFAULT_SPOTLIGHT_CHANNELS) {
    ins.run(ch.channelId, ch.handle, ch.name, ch.topicSlug, ch.channelUrl, ch.uploadsPlaylistId);
  }
}

function getYoutubeKey(): string {
  const s = getSettings();
  return (s.youtubeApiKey || process.env.YOUTUBE_API_KEY || '').trim();
}

function getLastSyncedAt(): string | null {
  const row = db
    .prepare(`SELECT value FROM settings WHERE key = 'spotlight_last_synced_at'`)
    .get() as { value: string } | undefined;
  return row?.value || null;
}

export async function syncSpotlightChannels(options: {
  force?: boolean;
  onlyChannelRowId?: number;
} = {}): Promise<{
  channelsChecked: number;
  videosUpdated: number;
  liveCount: number;
  upcomingCount: number;
  lastSyncedAt: string;
}> {
  ensureSpotlightChannels();
  const nowIso = new Date().toISOString();
  const lastSync = getLastSyncedAt();
  if (!options.force && !options.onlyChannelRowId && lastSync) {
    const ageMs = Date.now() - Date.parse(lastSync);
    if (!Number.isNaN(ageMs) && ageMs < 5 * 60_000) {
      return {
        channelsChecked: 0,
        videosUpdated: 0,
        liveCount: 0,
        upcomingCount: 0,
        lastSyncedAt: lastSync,
      };
    }
  }

  const rows = (
    options.onlyChannelRowId
      ? db.prepare('SELECT * FROM spotlight_channels WHERE id = ?').all(options.onlyChannelRowId)
      : db
          .prepare(
            `SELECT * FROM spotlight_channels
             WHERE enabled = 1
             ORDER BY COALESCE(last_checked_at, '1970-01-01') ASC, id ASC`
          )
          .all()
  ) as Array<Record<string, unknown>>;

  const channels = rows.map(mapChannel);
  const apiKey = getYoutubeKey();
  const channelsForSync = channels.map((c) => ({
    id: c.id,
    channelId: c.channelId,
    name: c.name,
    avatarUrl: c.avatarUrl,
    uploadsPlaylistId: c.uploadsPlaylistId,
    channelUrl: c.channelUrl,
  }));
  const synced = await syncSpotlightChannelsData(channelsForSync, apiKey, { maxChannelsPerSync: channelsForSync.length, skipAtomRss: false });
  const checkedSet = new Set(synced.checkedChannelIds);
  const checkedChannels = channels.filter((c) => checkedSet.has(c.id));

  // Update channel avatars/handles & last_checked_at ONLY on the channels actually checked this cycle
  const updateCh = db.prepare(
    `UPDATE spotlight_channels
     SET avatar_url = COALESCE(?, avatar_url),
         handle = COALESCE(NULLIF(?, ''), handle),
         last_checked_at = ?
     WHERE id = ?`
  );
  for (const ch of checkedChannels) {
    const meta = synced.channelAvatars.get(ch.channelId);
    updateCh.run(meta?.avatarUrl ?? null, meta?.handle ?? '', nowIso, ch.id);
  }

  // Reset previously live/upcoming videos on checked channels that are no longer reported live/upcoming
  const activeBroadcastIds = new Set(
    synced.videos.filter((v) => v.liveStatus !== 'none').map((v) => v.videoId)
  );
  for (const ch of checkedChannels) {
    const stale = db
      .prepare(`SELECT video_id FROM spotlight_videos WHERE channel_row_id = ? AND live_status != 'none'`)
      .all(ch.id) as Array<{ video_id: string }>;
    for (const s of stale) {
      if (!activeBroadcastIds.has(s.video_id)) {
        db.prepare(
          `UPDATE spotlight_videos SET live_status = 'none', concurrent_viewers = NULL, updated_at = ? WHERE video_id = ?`
        ).run(nowIso, s.video_id);
      }
    }
  }

  const upsertVideo = db.prepare(
    `INSERT INTO spotlight_videos (
      video_id, channel_row_id, channel_name, channel_avatar, title, description,
      thumbnail_url, watch_url, embed_url, live_status, scheduled_start_at,
      actual_start_at, concurrent_viewers, duration, published_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(video_id) DO UPDATE SET
      channel_name = excluded.channel_name,
      channel_avatar = COALESCE(excluded.channel_avatar, spotlight_videos.channel_avatar),
      title = excluded.title,
      description = excluded.description,
      thumbnail_url = excluded.thumbnail_url,
      live_status = excluded.live_status,
      scheduled_start_at = excluded.scheduled_start_at,
      actual_start_at = excluded.actual_start_at,
      concurrent_viewers = excluded.concurrent_viewers,
      duration = COALESCE(excluded.duration, spotlight_videos.duration),
      published_at = excluded.published_at,
      updated_at = excluded.updated_at`
  );

  for (const v of synced.videos) {
    upsertVideo.run(
      v.videoId,
      v.channelRowId,
      v.channelName,
      v.channelAvatar,
      v.title,
      v.description,
      v.thumbnailUrl,
      v.watchUrl,
      v.embedUrl,
      v.liveStatus,
      v.scheduledStartAt,
      v.actualStartAt,
      v.concurrentViewers,
      v.duration,
      v.publishedAt,
      nowIso
    );
  }

  if (!options.onlyChannelRowId) {
    db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('spotlight_last_synced_at', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    ).run(nowIso);
  }

  return {
    channelsChecked: channels.length,
    videosUpdated: synced.videos.length,
    liveCount: synced.liveCount,
    upcomingCount: synced.upcomingCount,
    lastSyncedAt: nowIso,
  };
}

function getChannelOwners(channelRowId: number): CreatorChannelOwner[] {
  const rows = db
    .prepare(
      `SELECT discord_user_id, discord_handle, added_at
       FROM creator_channel_owners
       WHERE channel_row_id = ?
       ORDER BY added_at ASC, discord_user_id ASC`
    )
    .all(channelRowId) as Array<{ discord_user_id: string; discord_handle: string; added_at: string }>;
  return rows.map((r) => ({
    discordUserId: String(r.discord_user_id),
    discordHandle: String(r.discord_handle || `Discord #${String(r.discord_user_id).slice(-4)}`),
    addedAt: r.added_at ? String(r.added_at) : undefined,
  }));
}

function getAllChannelOwnersMap(): Map<number, CreatorChannelOwner[]> {
  const rows = db
    .prepare(
      `SELECT channel_row_id, discord_user_id, discord_handle, added_at
       FROM creator_channel_owners
       ORDER BY added_at ASC, discord_user_id ASC`
    )
    .all() as Array<{ channel_row_id: number; discord_user_id: string; discord_handle: string; added_at: string }>;
  const map = new Map<number, CreatorChannelOwner[]>();
  for (const r of rows) {
    const cid = Number(r.channel_row_id);
    const list = map.get(cid) || [];
    list.push({
      discordUserId: String(r.discord_user_id),
      discordHandle: String(r.discord_handle || `Discord #${String(r.discord_user_id).slice(-4)}`),
      addedAt: r.added_at ? String(r.added_at) : undefined,
    });
    map.set(cid, list);
  }
  return map;
}

function isChannelOwner(channelRowId: number, discordUserId: string): boolean {
  const ownerRow = db
    .prepare('SELECT 1 AS ok FROM creator_channel_owners WHERE channel_row_id = ? AND discord_user_id = ? LIMIT 1')
    .get(channelRowId, discordUserId);
  if (ownerRow) return true;
  const legacy = db
    .prepare('SELECT owner_discord_user_id FROM creator_profiles WHERE channel_row_id = ?')
    .get(channelRowId) as { owner_discord_user_id: string | null } | undefined;
  return Boolean(legacy?.owner_discord_user_id && String(legacy.owner_discord_user_id) === discordUserId);
}

function syncPrimaryOwnerToProfile(channelRowId: number, fallbackContactEmail = ''): CreatorChannelOwner[] {
  const owners = getChannelOwners(channelRowId);
  const primary = owners[0] || null;
  if (primary) {
    db.prepare(
      `INSERT INTO creator_profiles (
        channel_row_id, owner_discord_user_id, owner_discord_handle, verified_owner, contact_email, updated_at
      ) VALUES (?, ?, ?, 1, ?, datetime('now'))
      ON CONFLICT(channel_row_id) DO UPDATE SET
        owner_discord_user_id = excluded.owner_discord_user_id,
        owner_discord_handle = excluded.owner_discord_handle,
        verified_owner = 1,
        contact_email = CASE WHEN creator_profiles.contact_email = '' THEN excluded.contact_email ELSE creator_profiles.contact_email END,
        updated_at = datetime('now')`
    ).run(channelRowId, primary.discordUserId, primary.discordHandle, fallbackContactEmail);
  } else {
    db.prepare(
      `UPDATE creator_profiles
       SET owner_discord_user_id = NULL, owner_discord_handle = NULL, verified_owner = 0, updated_at = datetime('now')
       WHERE channel_row_id = ?`
    ).run(channelRowId);
  }
  return owners;
}

function buildSpotlightPayload(includeDisabledChannels = false) {
  const chSql = `
    SELECT c.*,
           p.owner_discord_user_id,
           p.owner_discord_handle,
           COALESCE(p.verified_owner, 0) AS verified_owner,
           (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id) AS video_count,
           (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'live') AS live_count,
           (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'upcoming') AS upcoming_count
    FROM spotlight_channels c
    LEFT JOIN creator_profiles p ON p.channel_row_id = c.id
    ${includeDisabledChannels ? '' : 'WHERE c.enabled = 1'}
    ORDER BY c.id ASC
  `;
  const ownersMap = getAllChannelOwnersMap();
  const channels = (db.prepare(chSql).all() as Array<Record<string, unknown>>).map((row) => {
    const mapped = mapChannel(row);
    const owners =
      ownersMap.get(mapped.id) ||
      (mapped.ownerDiscordUserId
        ? [
            {
              discordUserId: mapped.ownerDiscordUserId,
              discordHandle: mapped.ownerDiscordHandle || `Discord #${mapped.ownerDiscordUserId.slice(-4)}`,
            },
          ]
        : []);
    return {
      ...mapped,
      owners,
      ownerDiscordUserId: owners[0]?.discordUserId || mapped.ownerDiscordUserId || null,
      ownerDiscordHandle: owners[0]?.discordHandle || mapped.ownerDiscordHandle || null,
      verifiedOwner: owners.length > 0 || Boolean(mapped.verifiedOwner),
    };
  });

  const liveNow = (
    db
      .prepare(
        `SELECT v.* FROM spotlight_videos v
         JOIN spotlight_channels c ON c.id = v.channel_row_id
         WHERE c.enabled = 1 AND v.live_status = 'live'
         ORDER BY COALESCE(v.concurrent_viewers, 0) DESC, v.actual_start_at DESC`
      )
      .all() as Array<Record<string, unknown>>
  ).map(mapVideo);

  const upcoming = (
    db
      .prepare(
        `SELECT v.* FROM spotlight_videos v
         JOIN spotlight_channels c ON c.id = v.channel_row_id
         WHERE c.enabled = 1 AND v.live_status = 'upcoming'
         ORDER BY COALESCE(v.scheduled_start_at, v.published_at) ASC LIMIT 12`
      )
      .all() as Array<Record<string, unknown>>
  ).map(mapVideo);

  // Return up to 2 newest non-live videos PER enabled channel so every saved channel pill has videos immediately
  const latestVideos = (
    db
      .prepare(
        `SELECT * FROM (
           SELECT v.*,
                  ROW_NUMBER() OVER (PARTITION BY v.channel_row_id ORDER BY v.published_at DESC) AS rn
           FROM spotlight_videos v
           JOIN spotlight_channels c ON c.id = v.channel_row_id
           WHERE c.enabled = 1 AND v.live_status = 'none'
         ) WHERE rn <= 2
         ORDER BY published_at DESC
         LIMIT 200`
      )
      .all() as Array<Record<string, unknown>>
  ).map(mapVideo);

  return {
    channels,
    liveNow,
    upcoming,
    latestVideos,
    lastSyncedAt: getLastSyncedAt(),
    youtubeApiConfigured: Boolean(getYoutubeKey()),
  };
}

export function registerSpotlightChannelRoutes(app: express.Express): void {
  ensureSpotlightChannels();

  // Public frontpage Spotlight & Live Feed endpoint
  app.get('/api/spotlight', async (req, res) => {
    const force = req.query.refresh === '1';
    const lastSync = getLastSyncedAt();
    const vidCnt = (db.prepare('SELECT COUNT(*) AS cnt FROM spotlight_videos').get() as { cnt: number }).cnt;
    const isStale = !lastSync || Date.now() - Date.parse(lastSync) > (force ? 60_000 : 5 * 60_000);

    if (vidCnt === 0 || (force && isStale)) {
      await syncSpotlightChannels({ force: true }).catch(() => {});
    } else if (isStale) {
      void syncSpotlightChannels({ force: true }).catch(() => {});
    }

    res.json(buildSpotlightPayload(false));
  });

  // Helper: map channel_suggestions row
  const mapSuggestionRow = (row: Record<string, unknown>) => ({
    id: Number(row.id),
    channelInput: String(row.channel_input || ''),
    topicSlug: row.topic_slug ? String(row.topic_slug) : null,
    submittedBy: String(row.submitted_by || ''),
    contactInfo: String(row.contact_info || ''),
    isOwner: Boolean(Number(row.is_owner || 0)),
    reason: String(row.reason || ''),
    status: String(row.status || 'pending') as 'pending' | 'approved' | 'rejected',
    addedChannelId: row.added_channel_id ? Number(row.added_channel_id) : null,
    adminNote: row.admin_note ? String(row.admin_note) : null,
    createdAt: String(row.created_at || ''),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
  });

  const extractHandleCandidate = (raw: string): string => {
    const trimmed = raw.trim();
    const atMatch = trimmed.match(/@([a-zA-Z0-9._-]{2,60})/);
    if (atMatch) return `@${atMatch[1].toLowerCase()}`;
    return trimmed.toLowerCase();
  };

  // Public: Suggest a YouTube Maker Channel for BenchCraft Spotlight & Directory
  app.post('/api/spotlight/suggestions', (req, res) => {
    const body = (req.body || {}) as {
      channelInput?: string;
      topicSlug?: string | null;
      submittedBy?: string;
      contactInfo?: string;
      isOwner?: boolean;
      reason?: string;
    };
    const channelInput = String(body.channelInput || '').trim().slice(0, 300);
    if (channelInput.length < 2) {
      res.status(400).json({ error: 'Please enter a YouTube channel URL, @handle, or channel name.' });
      return;
    }

    const handleCand = extractHandleCandidate(channelInput);
    const existingRows = db
      .prepare('SELECT id, channel_id, handle, name, channel_url FROM spotlight_channels WHERE enabled = 1')
      .all() as Array<{ id: number; channel_id: string; handle: string; name: string; channel_url: string }>;

    const matched = existingRows.find((ch) => {
      const chHandle = (ch.handle || '').trim().toLowerCase();
      const chName = (ch.name || '').trim().toLowerCase();
      const chId = (ch.channel_id || '').trim().toLowerCase();
      const chUrl = (ch.channel_url || '').trim().toLowerCase();
      const rawLower = channelInput.toLowerCase();
      return (
        (chHandle && (handleCand === chHandle || rawLower.includes(chHandle))) ||
        (chId && rawLower.includes(chId)) ||
        (chUrl && rawLower === chUrl) ||
        (chName && rawLower === chName)
      );
    });

    if (matched) {
      const routeSlug = getCreatorRouteSlug({
        handle: matched.handle,
        name: matched.name,
        channelId: matched.channel_id,
      });
      res.json({
        ok: true,
        alreadyTracked: true,
        message: `"${matched.name}" is already tracked in the BenchCraft Creator Directory!`,
        existingChannel: {
          id: matched.id,
          name: matched.name,
          handle: matched.handle,
          routeSlug,
        },
      });
      return;
    }

    const dupPending = db
      .prepare(`SELECT * FROM channel_suggestions WHERE status = 'pending' AND lower(channel_input) = lower(?) LIMIT 1`)
      .get(channelInput) as Record<string, unknown> | undefined;
    if (dupPending) {
      res.json({
        ok: true,
        alreadyTracked: false,
        suggestion: mapSuggestionRow(dupPending),
        message: 'This channel is already in our review queue — thank you for vouching for it!',
      });
      return;
    }

    const ins = db
      .prepare(
        `INSERT INTO channel_suggestions (channel_input, topic_slug, submitted_by, contact_info, is_owner, reason, status)
         VALUES (?, ?, ?, ?, ?, ?, 'pending')`
      )
      .run(
        channelInput,
        body.topicSlug ? String(body.topicSlug).trim().slice(0, 80) : null,
        String(body.submittedBy || '').trim().slice(0, 120),
        String(body.contactInfo || '').trim().slice(0, 160),
        body.isOwner ? 1 : 0,
        String(body.reason || '').trim().slice(0, 800)
      );

    const saved = db
      .prepare('SELECT * FROM channel_suggestions WHERE id = ?')
      .get(Number(ins.lastInsertRowid)) as Record<string, unknown>;

    res.status(201).json({
      ok: true,
      alreadyTracked: false,
      suggestion: mapSuggestionRow(saved),
      message: 'Channel suggestion received! Our BenchCraft team will review and add it to the Creator Directory shortly.',
    });
  });

  // Helper: find enabled creator channel by route slug (@handle, slug, or channelId)
  const findCreatorBySlug = (rawSlug: string): { creator: SpotlightChannel; allChannels: SpotlightChannel[] } | null => {
    const chRows = db
      .prepare(
        `SELECT c.*,
                p.owner_discord_user_id,
                p.owner_discord_handle,
                COALESCE(p.verified_owner, 0) AS verified_owner,
                (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id) AS video_count,
                (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'live') AS live_count,
                (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'upcoming') AS upcoming_count
         FROM spotlight_channels c
         LEFT JOIN creator_profiles p ON p.channel_row_id = c.id
         WHERE c.enabled = 1
         ORDER BY c.id ASC`
      )
      .all() as Array<Record<string, unknown>>;
    const allChannels = chRows.map(mapChannel);
    const creator = allChannels.find((c) => matchesCreatorSlug(c, rawSlug));
    if (!creator) return null;
    return { creator, allChannels };
  };

  // Public Creator Hub Profile API (/api/creators/:slug)
  app.get('/api/creators/:slug', (req, res) => {
    const found = findCreatorBySlug(String(req.params.slug || ''));
    if (!found) {
      res.status(404).json({ error: 'Creator profile not found.' });
      return;
    }
    const { creator, allChannels } = found;

    const profileRow = db
      .prepare('SELECT * FROM creator_profiles WHERE channel_row_id = ?')
      .get(creator.id) as Record<string, unknown> | undefined;
    const channelOwners = getChannelOwners(creator.id);
    const profile = parseCreatorProfileRow(creator.id, profileRow, channelOwners);

    const postRows = db
      .prepare('SELECT * FROM creator_posts WHERE channel_row_id = ? ORDER BY created_at DESC, id DESC LIMIT 30')
      .all(creator.id) as Array<Record<string, unknown>>;
    const posts = postRows.map(parseCreatorPostRow);

    const vidRows = db
      .prepare(
        `SELECT * FROM spotlight_videos
         WHERE channel_row_id = ?
         ORDER BY CASE live_status WHEN 'live' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END, published_at DESC
         LIMIT 24`
      )
      .all(creator.id) as Array<Record<string, unknown>>;
    const allVids = vidRows.map(mapVideo);
    const liveNow = allVids.filter((v) => v.liveStatus === 'live');
    const upcoming = allVids.filter((v) => v.liveStatus === 'upcoming');
    const videos = allVids.filter((v) => v.liveStatus === 'none');

    const topicRow = creator.topicSlug
      ? (db
          .prepare('SELECT id, slug, name, accent_color FROM topics WHERE slug = ?')
          .get(creator.topicSlug) as
          | { id: number; slug: string; name: string; accent_color: string }
          | undefined)
      : undefined;
    const topic = topicRow
      ? {
          id: Number(topicRow.id),
          slug: String(topicRow.slug),
          name: String(topicRow.name),
          accentColor: String(topicRow.accent_color || '#B45309'),
        }
      : null;

    const sameTopic = allChannels.filter(
      (c) => c.id !== creator.id && creator.topicSlug && c.topicSlug === creator.topicSlug
    );
    const others = allChannels.filter((c) => c.id !== creator.id && !sameTopic.includes(c));
    const relatedCreators = [...sameTopic, ...others].slice(0, 6).map((c) => ({
      ...c,
      routeSlug: getCreatorRouteSlug(c),
    }));

    const gearAds = selectSlotAds({
      slotType: 'sidebar',
      topicId: topic?.id ?? null,
      limit: 3,
    });

    const adminCheck = checkAdminRequest(req);
    const currentMember = getMemberSession(req);
    const isOwner = Boolean(
      currentMember &&
        ((profile.owners || []).some((o) => o.discordUserId === currentMember.discordUserId) ||
          (profile.ownerDiscordUserId && profile.ownerDiscordUserId === currentMember.discordUserId))
    );
    const canEdit = Boolean(adminCheck.authenticated || isOwner);

    let myPendingClaim = null;
    if (currentMember) {
      const claimRow = db
        .prepare(
          `SELECT * FROM creator_claim_requests
           WHERE channel_row_id = ? AND discord_user_id = ? AND status = 'pending'
           ORDER BY id DESC LIMIT 1`
        )
        .get(creator.id, currentMember.discordUserId) as Record<string, unknown> | undefined;
      if (claimRow) myPendingClaim = parseCreatorClaimRow(claimRow);
    }

    const bridge = getDiscordBridgeConfig();

    res.json({
      creator: { ...creator, routeSlug: getCreatorRouteSlug(creator) },
      topic,
      profile,
      posts,
      liveNow,
      upcoming,
      videos,
      relatedCreators,
      gearAds,
      currentMember,
      canEdit,
      isOwner,
      myPendingClaim,
      oauthConfigured: bridge.oauthConfigured,
    });
  });

  // Request Ownership of a Creator Profile (requires Discord sign-in)
  app.post('/api/creators/:slug/claim', (req, res) => {
    const member = getMemberSession(req);
    if (!member) {
      res.status(401).json({
        error: 'Please sign in with Discord first so we can link your Discord account to this creator profile.',
        loginRequired: true,
      });
      return;
    }

    const found = findCreatorBySlug(String(req.params.slug || ''));
    if (!found) {
      res.status(404).json({ error: 'Creator profile not found.' });
      return;
    }
    const { creator } = found;

    if (isChannelOwner(creator.id, member.discordUserId)) {
      res.status(400).json({ error: 'You are already a verified owner of this creator profile!' });
      return;
    }

    const body = (req.body || {}) as { contactEmail?: string; proofNote?: string };
    const contactEmail = String(body.contactEmail || '').trim().slice(0, 120);
    const proofNote = String(body.proofNote || '').trim().slice(0, 1000);
    if (!proofNote && !contactEmail) {
      res.status(400).json({
        error: 'Please provide a contact email or a brief verification note so we can confirm channel ownership.',
      });
      return;
    }

    const existingPending = db
      .prepare(
        `SELECT * FROM creator_claim_requests
         WHERE channel_row_id = ? AND discord_user_id = ? AND status = 'pending'
         ORDER BY id DESC LIMIT 1`
      )
      .get(creator.id, member.discordUserId) as Record<string, unknown> | undefined;

    if (existingPending) {
      db.prepare(
        `UPDATE creator_claim_requests
         SET contact_email = ?, proof_note = ?, discord_display_handle = ?, discord_avatar_url = ?
         WHERE id = ?`
      ).run(contactEmail, proofNote, member.displayHandle, member.avatarUrl, Number(existingPending.id));
      const updated = db
        .prepare('SELECT * FROM creator_claim_requests WHERE id = ?')
        .get(Number(existingPending.id)) as Record<string, unknown>;
      res.json({
        claim: parseCreatorClaimRow(updated),
        message: 'Updated your pending ownership request. The BenchCraft owner will review and link your Discord account shortly.',
      });
      return;
    }

    const verificationCode = generateClaimVerificationCode();
    const ins = db
      .prepare(
        `INSERT INTO creator_claim_requests (
          channel_row_id, discord_user_id, discord_username, discord_display_handle,
          discord_avatar_url, contact_email, proof_note, verification_code, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
      )
      .run(
        creator.id,
        member.discordUserId,
        member.discordUsername,
        member.displayHandle,
        member.avatarUrl,
        contactEmail,
        proofNote,
        verificationCode
      );
    const created = db
      .prepare('SELECT * FROM creator_claim_requests WHERE id = ?')
      .get(Number(ins.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({
      claim: parseCreatorClaimRow(created),
      message: `Ownership request submitted! Optional verification code: ${verificationCode} (add to your YouTube About or mention in Discord for fastest approval).`,
    });
  });

  // Update Creator Profile Data (Linked Discord Owner OR Admin)
  app.put('/api/creators/:slug/profile', (req, res) => {
    const found = findCreatorBySlug(String(req.params.slug || ''));
    if (!found) {
      res.status(404).json({ error: 'Creator profile not found.' });
      return;
    }
    const { creator } = found;
    const adminCheck = checkAdminRequest(req);
    const member = getMemberSession(req);
    const existingRow = db
      .prepare('SELECT * FROM creator_profiles WHERE channel_row_id = ?')
      .get(creator.id) as Record<string, unknown> | undefined;
    const isOwner = Boolean(member && isChannelOwner(creator.id, member.discordUserId));
    if (!adminCheck.authenticated && !isOwner) {
      res.status(member ? 403 : 401).json({
        error: member
          ? 'Only a verified Discord owner of this channel can edit this profile.'
          : 'Please sign in with Discord to edit your creator profile.',
      });
      return;
    }

    const clean = sanitizeCreatorProfileUpdate((req.body || {}) as Partial<CreatorProfile>);
    db.prepare(
      `INSERT INTO creator_profiles (
        channel_row_id, owner_discord_user_id, owner_discord_handle, verified_owner,
        banner_url, cover_theme, tagline, bio, location_city, location_state, location_country,
        shop_name, craft_specialties_json, open_for_commissions, local_pickup_available,
        contact_email, contact_phone, website_url, shop_url, social_links_json,
        business_hours, gear_tools_json, featured_projects_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(channel_row_id) DO UPDATE SET
        banner_url = excluded.banner_url,
        cover_theme = excluded.cover_theme,
        tagline = excluded.tagline,
        bio = excluded.bio,
        location_city = excluded.location_city,
        location_state = excluded.location_state,
        location_country = excluded.location_country,
        shop_name = excluded.shop_name,
        craft_specialties_json = excluded.craft_specialties_json,
        open_for_commissions = excluded.open_for_commissions,
        local_pickup_available = excluded.local_pickup_available,
        contact_email = excluded.contact_email,
        contact_phone = excluded.contact_phone,
        website_url = excluded.website_url,
        shop_url = excluded.shop_url,
        social_links_json = excluded.social_links_json,
        business_hours = excluded.business_hours,
        gear_tools_json = excluded.gear_tools_json,
        featured_projects_json = excluded.featured_projects_json,
        updated_at = datetime('now')`
    ).run(
      creator.id,
      existingRow?.owner_discord_user_id ? String(existingRow.owner_discord_user_id) : null,
      existingRow?.owner_discord_handle ? String(existingRow.owner_discord_handle) : null,
      existingRow?.verified_owner ? 1 : 0,
      clean.bannerUrl,
      clean.coverTheme,
      clean.tagline,
      clean.bio,
      clean.locationCity,
      clean.locationState,
      clean.locationCountry,
      clean.shopName,
      JSON.stringify(clean.craftSpecialties),
      clean.openForCommissions ? 1 : 0,
      clean.localPickupAvailable ? 1 : 0,
      clean.contactEmail,
      clean.contactPhone,
      clean.websiteUrl,
      clean.shopUrl,
      JSON.stringify(clean.socialLinks),
      clean.businessHours,
      JSON.stringify(clean.gearTools),
      JSON.stringify(clean.featuredProjects)
    );

    const updated = db
      .prepare('SELECT * FROM creator_profiles WHERE channel_row_id = ?')
      .get(creator.id) as Record<string, unknown>;
    res.json({ ok: true, profile: parseCreatorProfileRow(creator.id, updated, getChannelOwners(creator.id)) });
  });

  // Publish a Profile Wall Update / Project / For-Sale Post (Linked Discord Owner OR Admin)
  app.post('/api/creators/:slug/posts', (req, res) => {
    const found = findCreatorBySlug(String(req.params.slug || ''));
    if (!found) {
      res.status(404).json({ error: 'Creator profile not found.' });
      return;
    }
    const { creator } = found;
    const adminCheck = checkAdminRequest(req);
    const member = getMemberSession(req);
    const isOwner = Boolean(member && isChannelOwner(creator.id, member.discordUserId));
    if (!adminCheck.authenticated && !isOwner) {
      res.status(member ? 403 : 401).json({
        error: 'Only a verified owner of this creator profile can publish updates here.',
      });
      return;
    }

    const body = (req.body || {}) as {
      postType?: 'update' | 'project' | 'event' | 'for_sale';
      title?: string;
      content?: string;
      imageUrl?: string;
      linkUrl?: string;
    };
    const content = String(body.content || '').trim().slice(0, 2000);
    if (!content) {
      res.status(400).json({ error: 'Post content cannot be empty.' });
      return;
    }
    const postType =
      body.postType === 'project' || body.postType === 'event' || body.postType === 'for_sale'
        ? body.postType
        : 'update';
    const title = String(body.title || '').trim().slice(0, 120);
    const imageUrl = sanitizeHttpUrl(body.imageUrl, 360) || null;
    const linkUrl = sanitizeHttpUrl(body.linkUrl, 360) || null;

    const ins = db
      .prepare(
        `INSERT INTO creator_posts (
          channel_row_id, author_discord_id, author_name, author_avatar,
          post_type, title, content, image_url, link_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        creator.id,
        member?.discordUserId || 'admin',
        member?.displayHandle || creator.name,
        member?.avatarUrl || creator.avatarUrl,
        postType,
        title,
        content,
        imageUrl,
        linkUrl
      );
    const row = db
      .prepare('SELECT * FROM creator_posts WHERE id = ?')
      .get(Number(ins.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({ post: parseCreatorPostRow(row) });
  });

  app.delete('/api/creators/:slug/posts/:postId', (req, res) => {
    const found = findCreatorBySlug(String(req.params.slug || ''));
    if (!found) {
      res.status(404).json({ error: 'Creator profile not found.' });
      return;
    }
    const { creator } = found;
    const adminCheck = checkAdminRequest(req);
    const member = getMemberSession(req);
    const isOwner = Boolean(member && isChannelOwner(creator.id, member.discordUserId));
    if (!adminCheck.authenticated && !isOwner) {
      res.status(member ? 403 : 401).json({ error: 'Unauthorized to remove this post.' });
      return;
    }
    const postId = Number(req.params.postId);
    db.prepare('DELETE FROM creator_posts WHERE id = ? AND channel_row_id = ?').run(postId, creator.id);
    res.json({ ok: true, deletedId: postId });
  });

  // Protected Studio Ownership Claims Inbox & Discord Account Linking
  app.get('/api/studio/creator-claims', requireAdminAuth, (_req, res) => {
    const claimRows = db
      .prepare(
        `SELECT r.*, c.name AS channel_name, c.handle AS channel_handle, c.avatar_url AS channel_avatar
         FROM creator_claim_requests r
         JOIN spotlight_channels c ON c.id = r.channel_row_id
         ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const userRows = db
      .prepare(
        `SELECT discord_user_id, discord_username, discord_global_name, display_handle, avatar_url
         FROM community_users
         ORDER BY updated_at DESC LIMIT 200`
      )
      .all() as Array<Record<string, unknown>>;
    res.json({
      claims: claimRows.map(parseCreatorClaimRow),
      discordUsers: userRows.map((u) => ({
        discordUserId: String(u.discord_user_id),
        discordUsername: String(u.discord_username || ''),
        discordGlobalName: String(u.discord_global_name || ''),
        displayHandle: String(u.display_handle || u.discord_username || ''),
        avatarUrl: u.avatar_url ? String(u.avatar_url) : null,
      })),
    });
  });

  app.post('/api/studio/creator-claims/:id/review', requireAdminAuth, (req, res) => {
    const id = Number(req.params.id);
    const claimRow = db
      .prepare('SELECT * FROM creator_claim_requests WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!claimRow) {
      res.status(404).json({ error: 'Ownership claim request not found.' });
      return;
    }
    const body = (req.body || {}) as { action?: 'approve' | 'reject'; adminNote?: string };
    const action = body.action === 'approve' ? 'approve' : body.action === 'reject' ? 'reject' : null;
    if (!action) {
      res.status(400).json({ error: 'action must be "approve" or "reject".' });
      return;
    }
    const adminNote = String(body.adminNote || '').trim().slice(0, 300) || null;
    const channelRowId = Number(claimRow.channel_row_id);

    if (action === 'approve') {
      const discordUserId = String(claimRow.discord_user_id);
      const discordHandle = String(claimRow.discord_display_handle || claimRow.discord_username || 'Creator');
      const contactEmail = String(claimRow.contact_email || '');

      db.prepare(
        `INSERT INTO creator_channel_owners (channel_row_id, discord_user_id, discord_handle, added_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(channel_row_id, discord_user_id) DO UPDATE SET
           discord_handle = excluded.discord_handle`
      ).run(channelRowId, discordUserId, discordHandle);

      syncPrimaryOwnerToProfile(channelRowId, contactEmail);

      db.prepare(
        `UPDATE creator_claim_requests
         SET status = 'approved', admin_note = ?, reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(adminNote || 'Approved and linked as verified owner', id);
    } else {
      db.prepare(
        `UPDATE creator_claim_requests
         SET status = 'rejected', admin_note = ?, reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(adminNote || 'Claim rejected', id);
    }

    const updated = db
      .prepare(
        `SELECT r.*, c.name AS channel_name, c.handle AS channel_handle, c.avatar_url AS channel_avatar
         FROM creator_claim_requests r
         JOIN spotlight_channels c ON c.id = r.channel_row_id
         WHERE r.id = ?`
      )
      .get(id) as Record<string, unknown>;
    res.json({ ok: true, claim: parseCreatorClaimRow(updated) });
  });

  app.put('/api/studio/spotlight/channels/:id/owner', requireAdminAuth, (req, res) => {
    const channelRowId = Number(req.params.id);
    const ch = db.prepare('SELECT id, name FROM spotlight_channels WHERE id = ?').get(channelRowId);
    if (!ch) {
      res.status(404).json({ error: 'Channel not found.' });
      return;
    }
    const body = (req.body || {}) as {
      discordUserId?: string | null;
      discordHandle?: string;
      action?: 'add' | 'remove' | 'clear';
    };
    const cleanId = String(body.discordUserId || '').trim();
    const mode = body.action || (cleanId ? 'add' : 'clear');

    if (mode === 'clear' || (!cleanId && mode !== 'remove')) {
      db.prepare('DELETE FROM creator_channel_owners WHERE channel_row_id = ?').run(channelRowId);
      const owners = syncPrimaryOwnerToProfile(channelRowId);
      res.json({
        ok: true,
        channelRowId,
        owners,
        ownerDiscordUserId: null,
        ownerDiscordHandle: null,
        verifiedOwner: false,
      });
      return;
    }

    if (mode === 'remove') {
      if (!cleanId) {
        res.status(400).json({ error: 'discordUserId is required to remove an owner.' });
        return;
      }
      db.prepare('DELETE FROM creator_channel_owners WHERE channel_row_id = ? AND discord_user_id = ?').run(
        channelRowId,
        cleanId
      );
      const owners = syncPrimaryOwnerToProfile(channelRowId);
      res.json({
        ok: true,
        channelRowId,
        owners,
        ownerDiscordUserId: owners[0]?.discordUserId || null,
        ownerDiscordHandle: owners[0]?.discordHandle || null,
        verifiedOwner: owners.length > 0,
      });
      return;
    }

    const knownUser = db
      .prepare('SELECT display_handle, discord_username FROM community_users WHERE discord_user_id = ?')
      .get(cleanId) as { display_handle: string; discord_username: string } | undefined;
    const resolvedHandle =
      String(body.discordHandle || '').trim() ||
      knownUser?.display_handle ||
      knownUser?.discord_username ||
      `Discord #${cleanId.slice(-4)}`;

    db.prepare(
      `INSERT INTO creator_channel_owners (channel_row_id, discord_user_id, discord_handle, added_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(channel_row_id, discord_user_id) DO UPDATE SET
         discord_handle = excluded.discord_handle`
    ).run(channelRowId, cleanId, resolvedHandle);

    const owners = syncPrimaryOwnerToProfile(channelRowId);
    res.json({
      ok: true,
      channelRowId,
      owners,
      ownerDiscordUserId: owners[0]?.discordUserId || cleanId,
      ownerDiscordHandle: owners[0]?.discordHandle || resolvedHandle,
      verifiedOwner: owners.length > 0,
    });
  });

  // Protected Studio Channel Management
  app.get('/api/studio/spotlight', requireAdminAuth, (_req, res) => {
    res.json(buildSpotlightPayload(true));
  });

  app.post('/api/studio/spotlight/channels', requireAdminAuth, async (req, res) => {
    const body = req.body as { input?: string; topicSlug?: string | null };
    const resolved = await resolveYouTubeChannel(body.input || '', getYoutubeKey());
    if (!resolved.ok) {
      res.status(400).json({ error: resolved.error });
      return;
    }

    const ch = resolved.channel;
    const dup = db
      .prepare('SELECT id FROM spotlight_channels WHERE channel_id = ?')
      .get(ch.channelId) as { id: number } | undefined;
    if (dup) {
      res.status(409).json({ error: `"${ch.name}" is already in your saved channels list.` });
      return;
    }

    const ins = db
      .prepare(
        `INSERT INTO spotlight_channels (
          channel_id, handle, name, topic_slug, avatar_url, channel_url, uploads_playlist_id, enabled
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        ch.channelId,
        ch.handle,
        ch.name,
        body.topicSlug || null,
        ch.avatarUrl,
        ch.channelUrl,
        ch.uploadsPlaylistId
      );

    const rowId = Number(ins.lastInsertRowid);
    const syncRes = await syncSpotlightChannels({ force: true, onlyChannelRowId: rowId });
    const savedRow = db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id) AS video_count,
                (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'live') AS live_count,
                (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'upcoming') AS upcoming_count
         FROM spotlight_channels c WHERE c.id = ?`
      )
      .get(rowId) as Record<string, unknown>;

    res.status(201).json({
      channel: mapChannel(savedRow),
      sync: syncRes,
    });
  });

  app.patch('/api/studio/spotlight/channels/:id', requireAdminAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM spotlight_channels WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }
    const body = req.body as { enabled?: boolean; name?: string; topicSlug?: string | null };
    db.prepare(
      `UPDATE spotlight_channels
       SET enabled = COALESCE(?, enabled),
           name = COALESCE(?, name),
           topic_slug = CASE WHEN ? = 1 THEN ? ELSE topic_slug END
       WHERE id = ?`
    ).run(
      body.enabled !== undefined ? (body.enabled ? 1 : 0) : null,
      body.name?.trim() || null,
      body.topicSlug !== undefined ? 1 : 0,
      body.topicSlug ?? null,
      id
    );
    const updated = db.prepare('SELECT * FROM spotlight_channels WHERE id = ?').get(id) as Record<
      string,
      unknown
    >;
    res.json({ channel: mapChannel(updated) });
  });

  app.delete('/api/studio/spotlight/channels/:id', requireAdminAuth, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM spotlight_channels WHERE id = ?').run(id);
    res.json({ ok: true, deletedId: id });
  });

  app.post('/api/studio/spotlight/sync', requireAdminAuth, async (_req, res) => {
    const syncRes = await syncSpotlightChannels({ force: true });
    res.json({ ok: true, ...syncRes, ...buildSpotlightPayload(true) });
  });

  // Protected Studio: Review Community-Suggested Channels
  app.get('/api/studio/spotlight/suggestions', requireAdminAuth, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT * FROM channel_suggestions
         ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC, id DESC
         LIMIT 200`
      )
      .all() as Array<Record<string, unknown>>;
    res.json({ suggestions: rows.map(mapSuggestionRow) });
  });

  app.post('/api/studio/spotlight/suggestions/:id/review', requireAdminAuth, async (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM channel_suggestions WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Suggestion not found' });
      return;
    }

    const body = (req.body || {}) as {
      action?: 'approve' | 'reject';
      channelInput?: string;
      topicSlug?: string | null;
      adminNote?: string;
    };
    const action = body.action === 'reject' ? 'reject' : 'approve';
    const adminNote = String(body.adminNote || '').trim().slice(0, 400) || null;

    if (action === 'reject') {
      db.prepare(
        `UPDATE channel_suggestions SET status = 'rejected', admin_note = ?, reviewed_at = datetime('now') WHERE id = ?`
      ).run(adminNote, id);
      const updated = db.prepare('SELECT * FROM channel_suggestions WHERE id = ?').get(id) as Record<string, unknown>;
      res.json({ ok: true, suggestion: mapSuggestionRow(updated) });
      return;
    }

    const inputToResolve = String(body.channelInput || existing.channel_input || '').trim();
    const chosenTopic = body.topicSlug !== undefined ? body.topicSlug : (existing.topic_slug ? String(existing.topic_slug) : null);
    const resolved = await resolveYouTubeChannel(inputToResolve, getYoutubeKey());
    if (!resolved.ok) {
      res.status(400).json({ error: resolved.error });
      return;
    }

    const ch = resolved.channel;
    const dup = db
      .prepare('SELECT id FROM spotlight_channels WHERE channel_id = ?')
      .get(ch.channelId) as { id: number } | undefined;

    let rowId: number;
    if (dup) {
      rowId = dup.id;
      db.prepare('UPDATE spotlight_channels SET enabled = 1, topic_slug = COALESCE(?, topic_slug) WHERE id = ?').run(
        chosenTopic,
        rowId
      );
    } else {
      const ins = db
        .prepare(
          `INSERT INTO spotlight_channels (
            channel_id, handle, name, topic_slug, avatar_url, channel_url, uploads_playlist_id, enabled
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          ch.channelId,
          ch.handle,
          ch.name,
          chosenTopic || null,
          ch.avatarUrl,
          ch.channelUrl,
          ch.uploadsPlaylistId
        );
      rowId = Number(ins.lastInsertRowid);
    }

    const syncRes = await syncSpotlightChannels({ force: true, onlyChannelRowId: rowId });
    db.prepare(
      `UPDATE channel_suggestions
       SET status = 'approved',
           channel_input = ?,
           topic_slug = ?,
           added_channel_id = ?,
           admin_note = ?,
           reviewed_at = datetime('now')
       WHERE id = ?`
    ).run(inputToResolve, chosenTopic || null, rowId, adminNote, id);

    const savedChannel = db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id) AS video_count,
                (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'live') AS live_count,
                (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'upcoming') AS upcoming_count
         FROM spotlight_channels c WHERE c.id = ?`
      )
      .get(rowId) as Record<string, unknown>;
    const updatedSuggestion = db.prepare('SELECT * FROM channel_suggestions WHERE id = ?').get(id) as Record<
      string,
      unknown
    >;

    res.json({
      ok: true,
      suggestion: mapSuggestionRow(updatedSuggestion),
      channel: mapChannel(savedChannel),
      sync: syncRes,
    });
  });

  app.delete('/api/studio/spotlight/suggestions/:id', requireAdminAuth, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM channel_suggestions WHERE id = ?').run(id);
    res.json({ ok: true, deletedId: id });
  });
}
