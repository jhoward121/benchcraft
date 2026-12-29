/**
 * Shared Web-Standard Discord REST API v10 + Community Bridge Utilities.
 * Zero Node-only imports so both Cloudflare Workers and Express share identical logic.
 */

export interface CommunityRoomSeed {
  slug: string;
  name: string;
  description: string;
  topicSlug: string | null;
  accentColor: string;
}

export const DEFAULT_COMMUNITY_ROOMS: CommunityRoomSeed[] = [
  {
    slug: 'general',
    name: 'General Bench Lounge',
    description:
      'Open makerspace chat synced with the BenchCraft Discord server — share WIP photos, shop questions, craft fair tips, and project updates.',
    topicSlug: null,
    accentColor: '#B45309',
  },
  {
    slug: 'wood-traditional-craft',
    name: 'Wood & Traditional Craft',
    description:
      'Woodworking, hand tools, joinery, woodturning, carving, leathercraft, blacksmithing, and heirloom bench builds.',
    topicSlug: 'wood-traditional-craft',
    accentColor: '#745858',
  },
  {
    slug: 'digital-fabrication',
    name: 'Digital Fabrication',
    description:
      '3D printing, CNC routers, laser cutting & engraving, LightBurn kerf testing, CAD modeling, and CAM toolpaths.',
    topicSlug: 'digital-fabrication',
    accentColor: '#ae57f4',
  },
  {
    slug: 'electronics-robotics-code',
    name: 'Electronics, Robotics & Code',
    description:
      'Arduino, ESP32, Raspberry Pi, PCB design, soldering, robotics, shop automation, and embedded maker code.',
    topicSlug: 'electronics-robotics-code',
    accentColor: '#c40808',
  },
  {
    slug: 'textiles-casting-mixed-media',
    name: 'Textiles, Casting & Mixed Media',
    description:
      'Epoxy resin pours, silicone molds, ceramics, sewing, embroidery, vinyl cutting, bookbinding, and studio craft.',
    topicSlug: 'textiles-casting-mixed-media',
    accentColor: '#29bc9f',
  },
  {
    slug: 'workshop-finishing-business',
    name: 'Workshop, Finishing & Business',
    description:
      'Shop layout, dust collection, wood & metal finishing, pricing handmade work, craft fairs, and selling your creations.',
    topicSlug: 'workshop-finishing-business',
    accentColor: '#29a337',
  },
];

/**
 * Maps legacy v1 room slugs to the new category-aligned slugs so old bookmarks & links never 404.
 */
export const LEGACY_ROOM_SLUG_ALIASES: Record<string, string> = {
  woodworking: 'wood-traditional-craft',
  '3d-printing': 'digital-fabrication',
  'cnc-laser': 'digital-fabrication',
  electronics: 'electronics-robotics-code',
  crafting: 'textiles-casting-mixed-media',
  'metal-leather': 'wood-traditional-craft',
};

/**
 * 1-to-1 migration map used once when upgrading the 6 legacy topic rooms in-place
 * to the 5 new categories (preserving existing Discord channel IDs & webhooks).
 */
export const LEGACY_ROOM_ROW_MIGRATION: Array<{
  oldSlug: string;
  newSlug: string;
}> = [
  { oldSlug: 'woodworking', newSlug: 'wood-traditional-craft' },
  { oldSlug: '3d-printing', newSlug: 'digital-fabrication' },
  { oldSlug: 'electronics', newSlug: 'electronics-robotics-code' },
  { oldSlug: 'crafting', newSlug: 'textiles-casting-mixed-media' },
  { oldSlug: 'cnc-laser', newSlug: 'workshop-finishing-business' },
];

export function resolveCommunityRoomSlug(rawSlug: string): string {
  const clean = rawSlug.trim().toLowerCase();
  return LEGACY_ROOM_SLUG_ALIASES[clean] || clean || 'general';
}

export function toDiscordChannelName(slugOrName: string): string {
  return (
    slugOrName
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 90) || 'benchcraft-room'
  );
}

export interface CommunityAttachment {
  url: string;
  filename: string;
  contentType: string;
  isImage: boolean;
}

export interface DiscordIncomingMessage {
  discordMessageId: string;
  discordChannelId: string;
  discordAuthorId: string;
  authorName: string;
  authorAvatar: string | null;
  authorBadge: string;
  content: string;
  attachments: CommunityAttachment[];
  createdAt: string;
}

export interface DiscordTextChannelInfo {
  id: string;
  name: string;
  topic: string | null;
  position: number;
}

export interface DiscordBridgeConfig {
  syncMode: 'enabled' | 'disabled' | 'bidirectional';
}

/**
 * Reads the Discord community-bridge sync mode from env.
 * Defaults to 'enabled' so watch-party chat relay is on by default when
 * DISCORD_BOT_TOKEN and a text channel are configured; set
 * DISCORD_BRIDGE_SYNC_MODE=disabled to opt out.
 */
export function getDiscordBridgeConfig(): DiscordBridgeConfig {
  const mode = (process.env.DISCORD_BRIDGE_SYNC_MODE || 'enabled')
    .trim()
    .toLowerCase();
  return {
    syncMode: mode === 'disabled' ? 'disabled' : 'enabled',
  };
}

const DISCORD_API_BASE = 'https://discord.com/api/v10';

export function extractWebhookId(webhookUrl: string): string {
  const m = webhookUrl.trim().match(/discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/(\d+)\//i);
  return m?.[1] || '';
}

export function sanitizeAuthorName(raw: string): string {
  const cleaned = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/@(everyone|here)/gi, '')
    .replace(/[<>`]/g, '')
    .trim()
    .slice(0, 32);
  return cleaned.length >= 2 ? cleaned : 'Maker';
}

/**
 * Discord forbids webhook usernames containing "clyde" or "discord" (case-insensitive)
 * and requires length between 2 and 80 characters.
 */
export function sanitizeWebhookUsername(raw: string): string {
  let name = sanitizeAuthorName(raw).replace(/```/g, '').trim();
  if (/discord/i.test(name)) name = name.replace(/discord/gi, 'Maker');
  if (/clyde/i.test(name)) name = name.replace(/clyde/gi, 'Maker');
  name = name.trim().slice(0, 80);
  return name.length >= 2 ? name : 'BenchCraft Maker';
}

export const MAX_COMMUNITY_IMAGES_PER_MSG = 2;
export const MAX_COMMUNITY_IMAGE_BYTES = 720 * 1024; // 720 KB binary (~960 KB base64, safely inside D1 limits)

export interface ValidatedCommunityImage {
  bytes: Uint8Array;
  base64: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
  filename: string;
  byteSize: number;
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function detectImageMagicBytes(
  bytes: Uint8Array
): { mime: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'; ext: string } | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // GIF: GIF87a or GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { mime: 'image/gif', ext: 'gif' };
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export function decodeValidatedImage(input: {
  filename?: string;
  dataUrl?: string;
  dataBase64?: string;
}): { ok: true; image: ValidatedCommunityImage } | { ok: false; error: string } {
  let rawB64 = '';
  if (typeof input.dataUrl === 'string' && input.dataUrl.trim()) {
    const commaIdx = input.dataUrl.indexOf(',');
    if (!input.dataUrl.startsWith('data:image/') || commaIdx === -1) {
      return { ok: false, error: 'Unsupported image format. Use JPEG, PNG, WebP, or GIF.' };
    }
    rawB64 = input.dataUrl.slice(commaIdx + 1).trim();
  } else if (typeof input.dataBase64 === 'string' && input.dataBase64.trim()) {
    rawB64 = input.dataBase64.trim();
  } else {
    return { ok: false, error: 'Image payload is missing.' };
  }

  // Fast pre-check before allocating full byte buffer
  if (rawB64.length > Math.ceil((MAX_COMMUNITY_IMAGE_BYTES * 4) / 3) + 64) {
    return { ok: false, error: 'Image is too large after compression (720 KB limit).' };
  }

  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(rawB64);
  } catch {
    return { ok: false, error: 'Invalid base64 image data.' };
  }

  if (bytes.byteLength === 0 || bytes.byteLength > MAX_COMMUNITY_IMAGE_BYTES) {
    return { ok: false, error: 'Image must be under 720 KB.' };
  }

  const detected = detectImageMagicBytes(bytes);
  if (!detected) {
    return { ok: false, error: 'Only real JPEG, PNG, WebP, and GIF images are allowed.' };
  }

  const baseName = (input.filename || `workshop-photo.${detected.ext}`)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.+$/, '')
    .slice(0, 60);
  const filename = /\.(jpe?g|png|gif|webp)$/i.test(baseName) ? baseName : `${baseName}.${detected.ext}`;

  return {
    ok: true,
    image: {
      bytes,
      base64: rawB64.replace(/\s+/g, ''),
      contentType: detected.mime,
      filename,
      byteSize: bytes.byteLength,
    },
  };
}

/**
 * Detects explicit http(s) URLs, www. links, markdown links, or bare domain.tld links
 * while avoiding false positives on workshop measurements like "0.6mm" or "v2.4".
 */
export function containsLink(text: string): boolean {
  if (/https?:\/\/\S+/i.test(text)) return true;
  if (/\bwww\.[a-z0-9-]+(?:\.[a-z0-9-]+)+/i.test(text)) return true;
  if (/\[[^\]]+\]\(\s*(?:https?:|www\.)/i.test(text)) return true;
  // Common bare domain patterns (e.g. youtube.com/..., discord.gg/..., benchcraft.cloud)
  if (
    /(?:^|[\s(])(?:[a-z0-9-]+\.)+(?:com|org|net|io|co|cloud|dev|app|gg|be|ly|tv|me|shop|store|edu|gov|uk|ca|de|au|xyz|info|biz|site|link|page)(?:\/[^\s)]*)?(?=$|[\s).,!?;:])/i.test(
      text
    )
  ) {
    return true;
  }
  return false;
}

export function sanitizeOutboundMessage(
  raw: string,
  options: { allowEmpty?: boolean; allowLinks?: boolean } = {}
): { ok: true; content: string } | { ok: false; error: string; loginRequired?: boolean } {
  const trimmed = raw.replace(/\r\n/g, '\n').trim();
  if (!trimmed) {
    if (options.allowEmpty) return { ok: true, content: '' };
    return { ok: false, error: 'Message cannot be empty.' };
  }
  if (trimmed.length > 1200) {
    return { ok: false, error: 'Message is too long (1,200 character limit).' };
  }

  // Strict Discord-login gate for links
  if (options.allowLinks === false && containsLink(trimmed)) {
    return {
      ok: false,
      error: 'Sign in with Discord to share links in Community chat.',
      loginRequired: true,
    };
  }

  // Anti-spam check: block obvious multi-link spam bursts
  const urlMatches = trimmed.match(/https?:\/\/\S+|\bwww\.[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi) || [];
  if (urlMatches.length > 3) {
    return { ok: false, error: 'Please include at most 3 links per message.' };
  }

  // Neutralize mass-mention attempts
  const safe = trimmed
    .replace(/@everyone/gi, '@\u200beveryone')
    .replace(/@here/gi, '@\u200bhere')
    .replace(/<@&\d+>/g, '[role]');

  return { ok: true, content: safe };
}

export function formatDiscordAvatarUrl(
  userId?: string | null,
  avatarHash?: string | null
): string | null {
  if (!userId || !avatarHash) return null;
  const ext = avatarHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.${ext}?size=64`;
}

function inferMediaContentType(url: string, fallback = 'image/gif'): string {
  const lower = url.toLowerCase();
  if (/\.mp4(\?|$)/i.test(lower)) return 'video/mp4';
  if (/\.webm(\?|$)/i.test(lower)) return 'video/webm';
  if (/\.gif(\?|$)/i.test(lower)) return 'image/gif';
  if (/\.webp(\?|$)/i.test(lower)) return 'image/webp';
  if (/\.jpe?g(\?|$)/i.test(lower)) return 'image/jpeg';
  if (/\.png(\?|$)/i.test(lower)) return 'image/png';
  return fallback;
}

export function parseDiscordAttachments(
  rawList: unknown,
  rawEmbeds?: unknown
): CommunityAttachment[] {
  const out: CommunityAttachment[] = [];
  const seen = new Set<string>();

  if (Array.isArray(rawList)) {
    for (const entry of rawList) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const url = typeof obj.url === 'string' ? obj.url : '';
      if (!url || !/^https:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      const filename = typeof obj.filename === 'string' ? obj.filename : 'attachment';
      const contentType =
        typeof obj.content_type === 'string' && obj.content_type
          ? obj.content_type
          : inferMediaContentType(url, 'image/png');
      const isImage =
        contentType.startsWith('image/') ||
        /\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(filename) ||
        /\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(url);
      out.push({ url, filename, contentType, isImage });
      if (out.length >= 4) return out;
    }
  }

  // Extract Discord embeds — including Klipy / Tenor / Giphy GIFV looping videos and direct GIF embeds
  if (Array.isArray(rawEmbeds)) {
    for (const emb of rawEmbeds) {
      if (!emb || typeof emb !== 'object') continue;
      const eObj = emb as Record<string, unknown>;
      const eType = typeof eObj.type === 'string' ? eObj.type.toLowerCase() : '';
      const vidObj = eObj.video as Record<string, unknown> | undefined;
      const imgObj = (eObj.image || eObj.thumbnail) as Record<string, unknown> | undefined;

      // 1. Animated GIFV embeds (and Klipy/Tenor/Giphy direct MP4/WebM video embeds)
      const videoUrl =
        (vidObj && typeof vidObj.url === 'string' && vidObj.url) ||
        (vidObj && typeof vidObj.proxy_url === 'string' && vidObj.proxy_url) ||
        '';
      const isDirectLoopingVideo =
        eType === 'gifv' ||
        (eType === 'video' &&
          Boolean(videoUrl) &&
          (/\.(mp4|webm)(\?|$)/i.test(videoUrl) ||
            /klipy\.com|tenor\.com|giphy\.com/i.test(videoUrl)));

      if (isDirectLoopingVideo) {
        const imgUrl =
          (imgObj && typeof imgObj.url === 'string' && imgObj.url) ||
          (imgObj && typeof imgObj.proxy_url === 'string' && imgObj.proxy_url) ||
          '';

        // Prefer true animated .gif if available; otherwise use Discord's looping GIFV .mp4/.webm video!
        const chosenUrl =
          imgUrl && /\.(gif|webp)(\?|$)/i.test(imgUrl)
            ? imgUrl
            : videoUrl || imgUrl;

        if (chosenUrl && /^https:\/\//i.test(chosenUrl) && !seen.has(chosenUrl)) {
          seen.add(chosenUrl);
          const ct = inferMediaContentType(chosenUrl, videoUrl ? 'video/mp4' : 'image/gif');
          out.push({
            url: chosenUrl,
            filename: ct.startsWith('video/') ? 'discord-gif.mp4' : 'discord-gif.gif',
            contentType: ct,
            isImage: true,
          });
          if (out.length >= 4) break;
          continue;
        }
      }

      // 2. Direct image or rich embeds carrying a GIF / image URL (e.g. static.klipy.com, klipy.com/gifs)
      const directImgUrl =
        (imgObj && typeof imgObj.url === 'string' && imgObj.url) ||
        (imgObj && typeof imgObj.proxy_url === 'string' && imgObj.proxy_url) ||
        '';
      if (directImgUrl && /^https:\/\//i.test(directImgUrl) && !seen.has(directImgUrl)) {
        const isMediaUrl =
          eType === 'image' ||
          /\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(directImgUrl) ||
          /klipy\.com|tenor\.com|giphy\.com/i.test(directImgUrl);
        if (isMediaUrl) {
          seen.add(directImgUrl);
          const ct = inferMediaContentType(directImgUrl, 'image/gif');
          out.push({
            url: directImgUrl,
            filename: ct === 'image/gif' ? 'gif-embed.gif' : 'discord-image.png',
            contentType: ct,
            isImage: true,
          });
          if (out.length >= 4) break;
        }
      }
    }
  }

  return out;
}

const TRUSTED_GIF_PAGE_HOSTS = new Set([
  'klipy.com',
  'www.klipy.com',
  'tenor.com',
  'www.tenor.com',
  'giphy.com',
  'www.giphy.com',
]);

function isTrustedGifCdnHost(host: string): boolean {
  return (
    /^(?:static|media|cdn)\d*\.klipy\.com$/i.test(host) ||
    /^(?:media\d*|c)\.tenor\.com$/i.test(host) ||
    /^(?:media\d*|i)\.giphy\.com$/i.test(host) ||
    host === 'i.imgur.com'
  );
}

function extractAllMetaContents(html: string, propOrName: string): string[] {
  const escaped = propOrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'gi'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'gi'
  );
  const values: string[] = [];
  for (const re of [re1, re2]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      if (m[1]) values.push(m[1].replace(/&amp;/g, '&').trim());
    }
  }
  return values;
}

async function fetchBoundedHtml(url: string, maxBytes = 48000, timeoutMs = 3200): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
        Accept: 'text/html,application/xhtml+xml,*/*',
      },
    });
    if (!res.ok || !res.body) return null;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let total = 0;
    let out = '';
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        const rem = maxBytes - total;
        const chunk = value.byteLength > rem ? value.subarray(0, rem) : value;
        out += decoder.decode(chunk, { stream: true });
        total += chunk.byteLength;
        if (total >= maxBytes) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
    }
    out += decoder.decode();
    return out;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * SSRF-safe GIF link unfurler for Klipy (`klipy.com/gifs/...`, `static.klipy.com/...`),
 * Tenor (`tenor.com/view/...`), Giphy (`giphy.com/gifs/...`), and direct `.gif` URLs.
 */
export async function resolveGifLinksFromText(text: string): Promise<CommunityAttachment[]> {
  const urls: string[] = [];
  const fullMatches = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  urls.push(...fullMatches);
  // Also support bare klipy.com / static.klipy.com / static2.klipy.com / tenor.com / giphy.com links pasted without https://
  const bareRe =
    /(?:^|[\s(])((?:www\.|static\d*\.|media\d*\.|cdn\d*\.)?(?:klipy\.com|tenor\.com|giphy\.com)\/[^\s<>"')]+)/gi;
  let bm: RegExpExecArray | null;
  while ((bm = bareRe.exec(text)) !== null) {
    if (bm[1]) urls.push(`https://${bm[1]}`);
  }
  if (urls.length === 0) return [];

  const out: CommunityAttachment[] = [];
  const seen = new Set<string>();

  for (const rawUrl of urls.slice(0, 3)) {
    const cleanUrl = rawUrl.replace(/[.,!?;:]+$/, '');
    let parsed: URL;
    try {
      parsed = new URL(cleanUrl);
    } catch {
      continue;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
    const host = parsed.hostname.toLowerCase();

    // 1. Direct animated GIF / WebP / MP4 on trusted GIF CDNs or any direct .gif link
    if (
      (isTrustedGifCdnHost(host) && /\.(gif|webp|mp4|webm)(\?|$)/i.test(parsed.pathname)) ||
      /\.gif(\?|$)/i.test(parsed.pathname)
    ) {
      const httpsUrl = cleanUrl.replace(/^http:\/\//i, 'https://');
      if (!seen.has(httpsUrl)) {
        seen.add(httpsUrl);
        const ct = inferMediaContentType(httpsUrl, 'image/gif');
        out.push({
          url: httpsUrl,
          filename: ct.startsWith('video/') ? 'shared-gif.mp4' : 'shared-gif.gif',
          contentType: ct,
          isImage: true,
        });
      }
      continue;
    }

    // 2. Trusted GIF share pages (Klipy, Tenor, Giphy) -> parse OpenGraph media tags
    if (TRUSTED_GIF_PAGE_HOSTS.has(host)) {
      const html = await fetchBoundedHtml(cleanUrl);
      if (!html) continue;

      const ogImgs = [
        ...extractAllMetaContents(html, 'og:image:secure_url'),
        ...extractAllMetaContents(html, 'og:image'),
        ...extractAllMetaContents(html, 'twitter:image'),
      ].filter((u) => /^https:\/\//i.test(u));

      const ogVids = [
        ...extractAllMetaContents(html, 'og:video:secure_url'),
        ...extractAllMetaContents(html, 'og:video:url'),
        ...extractAllMetaContents(html, 'og:video'),
      ].filter((u) => /^https:\/\//i.test(u));

      // Also scan for direct static*.klipy.com / media.tenor.com / media.giphy.com animated URLs in page markup
      const inlineMatches =
        html.match(
          /https:\/\/(?:static|media|cdn)\d*\.klipy\.com\/[^"'\s<>]+\.(?:gif|webp|mp4)|https:\/\/media\d*\.tenor\.com\/[^"'\s<>]+\.(?:gif|mp4)|https:\/\/media\d*\.giphy\.com\/media\/[^"'\s<>]+\.(?:gif|webp|mp4)/gi
        ) || [];

      const firstGif =
        ogImgs.find((u) => /\.gif(\?|$)/i.test(u)) ||
        inlineMatches.find((u) => /\.gif(\?|$)/i.test(u));
      const firstVideo =
        ogVids.find((u) => /\.(mp4|webm)(\?|$)/i.test(u)) ||
        inlineMatches.find((u) => /\.(mp4|webm)(\?|$)/i.test(u));
      const firstWebp =
        ogImgs.find((u) => /\.webp(\?|$)/i.test(u)) ||
        inlineMatches.find((u) => /\.webp(\?|$)/i.test(u));

      // Prefer true animated .gif first (Klipy exposes both .webp and .gif og:image!),
      // then looping .mp4/.webm, then animated .webp, then fallback og:image (ignoring generic site banners)
      const fallbackImg = ogImgs.find((u) => !/klipy-banner\.png/i.test(u)) || '';
      const chosen = firstGif || firstVideo || firstWebp || fallbackImg;

      if (chosen && /^https:\/\//i.test(chosen) && !seen.has(chosen)) {
        seen.add(chosen);
        const ct = inferMediaContentType(chosen, 'image/gif');
        out.push({
          url: chosen,
          filename: host.includes('klipy')
            ? ct.startsWith('video/')
              ? 'klipy.mp4'
              : 'klipy.gif'
            : ct.startsWith('video/')
              ? 'shared-gif.mp4'
              : 'shared-gif.gif',
          contentType: ct,
          isImage: true,
        });
      }
    }
  }

  return out;
}

async function discordFetch(
  url: string,
  init: RequestInit,
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Outbound relay: Sends a message (and optional binary image attachments) posted on BenchCraft
 * into the mapped Discord channel via Channel Webhook or Bot REST API.
 */
export async function postToDiscordChannel(params: {
  webhookUrl?: string;
  channelId?: string;
  botToken?: string;
  authorName: string;
  authorAvatar?: string | null;
  content: string;
  roomName: string;
  files?: ValidatedCommunityImage[];
}): Promise<{ sent: boolean; discordMessageId: string | null; method: 'webhook' | 'bot' | 'none'; error?: string }> {
  const safeUsername = sanitizeWebhookUsername(params.authorName);
  const files = params.files || [];
  const hasFiles = files.length > 0;
  const timeoutMs = hasFiles ? 12000 : 5000;

  const buildMultipartBody = (payloadObj: Record<string, unknown>): FormData => {
    const fd = new FormData();
    fd.append('payload_json', JSON.stringify(payloadObj));
    files.forEach((f, idx) => {
      const copy = new Uint8Array(f.bytes.byteLength);
      copy.set(f.bytes);
      fd.append(`files[${idx}]`, new Blob([copy], { type: f.contentType }), f.filename);
    });
    return fd;
  };

  // 1. Preferred: Channel Webhook (?wait=true returns the created Discord message ID for loop prevention)
  // Using a webhook lets Discord show the user's exact handle & Discord avatar instead of the bot's name.
  if (params.webhookUrl && /^https:\/\/discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\//i.test(params.webhookUrl.trim())) {
    const base = params.webhookUrl.trim().split('?')[0];
    const payloadObj: Record<string, unknown> = {
      username: safeUsername,
      ...(params.authorAvatar ? { avatar_url: params.authorAvatar } : {}),
      ...(params.content ? { content: params.content } : {}),
      allowed_mentions: { parse: [] },
    };
    try {
      const res = await discordFetch(
        `${base}?wait=true`,
        hasFiles
          ? { method: 'POST', body: buildMultipartBody(payloadObj) }
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payloadObj),
            },
        timeoutMs
      );
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { id?: string };
        return { sent: true, discordMessageId: data.id || null, method: 'webhook' };
      }
      const errText = await res.text().catch(() => '');
      return {
        sent: false,
        discordMessageId: null,
        method: 'webhook',
        error: `Discord webhook HTTP ${res.status}: ${errText.slice(0, 140)}`,
      };
    } catch (err) {
      return {
        sent: false,
        discordMessageId: null,
        method: 'webhook',
        error: err instanceof Error ? err.message : 'Webhook request failed',
      };
    }
  }

  // 2. Fallback: Official Bot Token REST POST
  if (params.channelId && params.botToken) {
    const payloadObj: Record<string, unknown> = {
      content: params.content
        ? `**${sanitizeAuthorName(params.authorName)}** *(via BenchCraft)*: ${params.content}`
        : `**${sanitizeAuthorName(params.authorName)}** *(shared an image via BenchCraft)*`,
      allowed_mentions: { parse: [] },
    };
    try {
      const res = await discordFetch(
        `${DISCORD_API_BASE}/channels/${encodeURIComponent(params.channelId.trim())}/messages`,
        hasFiles
          ? {
              method: 'POST',
              headers: { Authorization: `Bot ${params.botToken.trim()}` },
              body: buildMultipartBody(payloadObj),
            }
          : {
              method: 'POST',
              headers: {
                Authorization: `Bot ${params.botToken.trim()}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(payloadObj),
            },
        timeoutMs
      );
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { id?: string };
        return { sent: true, discordMessageId: data.id || null, method: 'bot' };
      }
      const errText = await res.text().catch(() => '');
      return {
        sent: false,
        discordMessageId: null,
        method: 'bot',
        error: `Discord bot send HTTP ${res.status}: ${errText.slice(0, 140)}`,
      };
    } catch (err) {
      return {
        sent: false,
        discordMessageId: null,
        method: 'bot',
        error: err instanceof Error ? err.message : 'Bot send failed',
      };
    }
  }

  return { sent: false, discordMessageId: null, method: 'none' };
}

/**
 * Inbound sync: Pulls new messages from a Discord text channel using the official Bot Token.
 * Automatically filters out the bridge's own webhook/bot echoes to prevent loops.
 */
export async function fetchNewDiscordMessages(params: {
  botToken: string;
  channelId: string;
  afterMessageId?: string;
  ownWebhookId?: string;
  ownBotUserId?: string;
  limit?: number;
}): Promise<{
  ok: boolean;
  messages: DiscordIncomingMessage[];
  newestDiscordId: string | null;
  error?: string;
}> {
  const limit = Math.min(50, Math.max(5, params.limit || 35));
  const qs = new URLSearchParams({ limit: String(limit) });
  if (params.afterMessageId && /^\d+$/.test(params.afterMessageId.trim())) {
    qs.set('after', params.afterMessageId.trim());
  }

  try {
    const res = await discordFetch(
      `${DISCORD_API_BASE}/channels/${encodeURIComponent(params.channelId.trim())}/messages?${qs.toString()}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bot ${params.botToken.trim()}`,
          Accept: 'application/json',
        },
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return {
        ok: false,
        messages: [],
        newestDiscordId: null,
        error: `Discord API HTTP ${res.status}: ${errBody.slice(0, 160)}`,
      };
    }

    const raw = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(raw) || raw.length === 0) {
      return { ok: true, messages: [], newestDiscordId: params.afterMessageId || null };
    }

    // Discord returns newest-first; sort ascending by snowflake ID so chronological order is preserved
    const sorted = [...raw].sort((a, b) => {
      const ia = BigInt(String(a.id || '0'));
      const ib = BigInt(String(b.id || '0'));
      return ia < ib ? -1 : ia > ib ? 1 : 0;
    });

    let newestId = params.afterMessageId || '';
    const out: DiscordIncomingMessage[] = [];

    for (const msg of sorted) {
      const id = String(msg.id || '');
      if (id && (!newestId || BigInt(id) > BigInt(newestId))) {
        newestId = id;
      }

      const webhookId = msg.webhook_id ? String(msg.webhook_id) : '';
      const author = (msg.author || {}) as Record<string, unknown>;
      const authorId = String(author.id || '');
      const isBot = Boolean(author.bot);

      // Loop prevention: ignore messages sent by our own bridge webhook or our own bot account
      if (params.ownWebhookId && webhookId === params.ownWebhookId) continue;
      if (params.ownBotUserId && authorId === params.ownBotUserId) continue;
      if (isBot && typeof author.username === 'string' && author.username.includes('BenchCraft')) continue;

      const content = typeof msg.content === 'string' ? msg.content.trim() : '';
      let attachments = parseDiscordAttachments(msg.attachments, msg.embeds);
      // If someone pasted a Klipy/Tenor/Giphy link in Discord before Discord finished attaching embeds, resolve it now!
      if (attachments.length === 0 && content && /klipy\.com|tenor\.com|giphy\.com|\.gif(\?|$)/i.test(content)) {
        attachments = await resolveGifLinksFromText(content);
      }
      if (!content && attachments.length === 0) continue;

      const displayName =
        (typeof author.global_name === 'string' && author.global_name.trim()) ||
        (typeof author.username === 'string' && author.username.trim()) ||
        'Discord Member';

      out.push({
        discordMessageId: id,
        discordChannelId: params.channelId.trim(),
        discordAuthorId: authorId,
        authorName: displayName,
        authorAvatar: formatDiscordAvatarUrl(authorId, typeof author.avatar === 'string' ? author.avatar : null),
        authorBadge: isBot ? 'Discord Bot' : 'Discord',
        content: content || (attachments.length > 0 ? 'Shared an image from Discord' : ''),
        attachments,
        createdAt: typeof msg.timestamp === 'string' ? new Date(msg.timestamp).toISOString() : new Date().toISOString(),
      });
    }

    return { ok: true, messages: out, newestDiscordId: newestId || null };
  } catch (err) {
    return {
      ok: false,
      messages: [],
      newestDiscordId: null,
      error: err instanceof Error ? err.message : 'Discord sync request failed',
    };
  }
}

/**
 * Fetches Discord bot identity, guild name, and text channels so the owner can map rooms cleanly in /studio.
 */
export async function discoverDiscordGuild(params: {
  botToken: string;
  guildId: string;
}): Promise<{
  ok: boolean;
  botUserId?: string;
  botUsername?: string;
  guildName?: string;
  channels: DiscordTextChannelInfo[];
  error?: string;
}> {
  const headers = {
    Authorization: `Bot ${params.botToken.trim()}`,
    Accept: 'application/json',
  };

  try {
    const [meRes, guildRes, chRes] = await Promise.all([
      discordFetch(`${DISCORD_API_BASE}/users/@me`, { headers }),
      discordFetch(`${DISCORD_API_BASE}/guilds/${encodeURIComponent(params.guildId.trim())}`, { headers }),
      discordFetch(`${DISCORD_API_BASE}/guilds/${encodeURIComponent(params.guildId.trim())}/channels`, { headers }),
    ]);

    if (!meRes.ok) {
      return { ok: false, channels: [], error: `Bot token rejected by Discord (HTTP ${meRes.status}).` };
    }
    const me = (await meRes.json()) as { id?: string; username?: string };

    if (!guildRes.ok) {
      return {
        ok: false,
        botUserId: me.id,
        botUsername: me.username,
        channels: [],
        error: `Could not access Discord Server ID "${params.guildId}" (HTTP ${guildRes.status}). Confirm the bot is invited to this server.`,
      };
    }
    const guild = (await guildRes.json()) as { name?: string };

    if (!chRes.ok) {
      return {
        ok: false,
        botUserId: me.id,
        botUsername: me.username,
        guildName: guild.name,
        channels: [],
        error: `Could not list channels (HTTP ${chRes.status}). Ensure bot has View Channels permission.`,
      };
    }

    const rawChannels = (await chRes.json()) as Array<Record<string, unknown>>;
    const textChannels: DiscordTextChannelInfo[] = (Array.isArray(rawChannels) ? rawChannels : [])
      .filter((c) => Number(c.type) === 0 || Number(c.type) === 5) // GUILD_TEXT or GUILD_ANNOUNCEMENT
      .map((c) => ({
        id: String(c.id || ''),
        name: String(c.name || ''),
        topic: typeof c.topic === 'string' ? c.topic : null,
        position: Number(c.position || 0),
      }))
      .sort((a, b) => a.position - b.position);

    return {
      ok: true,
      botUserId: me.id,
      botUsername: me.username,
      guildName: guild.name,
      channels: textChannels,
    };
  } catch (err) {
    return {
      ok: false,
      channels: [],
      error: err instanceof Error ? err.message : 'Failed to connect to Discord API',
    };
  }
}

/**
 * Automatically creates (or reuses an existing) "BenchCraft Bridge" webhook inside a Discord text channel.
 */
export async function createOrReuseChannelWebhook(params: {
  botToken: string;
  channelId: string;
  roomName: string;
}): Promise<{ ok: boolean; webhookUrl?: string; webhookId?: string; error?: string }> {
  const headers = {
    Authorization: `Bot ${params.botToken.trim()}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const baseUrl = `${DISCORD_API_BASE}/channels/${encodeURIComponent(params.channelId.trim())}/webhooks`;

  try {
    // Reuse an existing BenchCraft webhook on that channel if one already exists
    const listRes = await discordFetch(baseUrl, { method: 'GET', headers });
    if (listRes.ok) {
      const existing = (await listRes.json()) as Array<{ id?: string; token?: string; name?: string }>;
      const match = (Array.isArray(existing) ? existing : []).find(
        (w) => w.id && w.token && (w.name || '').toLowerCase().includes('benchcraft')
      );
      if (match?.id && match?.token) {
        return {
          ok: true,
          webhookId: match.id,
          webhookUrl: `https://discord.com/api/webhooks/${match.id}/${match.token}`,
        };
      }
    }

    const createRes = await discordFetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `BenchCraft · ${params.roomName}`.slice(0, 75) }),
    });
    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => '');
      return {
        ok: false,
        error: `Could not create webhook (HTTP ${createRes.status}). Make sure the bot has "Manage Webhooks" permission. ${errText.slice(0, 100)}`,
      };
    }
    const created = (await createRes.json()) as { id?: string; token?: string };
    if (!created.id || !created.token) {
      return { ok: false, error: 'Discord did not return a webhook token.' };
    }
    return {
      ok: true,
      webhookId: created.id,
      webhookUrl: `https://discord.com/api/webhooks/${created.id}/${created.token}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create Discord webhook',
    };
  }
}

export async function fetchSingleDiscordMessageAttachments(params: {
  botToken: string;
  channelId: string;
  messageId: string;
}): Promise<CommunityAttachment[] | null> {
  if (!params.botToken.trim() || !params.channelId.trim() || !params.messageId.trim()) return null;
  try {
    const res = await discordFetch(
      `${DISCORD_API_BASE}/channels/${encodeURIComponent(params.channelId.trim())}/messages/${encodeURIComponent(params.messageId.trim())}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bot ${params.botToken.trim()}`,
          Accept: 'application/json',
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    return parseDiscordAttachments(data.attachments, data.embeds);
  } catch {
    return null;
  }
}

export async function deleteDiscordMessage(params: {
  botToken: string;
  channelId: string;
  messageId: string;
}): Promise<boolean> {
  try {
    const res = await discordFetch(
      `${DISCORD_API_BASE}/channels/${encodeURIComponent(params.channelId)}/messages/${encodeURIComponent(params.messageId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bot ${params.botToken.trim()}` },
      }
    );
    return res.ok || res.status === 204 || res.status === 404;
  } catch {
    return false;
  }
}

// ============================================================
// DISCORD OAUTH2 (IDENTIFY) & SERVER NICKNAME HELPERS
// ============================================================
export function buildDiscordAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const qs = new URLSearchParams({
    client_id: params.clientId.trim(),
    redirect_uri: params.redirectUri,
    response_type: 'code',
    scope: 'identify',
    state: params.state,
  });
  return `https://discord.com/oauth2/authorize?${qs.toString()}`;
}

export async function exchangeDiscordOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<{
  ok: boolean;
  user?: {
    id: string;
    username: string;
    globalName: string;
    avatarUrl: string | null;
  };
  error?: string;
}> {
  try {
    const form = new URLSearchParams({
      client_id: params.clientId.trim(),
      client_secret: params.clientSecret.trim(),
      grant_type: 'authorization_code',
      code: params.code.trim(),
      redirect_uri: params.redirectUri,
    });
    const tokenRes = await discordFetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
    });
    if (!tokenRes.ok) {
      const errText = await tokenRes.text().catch(() => '');
      return {
        ok: false,
        error: `Discord OAuth token exchange failed (HTTP ${tokenRes.status}): ${errText.slice(0, 160)}`,
      };
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return { ok: false, error: 'Discord did not return an access token.' };
    }

    const meRes = await discordFetch(`${DISCORD_API_BASE}/users/@me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/json',
      },
    });
    if (!meRes.ok) {
      return { ok: false, error: `Could not fetch Discord user profile (HTTP ${meRes.status}).` };
    }
    const me = (await meRes.json()) as {
      id?: string;
      username?: string;
      global_name?: string | null;
      avatar?: string | null;
    };
    if (!me.id || !me.username) {
      return { ok: false, error: 'Discord user profile response was incomplete.' };
    }

    return {
      ok: true,
      user: {
        id: me.id,
        username: me.username,
        globalName: (me.global_name || '').trim() || me.username,
        avatarUrl: formatDiscordAvatarUrl(me.id, me.avatar),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Discord OAuth request failed',
    };
  }
}

export async function fetchDiscordGuildMemberNickname(params: {
  botToken: string;
  guildId: string;
  userId: string;
}): Promise<string | null> {
  if (!params.botToken.trim() || !params.guildId.trim() || !params.userId.trim()) return null;
  try {
    const res = await discordFetch(
      `${DISCORD_API_BASE}/guilds/${encodeURIComponent(params.guildId.trim())}/members/${encodeURIComponent(params.userId.trim())}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bot ${params.botToken.trim()}`,
          Accept: 'application/json',
        },
      },
      3500
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { nick?: string | null };
    return data.nick && data.nick.trim() ? data.nick.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Best-effort sync of a user's preferred BenchCraft chat handle to their nickname
 * inside the BenchCraft Discord server (requires bot "Manage Nicknames" permission;
 * Discord ignores/forbids renaming the server owner, which is safely handled).
 */
export async function syncDiscordGuildNickname(params: {
  botToken: string;
  guildId: string;
  userId: string;
  nick: string;
}): Promise<boolean> {
  if (!params.botToken.trim() || !params.guildId.trim() || !params.userId.trim()) return false;
  try {
    const res = await discordFetch(
      `${DISCORD_API_BASE}/guilds/${encodeURIComponent(params.guildId.trim())}/members/${encodeURIComponent(params.userId.trim())}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bot ${params.botToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ nick: sanitizeAuthorName(params.nick).slice(0, 32) }),
      },
      3500
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Updates an existing Discord text channel's name/topic (requires Bot "Manage Channels" permission).
 */
export async function updateDiscordTextChannel(params: {
  botToken: string;
  channelId: string;
  name: string;
  topic?: string;
}): Promise<{ ok: boolean; status: number; channelName?: string; error?: string }> {
  try {
    const cleanName = toDiscordChannelName(params.name);
    const res = await discordFetch(
      `${DISCORD_API_BASE}/channels/${encodeURIComponent(params.channelId.trim())}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bot ${params.botToken.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          ...(params.topic !== undefined ? { topic: params.topic.slice(0, 1000) } : {}),
        }),
      },
      5000
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: txt.slice(0, 180) || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { name?: string };
    return { ok: true, status: res.status, channelName: data.name || cleanName };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Discord channel update failed',
    };
  }
}

/**
 * Creates a new Discord text channel inside the guild (requires Bot "Manage Channels" permission).
 */
export async function createDiscordTextChannel(params: {
  botToken: string;
  guildId: string;
  name: string;
  topic?: string;
  parentId?: string | null;
}): Promise<{ ok: boolean; status: number; id?: string; name?: string; error?: string }> {
  try {
    const cleanName = toDiscordChannelName(params.name);
    const res = await discordFetch(
      `${DISCORD_API_BASE}/guilds/${encodeURIComponent(params.guildId.trim())}/channels`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bot ${params.botToken.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          type: 0, // GUILD_TEXT
          ...(params.topic ? { topic: params.topic.slice(0, 1000) } : {}),
          ...(params.parentId ? { parent_id: params.parentId } : {}),
        }),
      },
      5000
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: txt.slice(0, 180) || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { id?: string; name?: string };
    return { ok: true, status: res.status, id: data.id, name: data.name || cleanName };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Discord channel creation failed',
    };
  }
}

/**
 * Creates a voice channel in a Discord guild. Use this to provision a
 * dedicated voice channel for a watch party. Requires the bot to have the
 * `MANAGE_CHANNELS` permission on the guild.
 *
 * Voice type = 2 (GUILD_VOICE). Users join the voice channel directly through
 * their Discord client — the bot does not need to connect to voice itself.
 */
export async function createDiscordVoiceChannel(params: {
  botToken: string;
  guildId: string;
  name: string;
  parentId?: string | null;
  bitrate?: number;
  userLimit?: number;
}): Promise<{ ok: boolean; status: number; id?: string; name?: string; error?: string }> {
  try {
    const cleanName = toDiscordChannelName(params.name);
    const res = await discordFetch(
      `${DISCORD_API_BASE}/guilds/${encodeURIComponent(params.guildId.trim())}/channels`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bot ${params.botToken.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          type: 2, // GUILD_VOICE
          ...(params.bitrate ? { bitrate: params.bitrate } : {}),
          ...(params.userLimit ? { user_limit: params.userLimit } : {}),
          ...(params.parentId ? { parent_id: params.parentId } : {}),
        }),
      },
      5000
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: txt.slice(0, 180) || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { id?: string; name?: string };
    return { ok: true, status: res.status, id: data.id, name: data.name || cleanName };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Discord voice channel creation failed',
    };
  }
}
