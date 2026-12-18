import crypto from 'node:crypto';
import type express from 'express';
import { db } from '../db.js';
import type {
  CommunityEvent,
  CommunityMemberProfile,
  CommunityMessage,
  CommunityRoom,
  DiscordBridgeConfig,
  MakerEventCostLine,
  MakerEventType,
} from '../types.js';
import { MAKER_EVENTS_CATALOG, MAKER_EVENTS_VERSION } from '../data/makerEventsCatalog.js';
import { checkAdminRequest, requireAdminAuth } from './auth.js';
import { sanitizeSafeReturnPath } from './creatorProfileUtils.js';
import {
  DEFAULT_COMMUNITY_ROOMS,
  LEGACY_ROOM_ROW_MIGRATION,
  MAX_COMMUNITY_IMAGES_PER_MSG,
  type ValidatedCommunityImage,
  base64ToBytes,
  buildDiscordAuthorizeUrl,
  createDiscordTextChannel,
  createOrReuseChannelWebhook,
  decodeValidatedImage,
  deleteDiscordMessage,
  discoverDiscordGuild,
  exchangeDiscordOAuthCode,
  extractWebhookId,
  fetchDiscordGuildMemberNickname,
  fetchNewDiscordMessages,
  fetchSingleDiscordMessageAttachments,
  postToDiscordChannel,
  resolveCommunityRoomSlug,
  resolveGifLinksFromText,
  sanitizeAuthorName,
  sanitizeOutboundMessage,
  syncDiscordGuildNickname,
  toDiscordChannelName,
  updateDiscordTextChannel,
} from './discordUtils.js';

const MEMBER_COOKIE_NAME = 'benchcraft_member_session';
const OAUTH_STATE_COOKIE = 'benchcraft_discord_oauth_state';

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function getMemberSecret(): string {
  return `bc-member:${process.env.SESSION_SECRET || process.env.DISCORD_CLIENT_SECRET || process.env.ADMIN_PASSWORD || 'benchcraft-local'}`;
}

function signMemberToken(discordUserId: string, expMs: number): string {
  const payload = Buffer.from(JSON.stringify({ u: discordUserId, exp: expMs }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getMemberSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyMemberToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', getMemberSecret()).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      u?: string;
      exp?: number;
    };
    if (!parsed.u || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed.u;
  } catch {
    return null;
  }
}

function mapMember(row: Record<string, unknown>): CommunityMemberProfile {
  return {
    discordUserId: String(row.discord_user_id),
    discordUsername: String(row.discord_username),
    discordGlobalName: String(row.discord_global_name || row.discord_username || ''),
    displayHandle: String(row.display_handle || row.discord_global_name || row.discord_username || 'Maker'),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
  };
}

export function getMemberSession(req: express.Request): CommunityMemberProfile | null {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[MEMBER_COOKIE_NAME];
  if (!raw) return null;
  const discordUserId = verifyMemberToken(raw);
  if (!discordUserId) return null;
  const row = db
    .prepare('SELECT * FROM community_users WHERE discord_user_id = ?')
    .get(discordUserId) as Record<string, unknown> | undefined;
  return row ? mapMember(row) : null;
}

function resolveOrigin(req: express.Request): string {
  if (process.env.SITE_URL && /^https?:\/\//i.test(process.env.SITE_URL)) {
    return process.env.SITE_URL.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || '127.0.0.1:4100';
  return `${proto}://${host}`;
}

function mapRoom(row: Record<string, unknown>, includeWebhookSecret = false): CommunityRoom {
  const channelId = String(row.discord_channel_id || '');
  const webhookUrl = String(row.discord_webhook_url || '');
  const syncEnabled = Boolean(row.sync_enabled);
  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description || ''),
    topicSlug: row.topic_slug ? String(row.topic_slug) : null,
    accentColor: String(row.accent_color || '#B45309'),
    discordChannelId: channelId,
    discordChannelName: String(row.discord_channel_name || ''),
    hasWebhook: Boolean(webhookUrl),
    ...(includeWebhookSecret ? { discordWebhookUrl: webhookUrl } : {}),
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    syncEnabled,
    messageCount: row.message_count !== undefined ? Number(row.message_count) : undefined,
    isConnected: syncEnabled && Boolean(channelId || webhookUrl),
  };
}

function mapMessage(row: Record<string, unknown>): CommunityMessage {
  const id = Number(row.id);
  const source = String(row.source || 'web') as 'web' | 'discord' | 'system';
  let rawAttachments: CommunityMessage['attachments'] = [];
  if (typeof row.attachments_json === 'string') {
    try {
      rawAttachments = JSON.parse(row.attachments_json) as CommunityMessage['attachments'];
    } catch {
      rawAttachments = [];
    }
  }
  const attachments = rawAttachments.map((att, idx) => {
    if (
      source === 'discord' &&
      att.isImage &&
      /^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net|images-ext-\d+\.discordapp\.net)\//i.test(att.url)
    ) {
      return { ...att, url: `/api/community/discord-image/${id}/${idx}` };
    }
    return att;
  });
  return {
    id,
    roomId: Number(row.room_id),
    roomSlug: row.room_slug ? String(row.room_slug) : undefined,
    source,
    authorName: String(row.effective_author_name || row.author_name || 'Maker'),
    authorAvatar: row.effective_author_avatar
      ? String(row.effective_author_avatar)
      : row.author_avatar
        ? String(row.author_avatar)
        : null,
    authorBadge: String(row.author_badge || 'Maker'),
    content: String(row.content || ''),
    attachments,
    discordMessageId: row.discord_message_id ? String(row.discord_message_id) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

const COMMUNITY_ROOMS_VERSION = 'categories_v2';

export function alignCommunityRoomsToTopics(): { updated: number; created: number; removed: number } {
  let updated = 0;
  let created = 0;
  let removed = 0;

  // 1. Ensure General Bench Lounge always exists
  const generalSeed = DEFAULT_COMMUNITY_ROOMS[0];
  const genRes = db
    .prepare(
      `INSERT OR IGNORE INTO community_rooms (slug, name, description, topic_slug, accent_color)
       VALUES (?, ?, ?, NULL, ?)`
    )
    .run(generalSeed.slug, generalSeed.name, generalSeed.description, generalSeed.accentColor);
  if (Number(genRes.changes || 0) > 0) created++;

  const seedBySlug = new Map(DEFAULT_COMMUNITY_ROOMS.map((r) => [r.slug, r]));
  const topicRows = db
    .prepare('SELECT id, slug, name, description, accent_color FROM topics ORDER BY id ASC')
    .all() as Array<{
    id: number;
    slug: string;
    name: string;
    description: string;
    accent_color: string;
  }>;
  const topicBySlug = new Map(topicRows.map((t) => [t.slug, t]));

  // 2. Migrate legacy v1 rooms in-place so existing Discord channel IDs, webhooks & messages stay intact!
  for (const mig of LEGACY_ROOM_ROW_MIGRATION) {
    const oldRow = db
      .prepare('SELECT id FROM community_rooms WHERE slug = ?')
      .get(mig.oldSlug) as { id: number } | undefined;
    const newRow = db
      .prepare('SELECT id FROM community_rooms WHERE slug = ?')
      .get(mig.newSlug) as { id: number } | undefined;
    if (!oldRow) continue;

    const targetTopic = topicBySlug.get(mig.newSlug);
    const seed = seedBySlug.get(mig.newSlug);
    const nextName = targetTopic?.name || seed?.name || mig.newSlug;
    const nextDesc = seed?.description || targetTopic?.description || `Community chat for ${nextName}.`;
    const nextAccent = targetTopic?.accent_color || seed?.accentColor || '#B45309';

    if (newRow) {
      db.prepare('UPDATE community_messages SET room_id = ? WHERE room_id = ?').run(newRow.id, oldRow.id);
      db.prepare('DELETE FROM community_rooms WHERE id = ?').run(oldRow.id);
      removed++;
    } else {
      db.prepare(
        `UPDATE community_rooms
         SET slug = ?, name = ?, description = ?, topic_slug = ?, accent_color = ?
         WHERE id = ?`
      ).run(mig.newSlug, nextName, nextDesc, mig.newSlug, nextAccent, oldRow.id);
      updated++;
    }
  }

  // 3. Retire leftover metal-leather room cleanly (re-homing any messages to wood-traditional-craft)
  const metalRow = db
    .prepare(`SELECT id FROM community_rooms WHERE slug = 'metal-leather'`)
    .get() as { id: number } | undefined;
  if (metalRow) {
    const targetRoom =
      (db
        .prepare(`SELECT id FROM community_rooms WHERE slug = 'wood-traditional-craft'`)
        .get() as { id: number } | undefined) ||
      (db.prepare(`SELECT id FROM community_rooms WHERE slug = 'general'`).get() as { id: number } | undefined);
    if (targetRoom) {
      db.prepare('UPDATE community_messages SET room_id = ? WHERE room_id = ?').run(targetRoom.id, metalRow.id);
    }
    db.prepare('DELETE FROM community_rooms WHERE id = ?').run(metalRow.id);
    removed++;
  }

  // 4. Ensure every active BenchCraft topic has an aligned room with up-to-date name, accent & topic_slug
  const sourceTargets =
    topicRows.length > 0
      ? topicRows.map((t) => {
          const seed = seedBySlug.get(t.slug);
          return {
            slug: t.slug,
            name: t.name,
            description: seed?.description || t.description || `Makerspace chat & Discord room for ${t.name}.`,
            topicSlug: t.slug,
            accentColor: t.accent_color || seed?.accentColor || '#B45309',
          };
        })
      : DEFAULT_COMMUNITY_ROOMS.slice(1);

  for (const target of sourceTargets) {
    const existing = db
      .prepare('SELECT id, name, topic_slug, accent_color FROM community_rooms WHERE slug = ?')
      .get(target.slug) as
      | { id: number; name: string; topic_slug: string | null; accent_color: string }
      | undefined;
    if (!existing) {
      db.prepare(
        `INSERT OR IGNORE INTO community_rooms (slug, name, description, topic_slug, accent_color)
         VALUES (?, ?, ?, ?, ?)`
      ).run(target.slug, target.name, target.description, target.topicSlug, target.accentColor);
      created++;
    } else if (
      existing.name !== target.name ||
      existing.topic_slug !== target.topicSlug ||
      existing.accent_color !== target.accentColor
    ) {
      db.prepare(
        `UPDATE community_rooms SET name = ?, description = ?, topic_slug = ?, accent_color = ? WHERE id = ?`
      ).run(target.name, target.description, target.topicSlug, target.accentColor, existing.id);
      updated++;
    }
  }

  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('community_rooms_version', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(COMMUNITY_ROOMS_VERSION);

  return { updated, created, removed };
}

export function ensureCommunityRooms(): void {
  const marker = db
    .prepare(`SELECT value FROM settings WHERE key = 'community_rooms_version'`)
    .get() as { value: string } | undefined;
  if (marker?.value !== COMMUNITY_ROOMS_VERSION) {
    alignCommunityRoomsToTopics();
  }

  const general = db.prepare(`SELECT id FROM community_rooms WHERE slug = 'general'`).get() as
    | { id: number }
    | undefined;
  if (general) {
    const cnt = (
      db.prepare('SELECT COUNT(*) AS cnt FROM community_messages WHERE room_id = ?').get(general.id) as {
        cnt: number;
      }
    ).cnt;
    if (cnt === 0) {
      db.prepare(
        `INSERT INTO community_messages (room_id, source, author_name, author_badge, content)
         VALUES (?, 'system', 'BenchCraft Desk', 'Staff', ?)`
      ).run(
        general.id,
        'Welcome to the BenchCraft Community Lounge! Messages posted here sync directly with the official BenchCraft.cloud Discord server once linked in Admin Studio -> Discord Bridge.'
      );
    }
  }
}

function mapEvent(row: Record<string, unknown>): CommunityEvent {
  let categories: string[] = [];
  let costBreakdown: MakerEventCostLine[] = [];
  try {
    categories = JSON.parse(String(row.categories_json || '[]')) as string[];
  } catch {
    categories = [];
  }
  try {
    costBreakdown = JSON.parse(String(row.cost_breakdown_json || '[]')) as MakerEventCostLine[];
  } catch {
    costBreakdown = [];
  }
  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    organizer: String(row.organizer || ''),
    description: String(row.description || ''),
    startDate: String(row.start_date),
    endDate: String(row.end_date || row.start_date),
    dateConfirmed: Boolean(row.date_confirmed),
    applicationDeadline: String(row.application_deadline || ''),
    venue: String(row.venue || ''),
    city: String(row.city || ''),
    stateProvince: String(row.state_province || ''),
    country: String(row.country) === 'CA' ? 'CA' : 'US',
    region: String(row.region || ''),
    categories: Array.isArray(categories) ? categories : [],
    eventType: (String(row.event_type || 'indie_craft_market') as MakerEventType),
    currency: String(row.currency) === 'CAD' ? 'CAD' : 'USD',
    boothFeeMin: row.booth_fee_min !== null && row.booth_fee_min !== undefined ? Number(row.booth_fee_min) : null,
    boothFeeMax: row.booth_fee_max !== null && row.booth_fee_max !== undefined ? Number(row.booth_fee_max) : null,
    boothFeeSummary: String(row.booth_fee_summary || ''),
    applicationFee: String(row.application_fee || ''),
    commissionNotes: String(row.commission_notes || '0% sales commission'),
    costBreakdown: Array.isArray(costBreakdown) ? costBreakdown : [],
    inclusions: String(row.inclusions || ''),
    emergingDiscount: String(row.emerging_discount || ''),
    expectedAttendance: String(row.expected_attendance || ''),
    juried: Boolean(row.juried),
    websiteUrl: String(row.website_url || ''),
    vendorApplyUrl: String(row.vendor_apply_url || row.website_url || ''),
    status: String(row.status) === 'pending' ? 'pending' : 'approved',
    submittedBy: row.submitted_by ? String(row.submitted_by) : null,
    submittedByDiscordId: row.submitted_by_discord_id ? String(row.submitted_by_discord_id) : null,
    createdAt: String(row.created_at || ''),
  };
}

export function ensureMakerEvents(): void {
  const marker = db
    .prepare(`SELECT value FROM settings WHERE key = 'maker_events_version'`)
    .get() as { value: string } | undefined;
  const existingCnt = (
    db.prepare('SELECT COUNT(*) AS cnt FROM community_events').get() as { cnt: number }
  ).cnt;
  if (marker?.value === MAKER_EVENTS_VERSION && existingCnt >= MAKER_EVENTS_CATALOG.length) {
    return;
  }

  // Safely add submitted_by_discord_id column on existing databases without touching data
  try {
    db.exec(`ALTER TABLE community_events ADD COLUMN submitted_by_discord_id TEXT`);
  } catch {
    // column already exists
  }

  const ins = db.prepare(
    `INSERT OR IGNORE INTO community_events (
      slug, name, organizer, description, start_date, end_date, date_confirmed,
      application_deadline, venue, city, state_province, country, region,
      categories_json, event_type, currency, booth_fee_min, booth_fee_max,
      booth_fee_summary, application_fee, commission_notes, cost_breakdown_json,
      inclusions, emerging_discount, expected_attendance, juried,
      website_url, vendor_apply_url, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')`
  );

  for (const ev of MAKER_EVENTS_CATALOG) {
    ins.run(
      ev.slug,
      ev.name,
      ev.organizer,
      ev.description,
      ev.startDate,
      ev.endDate,
      ev.dateConfirmed ? 1 : 0,
      ev.applicationDeadline,
      ev.venue,
      ev.city,
      ev.stateProvince,
      ev.country,
      ev.region,
      JSON.stringify(ev.categories),
      ev.eventType,
      ev.currency,
      ev.boothFeeMin,
      ev.boothFeeMax,
      ev.boothFeeSummary,
      ev.applicationFee,
      ev.commissionNotes,
      JSON.stringify(ev.costBreakdown),
      ev.inclusions,
      ev.emergingDiscount,
      ev.expectedAttendance,
      ev.juried ? 1 : 0,
      ev.websiteUrl,
      ev.vendorApplyUrl
    );
  }

  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('maker_events_version', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(MAKER_EVENTS_VERSION);
}

export function getDiscordBridgeConfig(): DiscordBridgeConfig {
  const rows = db.prepare(`SELECT key, value FROM settings WHERE key LIKE 'discord_%'`).all() as Array<{
    key: string;
    value: string;
  }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const syncRaw = map.get('discord_sync_mode') || 'bidirectional';
  const syncMode: DiscordBridgeConfig['syncMode'] =
    syncRaw === 'outbound_only' || syncRaw === 'disabled' ? syncRaw : 'bidirectional';

  const oauthConfigured = Boolean(
    process.env.DISCORD_CLIENT_ID &&
      process.env.DISCORD_CLIENT_ID.trim().length > 5 &&
      process.env.DISCORD_CLIENT_SECRET &&
      process.env.DISCORD_CLIENT_SECRET.trim().length > 5
  );
  const policyRaw = map.get('discord_posting_policy');
  const postingPolicy: DiscordBridgeConfig['postingPolicy'] =
    policyRaw === 'owner_only' || policyRaw === 'public_nickname' || policyRaw === 'discord_oauth_only'
      ? policyRaw
      : oauthConfigured
        ? 'discord_oauth_only'
        : 'public_nickname';

  return {
    serverName: map.get('discord_server_name') || 'BenchCraft Makerspace',
    guildId: map.get('discord_guild_id') || process.env.DISCORD_GUILD_ID || '',
    inviteUrl: map.get('discord_invite_url') || process.env.DISCORD_INVITE_URL || '',
    syncMode,
    postingPolicy,
    botConfigured: Boolean(process.env.DISCORD_BOT_TOKEN && process.env.DISCORD_BOT_TOKEN.trim().length > 10),
    oauthConfigured,
    botUserId: map.get('discord_bot_user_id') || '',
    botUsername: map.get('discord_bot_username') || '',
  };
}

function saveDiscordBridgeConfig(
  partial: Partial<{
    serverName: string;
    guildId: string;
    inviteUrl: string;
    syncMode: DiscordBridgeConfig['syncMode'];
    postingPolicy: DiscordBridgeConfig['postingPolicy'];
    botUserId: string;
    botUsername: string;
  }>
): DiscordBridgeConfig {
  const upsert = db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  if (partial.serverName !== undefined) upsert.run('discord_server_name', partial.serverName.trim() || 'BenchCraft Makerspace');
  if (partial.guildId !== undefined) upsert.run('discord_guild_id', partial.guildId.trim());
  if (partial.inviteUrl !== undefined) upsert.run('discord_invite_url', partial.inviteUrl.trim());
  if (partial.syncMode !== undefined) upsert.run('discord_sync_mode', partial.syncMode);
  if (partial.postingPolicy !== undefined) upsert.run('discord_posting_policy', partial.postingPolicy);
  if (partial.botUserId !== undefined) upsert.run('discord_bot_user_id', partial.botUserId.trim());
  if (partial.botUsername !== undefined) upsert.run('discord_bot_username', partial.botUsername.trim());
  return getDiscordBridgeConfig();
}

async function syncRoomFromDiscord(
  roomRow: Record<string, unknown>,
  options: { force?: boolean } = {}
): Promise<{ synced: boolean; inserted: number; error?: string }> {
  const bridge = getDiscordBridgeConfig();
  const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
  const channelId = String(roomRow.discord_channel_id || '').trim();
  if (bridge.syncMode !== 'bidirectional' || !Boolean(roomRow.sync_enabled) || !channelId || !botToken) {
    return { synced: false, inserted: 0 };
  }

  if (!options.force && roomRow.last_synced_at) {
    const lastMs = Date.parse(String(roomRow.last_synced_at));
    if (!Number.isNaN(lastMs) && Date.now() - lastMs < 4000) {
      return { synced: false, inserted: 0 };
    }
  }

  const pulled = await fetchNewDiscordMessages({
    botToken,
    channelId,
    afterMessageId: String(roomRow.last_discord_message_id || ''),
    ownWebhookId: String(roomRow.discord_webhook_id || ''),
    ownBotUserId: bridge.botUserId,
    limit: 35,
  });

  const nowIso = new Date().toISOString();
  if (!pulled.ok) {
    db.prepare('UPDATE community_rooms SET last_synced_at = ? WHERE id = ?').run(nowIso, Number(roomRow.id));
    return { synced: false, inserted: 0, error: pulled.error };
  }

  const insertStmt = db.prepare(
    `INSERT OR IGNORE INTO community_messages (
      room_id, source, author_name, author_avatar, author_badge,
      content, attachments_json, discord_message_id, discord_channel_id,
      discord_author_id, created_at
    ) VALUES (?, 'discord', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  let inserted = 0;
  for (const m of pulled.messages) {
    const res = insertStmt.run(
      Number(roomRow.id),
      m.authorName,
      m.authorAvatar,
      m.authorBadge,
      m.content,
      JSON.stringify(m.attachments),
      m.discordMessageId,
      m.discordChannelId,
      m.discordAuthorId,
      m.createdAt
    );
    if (Number(res.changes || 0) > 0) inserted++;
  }

  db.prepare(
    `UPDATE community_rooms
     SET last_discord_message_id = COALESCE(NULLIF(?, ''), last_discord_message_id),
         last_synced_at = ?
     WHERE id = ?`
  ).run(pulled.newestDiscordId || '', nowIso, Number(roomRow.id));

  return { synced: true, inserted };
}

export function registerDiscordCommunityRoutes(app: express.Express): void {
  ensureCommunityRooms();
  ensureMakerEvents();

  // Permanent BenchCraft Media Server & Self-Refreshing Discord Image Proxy
  app.get('/api/community/media/:id', (req, res) => {
    const id = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const row = db
      .prepare('SELECT content_type, data_base64 FROM community_media WHERE id = ?')
      .get(id) as { content_type: string; data_base64: string } | undefined;
    if (!row) {
      res.status(404).send('Image not found');
      return;
    }
    res.setHeader('Content-Type', row.content_type);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(Buffer.from(base64ToBytes(row.data_base64)));
  });

  app.get('/api/community/discord-image/:msgId/:idx', async (req, res) => {
    const msgId = Number(req.params.msgId);
    const idx = Number(req.params.idx);
    const msgRow = db
      .prepare('SELECT attachments_json, discord_channel_id, discord_message_id FROM community_messages WHERE id = ?')
      .get(msgId) as
      | { attachments_json: string; discord_channel_id: string | null; discord_message_id: string | null }
      | undefined;
    if (!msgRow) {
      res.status(404).send('Not found');
      return;
    }
    let atts: CommunityMessage['attachments'] = [];
    try {
      atts = JSON.parse(msgRow.attachments_json) as CommunityMessage['attachments'];
    } catch {
      atts = [];
    }
    let att = atts[idx];
    if (!att) {
      res.status(404).send('Attachment not found');
      return;
    }
    if (att.url.startsWith('/api/community/media/')) {
      res.redirect(att.url);
      return;
    }

    let imgRes = await fetch(att.url).catch(() => null);
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    if ((!imgRes || !imgRes.ok) && botToken && msgRow.discord_channel_id && msgRow.discord_message_id) {
      const refreshed = await fetchSingleDiscordMessageAttachments({
        botToken,
        channelId: msgRow.discord_channel_id,
        messageId: msgRow.discord_message_id,
      });
      if (refreshed && refreshed[idx]) {
        atts = refreshed;
        att = refreshed[idx];
        db.prepare('UPDATE community_messages SET attachments_json = ? WHERE id = ?').run(
          JSON.stringify(refreshed),
          msgId
        );
        imgRes = await fetch(att.url).catch(() => null);
      }
    }
    if (!imgRes || !imgRes.ok) {
      res.status(502).send('Image unavailable');
      return;
    }
    const ct = imgRes.headers.get('content-type') || att.contentType || 'image/png';
    const ctLower = ct.toLowerCase();
    if (
      !ctLower.startsWith('image/') &&
      !ctLower.startsWith('video/mp4') &&
      !ctLower.startsWith('video/webm')
    ) {
      res.status(415).send('Unsupported media type');
      return;
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(buf);
  });

  // Community Discord OAuth2 Auth Routes
  app.get('/api/community/auth/me', (req, res) => {
    const member = getMemberSession(req);
    const bridge = getDiscordBridgeConfig();
    res.json({
      authenticated: Boolean(member),
      oauthConfigured: bridge.oauthConfigured,
      user: member,
    });
  });

  app.get('/api/community/auth/discord/login', (req, res) => {
    const origin = resolveOrigin(req);
    const roomSlug = String(req.query.room || 'general').replace(/[^a-z0-9-_]/gi, '') || 'general';
    const rawReturnTo = typeof req.query.returnTo === 'string' ? req.query.returnTo : '';
    const safeReturnTo = rawReturnTo
      ? sanitizeSafeReturnPath(rawReturnTo, roomSlug === 'general' ? '/community' : `/community/${roomSlug}`)
      : roomSlug === 'general'
        ? '/community'
        : `/community/${roomSlug}`;
    const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
    const clientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      const sep = safeReturnTo.includes('?') ? '&' : '?';
      res.redirect(`${origin}${safeReturnTo}${sep}auth_error=oauth_not_configured`);
      return;
    }
    const encodedReturn = Buffer.from(safeReturnTo, 'utf8').toString('base64url');
    const state = `${crypto.randomBytes(16).toString('hex')}.${encodedReturn}`;
    const secureAttr = origin.startsWith('https://') ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `${OAUTH_STATE_COOKIE}=${encodeURIComponent(state)}; Path=/; HttpOnly${secureAttr}; SameSite=Lax; Max-Age=600`
    );
    res.redirect(
      buildDiscordAuthorizeUrl({
        clientId,
        redirectUri: `${origin}/api/community/auth/discord/callback`,
        state,
      })
    );
  });

  app.get('/api/community/auth/discord/callback', async (req, res) => {
    const origin = resolveOrigin(req);
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const errParam = String(req.query.error || '');
    const cookies = parseCookies(req.headers.cookie);
    const expectedState = cookies[OAUTH_STATE_COOKIE] || '';
    const stateSource = expectedState || state;
    let returnPath = '/community';
    if (stateSource.includes('.')) {
      try {
        const decoded = Buffer.from(stateSource.split('.')[1] || '', 'base64url').toString('utf8');
        returnPath = sanitizeSafeReturnPath(decoded, '/community');
      } catch {
        returnPath = '/community';
      }
    } else if (stateSource.includes(':')) {
      const slug = (stateSource.split(':')[1] || 'general').replace(/[^a-z0-9-_]/gi, '') || 'general';
      returnPath = slug === 'general' ? '/community' : `/community/${encodeURIComponent(slug)}`;
    }
    const returnBase = `${origin}${returnPath}`;
    const errSep = returnBase.includes('?') ? '&' : '?';
    const secureAttr = origin.startsWith('https://') ? '; Secure' : '';
    const clearState = `${OAUTH_STATE_COOKIE}=; Path=/; HttpOnly${secureAttr}; SameSite=Lax; Max-Age=0`;

    if (errParam || !code || !state || state !== expectedState) {
      res.setHeader('Set-Cookie', clearState);
      res.redirect(`${returnBase}${errSep}auth_error=${encodeURIComponent(errParam || 'invalid_state')}`);
      return;
    }

    const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
    const clientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      res.setHeader('Set-Cookie', clearState);
      res.redirect(`${returnBase}${errSep}auth_error=oauth_not_configured`);
      return;
    }

    const exchanged = await exchangeDiscordOAuthCode({
      clientId,
      clientSecret,
      code,
      redirectUri: `${origin}/api/community/auth/discord/callback`,
    });
    if (!exchanged.ok || !exchanged.user) {
      res.setHeader('Set-Cookie', clearState);
      res.redirect(`${returnBase}${errSep}auth_error=token_exchange_failed`);
      return;
    }

    const u = exchanged.user;
    const bridge = getDiscordBridgeConfig();
    const existing = db
      .prepare('SELECT display_handle FROM community_users WHERE discord_user_id = ?')
      .get(u.id) as { display_handle: string } | undefined;

    let initialHandle = existing?.display_handle || '';
    if (!initialHandle && process.env.DISCORD_BOT_TOKEN?.trim() && bridge.guildId) {
      const guildNick = await fetchDiscordGuildMemberNickname({
        botToken: process.env.DISCORD_BOT_TOKEN,
        guildId: bridge.guildId,
        userId: u.id,
      });
      if (guildNick) initialHandle = sanitizeAuthorName(guildNick);
    }
    if (!initialHandle) initialHandle = sanitizeAuthorName(u.globalName || u.username);

    db.prepare(
      `INSERT INTO community_users (
         discord_user_id, discord_username, discord_global_name, display_handle, avatar_url, updated_at
       ) VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(discord_user_id) DO UPDATE SET
         discord_username = excluded.discord_username,
         discord_global_name = excluded.discord_global_name,
         avatar_url = excluded.avatar_url,
         updated_at = datetime('now')`
    ).run(u.id, u.username, u.globalName, initialHandle, u.avatarUrl);

    const token = signMemberToken(u.id, Date.now() + 30 * 86400_000);
    res.setHeader('Set-Cookie', [
      clearState,
      `${MEMBER_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly${secureAttr}; SameSite=Lax; Max-Age=${30 * 86400}`,
    ]);
    res.redirect(returnBase);
  });

  app.put('/api/community/auth/profile', async (req, res) => {
    const member = getMemberSession(req);
    if (!member) {
      res.status(401).json({ error: 'Sign in with Discord first to customize your chat handle.' });
      return;
    }
    const raw = String((req.body as { displayHandle?: string })?.displayHandle || '').trim();
    if (raw.length < 2) {
      res.status(400).json({ error: 'Chat handle must be at least 2 characters.' });
      return;
    }
    const cleanHandle = sanitizeAuthorName(raw);
    db.prepare(
      `UPDATE community_users SET display_handle = ?, updated_at = datetime('now') WHERE discord_user_id = ?`
    ).run(cleanHandle, member.discordUserId);

    let discordNickSynced = false;
    const bridge = getDiscordBridgeConfig();
    if (process.env.DISCORD_BOT_TOKEN?.trim() && bridge.guildId) {
      discordNickSynced = await syncDiscordGuildNickname({
        botToken: process.env.DISCORD_BOT_TOKEN,
        guildId: bridge.guildId,
        userId: member.discordUserId,
        nick: cleanHandle,
      });
    }

    const updated = db
      .prepare('SELECT * FROM community_users WHERE discord_user_id = ?')
      .get(member.discordUserId) as Record<string, unknown> | undefined;
    res.json({
      ok: true,
      user: updated ? mapMember(updated) : { ...member, displayHandle: cleanHandle },
      discordNickSynced,
    });
  });

  app.post('/api/community/auth/logout', (req, res) => {
    const secureAttr = resolveOrigin(req).startsWith('https://') ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `${MEMBER_COOKIE_NAME}=; Path=/; HttpOnly${secureAttr}; SameSite=Lax; Max-Age=0`
    );
    res.json({ ok: true });
  });

  // Public rooms list
  app.get('/api/community/rooms', (req, res) => {
    const rows = db
      .prepare(
        `SELECT r.*, (SELECT COUNT(*) FROM community_messages m WHERE m.room_id = r.id) AS message_count
         FROM community_rooms r ORDER BY r.id ASC`
      )
      .all() as Array<Record<string, unknown>>;
    res.json({
      rooms: rows.map((r) => mapRoom(r, false)),
      bridge: getDiscordBridgeConfig(),
      currentMember: getMemberSession(req),
    });
  });

  // Public room messages with throttled live pull from Discord & handle sync join
  app.get('/api/community/rooms/:slug/messages', async (req, res) => {
    const resolvedSlug = resolveCommunityRoomSlug(req.params.slug);
    const roomRow = db.prepare('SELECT * FROM community_rooms WHERE slug = ?').get(resolvedSlug) as
      | Record<string, unknown>
      | undefined;
    if (!roomRow) {
      res.status(404).json({ error: 'Community room not found' });
      return;
    }

    const syncResult = await syncRoomFromDiscord(roomRow, { force: req.query.sync === '1' });
    const freshRoom =
      (db.prepare('SELECT * FROM community_rooms WHERE id = ?').get(Number(roomRow.id)) as Record<string, unknown>) ||
      roomRow;
    const msgRows = db
      .prepare(
        `SELECT * FROM (
           SELECT m.*, r.slug AS room_slug,
                  COALESCE(u.display_handle, m.author_name) AS effective_author_name,
                  COALESCE(u.avatar_url, m.author_avatar) AS effective_author_avatar
           FROM community_messages m
           JOIN community_rooms r ON r.id = m.room_id
           LEFT JOIN community_users u ON u.discord_user_id = m.discord_author_id
           WHERE m.room_id = ?
           ORDER BY m.created_at DESC, m.id DESC
           LIMIT 80
         ) ORDER BY created_at ASC, id ASC`
      )
      .all(Number(roomRow.id)) as Array<Record<string, unknown>>;

    const adminCheck = checkAdminRequest(req);
    res.json({
      room: mapRoom(freshRoom, false),
      bridge: getDiscordBridgeConfig(),
      messages: msgRows.map(mapMessage),
      canModerate: adminCheck.authenticated,
      currentMember: getMemberSession(req),
      syncResult,
    });
  });

  // Public post message -> auto-webhook + outbound Discord relay
  app.post('/api/community/rooms/:slug/messages', async (req, res) => {
    const resolvedSlug = resolveCommunityRoomSlug(req.params.slug);
    const roomRow = db.prepare('SELECT * FROM community_rooms WHERE slug = ?').get(resolvedSlug) as
      | Record<string, unknown>
      | undefined;
    if (!roomRow) {
      res.status(404).json({ error: 'Community room not found' });
      return;
    }

    const bridge = getDiscordBridgeConfig();
    const adminCheck = checkAdminRequest(req);
    const member = getMemberSession(req);

    if (bridge.postingPolicy === 'owner_only' && !adminCheck.authenticated) {
      res.status(403).json({
        error: 'Web posting is currently restricted to BenchCraft moderators. Join our Discord server to chat!',
      });
      return;
    }
    if (bridge.postingPolicy === 'discord_oauth_only' && !member && !adminCheck.authenticated) {
      res.status(401).json({
        error: 'Please sign in with Discord to post in BenchCraft Community.',
        loginRequired: true,
      });
      return;
    }

    const body = req.body as {
      authorName?: string;
      content?: string;
      images?: Array<{ filename?: string; dataUrl?: string; dataBase64?: string }>;
    };

    // Strict Discord OAuth gate for image attachments
    const rawImages = Array.isArray(body.images) ? body.images : [];
    if (rawImages.length > 0 && !member) {
      res.status(401).json({
        error: 'Sign in with Discord to share images in Community chat.',
        loginRequired: true,
      });
      return;
    }
    if (rawImages.length > MAX_COMMUNITY_IMAGES_PER_MSG) {
      res.status(400).json({ error: `You can attach up to ${MAX_COMMUNITY_IMAGES_PER_MSG} images per message.` });
      return;
    }
    const validatedImages: ValidatedCommunityImage[] = [];
    for (const imgInput of rawImages) {
      const decoded = decodeValidatedImage(imgInput || {});
      if (!decoded.ok) {
        res.status(400).json({ error: decoded.error });
        return;
      }
      validatedImages.push(decoded.image);
    }

    let authorName: string;
    let authorAvatar: string | null = null;
    let discordAuthorId: string | null = null;

    if (member) {
      discordAuthorId = member.discordUserId;
      authorAvatar = member.avatarUrl;
      const requested = body.authorName?.trim();
      if (requested && requested.length >= 2 && sanitizeAuthorName(requested) !== member.displayHandle) {
        authorName = sanitizeAuthorName(requested);
        db.prepare(
          `UPDATE community_users SET display_handle = ?, updated_at = datetime('now') WHERE discord_user_id = ?`
        ).run(authorName, member.discordUserId);
        if (process.env.DISCORD_BOT_TOKEN?.trim() && bridge.guildId) {
          void syncDiscordGuildNickname({
            botToken: process.env.DISCORD_BOT_TOKEN,
            guildId: bridge.guildId,
            userId: member.discordUserId,
            nick: authorName,
          });
        }
      } else {
        authorName = member.displayHandle;
      }
    } else {
      authorName = sanitizeAuthorName(body.authorName || (adminCheck.authenticated ? 'BenchCraft Staff' : 'Maker'));
    }

    const checked = sanitizeOutboundMessage(body.content || '', {
      allowEmpty: validatedImages.length > 0,
      allowLinks: Boolean(member),
    });
    if (!checked.ok) {
      res
        .status(checked.loginRequired ? 401 : 400)
        .json({ error: checked.error, ...(checked.loginRequired ? { loginRequired: true } : {}) });
      return;
    }

    const ipHash = crypto
      .createHash('sha256')
      .update(`bc-chat:${req.ip || 'local'}`)
      .digest('hex')
      .slice(0, 16);

    if (!adminCheck.authenticated) {
      const recent = db
        .prepare('SELECT created_at FROM community_messages WHERE ip_hash = ? ORDER BY id DESC LIMIT 1')
        .get(ipHash) as { created_at: string } | undefined;
      if (recent?.created_at) {
        const elapsed = Date.now() - Date.parse(recent.created_at);
        if (!Number.isNaN(elapsed) && elapsed >= 0 && elapsed < 3000) {
          res.status(429).json({ error: 'Please wait a few seconds before sending another message.' });
          return;
        }
      }
    }

    const room = mapRoom(roomRow, true);
    let activeWebhookUrl = room.discordWebhookUrl || '';

    // Auto-provision webhook on first send if missing so Discord displays user handle & avatar instead of bot name
    if (
      bridge.syncMode !== 'disabled' &&
      room.syncEnabled &&
      !activeWebhookUrl &&
      room.discordChannelId &&
      process.env.DISCORD_BOT_TOKEN?.trim()
    ) {
      const provisioned = await createOrReuseChannelWebhook({
        botToken: process.env.DISCORD_BOT_TOKEN,
        channelId: room.discordChannelId,
        roomName: room.name,
      });
      if (provisioned.ok && provisioned.webhookUrl) {
        activeWebhookUrl = provisioned.webhookUrl;
        db.prepare('UPDATE community_rooms SET discord_webhook_url = ?, discord_webhook_id = ? WHERE id = ?').run(
          provisioned.webhookUrl,
          provisioned.webhookId || extractWebhookId(provisioned.webhookUrl),
          room.id
        );
      }
    }

    let discordRelay: { sent: boolean; discordMessageId: string | null; method: string; error?: string } = {
      sent: false,
      discordMessageId: null,
      method: 'none',
    };

    if (bridge.syncMode !== 'disabled' && room.syncEnabled && (activeWebhookUrl || room.discordChannelId)) {
      discordRelay = await postToDiscordChannel({
        webhookUrl: activeWebhookUrl,
        channelId: room.discordChannelId,
        botToken: process.env.DISCORD_BOT_TOKEN,
        authorName,
        authorAvatar,
        content: checked.content,
        roomName: room.name,
        files: validatedImages,
      });
    }

    const nowIso = new Date().toISOString();
    const badge = adminCheck.authenticated ? 'Staff' : member ? 'Discord Member' : 'BenchCraft';
    const savedMedia = validatedImages.map((img) => ({
      id: `img_${crypto.randomBytes(8).toString('hex')}`,
      img,
    }));
    const unfurledGifs =
      member && checked.content && /https?:\/\/|klipy\.com|tenor\.com|giphy\.com/i.test(checked.content)
        ? await resolveGifLinksFromText(checked.content)
        : [];
    const attachmentsPayload: CommunityMessage['attachments'] = [
      ...savedMedia.map(({ id, img }) => ({
        url: `/api/community/media/${id}`,
        filename: img.filename,
        contentType: img.contentType,
        isImage: true,
      })),
      ...unfurledGifs,
    ].slice(0, 4);

    const ins = db
      .prepare(
        `INSERT INTO community_messages (
          room_id, source, author_name, author_avatar, author_badge, content,
          attachments_json, discord_message_id, discord_channel_id, discord_author_id, ip_hash, created_at
        ) VALUES (?, 'web', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        room.id,
        authorName,
        authorAvatar,
        badge,
        checked.content,
        JSON.stringify(attachmentsPayload),
        discordRelay.discordMessageId,
        room.discordChannelId || null,
        discordAuthorId,
        ipHash,
        nowIso
      );

    const newMsgId = Number(ins.lastInsertRowid);
    if (savedMedia.length > 0 && member) {
      const insertMedia = db.prepare(
        `INSERT INTO community_media (
          id, room_id, message_id, uploader_discord_id, filename, content_type, byte_size, data_base64
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const { id, img } of savedMedia) {
        insertMedia.run(
          id,
          room.id,
          newMsgId,
          member.discordUserId,
          img.filename,
          img.contentType,
          img.byteSize,
          img.base64
        );
      }
    }

    if (discordRelay.discordMessageId) {
      db.prepare('UPDATE community_rooms SET last_discord_message_id = ?, last_synced_at = ? WHERE id = ?').run(
        discordRelay.discordMessageId,
        nowIso,
        room.id
      );
    }

    const inserted = db
      .prepare(
        `SELECT m.*, r.slug AS room_slug,
                COALESCE(u.display_handle, m.author_name) AS effective_author_name,
                COALESCE(u.avatar_url, m.author_avatar) AS effective_author_avatar
         FROM community_messages m
         JOIN community_rooms r ON r.id = m.room_id
         LEFT JOIN community_users u ON u.discord_user_id = m.discord_author_id
         WHERE m.id = ?`
      )
      .get(newMsgId) as Record<string, unknown>;

    res.status(201).json({ message: mapMessage(inserted), discordRelay });
  });

  // Protected Studio Overview & Management
  app.get('/api/studio/discord/overview', requireAdminAuth, (_req, res) => {
    const rooms = db
      .prepare(
        `SELECT r.*, (SELECT COUNT(*) FROM community_messages m WHERE m.room_id = r.id) AS message_count
         FROM community_rooms r ORDER BY r.id ASC`
      )
      .all() as Array<Record<string, unknown>>;
    const recent = db
      .prepare(
        `SELECT m.*, r.slug AS room_slug,
                COALESCE(u.display_handle, m.author_name) AS effective_author_name,
                COALESCE(u.avatar_url, m.author_avatar) AS effective_author_avatar
         FROM community_messages m
         JOIN community_rooms r ON r.id = m.room_id
         LEFT JOIN community_users u ON u.discord_user_id = m.discord_author_id
         ORDER BY m.id DESC LIMIT 30`
      )
      .all() as Array<Record<string, unknown>>;
    res.json({
      bridge: getDiscordBridgeConfig(),
      rooms: rooms.map((r) => mapRoom(r, true)),
      recentMessages: recent.map(mapMessage),
    });
  });

  app.put('/api/studio/discord/config', requireAdminAuth, (req, res) => {
    const bridge = saveDiscordBridgeConfig(req.body || {});
    res.json({ bridge });
  });

  app.post('/api/studio/discord/discover', requireAdminAuth, async (req, res) => {
    const current = getDiscordBridgeConfig();
    const guildId = String((req.body as { guildId?: string })?.guildId || current.guildId || '').trim();
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    if (!botToken) {
      res.status(400).json({ error: 'DISCORD_BOT_TOKEN is not set in environment variables.' });
      return;
    }
    if (!guildId) {
      res.status(400).json({ error: 'Enter your BenchCraft Discord Server (Guild) ID first.' });
      return;
    }
    const discovered = await discoverDiscordGuild({ botToken, guildId });
    if (!discovered.ok) {
      res.status(400).json({ error: discovered.error || 'Discord discovery failed.' });
      return;
    }
    const bridge = saveDiscordBridgeConfig({
      guildId,
      serverName: discovered.guildName || current.serverName,
      botUserId: discovered.botUserId || '',
      botUsername: discovered.botUsername || '',
    });
    res.json({ ok: true, bridge, channels: discovered.channels });
  });

  app.patch('/api/studio/discord/rooms/:id', requireAdminAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM community_rooms WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    const body = req.body as {
      name?: string;
      description?: string;
      discordChannelId?: string;
      discordChannelName?: string;
      discordWebhookUrl?: string;
      syncEnabled?: boolean;
    };
    const nextWebhookUrl =
      body.discordWebhookUrl !== undefined
        ? body.discordWebhookUrl.trim()
        : String(existing.discord_webhook_url || '');
    const nextChannelId =
      body.discordChannelId !== undefined
        ? body.discordChannelId.trim()
        : String(existing.discord_channel_id || '');
    const channelChanged = nextChannelId !== String(existing.discord_channel_id || '');

    db.prepare(
      `UPDATE community_rooms
       SET name = COALESCE(?, name),
           description = COALESCE(?, description),
           discord_channel_id = ?,
           discord_channel_name = COALESCE(?, discord_channel_name),
           discord_webhook_url = ?,
           discord_webhook_id = ?,
           sync_enabled = COALESCE(?, sync_enabled),
           last_discord_message_id = CASE WHEN ? = 1 THEN '' ELSE last_discord_message_id END
       WHERE id = ?`
    ).run(
      body.name?.trim() || null,
      body.description?.trim() ?? null,
      nextChannelId,
      body.discordChannelName !== undefined ? body.discordChannelName.trim() : null,
      nextWebhookUrl,
      extractWebhookId(nextWebhookUrl),
      body.syncEnabled !== undefined ? (body.syncEnabled ? 1 : 0) : null,
      channelChanged ? 1 : 0,
      id
    );
    const updated = db.prepare('SELECT * FROM community_rooms WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ room: mapRoom(updated, true) });
  });

  app.post('/api/studio/discord/rooms/:id/webhook', requireAdminAuth, async (req, res) => {
    const id = Number(req.params.id);
    const roomRow = db.prepare('SELECT * FROM community_rooms WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!roomRow) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    if (!botToken) {
      res.status(400).json({ error: 'DISCORD_BOT_TOKEN is not configured.' });
      return;
    }
    const channelId = String(roomRow.discord_channel_id || '').trim();
    if (!channelId) {
      res.status(400).json({ error: 'Select or enter a Discord Channel ID first.' });
      return;
    }
    const created = await createOrReuseChannelWebhook({
      botToken,
      channelId,
      roomName: String(roomRow.name || 'BenchCraft'),
    });
    if (!created.ok || !created.webhookUrl) {
      res.status(400).json({ error: created.error || 'Could not create webhook.' });
      return;
    }
    db.prepare('UPDATE community_rooms SET discord_webhook_url = ?, discord_webhook_id = ? WHERE id = ?').run(
      created.webhookUrl,
      created.webhookId || extractWebhookId(created.webhookUrl),
      id
    );
    const updated = db.prepare('SELECT * FROM community_rooms WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ ok: true, room: mapRoom(updated, true) });
  });

  app.post('/api/studio/discord/rooms/:id/test', requireAdminAuth, async (req, res) => {
    const id = Number(req.params.id);
    const roomRow = db.prepare('SELECT * FROM community_rooms WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!roomRow) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    const room = mapRoom(roomRow, true);
    const relay = await postToDiscordChannel({
      webhookUrl: room.discordWebhookUrl,
      channelId: room.discordChannelId,
      botToken: process.env.DISCORD_BOT_TOKEN,
      authorName: 'BenchCraft Bridge',
      content: `Connection check from BenchCraft /community/${room.slug} — bidirectional Discord sync is ready!`,
      roomName: room.name,
    });
    if (!relay.sent) {
      res.status(400).json({ error: relay.error || 'Add a Discord Webhook URL or Channel ID + Bot Token first.' });
      return;
    }
    res.json({ ok: true, relay });
  });

  app.post('/api/studio/discord/sync', requireAdminAuth, async (_req, res) => {
    const rooms = db
      .prepare(`SELECT * FROM community_rooms WHERE sync_enabled = 1 AND discord_channel_id != ''`)
      .all() as Array<Record<string, unknown>>;
    let syncedRooms = 0;
    let newMessages = 0;
    const errors: string[] = [];
    for (const room of rooms) {
      const r = await syncRoomFromDiscord(room, { force: true });
      if (r.synced) syncedRooms++;
      newMessages += r.inserted;
      if (r.error) errors.push(`${String(room.name)}: ${r.error}`);
    }
    res.json({ ok: true, syncedRooms, newMessages, errors });
  });

  app.delete('/api/community/messages/:id', requireAdminAuth, async (req, res) => {
    const id = Number(req.params.id);
    const msgRow = db.prepare('SELECT * FROM community_messages WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!msgRow) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    if (
      req.query.discord === '1' &&
      botToken &&
      msgRow.discord_channel_id &&
      msgRow.discord_message_id
    ) {
      await deleteDiscordMessage({
        botToken,
        channelId: String(msgRow.discord_channel_id),
        messageId: String(msgRow.discord_message_id),
      });
    }
    db.prepare('DELETE FROM community_messages WHERE id = ?').run(id);
    res.json({ ok: true, deletedId: id });
  });

  // Re-align Community Rooms AND Discord Text Channels to Active BenchCraft Categories
  app.post('/api/studio/discord/align-channels', requireAdminAuth, async (_req, res) => {
    const dbSync = alignCommunityRoomsToTopics();
    const bridge = getDiscordBridgeConfig();
    const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();
    const guildId = bridge.guildId.trim();

    const rooms = db
      .prepare(
        `SELECT r.*, (SELECT COUNT(*) FROM community_messages m WHERE m.room_id = r.id) AS message_count
         FROM community_rooms r ORDER BY r.id ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const actions: string[] = [];
    const warnings: string[] = [];
    let discordRenamed = 0;
    let discordCreated = 0;
    let missingManageChannelsPermission = false;

    if (botToken && guildId) {
      const discovered = await discoverDiscordGuild({ botToken, guildId });
      const existingByName = new Map(
        (discovered.channels || []).map((c) => [c.name.toLowerCase(), c])
      );

      for (const room of rooms) {
        const roomId = Number(room.id);
        const slug = String(room.slug);
        const targetChannelName = toDiscordChannelName(slug);
        const targetTopic = `${String(room.name)} — ${String(room.description || 'BenchCraft Makerspace room')}`;
        const linkedId = String(room.discord_channel_id || '').trim();

        if (linkedId) {
          const upd = await updateDiscordTextChannel({
            botToken,
            channelId: linkedId,
            name: targetChannelName,
            topic: targetTopic,
          });
          if (upd.ok) {
            discordRenamed++;
            db.prepare('UPDATE community_rooms SET discord_channel_name = ? WHERE id = ?').run(
              upd.channelName || targetChannelName,
              roomId
            );
            actions.push(`Renamed Discord channel to #${upd.channelName || targetChannelName}`);
          } else {
            if (upd.status === 403) missingManageChannelsPermission = true;
            warnings.push(
              `#${targetChannelName} (ID ${linkedId}): ${upd.status === 403 ? 'Missing Manage Channels permission' : upd.error || 'Update failed'}`
            );
          }
        } else {
          const existing = existingByName.get(targetChannelName);
          if (existing) {
            db.prepare('UPDATE community_rooms SET discord_channel_id = ?, discord_channel_name = ? WHERE id = ?').run(
              existing.id,
              existing.name,
              roomId
            );
            actions.push(`Linked existing Discord #${existing.name}`);
          } else {
            const createdCh = await createDiscordTextChannel({
              botToken,
              guildId,
              name: targetChannelName,
              topic: targetTopic,
            });
            if (createdCh.ok && createdCh.id) {
              discordCreated++;
              db.prepare('UPDATE community_rooms SET discord_channel_id = ?, discord_channel_name = ? WHERE id = ?').run(
                createdCh.id,
                createdCh.name || targetChannelName,
                roomId
              );
              const wh = await createOrReuseChannelWebhook({
                botToken,
                channelId: createdCh.id,
                roomName: String(room.name),
              });
              if (wh.ok && wh.webhookUrl) {
                db.prepare('UPDATE community_rooms SET discord_webhook_url = ?, discord_webhook_id = ? WHERE id = ?').run(
                  wh.webhookUrl,
                  wh.webhookId || extractWebhookId(wh.webhookUrl),
                  roomId
                );
              }
              actions.push(`Created Discord #${createdCh.name || targetChannelName}`);
            } else {
              if (createdCh.status === 403) missingManageChannelsPermission = true;
              warnings.push(
                `Create #${targetChannelName}: ${createdCh.status === 403 ? 'Missing Manage Channels permission' : createdCh.error || 'Failed'}`
              );
            }
          }
        }
      }
    } else {
      warnings.push('Discord Bot Token or Guild ID is not configured; aligned BenchCraft rooms locally.');
    }

    const freshRooms = db
      .prepare(
        `SELECT r.*, (SELECT COUNT(*) FROM community_messages m WHERE m.room_id = r.id) AS message_count
         FROM community_rooms r ORDER BY r.id ASC`
      )
      .all() as Array<Record<string, unknown>>;

    res.json({
      ok: true,
      dbSync,
      discordRenamed,
      discordCreated,
      missingManageChannelsPermission,
      actions,
      warnings,
      rooms: freshRooms.map((r) => mapRoom(r, true)),
    });
  });

  // ============================================================
  // COMMUNITY US & CANADA MAKER / VENDOR EVENTS CALENDAR APIs
  // ============================================================
  app.get('/api/community/events', (req, res) => {
    ensureMakerEvents();
    const adminCheck = checkAdminRequest(req);
    const country = typeof req.query.country === 'string' ? req.query.country.toUpperCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const month = typeof req.query.month === 'string' ? req.query.month.trim() : ''; // YYYY-MM
    const maxFeeRaw = typeof req.query.maxFee === 'string' ? req.query.maxFee.trim() : '';
    const includePending = req.query.includePending === '1' && adminCheck.authenticated;

    const where: string[] = [];
    const params: Array<string | number> = [];

    if (!includePending) {
      where.push(`status = 'approved'`);
    }
    if (country === 'US' || country === 'CA') {
      where.push('country = ?');
      params.push(country);
    }
    if (category && category !== 'all') {
      where.push('categories_json LIKE ?');
      params.push(`%"${category}"%`);
    }
    if (/^\d{4}-\d{2}$/.test(month)) {
      where.push('(substr(start_date, 1, 7) <= ? AND substr(end_date, 1, 7) >= ?)');
      params.push(month, month);
    }
    if (maxFeeRaw !== '' && !Number.isNaN(Number(maxFeeRaw))) {
      where.push('(booth_fee_min IS NOT NULL AND booth_fee_min <= ?)');
      params.push(Number(maxFeeRaw));
    }
    if (search) {
      where.push(
        '(name LIKE ? OR city LIKE ? OR state_province LIKE ? OR organizer LIKE ? OR description LIKE ? OR region LIKE ? OR booth_fee_summary LIKE ? OR emerging_discount LIKE ?)'
      );
      const like = `%${search}%`;
      params.push(like, like, like, like, like, like, like, like);
    }

    const rows = db
      .prepare(
        `SELECT * FROM community_events
         ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY start_date ASC, name ASC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const countsRow = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN country = 'US' THEN 1 ELSE 0 END) AS us_count,
           SUM(CASE WHEN country = 'CA' THEN 1 ELSE 0 END) AS ca_count,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count
         FROM community_events`
      )
      .get() as { total: number; us_count: number; ca_count: number; pending_count: number };

    res.json({
      events: rows.map(mapEvent),
      summary: {
        totalApproved: Number(countsRow.total || 0) - Number(countsRow.pending_count || 0),
        usCount: Number(countsRow.us_count || 0),
        caCount: Number(countsRow.ca_count || 0),
        pendingCount: Number(countsRow.pending_count || 0),
      },
      canModerate: adminCheck.authenticated,
      currentMember: getMemberSession(req),
    });
  });

  app.post('/api/community/events', (req, res) => {
    ensureMakerEvents();
    const adminCheck = checkAdminRequest(req);
    const member = getMemberSession(req);
    if (!member && !adminCheck.authenticated) {
      res.status(401).json({
        error: 'Please sign in with Discord to add events to the BenchCraft calendar.',
        loginRequired: true,
      });
      return;
    }

    // Light anti-spam cap for community members: max 5 events per hour
    if (member && !adminCheck.authenticated) {
      const recentCnt = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM community_events
             WHERE submitted_by_discord_id = ? AND created_at >= datetime('now', '-1 hour')`
          )
          .get(member.discordUserId) as { cnt: number }
      ).cnt;
      if (recentCnt >= 5) {
        res.status(429).json({
          error: 'You have added 5 events in the past hour. Please wait a little while before adding more.',
        });
        return;
      }
    }

    const body = (req.body || {}) as {
      name?: string;
      organizer?: string;
      description?: string;
      startDate?: string;
      endDate?: string;
      dateConfirmed?: boolean;
      applicationDeadline?: string;
      venue?: string;
      city?: string;
      stateProvince?: string;
      country?: 'US' | 'CA';
      region?: string;
      categories?: string[];
      eventType?: MakerEventType;
      currency?: 'USD' | 'CAD';
      boothFeeMin?: number | null;
      boothFeeMax?: number | null;
      boothFeeSummary?: string;
      applicationFee?: string;
      commissionNotes?: string;
      costBreakdown?: MakerEventCostLine[];
      inclusions?: string;
      emergingDiscount?: string;
      expectedAttendance?: string;
      juried?: boolean;
      websiteUrl?: string;
      vendorApplyUrl?: string;
    };

    const name = (body.name || '').trim();
    const city = (body.city || '').trim();
    const stateProvince = (body.stateProvince || '').trim().toUpperCase().slice(0, 12);
    const country: 'US' | 'CA' = body.country === 'CA' ? 'CA' : 'US';
    const startDate = (body.startDate || '').trim();
    const endDate = (body.endDate || startDate).trim();
    const websiteUrl = (body.websiteUrl || '').trim();

    if (!name || !city || !stateProvince || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      res.status(400).json({
        error: 'Event name, city, state/province, and valid start date (YYYY-MM-DD) are required.',
      });
      return;
    }
    if (!/^https?:\/\//i.test(websiteUrl)) {
      res.status(400).json({ error: 'Please include a valid official event URL (https://...).' });
      return;
    }

    const baseSlug = toDiscordChannelName(`${name}-${city}-${startDate.slice(0, 4)}`);
    const slug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;
    const currency: 'USD' | 'CAD' = body.currency === 'CAD' || country === 'CA' ? 'CAD' : 'USD';
    // Discord-authorized members and admins publish directly onto the live calendar
    const status: 'approved' | 'pending' = 'approved';
    const cats =
      Array.isArray(body.categories) && body.categories.length > 0
        ? body.categories
        : ['wood-traditional-craft', 'workshop-finishing-business'];
    const vendorApplyUrl = /^https?:\/\//i.test((body.vendorApplyUrl || '').trim())
      ? body.vendorApplyUrl!.trim()
      : websiteUrl;
    const cleanBreakdown = Array.isArray(body.costBreakdown)
      ? body.costBreakdown
          .filter((c) => c && String(c.label || '').trim() && String(c.cost || '').trim())
          .slice(0, 8)
          .map((c) => ({
            label: String(c.label).trim().slice(0, 80),
            cost: String(c.cost).trim().slice(0, 60),
            ...(c.note ? { note: String(c.note).trim().slice(0, 120) } : {}),
          }))
      : [];

    const ins = db
      .prepare(
        `INSERT INTO community_events (
          slug, name, organizer, description, start_date, end_date, date_confirmed,
          application_deadline, venue, city, state_province, country, region,
          categories_json, event_type, currency, booth_fee_min, booth_fee_max,
          booth_fee_summary, application_fee, commission_notes, cost_breakdown_json,
          inclusions, emerging_discount, expected_attendance, juried,
          website_url, vendor_apply_url, status, submitted_by, submitted_by_discord_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug,
        name.slice(0, 140),
        (body.organizer || '').trim().slice(0, 120),
        (body.description || '').trim().slice(0, 1000) || `Maker & artisan vendor event in ${city}, ${stateProvince}.`,
        startDate,
        /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : startDate,
        body.dateConfirmed === false ? 0 : 1,
        (body.applicationDeadline || 'Check official vendor portal').trim().slice(0, 140),
        (body.venue || '').trim().slice(0, 140),
        city.slice(0, 80),
        stateProvince,
        country,
        (body.region || (country === 'CA' ? 'Canada' : 'United States')).trim().slice(0, 60),
        JSON.stringify(cats),
        body.eventType || 'indie_craft_market',
        currency,
        body.boothFeeMin !== undefined && body.boothFeeMin !== null ? Number(body.boothFeeMin) : null,
        body.boothFeeMax !== undefined && body.boothFeeMax !== null ? Number(body.boothFeeMax) : null,
        (body.boothFeeSummary || 'See official vendor portal for booth pricing').trim().slice(0, 220),
        (body.applicationFee || 'Check official portal').trim().slice(0, 120),
        (body.commissionNotes || '0% sales commission (verify with organizer)').trim().slice(0, 160),
        JSON.stringify(cleanBreakdown),
        (body.inclusions || '').trim().slice(0, 300),
        (body.emergingDiscount || '').trim().slice(0, 300),
        (body.expectedAttendance || '').trim().slice(0, 80),
        body.juried === false ? 0 : 1,
        websiteUrl.slice(0, 300),
        vendorApplyUrl.slice(0, 300),
        status,
        member?.displayHandle || 'BenchCraft Staff',
        member?.discordUserId || null
      );

    const row = db
      .prepare('SELECT * FROM community_events WHERE id = ?')
      .get(Number(ins.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({
      event: mapEvent(row),
      message: member
        ? `Added "${name}" to the BenchCraft Maker Events Calendar as ${member.displayHandle}!`
        : 'Event published to the BenchCraft Maker Events Calendar.',
    });
  });

  // Allow Discord members to remove events they added (or Admins to remove any event)
  app.delete('/api/community/events/:id', (req, res) => {
    ensureMakerEvents();
    const id = Number(req.params.id);
    const adminCheck = checkAdminRequest(req);
    const member = getMemberSession(req);
    if (!adminCheck.authenticated && !member) {
      res.status(401).json({ error: 'Sign in with Discord to manage your submitted events.' });
      return;
    }
    const existing = db
      .prepare('SELECT id, submitted_by_discord_id FROM community_events WHERE id = ?')
      .get(id) as { id: number; submitted_by_discord_id: string | null } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    if (
      !adminCheck.authenticated &&
      (!member || !existing.submitted_by_discord_id || existing.submitted_by_discord_id !== member.discordUserId)
    ) {
      res.status(403).json({ error: 'You can only remove events that you added yourself.' });
      return;
    }
    db.prepare('DELETE FROM community_events WHERE id = ?').run(id);
    res.json({ ok: true, deletedId: id });
  });

  app.patch('/api/studio/events/:id', requireAdminAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM community_events WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    const body = (req.body || {}) as { status?: 'approved' | 'pending'; dateConfirmed?: boolean };
    db.prepare(
      `UPDATE community_events
       SET status = COALESCE(?, status),
           date_confirmed = COALESCE(?, date_confirmed)
       WHERE id = ?`
    ).run(
      body.status === 'approved' || body.status === 'pending' ? body.status : null,
      body.dateConfirmed !== undefined ? (body.dateConfirmed ? 1 : 0) : null,
      id
    );
    const updated = db.prepare('SELECT * FROM community_events WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ event: mapEvent(updated) });
  });

  app.delete('/api/studio/events/:id', requireAdminAuth, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM community_events WHERE id = ?').run(id);
    res.json({ ok: true, deletedId: id });
  });
}
