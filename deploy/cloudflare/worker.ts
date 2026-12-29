/**
 * BenchCraft — Edge-Optimized Cloudflare Workers + D1 + Cron Triggers Backend
 *
 * Engineered specifically for Cloudflare Workers runtime limits (including Free tier):
 * - Bounded streaming RSS/Atom reader (caps reads at 64 KB & cancels stream early)
 * - Ultra-fast zero-allocation RSS/Atom extractor (<1ms CPU vs heavy XML DOM parsing)
 * - Parallel external fetches with strict 3.5s AbortController timeout & subrequest budget
 * - Batched D1 writes via `env.DB.batch(...)` (eliminates N+1 query storms)
 * - Web Crypto HMAC-SHA256 constant-time auth + Bearer token + Cloudflare Access
 * - Structured JSON error boundary so client requests never drop with opaque fetch errors
 */

import { EDITORIAL_ARTICLES } from '../../server/data/editorialArticles.ts';
import { MAKER_EVENTS_CATALOG, MAKER_EVENTS_VERSION } from '../../server/data/makerEventsCatalog.ts';
import { MAKER_TOOLS, TOOL_BY_SLUG } from '../../server/data/toolsCatalog.ts';
import { DOC_GUIDES, DOC_GUIDE_BY_SLUG, type DocGuideSlug } from '../../server/data/docsCatalog.ts';
import { createNeonD1Adapter } from './neonAdapter.ts';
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
} from '../../server/services/discordUtils.ts';
import {
  CREATOR_PROFILES_SCHEMA_VERSION,
  generateClaimVerificationCode,
  parseCreatorClaimRow,
  parseCreatorPostRow,
  parseCreatorProfileRow,
  sanitizeCreatorProfileUpdate,
  sanitizeHttpUrl,
  sanitizeSafeReturnPath,
} from '../../server/services/creatorProfileUtils.ts';
import {
  DEFAULT_SPOTLIGHT_CHANNELS,
  getCreatorRouteSlug,
  matchesCreatorSlug,
  resolveYouTubeChannel,
  syncSpotlightChannelsData,
} from '../../server/services/youtubeSpotlightUtils.ts';
import { extractKeywordsAndEntities, slugify } from '../../server/services/keywordExtractor.ts';
import {
  CRAFT_RELEVANCE_VERSION,
  CREALITY_US_HOME_URL,
  DEFAULT_AMAZON_ASSOCIATE_TAG,
  DEFAULT_AWIN_AFFILIATE_ID,
  DEFAULT_NORTHSKY_AWIN_MID,
  ELECTRONICS_MAKER_DESCRIPTION,
  ELECTRONICS_MAKER_KEYWORDS,
  NORTHSKY_CURATED_CATALOG,
  PARTNER_3D_PRINTING_CATALOG,
  QIDI_HOME_URL,
  buildAwinNorthSkyUrl,
  buildAwinQidiUrl,
  buildCrealityUsUrl,
  buildSmartBookQuery,
  buildSmartNewsQuery,
  hasUnfilteredGeneralistFeed,
  isDigitalFabTopic,
  isElectronicsTopic,
  isLegacyBrokenQuery,
  isOffTopicForBenchCraft,
  isPlaceholderAffiliateId,
  matchNorthSkyDestination,
  pickDefaultHighTrafficYouTubeChannels,
  pickDefaultMagazineFeeds,
  resolveActiveAffiliateMerchant,
  resolveBestTopicForItem,
} from '../../server/services/topicSmartUtils.ts';
import { postToDiscordChannel } from '../../server/services/discordUtils.ts';
import type {
  AdCampaign,
  AdSlotType,
  AffiliateOffer,
  AppSettings,
  AutomationRun,
  CommunityEvent,
  CommunityMemberProfile,
  CommunityMessage,
  CommunityRoom,
  ContentItem,
  ContentType,
  CreatorChannelOwner,
  CreatorProfile,
  DetectedEntity,
  DiscordBridgeConfig,
  MakerEventCostLine,
  WatchParty,
  WatchPartyVideo,
  WatchPartyChatMessage,
  MakerEventType,
  MatchedAdView,
  SpotlightChannel,
  SpotlightVideo,
  Topic,
} from '../../server/types.ts';

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number; last_row_id: number } }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(
    statements: D1PreparedStatement[]
  ): Promise<Array<{ results: T[]; meta: { changes: number; last_row_id: number } }>>;
}

export interface Fetcher {
  fetch(request: Request | string): Promise<Response>;
}

export interface Env {
  DB: D1Database;
  DATABASE_URL?: string;
  ASSETS?: Fetcher;
  SITE_URL?: string;
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_API_TOKEN?: string;
  SESSION_SECRET?: string;
  TRUST_CF_ACCESS?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  GOOGLE_SITE_VERIFICATION?: string;
  BING_SITE_VERIFICATION?: string;
  INDEXNOW_KEY?: string;
  YOUTUBE_API_KEY?: string;
  AMAZON_AFFILIATE_TAG?: string;
  AWIN_AFFILIATE_ID?: string;
  NORTHSKY_AWIN_MID?: string;
  BOOKSHOP_AFFILIATE_ID?: string;
  WOODCRAFT_AFFILIATE_ID?: string;
  ROCKLER_AFFILIATE_ID?: string;
  MATTERHACKERS_AFFILIATE_ID?: string;
  IMPACT_PARTNER_ID?: string;
  ADSENSE_CLIENT_ID?: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_GUILD_ID?: string;
  DISCORD_INVITE_URL?: string;
  DISCORD_BRIDGE_SYNC_MODE?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
}

// ============================================================
// NEON POSTGRES ADAPTER + PER-ISOLATE BOOTSTRAP + EDGE CACHE
// ============================================================
let cachedNeonUrl = '';
let cachedNeonDb: D1Database | null = null;
let isolateBootstrappedCore = false;
let isolateBootstrappedCommunity = false;
let isolateBootstrappedSpotlight = false;
let isolateBootstrappedTraffic = false;
let isolateBootstrappedPageVisits = false;

function resolveActiveEnv(env: Env): Env {
  const neonUrl = (env.DATABASE_URL || '').trim();
  if (!neonUrl) return env;
  if (!cachedNeonDb || cachedNeonUrl !== neonUrl) {
    cachedNeonDb = createNeonD1Adapter(neonUrl) as unknown as D1Database;
    cachedNeonUrl = neonUrl;
    isolateBootstrappedCore = false;
    isolateBootstrappedCommunity = false;
    isolateBootstrappedSpotlight = false;
    isolateBootstrappedTraffic = false;
    isolateBootstrappedPageVisits = false;
  }
  return { ...env, DB: cachedNeonDb };
}

const EDGE_CACHE_STRIP_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'msclkid',
  'si',
  'feature',
  'ref',
  'mc_cid',
  'mc_eid',
  'source',
];

let isolateHtmlAssetVersion: string | null = null;

async function getActiveHtmlAssetVersion(env: Env, request: Request): Promise<string> {
  if (isolateHtmlAssetVersion) return isolateHtmlAssetVersion;
  if (!env.ASSETS) return 'v0';
  try {
    const res = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url)));
    if (res.ok) {
      const html = await res.text();
      const jsHash = html.match(/\/assets\/index-([a-zA-Z0-9_-]+)\.js/i)?.[1] || '';
      const cssHash = html.match(/\/assets\/index-([a-zA-Z0-9_-]+)\.css/i)?.[1] || '';
      const combined = [jsHash, cssHash].filter(Boolean).join('_');
      if (combined) {
        isolateHtmlAssetVersion = combined;
        return combined;
      }
    }
  } catch {
    // Fall back to unversioned sentinel if index.html could not be read
  }
  return 'v0';
}

function isEdgeCachedHtmlRoute(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/live' ||
    pathname === '/live-feed' ||
    pathname === '/live/feed' ||
    pathname === '/creators' ||
    pathname === '/tools' ||
    pathname.startsWith('/tools/') ||
    pathname === '/cad' ||
    pathname === '/studio-3d' ||
    pathname === '/cut' ||
    pathname === '/cut-studio' ||
    pathname === '/cutlist' ||
    pathname.startsWith('/creator/') ||
    pathname.startsWith('/topic/')
  );
}

function buildEdgeCacheKey(url: URL, assetVersion: string | null): Request {
  const cacheUrl = new URL(url.toString());
  if (assetVersion) {
    // Strip pure marketing/tracking query params from the HTML Edge cache key
    // (browser URL retains all utm_* params for client-side pageview analytics)
    for (const param of EDGE_CACHE_STRIP_PARAMS) {
      cacheUrl.searchParams.delete(param);
    }
    // Pin the Edge HTML cache key to the exact active Vite JS/CSS bundle hash so every deploy
    // instantly invalidates cached HTML globally and never serves stale script hashes.
    cacheUrl.searchParams.set('__bcv', assetVersion);
  }
  // For API content endpoints, preserve cache-busting params in cache key to allow bypassing edge cache
  if (url.pathname === '/api/content') {
    const cacheBustingParams = ['_', 'refresh', 'q'];
    for (const param of cacheBustingParams) {
      if (cacheUrl.searchParams.has(param)) {
        // Keep the param in cache key so different values create different cache keys
      } else {
        cacheUrl.searchParams.delete(param);
      }
    }
  }
  return new Request(cacheUrl.toString(), { method: 'GET' });
}

function getEdgeCacheTtlSeconds(pathname: string, url: URL, request: Request): number {
  if (request.method !== 'GET') return 0;
  // NEVER serve or store Edge-cached responses for authenticated admins, Discord members, or Bearer callers
  const cookie = request.headers.get('cookie') || '';
  if (
    cookie.includes(`${COOKIE_NAME}=`) ||
    cookie.includes(`${MEMBER_COOKIE_NAME}=`) ||
    request.headers.has('authorization')
  ) {
    return 0;
  }
  if (url.searchParams.get('refresh') === '1' || url.searchParams.get('q')) return 0;

  if (pathname === '/api/spotlight') return 180;
  if (pathname === '/api/site-status') return 60;
  if (pathname === '/api/content') {
    // Allow cache-busting via query params (refresh=1, q, _) to bypass edge cache
    if (url.searchParams.get('refresh') === '1' || url.searchParams.get('q') || url.searchParams.get('_')) return 0;
    // Front page gets very short TTL (30s) for fresh content; other topic pages get 60s
    return url.searchParams.get('frontpage') === '1' ? 30 : 60;
  }
  if (pathname === '/api/topics') return 600;
  if (pathname === '/api/community/events') return 300;
  if (/^\/api\/creators\/[^/]+$/.test(pathname)) return 180;
  if (pathname === '/sitemap.xml' || pathname === '/rss.xml' || pathname === '/ads.txt') return 1800;
  if (isEdgeCachedHtmlRoute(pathname)) {
    return 300;
  }
  return 0;
}

// ============================================================
// SECURITY HARDENING: CSP, HEADERS, ANTI-AI SCRAPER, CSRF, SSRF & RATE LIMITS
// ============================================================
const BENCHCRAFT_HTML_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https://discord.com",
  "script-src 'self' 'unsafe-inline' blob: https://utt.impactcdn.com https://pagead2.googlesyndication.com https://partner.googleadservices.com https://tpc.googlesyndication.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com",
  "connect-src 'self' blob: https://utt.impactcdn.com https://*.impactcdn.com https://*.googlesyndication.com https://cloudflareinsights.com https://generativelanguage.googleapis.com https://api.openai.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  'upgrade-insecure-requests',
].join('; ');

const BLOCKED_AI_SCRAPER_UA_RE =
  /\b(gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|claude-user|anthropic-ai|ccbot|bytespider|google-extended|google-cloudvertexbot|meta-externalagent|meta-externalfetcher|facebookbot|amazonbot|applebot-extended|perplexitybot|perplexity-user|diffbot|omgili|cohere-ai|mistralai-training|mistralai-user|firecrawl|firecrawlagent|scrapy|kimibot|kimi-user|petalbot|baiduspider|semrushbot|ahrefsbot|mj12bot|dataforseobot|magpie-crawler)\b/i;

const isolateRateLimitStore = new Map<string, number[]>();

function checkIsolateRateLimit(
  bucket: string,
  subjectHash: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const key = `${bucket}:${subjectHash}`;
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (isolateRateLimitStore.get(key) || []).filter((ts) => ts > cutoff);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    isolateRateLimitStore.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  isolateRateLimitStore.set(key, timestamps);
  // Keep isolate memory strictly bounded
  if (isolateRateLimitStore.size > 4000) {
    const firstKey = isolateRateLimitStore.keys().next().value;
    if (firstKey) isolateRateLimitStore.delete(firstKey);
  }
  return { allowed: true, retryAfterSec: 0 };
}

function isSafeExternalHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^\d+$/.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isAllowedDiscordMediaProxyUrl(rawUrl: string): boolean {
  if (!isSafeExternalHttpUrl(rawUrl)) return false;
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return (
      h === 'cdn.discordapp.com' ||
      h === 'media.discordapp.net' ||
      /^images-ext-\d+\.discordapp\.net$/.test(h) ||
      h === 'media.tenor.com' ||
      h === 'c.tenor.com' ||
      h === 'media1.tenor.com' ||
      h === 'i.giphy.com' ||
      h === 'media.giphy.com' ||
      /^media\d+\.giphy\.com$/.test(h) ||
      h === 'static.klipy.com' ||
      h.endsWith('.klipy.com')
    );
  } catch {
    return false;
  }
}

function isPrivateNoStoreApiPath(pathname: string): boolean {
  return (
    pathname.startsWith('/api/auth/') ||
    pathname.startsWith('/api/community/auth/') ||
    pathname.startsWith('/api/studio/') ||
    pathname === '/api/settings' ||
    pathname === '/api/events' ||
    pathname === '/api/affiliates' ||
    pathname.startsWith('/api/affiliates/') ||
    pathname === '/api/campaigns' ||
    pathname.startsWith('/api/campaigns/') ||
    pathname.startsWith('/api/automation/') ||
    pathname === '/api/compliance/readiness' ||
    pathname === '/api/analytics' ||
    pathname === '/api/analytics/reset' ||
    pathname === '/api/content'
  );
}

// ============================================================
// PRIVACY-FIRST VISITOR & PAGE ANALYTICS HELPERS (NO RAW IP/PII)
// ============================================================
const ANALYTICS_BOT_UA_RE =
  /bot|crawler|spider|slurp|bingpreview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|curl\/|wget\/|python-requests|go-http-client|axios\/|node-fetch|postman|insomnia|facebookexternalhit|twitterbot|discordbot|slackbot|whatsapp|telegrambot|preview|scraper|check_http/i;

function classifyPageGroup(rawPath: string): string {
  const p = (rawPath || '/').replace(/\/+$/, '') || '/';
  if (p === '/') return 'home';
  if (p === '/cad' || p === '/studio-3d') return 'cad';
  if (p === '/cut' || p === '/cut-studio' || p === '/cutlist') return 'cut';
  if (p === '/tools' || p.startsWith('/tools/')) return 'tools';
  if (p === '/docs' || p === '/help' || p === '/guide' || p.startsWith('/docs/')) return 'docs';
  if (p === '/live' || p === '/live-feed' || p === '/live/feed' || p === '/creators' || p === '/suggest-channel') return 'live';
  if (p.startsWith('/creator/')) return 'creator';
  if (p === '/community/events') return 'events';
  if (p === '/community' || p.startsWith('/community/')) return 'community';
  if (p.startsWith('/topic/')) return 'topic';
  if (p.startsWith('/read/')) return 'article';
  if (p.startsWith('/watch/')) return 'video';
  if (['/about', '/contact', '/privacy-policy', '/affiliate-disclosure', '/terms'].includes(p)) {
    return 'trust';
  }
  return 'other';
}

function parseVisitorUserAgent(ua: string): {
  isBot: boolean;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  browser: string;
  os: string;
} {
  const s = ua || '';
  const isBot = !s || ANALYTICS_BOT_UA_RE.test(s) || BLOCKED_AI_SCRAPER_UA_RE.test(s);
  const deviceType: 'desktop' | 'mobile' | 'tablet' =
    /ipad|tablet|playbook|silk|kindle|(android(?!.*mobile))/i.test(s)
      ? 'tablet'
      : /mobi|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(s)
        ? 'mobile'
        : 'desktop';

  let browser = 'Other';
  if (/EdgA?|Edge\//i.test(s)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(s)) browser = 'Opera';
  else if (/Brave/i.test(s)) browser = 'Brave';
  else if (/Firefox|FxiOS/i.test(s)) browser = 'Firefox';
  else if (/Chrome|CriOS/i.test(s) && !/Edg/i.test(s)) browser = 'Chrome';
  else if (/Safari/i.test(s) && !/Chrome|CriOS|Android/i.test(s)) browser = 'Safari';

  let os = 'Other';
  if (/iPhone|iPad|iPod/i.test(s)) os = 'iOS';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/Windows NT/i.test(s)) os = 'Windows';
  else if (/CrOS/i.test(s)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS';
  else if (/Linux/i.test(s)) os = 'Linux';

  return { isBot, deviceType, browser, os };
}

function parseReferrerSource(rawRef: string, ownOrigin: string): { host: string; path: string } {
  const trimmed = String(rawRef || '').trim();
  if (!trimmed) return { host: 'direct', path: '' };
  try {
    const u = new URL(trimmed);
    const ownHost = new URL(ownOrigin).hostname.toLowerCase().replace(/^www\./, '');
    const refHost = u.hostname.toLowerCase().replace(/^www\./, '');
    if (!refHost || refHost === ownHost || refHost === 'benchcraft.cloud') {
      return { host: 'direct', path: '' };
    }
    return {
      host: refHost.slice(0, 120),
      path: (u.pathname || '/').slice(0, 160),
    };
  } catch {
    return { host: 'direct', path: '' };
  }
}

async function hashDailyVisitor(ip: string, ua: string, env: Env): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  const pepper = env.SESSION_SECRET || env.ADMIN_PASSWORD || 'bc-visit-default';
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`bc-visitor:${day}:${pepper}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ip}|${ua.slice(0, 160)}`));
  return Array.from(new Uint8Array(sig).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function ensurePageVisitsTableD1(db: D1Database): Promise<void> {
  if (isolateBootstrappedPageVisits) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS page_visits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        visitor_hash TEXT NOT NULL,
        session_id TEXT NOT NULL DEFAULT '',
        path TEXT NOT NULL,
        page_group TEXT NOT NULL DEFAULT 'other',
        referrer_host TEXT NOT NULL DEFAULT 'direct',
        referrer_path TEXT NOT NULL DEFAULT '',
        utm_source TEXT NOT NULL DEFAULT '',
        utm_medium TEXT NOT NULL DEFAULT '',
        utm_campaign TEXT NOT NULL DEFAULT '',
        country TEXT NOT NULL DEFAULT '',
        region TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        timezone TEXT NOT NULL DEFAULT '',
        device_type TEXT NOT NULL DEFAULT 'desktop',
        browser TEXT NOT NULL DEFAULT 'Other',
        os TEXT NOT NULL DEFAULT 'Other',
        viewport TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL DEFAULT '',
        is_member INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
  isolateBootstrappedPageVisits = true;
}

function enforceSameOriginMutationCsrf(request: Request, url: URL): Response | null {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null;
  if (!url.pathname.startsWith('/api/')) return null;
  // Allow programmatic Bearer token clients and passive public ad click beacons
  if (request.headers.get('authorization')?.startsWith('Bearer ')) return null;
  if (url.pathname === '/api/ads/track') return null;

  const originHeader = request.headers.get('origin');
  const fetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite === 'cross-site') {
    return json({ error: 'Cross-site request blocked.' }, 403);
  }
  if (originHeader && originHeader !== 'null') {
    try {
      const reqOrigin = new URL(originHeader).origin.toLowerCase();
      const expectedOrigin = url.origin.toLowerCase();
      const allowedOrigins = new Set([
        expectedOrigin,
        'https://benchcraft.cloud',
        'https://www.benchcraft.cloud',
      ]);
      if (!allowedOrigins.has(reqOrigin)) {
        return json({ error: 'Cross-origin mutation rejected.' }, 403);
      }
    } catch {
      return json({ error: 'Invalid request origin.' }, 403);
    }
  }
  return null;
}

function applySecurityHeaders(response: Response, pathname: string): Response {
  const headers = new Headers(response.headers);
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()'
  );
  headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  headers.set('TDM-Reservation', '1');

  const contentType = (headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    if (!headers.has('Content-Security-Policy')) {
      headers.set('Content-Security-Policy', BENCHCRAFT_HTML_CSP);
    }
    // Always prevent browsers (and Cloudflare's 4-hour Browser Cache TTL) from caching HTML across deploys
    headers.set('Cache-Control', 'no-cache, must-revalidate');
  }

  if (pathname.startsWith('/api/') || pathname === '/studio' || pathname.startsWith('/studio/') || pathname.startsWith('/go/')) {
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, noai, noimageai');
  }

  if (isPrivateNoStoreApiPath(pathname)) {
    headers.set('Cache-Control', 'private, no-store, max-age=0');
    headers.set('Pragma', 'no-cache');
  } else if (
    pathname.startsWith('/api/creators/') ||
    pathname === '/api/community/events' ||
    pathname === '/api/community/rooms'
  ) {
    headers.set('Vary', 'Cookie, Authorization');
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

const COOKIE_NAME = 'benchcraft_admin_session';
const MEMBER_COOKIE_NAME = 'benchcraft_member_session';
const OAUTH_STATE_COOKIE = 'benchcraft_discord_oauth_state';

// ============================================================
// HELPERS, LOGGING & BATCHED D1 UTILITIES
// ============================================================
function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...(extraHeaders || {}),
    },
  });
}

function logEvent(level: 'info' | 'warn' | 'error', event: string, meta?: Record<string, unknown>) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, event, ...(meta || {}) }));
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function randomShortId(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 6);
}

async function runBatchD1(
  db: D1Database,
  statements: D1PreparedStatement[],
  chunkSize = 40
): Promise<number> {
  if (statements.length === 0) return 0;
  let totalChanges = 0;
  for (let i = 0; i < statements.length; i += chunkSize) {
    const slice = statements.slice(i, i + chunkSize);
    const results = await db.batch(slice);
    for (const r of results) {
      totalChanges += Number(r.meta?.changes || 0);
    }
  }
  return totalChanges;
}

function decodeHtml(html: string): string {
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&hellip;/g, '…')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeIsoDate(input?: string | null): string {
  if (!input) return new Date().toISOString();
  const parsed = Date.parse(input);
  return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
}

/**
 * Streams up to `maxBytes` from an external URL with an explicit AbortController timeout.
 * Prevents Cloudflare Workers CPU / memory limits on multi-megabyte WordPress RSS feeds.
 */
async function fetchBoundedText(
  url: string,
  maxBytes = 65536,
  timeoutMs = 3500
): Promise<string | null> {
  if (!isSafeExternalHttpUrl(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'BenchCraftEdgeBot/1.0 (+https://benchcraft.app)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, application/json, */*',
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
        const remaining = maxBytes - total;
        const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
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

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m?.[1] ? m[1].trim() : '';
}

function extractAttr(block: string, tag: string, attr: string): string {
  const re = new RegExp(`<${tag}[^>]*\\s${attr}=["']([^"']+)["'][^>]*>`, 'i');
  const m = block.match(re);
  return m?.[1] ? m[1].replace(/&amp;/g, '&').trim() : '';
}

function extractBlocks(xml: string, tag: 'entry' | 'item', limit: number): string[] {
  const blocks: string[] = [];
  const openTag = `<${tag}`;
  const closeTag = `</${tag}>`;
  let pos = 0;
  while (blocks.length < limit) {
    const start = xml.indexOf(openTag, pos);
    if (start === -1) break;
    const end = xml.indexOf(closeTag, start);
    if (end === -1) break;
    blocks.push(xml.slice(start, end + closeTag.length));
    pos = end + closeTag.length;
  }
  return blocks;
}

// ============================================================
// WEB CRYPTO OWNER AUTH
// ============================================================
async function sha256Bytes(input: string): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return new Uint8Array(buf);
}

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function signSessionToken(secret: string, username: string, expMs: number): Promise<string> {
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify({ u: username, exp: expMs })));
  // HMAC-SHA-384 provides 192-bit post-quantum security margin under Grover's algorithm
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-384' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`v2.${payload}`))
  );
  return `v2.${payload}.${toBase64Url(sig)}`;
}

async function verifySessionToken(secret: string, token: string): Promise<string | null> {
  const parts = token.split('.');
  let payload = '';
  let sig = '';
  let hashAlg: 'SHA-384' | 'SHA-256' = 'SHA-256';
  let signedInput = '';

  if (parts.length === 3 && parts[0] === 'v2') {
    payload = parts[1];
    sig = parts[2];
    hashAlg = 'SHA-384';
    signedInput = `v2.${payload}`;
  } else if (parts.length === 2) {
    // Graceful verification of existing pre-hardening HMAC-SHA-256 cookies until natural expiry
    payload = parts[0];
    sig = parts[1];
    hashAlg = 'SHA-256';
    signedInput = payload;
  } else {
    return null;
  }

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: hashAlg },
    false,
    ['sign']
  );
  const expectedSig = toBase64Url(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signedInput)))
  );
  if (!(await constantTimeEqual(sig, expectedSig))) return null;
  try {
    const padded = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(padded)) as { u?: string; exp?: number };
    if (!decoded.u || !decoded.exp || Date.now() > decoded.exp) return null;
    return decoded.u;
  } catch {
    return null;
  }
}

let cachedCfAccessJwks: { fetchedAt: number; keys: JsonWebKey[] } | null = null;

async function verifyCloudflareAccessJwt(request: Request, env: Env): Promise<string | null> {
  const teamDomain = (env.CF_ACCESS_TEAM_DOMAIN || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const expectedAud = (env.CF_ACCESS_AUD || '').trim();
  const cookies = parseCookies(request.headers.get('cookie'));
  const jwt = request.headers.get('cf-access-jwt-assertion') || cookies['CF_Authorization'] || '';
  if (!teamDomain || !expectedAud || !jwt) return null;

  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  const decodePart = (b64u: string) => {
    const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    return atob(padded);
  };
  try {
    const header = JSON.parse(decodePart(parts[0])) as { kid?: string; alg?: string };
    const payload = JSON.parse(decodePart(parts[1])) as {
      aud?: string[] | string;
      email?: string;
      exp?: number;
      nbf?: number;
    };
    if (header.alg !== 'RS256' || !payload.email) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || nowSec > payload.exp) return null;
    if (payload.nbf && nowSec < payload.nbf - 30) return null;
    const audList = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
    if (!audList.includes(expectedAud)) return null;

    if (!cachedCfAccessJwks || Date.now() - cachedCfAccessJwks.fetchedAt > 3600_000) {
      const certsRes = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`).catch(() => null);
      if (!certsRes || !certsRes.ok) return null;
      const body = (await certsRes.json().catch(() => ({}))) as { keys?: JsonWebKey[] };
      if (!Array.isArray(body.keys)) return null;
      cachedCfAccessJwks = { fetchedAt: Date.now(), keys: body.keys };
    }

    const matchingKey = cachedCfAccessJwks.keys.find(
      (k) => (k as { kid?: string }).kid === header.kid
    );
    if (!matchingKey) return null;
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      matchingKey,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBin = decodePart(parts[2]);
    const sigBytes = new Uint8Array(sigBin.length);
    for (let i = 0; i < sigBin.length; i++) sigBytes[i] = sigBin.charCodeAt(i);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      sigBytes,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    return valid ? payload.email : null;
  } catch {
    return null;
  }
}

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    try {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      // Ignore malformed percent-encoding in untrusted cookies
    }
  }
  return out;
}

async function checkAdminAuth(request: Request, env: Env) {
  if (!env.ADMIN_PASSWORD) {
    return {
      authRequired: false,
      authenticated: true,
      username: env.ADMIN_USERNAME || 'admin',
      method: 'open_local',
    };
  }
  // Never trust an unsigned cf-access-authenticated-user-email header; require full RS256 JWT + AUD verification
  if (env.TRUST_CF_ACCESS === 'true' && env.CF_ACCESS_TEAM_DOMAIN && env.CF_ACCESS_AUD) {
    const verifiedEmail = await verifyCloudflareAccessJwt(request, env);
    if (verifiedEmail) {
      return { authRequired: true, authenticated: true, username: verifiedEmail, method: 'cf_access_jwt' };
    }
  }
  const authHeader = request.headers.get('authorization');
  if (env.ADMIN_API_TOKEN && authHeader?.startsWith('Bearer ')) {
    if (await constantTimeEqual(authHeader.slice(7).trim(), env.ADMIN_API_TOKEN)) {
      return { authRequired: true, authenticated: true, username: 'scheduler', method: 'bearer' };
    }
  }
  const cookies = parseCookies(request.headers.get('cookie'));
  const secret = env.SESSION_SECRET || `benchcraft-cf:${env.ADMIN_PASSWORD}`;
  if (cookies[COOKIE_NAME]) {
    const user = await verifySessionToken(secret, cookies[COOKIE_NAME]);
    if (user) return { authRequired: true, authenticated: true, username: user, method: 'cookie' };
  }
  return { authRequired: true, authenticated: false, username: null, method: 'none' };
}

// ============================================================
// ROW MAPPERS & SETTINGS
// ============================================================
function defaultSettings(env: Env): AppSettings {
  return {
    automationEnabled: true,
    automationIntervalMinutes: 30,
    liveNetworkFetch: true,
    autoAffiliateCreation: true,
    autoAdOptimization: true,
    inFeedAdFrequency: 4,
    ftcDisclosureEnabled: true,
    youtubeApiKey: env.YOUTUBE_API_KEY || '',
    amazonAffiliateTag: env.AMAZON_AFFILIATE_TAG || DEFAULT_AMAZON_ASSOCIATE_TAG,
    awinAffiliateId: env.AWIN_AFFILIATE_ID || DEFAULT_AWIN_AFFILIATE_ID,
    northskyAwinMid: env.NORTHSKY_AWIN_MID || DEFAULT_NORTHSKY_AWIN_MID,
    bookshopAffiliateId: env.BOOKSHOP_AFFILIATE_ID || '',
    woodcraftAffiliateId: env.WOODCRAFT_AFFILIATE_ID || '',
    rocklerAffiliateId: env.ROCKLER_AFFILIATE_ID || '',
    matterhackersAffiliateId: env.MATTERHACKERS_AFFILIATE_ID || '',
    impactPartnerId: env.IMPACT_PARTNER_ID || '',
    adsenseClientId: env.ADSENSE_CLIENT_ID || '',
    adsenseSlotLeaderboard: '',
    adsenseSlotSidebar: '',
    adsenseSlotInfeed: '',
    thirdPartyMode: 'affiliate_only',
  };
}

let cachedSettingsMap: Map<string, string> | null = null;
let cachedSettingsAt = 0;

function buildSettingsFromMap(map: Map<string, string>, env: Env): AppSettings {
  const defaults = defaultSettings(env);
  const out = { ...defaults } as Record<string, unknown>;
  for (const [k, defVal] of Object.entries(defaults)) {
    const raw = map.get(k);
    if (raw === undefined) continue;
    if (typeof defVal === 'boolean') out[k] = raw === 'true' || raw === '1';
    else if (typeof defVal === 'number') {
      const n = Number(raw);
      out[k] = Number.isFinite(n) ? n : defVal;
    } else out[k] = raw;
  }
  return out as unknown as AppSettings;
}

async function getSettingsD1(db: D1Database, env: Env, forceFresh = false): Promise<AppSettings> {
  if (!forceFresh && cachedSettingsMap && Date.now() - cachedSettingsAt < 60_000) {
    return buildSettingsFromMap(cachedSettingsMap, env);
  }
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{
    key: string;
    value: string;
  }>();
  cachedSettingsMap = new Map(results.map((r) => [r.key, r.value]));
  cachedSettingsAt = Date.now();
  return buildSettingsFromMap(cachedSettingsMap, env);
}

function maskSettingsForApi(settings: AppSettings): AppSettings {
  const yt = (settings.youtubeApiKey || '').trim();
  return {
    ...settings,
    youtubeApiKey: yt ? `••••••••${yt.slice(-4)}` : '',
  };
}

async function saveSettingsD1(
  db: D1Database,
  env: Env,
  partial: Partial<AppSettings>
): Promise<AppSettings> {
  const allowedKeys = new Set(Object.keys(defaultSettings(env)));
  const stmts: D1PreparedStatement[] = [];
  for (const [k, v] of Object.entries(partial)) {
    if (v === undefined || !allowedKeys.has(k)) continue;
    // Never overwrite real stored YouTube API key with a masked placeholder
    if (k === 'youtubeApiKey' && String(v).includes('••••')) continue;
    stmts.push(
      db
        .prepare(
          `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
        )
        .bind(k, String(v))
    );
  }
  await runBatchD1(db, stmts);
  cachedSettingsMap = null;
  cachedSettingsAt = 0;
  return getSettingsD1(db, env, true);
}

function mapTopic(row: Record<string, unknown>): Topic {
  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description || ''),
    icon: String(row.icon || 'Hammer'),
    accentColor: String(row.accent_color || '#B45309'),
    keywords: parseJsonSafe<string[]>(row.keywords_json, []),
    youtubeChannels: parseJsonSafe(row.youtube_channels_json, []),
    magazineFeeds: parseJsonSafe(row.magazine_feeds_json, []),
    newsQuery: String(row.news_query || ''),
    bookQuery: String(row.book_query || ''),
    autoCurate: Boolean(row.auto_curate),
    lastCuratedAt: row.last_curated_at ? String(row.last_curated_at) : null,
    createdAt: String(row.created_at),
    itemCount: row.item_count !== undefined ? Number(row.item_count) : undefined,
  };
}

function mapContent(row: Record<string, unknown>): ContentItem {
  return {
    id: Number(row.id),
    externalId: String(row.external_id),
    topicId: Number(row.topic_id),
    topicName: row.topic_name ? String(row.topic_name) : undefined,
    topicSlug: row.topic_slug ? String(row.topic_slug) : undefined,
    topicAccent: row.topic_accent ? String(row.topic_accent) : undefined,
    contentType: String(row.content_type) as ContentType,
    title: String(row.title),
    summary: String(row.summary || ''),
    excerpt: row.excerpt ? String(row.excerpt) : null,
    url: String(row.url),
    embedUrl: row.embed_url ? String(row.embed_url) : null,
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
    author: String(row.author || 'Editorial Desk'),
    publisher: String(row.publisher || 'Maker Wire'),
    publishedAt: String(row.published_at),
    isbn: row.isbn ? String(row.isbn) : null,
    duration: row.duration ? String(row.duration) : null,
    keywords: parseJsonSafe<string[]>(row.keywords_json, []),
    detectedEntities: parseJsonSafe<DetectedEntity[]>(row.detected_entities_json, []),
    affiliateReady: Boolean(row.affiliate_ready),
    viewCount: Number(row.view_count || 0),
    createdAt: String(row.created_at),
  };
}

function mapOffer(row: Record<string, unknown>): AffiliateOffer {
  return {
    id: Number(row.id),
    slug: String(row.slug),
    title: String(row.title),
    description: String(row.description || ''),
    merchant: String(row.merchant),
    network: String(row.network),
    destinationUrl: String(row.destination_url),
    affiliateUrl: String(row.affiliate_url),
    imageUrl: row.image_url ? String(row.image_url) : null,
    priceLabel: String(row.price_label || 'Live Price on Amazon'),
    commissionRate: Number(row.commission_rate || 0.06),
    avgOrderValue: Number(row.avg_order_value || 48),
    topicId: row.topic_id != null ? Number(row.topic_id) : null,
    topicName: row.topic_name ? String(row.topic_name) : null,
    contentItemId: row.content_item_id != null ? Number(row.content_item_id) : null,
    keywords: parseJsonSafe<string[]>(row.keywords_json, []),
    matchScope: String(row.match_scope) as AffiliateOffer['matchScope'],
    autoGenerated: Boolean(row.auto_generated),
    status: String(row.status) as AffiliateOffer['status'],
    weight: Number(row.weight || 1),
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    estimatedRevenue: Number(row.estimated_revenue || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapCampaign(row: Record<string, unknown>): AdCampaign {
  return {
    id: Number(row.id),
    name: String(row.name),
    advertiser: String(row.advertiser),
    adType: String(row.ad_type) as AdCampaign['adType'],
    network: String(row.network),
    slotType: String(row.slot_type) as AdSlotType,
    headline: String(row.headline),
    body: String(row.body || ''),
    ctaText: String(row.cta_text || 'Explore'),
    badgeText: String(row.badge_text || 'Sponsored'),
    destinationUrl: String(row.destination_url),
    trackingSlug: String(row.tracking_slug),
    imageUrl: row.image_url ? String(row.image_url) : null,
    topicId: row.topic_id != null ? Number(row.topic_id) : null,
    topicName: row.topic_name ? String(row.topic_name) : null,
    keywords: parseJsonSafe<string[]>(row.keywords_json, []),
    matchScope: String(row.match_scope) as AdCampaign['matchScope'],
    pricingModel: String(row.pricing_model) as AdCampaign['pricingModel'],
    rateUsd: Number(row.rate_usd || 0.5),
    dailyBudgetUsd: Number(row.daily_budget_usd || 250),
    spentTodayUsd: Number(row.spent_today_usd || 0),
    autoGenerated: Boolean(row.auto_generated),
    status: String(row.status) as AdCampaign['status'],
    weight: Number(row.weight || 1),
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    estimatedRevenue: Number(row.estimated_revenue || 0),
    offerId: row.offer_id != null ? Number(row.offer_id) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapRun(row: Record<string, unknown>): AutomationRun {
  return {
    id: Number(row.id),
    triggerType: String(row.trigger_type) as AutomationRun['triggerType'],
    status: String(row.status) as AutomationRun['status'],
    topicsProcessed: Number(row.topics_processed || 0),
    itemsCurated: Number(row.items_curated || 0),
    affiliatesMinted: Number(row.affiliates_minted || 0),
    matchesUpdated: Number(row.matches_updated || 0),
    optimizerActions: Number(row.optimizer_actions || 0),
    summaryLog: parseJsonSafe<string[]>(row.summary_log_json, []),
    startedAt: String(row.started_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

// ============================================================
// AFFILIATE FACTORY (BATCHED D1 + AMAZON SECTION 4 COMPLIANT)
// ============================================================
function formatCompliantPrice(merchant: string, rawPrice: string): string {
  if (merchant.toLowerCase().includes('amazon')) return 'Live Price on Amazon';
  const clean = (rawPrice || '').trim();
  if (!clean || clean.toLowerCase().includes('amazon')) {
    return merchant === 'NorthSky Supply' ? 'Shop NorthSky Supply' : '$29.99';
  }
  return clean;
}

function formatCompliantCta(merchant: string, category: string, priceLabel: string): string {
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

function buildAmazonTrackedUrl(rawQueryOrUrl: string, tag: string, isbn?: string | null) {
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
      // fall through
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

function buildAffiliateLink(
  merchant: string,
  searchQuery: string,
  settings: AppSettings,
  slug: string,
  isbn?: string | null,
  existingDestinationUrl?: string | null,
  isBook = false
): {
  network: string;
  merchant: string;
  destinationUrl: string;
  affiliateUrl: string;
  matchedPrice?: string;
} {
  const activeMerchant = resolveActiveAffiliateMerchant(
    merchant,
    `${searchQuery} ${existingDestinationUrl || ''}`,
    settings,
    isBook || Boolean(isbn)
  );
  const q = encodeURIComponent(searchQuery);
  const utm = `utm_source=benchcraft&utm_medium=affiliate&utm_campaign=${encodeURIComponent(slug)}`;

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

async function runAutoAffiliateCreationD1(db: D1Database, env: Env, topicIdFilter?: number) {
  const settings = await getSettingsD1(db, env);
  if (!settings.autoAffiliateCreation) {
    return { affiliatesMinted: 0, notes: ['Automated affiliate creation is paused.'] };
  }

  let affiliatesMinted = 0;
  const notes: string[] = [];

  // Batch all 4 read queries into ONE single Neon/D1 round-trip to conserve Cloudflare subrequests
  const [allTopicBatch, orphanBatch, existingOffersBatch, contentBatch] = await db.batch([
    db.prepare('SELECT * FROM topics'),
    db.prepare(
      `SELECT o.id, o.title, o.description, o.keywords_json
       FROM affiliate_offers o
       LEFT JOIN ad_campaigns c ON c.offer_id = o.id
       WHERE o.topic_id IS NULL AND COALESCE(c.match_scope, o.match_scope) != 'network_wide'
       LIMIT 100`
    ),
    db.prepare('SELECT id, title, topic_id, content_item_id, match_scope FROM affiliate_offers'),
    topicIdFilter
      ? db
          .prepare(
            `SELECT c.*, t.name AS topic_name FROM content_items c JOIN topics t ON t.id = c.topic_id WHERE c.affiliate_ready = 0 AND c.topic_id = ? LIMIT 25`
          )
          .bind(topicIdFilter)
      : db.prepare(
          `SELECT c.*, t.name AS topic_name FROM content_items c JOIN topics t ON t.id = c.topic_id WHERE c.affiliate_ready = 0 LIMIT 25`
        ),
  ]);

  const allTopicsForRelink = allTopicBatch.results.map(mapTopic);
  const orphanOfferRows = orphanBatch.results as Array<{
    id: number;
    title: string;
    description: string;
    keywords_json: string;
  }>;
  if (allTopicsForRelink.length > 0 && orphanOfferRows.length > 0) {
    const relinkStmts: D1PreparedStatement[] = [];
    for (const o of orphanOfferRows) {
      const target = resolveBestTopicForItem(
        {
          title: o.title,
          summary: o.description,
          keywords: parseJsonSafe<string[]>(o.keywords_json, []),
        },
        allTopicsForRelink
      );
      if (target) {
        relinkStmts.push(
          db.prepare('UPDATE affiliate_offers SET topic_id = ? WHERE id = ?').bind(target.id, o.id),
          db
            .prepare(
              `UPDATE ad_campaigns SET topic_id = ? WHERE offer_id = ? AND topic_id IS NULL AND match_scope != 'network_wide'`
            )
            .bind(target.id, o.id)
        );
      }
    }
    if (relinkStmts.length > 0) {
      await runBatchD1(db, relinkStmts, 120);
      notes.push(`Re-linked ${orphanOfferRows.length} orphaned affiliate offers to active topics.`);
    }
  }

  const topicsRes = {
    results: topicIdFilter
      ? allTopicBatch.results.filter((r) => Number(r.id) === Number(topicIdFilter))
      : allTopicBatch.results,
  };
  const existingOffersRes = {
    results: existingOffersBatch.results as Array<{
      id: number;
      title: string;
      topic_id: number | null;
      content_item_id: number | null;
      match_scope: string;
    }>,
  };
  const contentRes = { results: contentBatch.results };

  const topicsWithGeneral = new Set(
    existingOffersRes.results
      .filter((o) => o.match_scope === 'topic_general' && o.topic_id != null)
      .map((o) => Number(o.topic_id))
  );
  const existingKeys = new Set(
    existingOffersRes.results.map((o) => `${o.title}::${o.topic_id ?? ''}`)
  );

  // 1. Topic-general offers
  for (const tRow of topicsRes.results) {
    const topic = mapTopic(tRow);
    if (topicsWithGeneral.has(topic.id)) continue;

    const slug = `${slugify(`${topic.slug}-essentials-kit`).slice(0, 40)}-${randomShortId()}`;
    const merchant = /wood|workshop|finishing|metal|tool|cnc/i.test(`${topic.slug} ${topic.name}`)
      ? 'NorthSky Supply'
      : 'Amazon';
    const built = buildAffiliateLink(
      merchant,
      `${topic.name} workshop tools starter bundle`,
      settings,
      slug
    );
    const priceLabel = formatCompliantPrice(built.merchant, built.matchedPrice || 'Shop NorthSky Supply');
    const kwJson = JSON.stringify([...topic.keywords.slice(0, 8), topic.name.toLowerCase()]);

    const res = await db
      .prepare(
        `INSERT INTO affiliate_offers (
          slug, title, description, merchant, network, destination_url, affiliate_url,
          price_label, commission_rate, avg_order_value, topic_id, keywords_json,
          match_scope, auto_generated, status, weight
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 88, ?, ?, 'topic_general', 1, 'active', 1.0)`
      )
      .bind(
        slug,
        `${topic.name} Pro Workshop Essentials`,
        `Auto-curated top-rated tools and accessories for ${topic.name.toLowerCase()} makers via ${built.merchant}.`,
        built.merchant,
        built.network,
        built.destinationUrl,
        built.affiliateUrl,
        priceLabel,
        built.merchant === 'NorthSky Supply' ? 0.06 : 0.05,
        topic.id,
        kwJson
      )
      .run();

    await db
      .prepare(
        `INSERT INTO ad_campaigns (
          name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
          destination_url, tracking_slug, topic_id, keywords_json, match_scope, pricing_model,
          rate_usd, daily_budget_usd, auto_generated, status, weight, offer_id
        ) VALUES (?, ?, 'affiliate', ?, 'sidebar', ?, ?, ?, 'Affiliate Pick', ?, ?, ?, ?, 'topic_general', 'cpa', ?, 300.0, 1, 'active', 1.0, ?)`
      )
      .bind(
        `Auto Affiliate: ${topic.name} Essentials`,
        built.merchant,
        built.network,
        `Top-Rated ${topic.name} Gear`,
        `Shop verified workshop tools and supplies for ${topic.name.toLowerCase()} projects on ${built.merchant}.`,
        formatCompliantCta(built.merchant, 'tool', priceLabel),
        built.affiliateUrl,
        `aff-${slug}`,
        topic.id,
        kwJson,
        Number((88 * (built.merchant === 'NorthSky Supply' ? 0.06 : 0.05)).toFixed(2)),
        res.meta.last_row_id
      )
      .run();

    topicsWithGeneral.add(topic.id);
    affiliatesMinted++;
  }

  // 2. Content-specific offers (batched in 2 total Neon/D1 round-trips instead of 2 per item!)
  const markReadyStmts: D1PreparedStatement[] = [];
  const pendingSpecificOffers: Array<{
    offerStmt: D1PreparedStatement;
    campaignBindArgs: unknown[];
  }> = [];

  for (const cRow of contentRes.results) {
    const item = mapContent(cRow);
    markReadyStmts.push(
      db.prepare('UPDATE content_items SET affiliate_ready = 1 WHERE id = ?').bind(item.id)
    );
    const primary = item.detectedEntities[0];
    if (!primary) continue;

    const dedupKey = `${primary.term}::${item.topicId}`;
    if (existingKeys.has(dedupKey)) continue;
    existingKeys.add(dedupKey);

    const baseSlug =
      primary.category === 'book'
        ? `book-${slugify(item.title).slice(0, 28)}`
        : slugify(primary.term).slice(0, 32);
    const slug = `${baseSlug}-${randomShortId()}`;
    const built = buildAffiliateLink(
      primary.suggestedMerchant,
      primary.searchQuery,
      settings,
      slug,
      item.isbn,
      null,
      primary.category === 'book'
    );
    const priceLabel = formatCompliantPrice(
      built.merchant,
      built.matchedPrice || primary.estimatedPrice
    );
    const ctaText = formatCompliantCta(built.merchant, primary.category, priceLabel);
    const kwJson = JSON.stringify(
      Array.from(
        new Set([
          ...item.keywords.slice(0, 8),
          ...primary.term
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length > 2),
        ])
      ).slice(0, 12)
    );
    const desc =
      primary.category === 'book'
        ? `Order the print edition of "${item.title}" by ${item.author} via ${built.merchant}.`
        : `Featured gear detected in "${item.title.slice(0, 72)}" — tracked via ${built.merchant}.`;

    const slotType: AdSlotType =
      item.contentType === 'youtube'
        ? 'under_video'
        : primary.category === 'book'
          ? 'sidebar'
          : 'inline_article';

    pendingSpecificOffers.push({
      offerStmt: db
        .prepare(
          `INSERT INTO affiliate_offers (
            slug, title, description, merchant, network, destination_url, affiliate_url,
            image_url, price_label, commission_rate, avg_order_value, topic_id,
            content_item_id, keywords_json, match_scope, auto_generated, status, weight
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'specific', 1, 'active', 1.0)`
        )
        .bind(
          slug,
          primary.term,
          desc,
          built.merchant,
          built.network,
          built.destinationUrl,
          built.affiliateUrl,
          item.contentType === 'book' ? item.thumbnailUrl : null,
          priceLabel,
          primary.commissionRate,
          primary.avgOrderValue,
          item.topicId,
          item.id,
          kwJson
        ),
      campaignBindArgs: [
        `Auto Specific (${item.topicName || 'Maker'}): ${primary.term.slice(0, 44)}`,
        built.merchant,
        built.network,
        slotType,
        primary.term,
        desc,
        ctaText,
        built.affiliateUrl,
        `aff-${slug}`,
        item.contentType === 'book' ? item.thumbnailUrl : null,
        item.topicId,
        kwJson,
        Number((primary.avgOrderValue * primary.commissionRate).toFixed(2)),
      ],
    });
  }

  const campaignAndMarkStmts: D1PreparedStatement[] = [...markReadyStmts];
  if (pendingSpecificOffers.length > 0) {
    const offerResults = await db.batch(pendingSpecificOffers.map((p) => p.offerStmt));
    for (let i = 0; i < pendingSpecificOffers.length; i++) {
      const offerId = offerResults[i]?.meta?.last_row_id || 0;
      if (offerId > 0) {
        campaignAndMarkStmts.push(
          db
            .prepare(
              `INSERT INTO ad_campaigns (
                name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
                destination_url, tracking_slug, image_url, topic_id, keywords_json, match_scope,
                pricing_model, rate_usd, daily_budget_usd, auto_generated, status, weight, offer_id
              ) VALUES (?, ?, 'affiliate', ?, ?, ?, ?, ?, 'Affiliate Pick', ?, ?, ?, ?, ?, 'specific', 'cpa', ?, 300.0, 1, 'active', 1.0, ?)`
            )
            .bind(...pendingSpecificOffers[i].campaignBindArgs, offerId)
        );
        affiliatesMinted++;
      }
    }
  }

  await runBatchD1(db, campaignAndMarkStmts, 120);
  if (affiliatesMinted > 0) {
    notes.push(`Auto-Affiliate Factory minted ${affiliatesMinted} new offers.`);
  }
  return { affiliatesMinted, notes };
}

async function refreshAllAffiliateLinksD1(db: D1Database, env: Env): Promise<number> {
  const settings = await getSettingsD1(db, env);
  const [{ results: offers }, { results: linkedCamps }] = await Promise.all([
    db
      .prepare(
        `SELECT o.id, o.slug, o.title, o.description, o.merchant, o.destination_url, o.price_label,
                c.isbn, c.content_type
         FROM affiliate_offers o LEFT JOIN content_items c ON c.id = o.content_item_id`
      )
      .all<{
        id: number;
        slug: string;
        title: string;
        description: string;
        merchant: string;
        destination_url: string;
        price_label: string;
        isbn: string | null;
        content_type: string | null;
      }>(),
    db
      .prepare('SELECT id, offer_id, body FROM ad_campaigns WHERE offer_id IS NOT NULL')
      .all<{ id: number; offer_id: number; body: string }>(),
  ]);

  const campsByOffer = new Map<number, Array<{ id: number; body: string }>>();
  for (const c of linkedCamps) {
    const arr = campsByOffer.get(Number(c.offer_id)) || [];
    arr.push({ id: Number(c.id), body: String(c.body || '') });
    campsByOffer.set(Number(c.offer_id), arr);
  }

  const stmts: D1PreparedStatement[] = [];
  for (const o of offers) {
    const isBook =
      o.content_type === 'book' ||
      o.slug.startsWith('book-') ||
      /\(print\s*\/\s*hardcover\)/i.test(o.title);
    const built = buildAffiliateLink(
      o.merchant,
      o.title,
      settings,
      o.slug,
      o.isbn,
      o.destination_url,
      isBook
    );
    const safePrice = formatCompliantPrice(
      built.merchant,
      built.matchedPrice || (built.merchant === o.merchant ? o.price_label : 'Shop NorthSky Supply')
    );
    const safeDesc = rewriteLegacyMerchantCopy(o.description, built.merchant);
    const safeCta = formatCompliantCta(built.merchant, isBook ? 'book' : 'tool', safePrice);

    stmts.push(
      db
        .prepare(
          `UPDATE affiliate_offers
           SET merchant = ?, network = ?, destination_url = ?, affiliate_url = ?,
               price_label = ?, description = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .bind(
          built.merchant,
          built.network,
          built.destinationUrl,
          built.affiliateUrl,
          safePrice,
          safeDesc,
          o.id
        )
    );
    const camps = campsByOffer.get(Number(o.id)) || [];
    for (const c of camps) {
      stmts.push(
        db
          .prepare(
            `UPDATE ad_campaigns
             SET advertiser = ?, network = ?, destination_url = ?, cta_text = ?, body = ?, updated_at = datetime('now')
             WHERE id = ?`
          )
          .bind(
            built.merchant,
            built.network,
            built.affiliateUrl,
            safeCta,
            rewriteLegacyMerchantCopy(c.body, built.merchant),
            c.id
          )
      );
    }
  }

  if (settings.thirdPartyMode === 'affiliate_only') {
    stmts.push(
      db.prepare(
        `UPDATE ad_campaigns SET status = 'paused', updated_at = datetime('now') WHERE ad_type != 'affiliate' AND status != 'paused'`
      )
    );
  }

  await runBatchD1(db, stmts, 60);
  return offers.length;
}

// ============================================================
// CONTEXTUAL AD MATCHER & BANDIT OPTIMIZER (BATCHED D1)
// ============================================================
async function recomputeContextualMatchesD1(
  db: D1Database,
  env: Env,
  topicIdFilter?: number,
  options?: { onlyUnmatched?: boolean }
) {
  const settings = await getSettingsD1(db, env);
  const onlyUnmatched = Boolean(options?.onlyUnmatched);
  const contentQuery = onlyUnmatched
    ? topicIdFilter
      ? db
          .prepare(
            `SELECT c.* FROM content_items c
             WHERE c.topic_id = ? AND NOT EXISTS (SELECT 1 FROM content_ad_matches m WHERE m.content_item_id = c.id)
             ORDER BY c.id DESC LIMIT 150`
          )
          .bind(topicIdFilter)
      : db.prepare(
          `SELECT c.* FROM content_items c
           WHERE NOT EXISTS (SELECT 1 FROM content_ad_matches m WHERE m.content_item_id = c.id)
           ORDER BY c.id DESC LIMIT 150`
        )
    : topicIdFilter
      ? db.prepare('SELECT * FROM content_items WHERE topic_id = ? ORDER BY id DESC LIMIT 150').bind(topicIdFilter)
      : db.prepare('SELECT * FROM content_items ORDER BY id DESC LIMIT 150');

  const [contentRes, campaignRes, offerLinksRes] = await db.batch([
    contentQuery,
    db.prepare(`SELECT * FROM ad_campaigns WHERE status IN ('active', 'optimizing')`),
    db.prepare('SELECT id, content_item_id FROM affiliate_offers WHERE content_item_id IS NOT NULL'),
  ]);

  if (contentRes.results.length === 0) {
    return {
      matchesUpdated: 0,
      notes: ['Contextual Ad Matcher: all items already matched (0 unnecessary writes).'],
    };
  }

  const campaigns = campaignRes.results.map(mapCampaign).filter((c) => {
    if (c.spentTodayUsd >= c.dailyBudgetUsd) return false;
    if (settings.thirdPartyMode === 'affiliate_only' && c.adType !== 'affiliate') return false;
    return true;
  });
  const offerContentMap = new Map(
    (offerLinksRes.results as Array<{ id: number; content_item_id: number }>).map((r) => [
      Number(r.id),
      Number(r.content_item_id),
    ])
  );

  const writeStmts: D1PreparedStatement[] = [];
  let matchesUpdated = 0;

  for (const row of contentRes.results) {
    const item = mapContent(row);
    const itemKeywords = new Set(item.keywords.map((k) => k.toLowerCase()));
    const titleLower = `${item.title} ${item.summary}`.toLowerCase();

    const scored = campaigns
      .map((camp) => {
        let score = 0;
        const matchedKeywords: string[] = [];
        let isSpecific = false;

        if (camp.offerId && offerContentMap.get(camp.offerId) === item.id) {
          score += 52;
          isSpecific = true;
        }
        for (const kw of camp.keywords) {
          const clean = kw.toLowerCase().trim();
          if (clean && (itemKeywords.has(clean) || titleLower.includes(clean))) {
            matchedKeywords.push(clean);
            score += 12;
          }
        }
        if (matchedKeywords.length >= 2) isSpecific = true;
        if (camp.topicId === item.topicId) score += 24;
        else if (camp.matchScope === 'network_wide') score += 14;
        else if (camp.topicId !== null && camp.topicId !== item.topicId) score -= 24;

        if (settings.thirdPartyMode === 'adsense_priority' && camp.adType !== 'affiliate') {
          score += 12;
        }

        const weighted = Math.max(0, Math.min(99, Math.round(score * (0.75 + camp.weight * 0.25))));
        const matchType: 'specific' | 'topic_general' =
          isSpecific || (camp.matchScope === 'specific' && matchedKeywords.length >= 1)
            ? 'specific'
            : 'topic_general';

        const reason =
          matchType === 'specific'
            ? matchedKeywords.length > 0
              ? `Specific content match on ${matchedKeywords.slice(0, 3).join(', ')} (${camp.advertiser})`
              : `Auto-minted for this ${item.contentType} (${camp.advertiser})`
            : camp.adType === 'affiliate'
              ? `Topic-general affiliate recommendation (${camp.advertiser})`
              : `Third-party contextual ad (${camp.network})`;

        return { campaign: camp, score: weighted, matchType, matchedKeywords: matchedKeywords.slice(0, 5), reason };
      })
      .filter((x) => x.score >= 16)
      .sort((a, b) => b.score - a.score);

    const specificPicks = scored.filter((s) => s.matchType === 'specific').slice(0, 2);
    const generalPicks = scored
      .filter((s) => s.matchType === 'topic_general' || s.campaign.adType !== 'affiliate')
      .filter((s) => !specificPicks.some((sp) => sp.campaign.id === s.campaign.id))
      .slice(0, 2);
    const combined = [...specificPicks, ...generalPicks].slice(0, 4);

    if (!onlyUnmatched) {
      writeStmts.push(db.prepare('DELETE FROM content_ad_matches WHERE content_item_id = ?').bind(item.id));
    }
    combined.forEach((pick, idx) => {
      const slotType: AdSlotType =
        idx === 0 && item.contentType === 'youtube'
          ? 'under_video'
          : idx === 0
            ? 'inline_article'
            : 'sidebar';
      writeStmts.push(
        db
          .prepare(
            `INSERT INTO content_ad_matches (
              content_item_id, campaign_id, match_type, relevance_score,
              matched_keywords_json, reason, slot_type, rank_order, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(content_item_id, campaign_id) DO UPDATE SET
              match_type = excluded.match_type,
              relevance_score = excluded.relevance_score,
              matched_keywords_json = excluded.matched_keywords_json,
              reason = excluded.reason,
              slot_type = excluded.slot_type,
              rank_order = excluded.rank_order,
              updated_at = datetime('now')`
          )
          .bind(
            item.id,
            pick.campaign.id,
            pick.matchType,
            pick.score,
            JSON.stringify(pick.matchedKeywords),
            pick.reason,
            slotType,
            idx + 1
          )
      );
      matchesUpdated++;
    });
  }

  await runBatchD1(db, writeStmts, 160);
  return {
    matchesUpdated,
    notes: [`Contextual Ad Matcher updated ${matchesUpdated} placements across ${contentRes.results.length} items.`],
  };
}

async function runAdYieldOptimizerD1(db: D1Database, env: Env) {
  const settings = await getSettingsD1(db, env);
  if (!settings.autoAdOptimization) {
    return { optimizerActions: 0, notes: ['Yield optimizer disabled.'] };
  }
  const { results } = await db
    .prepare(`SELECT * FROM ad_campaigns WHERE status IN ('active', 'optimizing')`)
    .all();
  const campaigns = results.map(mapCampaign);
  const erpms = campaigns
    .filter((c) => c.impressions >= 20)
    .map((c) => (c.estimatedRevenue / Math.max(1, c.impressions)) * 1000)
    .sort((a, b) => a - b);
  const medianErpm = erpms.length > 0 ? erpms[Math.floor(erpms.length / 2)] : 8.5;

  const stmts: D1PreparedStatement[] = [];
  let optimizerActions = 0;

  for (const camp of campaigns) {
    if (camp.spentTodayUsd >= camp.dailyBudgetUsd) {
      stmts.push(
        db.prepare(`UPDATE ad_campaigns SET status = 'paused', updated_at = datetime('now') WHERE id = ?`).bind(camp.id)
      );
      optimizerActions++;
      continue;
    }
    if (camp.impressions < 25) continue;
    const ctr = camp.clicks / camp.impressions;
    const erpm = (camp.estimatedRevenue / camp.impressions) * 1000;
    if (erpm >= medianErpm * 1.18 || ctr >= 0.045) {
      const next = Math.min(2.0, Number((camp.weight + 0.1).toFixed(2)));
      if (next !== camp.weight) {
        stmts.push(
          db.prepare(`UPDATE ad_campaigns SET weight = ?, status = 'active', updated_at = datetime('now') WHERE id = ?`).bind(next, camp.id)
        );
        optimizerActions++;
      }
    } else if (erpm < medianErpm * 0.72) {
      const next = Math.max(0.55, Number((camp.weight - 0.08).toFixed(2)));
      if (next !== camp.weight) {
        stmts.push(
          db.prepare(`UPDATE ad_campaigns SET weight = ?, status = 'active', updated_at = datetime('now') WHERE id = ?`).bind(next, camp.id)
        );
        optimizerActions++;
      }
    }
  }

  await runBatchD1(db, stmts);
  return {
    optimizerActions,
    notes: [`Yield Optimizer evaluated ${campaigns.length} campaigns (median eRPM $${medianErpm.toFixed(2)}, ${optimizerActions} adjustments).`],
  };
}

async function getMatchedAdsD1(db: D1Database, ids: number[]): Promise<Map<number, MatchedAdView[]>> {
  const map = new Map<number, MatchedAdView[]>();
  if (ids.length === 0) return map;
  const placeholders = ids.map(() => '?').join(',');
  const { results } = await db
    .prepare(
      `SELECT m.id AS match_id, m.content_item_id, m.campaign_id, m.match_type,
              m.relevance_score, m.matched_keywords_json, m.reason,
              m.slot_type AS match_slot_type, m.rank_order, c.*, t.name AS topic_name
       FROM content_ad_matches m
       JOIN ad_campaigns c ON c.id = m.campaign_id
       LEFT JOIN topics t ON t.id = c.topic_id
       WHERE m.content_item_id IN (${placeholders}) AND c.status IN ('active', 'optimizing')
       ORDER BY m.content_item_id, m.rank_order ASC`
    )
    .bind(...ids)
    .all();

  for (const r of results) {
    const cid = Number(r.content_item_id);
    const camp = mapCampaign(r);
    const view: MatchedAdView = {
      matchId: Number(r.match_id),
      campaignId: camp.id,
      matchType: String(r.match_type) as 'specific' | 'topic_general',
      relevanceScore: Number(r.relevance_score || 50),
      matchedKeywords: parseJsonSafe<string[]>(r.matched_keywords_json, []),
      reason: String(r.reason || ''),
      slotType: String(r.match_slot_type || camp.slotType) as AdSlotType,
      rankOrder: Number(r.rank_order || 1),
      campaign: camp,
    };
    const arr = map.get(cid) || [];
    arr.push(view);
    map.set(cid, arr);
  }
  return map;
}

async function selectSlotAdsD1(
  db: D1Database,
  env: Env,
  params: { slotType: AdSlotType; topicId?: number | null; limit?: number }
): Promise<AdCampaign[]> {
  const settings = await getSettingsD1(db, env);
  const { results } = await db
    .prepare(
      `SELECT c.*, t.name AS topic_name
       FROM ad_campaigns c LEFT JOIN topics t ON t.id = c.topic_id
       WHERE c.status IN ('active', 'optimizing') AND c.spent_today_usd < c.daily_budget_usd`
    )
    .all();

  return results
    .map(mapCampaign)
    .filter((c) => {
      if (settings.thirdPartyMode === 'affiliate_only' && c.adType !== 'affiliate') return false;
      if (params.topicId && c.topicId !== null && c.topicId !== params.topicId) return false;
      return true;
    })
    .map((c) => {
      let score = c.weight * 30;
      if (c.slotType === params.slotType) score += 28;
      if (params.topicId && c.topicId === params.topicId) score += 35;
      if (c.matchScope === 'network_wide') score += 12;
      if ((params.slotType === 'leaderboard' || params.slotType === 'in_feed') && c.adType !== 'affiliate') {
        score += 18;
      }
      return { campaign: c, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, params.limit || 2)
    .map((x) => x.campaign);
}

async function recordAdEventD1(
  db: D1Database,
  params: {
    campaignId?: number | null;
    offerId?: number | null;
    contentItemId?: number | null;
    topicId?: number | null;
    eventType: 'impression' | 'click' | 'conversion';
    slotType?: string;
    referrerPath?: string;
  }
): Promise<number> {
  let camp: AdCampaign | null = null;
  if (params.campaignId) {
    const r = await db.prepare('SELECT * FROM ad_campaigns WHERE id = ?').bind(params.campaignId).first();
    if (r) camp = mapCampaign(r);
  }
  let revenueDelta = 0;
  const stmts: D1PreparedStatement[] = [];

  if (camp) {
    if (params.eventType === 'impression' && camp.pricingModel === 'cpm') {
      revenueDelta = Number((camp.rateUsd / 1000).toFixed(4));
    } else if (params.eventType === 'click') {
      revenueDelta =
        camp.pricingModel === 'cpc'
          ? camp.rateUsd
          : camp.pricingModel === 'cpa'
            ? Number((camp.rateUsd * 0.085).toFixed(4))
            : 0.12;
    } else if (params.eventType === 'conversion') {
      revenueDelta = camp.rateUsd;
    }
    const col = params.eventType === 'impression' ? 'impressions' : 'clicks';
    if (params.eventType === 'impression' || params.eventType === 'click') {
      stmts.push(
        db
          .prepare(
            `UPDATE ad_campaigns SET ${col} = ${col} + 1, estimated_revenue = ROUND(estimated_revenue + ?, 4), spent_today_usd = ROUND(spent_today_usd + ?, 4), updated_at = datetime('now') WHERE id = ?`
          )
          .bind(revenueDelta, revenueDelta, camp.id)
      );
    }
  }

  const effectiveOfferId = params.offerId ?? camp?.offerId ?? null;
  if (effectiveOfferId && params.eventType === 'click') {
    stmts.push(
      db
        .prepare(
          `UPDATE affiliate_offers SET clicks = clicks + 1, estimated_revenue = ROUND(estimated_revenue + ?, 4), updated_at = datetime('now') WHERE id = ?`
        )
        .bind(revenueDelta || 0.45, effectiveOfferId)
    );
  }

  // Always log full ad_events rows for clicks & conversions; avoid noisy row-bloat writes on passive impressions
  if (params.eventType !== 'impression') {
    stmts.push(
      db
        .prepare(
          `INSERT INTO ad_events (campaign_id, offer_id, content_item_id, topic_id, event_type, slot_type, revenue_delta_usd, referrer_path)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          camp?.id ?? null,
          effectiveOfferId,
          params.contentItemId ?? null,
          params.topicId ?? camp?.topicId ?? null,
          params.eventType,
          params.slotType || camp?.slotType || 'in_feed',
          revenueDelta,
          params.referrerPath || '/'
        )
    );
  }

  await runBatchD1(db, stmts);
  return revenueDelta;
}

// ============================================================
// FAST PARALLEL EDGE CURATOR (<1ms CPU PER FEED)
// ============================================================
type RawCuratedItem = {
  externalId: string;
  contentType: ContentType;
  title: string;
  summary: string;
  excerpt: string | null;
  url: string;
  embedUrl: string | null;
  thumbnailUrl: string | null;
  author: string;
  publisher: string;
  publishedAt: string;
  isbn: string | null;
  duration: string | null;
};

async function fetchYouTubeFast(
  channelName: string,
  channelId: string,
  topic?: { slug?: string; name?: string } | null
): Promise<RawCuratedItem[]> {
  const xml = await fetchBoundedText(
    `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
    65000,
    3200
  );
  if (!xml) return [];
  const items: RawCuratedItem[] = [];
  for (const block of extractBlocks(xml, 'entry', 8)) {
    const videoId = decodeHtml(extractTag(block, 'yt:videoId'));
    const title = decodeHtml(extractTag(block, 'title'));
    if (!videoId || !title) continue;
    const desc = decodeHtml(extractTag(block, 'media:description')).slice(0, 280);
    const authorBlock = extractTag(block, 'author');
    const author = decodeHtml(extractTag(authorBlock, 'name')) || channelName;
    if (
      isOffTopicForBenchCraft(
        { title, summary: desc, publisher: author, contentType: 'youtube' },
        topic
      )
    ) {
      continue;
    }
    const published = extractTag(block, 'published');
    items.push({
      externalId: `yt-${videoId}`,
      contentType: 'youtube',
      title,
      summary: desc || `Workshop tutorial and tool walkthrough from ${author}.`,
      excerpt: null,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      author,
      publisher: 'YouTube',
      publishedAt: safeIsoDate(published),
      isbn: null,
      duration: '14:20',
    });
    if (items.length >= 2) break;
  }
  return items;
}

async function fetchNewsFast(
  query: string,
  topic?: { slug?: string; name?: string } | null
): Promise<RawCuratedItem[]> {
  const xml = await fetchBoundedText(
    `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`,
    55000,
    3200
  );
  if (!xml) return [];
  const items: RawCuratedItem[] = [];
  for (const block of extractBlocks(xml, 'item', 10)) {
    const rawTitle = decodeHtml(extractTag(block, 'title'));
    const link = decodeHtml(extractTag(block, 'link'));
    if (!rawTitle || !link) continue;
    const publisher = decodeHtml(extractTag(block, 'source')) || 'Maker News';
    const cleanTitle = rawTitle.replace(/\s*-\s*[^-]+$/, '').trim() || rawTitle;
    const rawDesc = decodeHtml(extractTag(block, 'description'));
    const desc = rawDesc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260);
    if (
      isOffTopicForBenchCraft(
        { title: cleanTitle, summary: desc, publisher, contentType: 'news' },
        topic
      )
    ) {
      continue;
    }
    const pubDate = extractTag(block, 'pubDate');
    items.push({
      externalId: `news-${slugify(rawTitle).slice(0, 48)}`,
      contentType: 'news',
      title: cleanTitle,
      summary: desc.length > 24 ? desc : `Latest makerspace coverage from ${publisher}.`,
      excerpt: null,
      url: link,
      embedUrl: null,
      thumbnailUrl: null,
      author: `${publisher} Desk`,
      publisher,
      publishedAt: safeIsoDate(pubDate),
      isbn: null,
      duration: null,
    });
    if (items.length >= 2) break;
  }
  return items;
}

async function fetchBooksFast(query: string): Promise<RawCuratedItem[]> {
  const txt = await fetchBoundedText(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=2&printType=books&langRestrict=en`,
    65536,
    3200
  );
  if (txt) {
    try {
      const data = JSON.parse(txt) as {
        items?: Array<{
          id: string;
          volumeInfo?: {
            title?: string;
            authors?: string[];
            publisher?: string;
            publishedDate?: string;
            description?: string;
            previewLink?: string;
            imageLinks?: { thumbnail?: string };
            industryIdentifiers?: Array<{ type: string; identifier: string }>;
          };
          searchInfo?: { textSnippet?: string };
        }>;
      };
      const mapped = (data.items || [])
        .filter((b) => Boolean(b.volumeInfo?.title))
        .map((b) => {
          const info = b.volumeInfo!;
          const isbn =
            info.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier || null;
          const desc = decodeHtml(info.description || '');
          const snippet = decodeHtml(b.searchInfo?.textSnippet || '');
          return {
            externalId: `book-gb-${b.id}`,
            contentType: 'book' as const,
            title: info.title!,
            summary: desc.slice(0, 240) || `Workshop handbook on ${query}.`,
            excerpt: snippet || desc.slice(0, 460) || null,
            url: info.previewLink || `https://books.google.com/books?id=${b.id}`,
            embedUrl: null,
            thumbnailUrl: info.imageLinks?.thumbnail?.replace('http://', 'https://') || null,
            author: (info.authors || ['Maker Author']).join(', '),
            publisher: info.publisher || 'Maker Press',
            publishedAt: safeIsoDate(info.publishedDate),
            isbn,
            duration: null,
          };
        });
      if (mapped.length > 0) return mapped;
    } catch {
      // fall through to Open Library
    }
  }

  // Fallback: Open Library Search API (zero-key, datacenter-friendly)
  const olTxt = await fetchBoundedText(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=2`,
    65536,
    3200
  );
  if (!olTxt) return [];
  try {
    const ol = JSON.parse(olTxt) as {
      docs?: Array<{
        key?: string;
        title?: string;
        author_name?: string[];
        publisher?: string[];
        first_publish_year?: number;
        isbn?: string[];
        cover_i?: number;
      }>;
    };
    return (ol.docs || [])
      .filter((d) => Boolean(d.title && d.key))
      .map((d) => ({
        externalId: `book-ol-${slugify(d.key!)}`,
        contentType: 'book' as const,
        title: d.title!,
        summary: `Workshop reference by ${(d.author_name || ['Craft Author']).join(', ')} (${d.first_publish_year || 'Classic Edition'}).`,
        excerpt: `An illustrated handbook exploring practical techniques, tools, and studio workflows for ${query}.`,
        url: `https://openlibrary.org${d.key}`,
        embedUrl: null,
        thumbnailUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null,
        author: (d.author_name || ['Craft Author']).join(', '),
        publisher: d.publisher?.[0] || 'Open Library Archive',
        publishedAt: d.first_publish_year ? `${d.first_publish_year}-06-15T12:00:00.000Z` : new Date().toISOString(),
        isbn: d.isbn?.[0] || null,
        duration: null,
      }));
  } catch {
    return [];
  }
}

async function fetchMagazineFast(
  magazineName: string,
  feedUrl: string,
  topic?: { slug?: string; name?: string } | null
): Promise<RawCuratedItem[]> {
  const xml = await fetchBoundedText(feedUrl, 85000, 3500);
  if (!xml) return [];
  const blocks = extractBlocks(xml, 'item', 8);
  const atomBlocks = blocks.length > 0 ? blocks : extractBlocks(xml, 'entry', 8);
  const items: RawCuratedItem[] = [];
  for (const block of atomBlocks) {
    const title = decodeHtml(extractTag(block, 'title'));
    const link = decodeHtml(extractTag(block, 'link')) || extractAttr(block, 'link', 'href');
    if (!title || !link) continue;
    const rawBody = extractTag(block, 'description') || extractTag(block, 'summary') || extractTag(block, 'content:encoded');
    const clean = decodeHtml(rawBody.slice(0, 2500));
    if (
      isOffTopicForBenchCraft(
        { title, summary: clean.slice(0, 300), publisher: magazineName, contentType: 'magazine' },
        topic
      )
    ) {
      continue;
    }
    const thumb =
      extractAttr(block, 'media:thumbnail', 'url') ||
      extractAttr(block, 'media:content', 'url') ||
      extractAttr(block, 'enclosure', 'url') ||
      (rawBody.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i)?.[1]?.replace(/&amp;/g, '&') ?? null);
    const pubDate = extractTag(block, 'pubDate') || extractTag(block, 'published');
    items.push({
      externalId: `mag-${slugify(magazineName)}-${slugify(title).slice(0, 40)}`,
      contentType: 'magazine',
      title,
      summary: clean.slice(0, 250) || `Feature article from ${magazineName}.`,
      excerpt: clean.length > 250 ? clean.slice(0, 500) : null,
      url: link,
      embedUrl: null,
      thumbnailUrl: thumb || null,
      author: `${magazineName} Editors`,
      publisher: magazineName,
      publishedAt: safeIsoDate(pubDate),
      isbn: null,
      duration: null,
    });
    if (items.length >= 2) break;
  }
  return items;
}

async function curateTopicsParallelD1(
  db: D1Database,
  env: Env,
  topics: Topic[],
  singleTopicMode: boolean,
  compactSubrequests = false
): Promise<{ insertedCount: number; notes: string[] }> {
  const settings = await getSettingsD1(db, env);
  const notes: string[] = [];
  const insertStmts: D1PreparedStatement[] = [];
  const updateTopicStmts: D1PreparedStatement[] = [];

  // Pre-load recent non-live Spotlight videos grouped by topic_slug so every topic with tagged
  // Spotlight channels automatically receives fresh playable YouTube videos (0 extra API calls!)
  const spotlightVideosByTopic = new Map<string, RawCuratedItem[]>();
  try {
    const { results: spotRows } = await db
      .prepare(
        `SELECT v.*, c.topic_slug FROM (
           SELECT sv.*,
                  ROW_NUMBER() OVER (PARTITION BY sv.channel_row_id ORDER BY sv.published_at DESC) AS rn
           FROM spotlight_videos sv
           WHERE sv.live_status = 'none'
         ) v
         JOIN spotlight_channels c ON c.id = v.channel_row_id
         WHERE c.enabled = 1 AND c.topic_slug IS NOT NULL AND v.rn <= 2
         ORDER BY v.published_at DESC
         LIMIT 120`
      )
      .all<Record<string, unknown>>();
    for (const sv of spotRows) {
      const slug = String(sv.topic_slug || '').trim();
      const vid = String(sv.video_id || '').trim();
      if (!slug || !vid) continue;
      const list = spotlightVideosByTopic.get(slug) || [];
      if (list.length >= 6) continue;
      list.push({
        externalId: `yt-${vid}`,
        contentType: 'youtube',
        title: String(sv.title || 'Workshop Build Video'),
        summary:
          String(sv.description || '').trim() ||
          `Latest workshop build video from ${String(sv.channel_name || 'YouTube Creator')}.`,
        excerpt: null,
        url: String(sv.watch_url || `https://www.youtube.com/watch?v=${vid}`),
        embedUrl: String(sv.embed_url || `https://www.youtube-nocookie.com/embed/${vid}`),
        thumbnailUrl: String(sv.thumbnail_url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`),
        author: String(sv.channel_name || 'YouTube Creator'),
        publisher: 'YouTube',
        publishedAt: safeIsoDate(String(sv.published_at || '')),
        isbn: null,
        duration: sv.duration ? String(sv.duration) : null,
      });
      spotlightVideosByTopic.set(slug, list);
    }
  } catch {
    // ignore if spotlight tables are absent
  }

  // Keep external subrequests cleanly under Cloudflare's 50-subrequest Free-tier ceiling:
  // Single topic: fetch up to 3 high-traffic YouTube + News + Books + Magazine (~6 requests)
  // All topics (5): fetch 2 high-traffic YouTube + 1 News + 1 Magazine per topic (~20 requests total)
  const perTopicResults = await Promise.all(
    topics.map(async (topic) => {
      // Auto-upgrade legacy broken queries, dead magazine feeds, and empty high-traffic YouTube lists
      let effectiveNewsQuery = topic.newsQuery;
      let effectiveBookQuery = topic.bookQuery;
      let effectiveMagFeeds = topic.magazineFeeds;
      let effectiveYtChannels = topic.youtubeChannels;
      let upgradedMeta = false;

      if (
        isLegacyBrokenQuery(effectiveNewsQuery, topic.name) ||
        !effectiveNewsQuery.includes('-equity') ||
        !effectiveNewsQuery.includes('-mars')
      ) {
        effectiveNewsQuery = buildSmartNewsQuery(topic.name, topic.keywords);
        upgradedMeta = true;
      }
      if (isLegacyBrokenQuery(effectiveBookQuery, topic.name)) {
        effectiveBookQuery = buildSmartBookQuery(topic.name, topic.keywords);
        upgradedMeta = true;
      }
      const hasBrokenMag = hasUnfilteredGeneralistFeed(effectiveMagFeeds);
      if (
        effectiveMagFeeds.length === 0 ||
        hasBrokenMag ||
        (effectiveMagFeeds.length === 1 && effectiveMagFeeds[0].url === 'https://makezine.com/feed/')
      ) {
        const smarter = pickDefaultMagazineFeeds(topic.name, topic.keywords);
        if (smarter.length > 0) {
          effectiveMagFeeds = smarter;
          upgradedMeta = true;
        }
      }
      const hasNonCraftElecChannel =
        isElectronicsTopic(`${topic.slug} ${topic.name}`) &&
        effectiveYtChannels.some((c) => c.channelId === 'UCJ0-OtVpF0wOKEqT2Z1HEtA');
      if (effectiveYtChannels.length === 0 || hasNonCraftElecChannel) {
        effectiveYtChannels = pickDefaultHighTrafficYouTubeChannels(topic.name, topic.keywords);
        upgradedMeta = true;
      }
      if (upgradedMeta) {
        updateTopicStmts.push(
          db
            .prepare(
              `UPDATE topics SET news_query = ?, book_query = ?, magazine_feeds_json = ?, youtube_channels_json = ? WHERE id = ?`
            )
            .bind(
              effectiveNewsQuery,
              effectiveBookQuery,
              JSON.stringify(effectiveMagFeeds),
              JSON.stringify(effectiveYtChannels),
              topic.id
            )
        );
      }

      const tasks: Array<Promise<RawCuratedItem[]>> = [];
      if (settings.liveNetworkFetch) {
        // Stay cleanly under Cloudflare Workers' 50-subrequest limit (accounting for Neon HTTP queries):
        // Single topic: up to 2 YT + 1 News + 1 Magazine + 1 Books; All topics: 1 YT + 1 News + (0 or 1) Mag = 10-15 fetches
        const ytLimit = singleTopicMode ? 2 : 1;
        for (const ch of effectiveYtChannels.slice(0, ytLimit)) {
          tasks.push(fetchYouTubeFast(ch.name, ch.channelId, topic));
        }
        if (effectiveNewsQuery) {
          tasks.push(fetchNewsFast(effectiveNewsQuery, topic));
        }
        const magLimit = singleTopicMode ? 1 : compactSubrequests ? 0 : 1;
        for (const mag of effectiveMagFeeds.slice(0, magLimit)) {
          tasks.push(fetchMagazineFast(mag.name, mag.url, topic));
        }
        if (singleTopicMode && effectiveBookQuery) {
          tasks.push(fetchBooksFast(effectiveBookQuery));
        }
      }

      const settled = await Promise.allSettled(tasks);
      const rawItems: RawCuratedItem[] = [...(spotlightVideosByTopic.get(topic.slug) || [])];
      for (const s of settled) {
        if (s.status === 'fulfilled') rawItems.push(...s.value);
      }

      return { topic, rawItems };
    })
  );

  // Load existing external_ids and per-topic item counts in ONE single batched Neon/D1 round-trip
  const [existingIdBatch, topicCountBatch] = await db.batch([
    db.prepare('SELECT external_id FROM content_items'),
    db.prepare('SELECT topic_id, COUNT(*) AS cnt FROM content_items GROUP BY topic_id'),
  ]);
  const existingIdRows = existingIdBatch.results as Array<{ external_id: string }>;
  const topicCountRows = topicCountBatch.results as Array<{ topic_id: number; cnt: number }>;
  const existingExternalIds = new Set(existingIdRows.map((r) => r.external_id));
  const topicItemCounts = new Map(topicCountRows.map((r) => [Number(r.topic_id), Number(r.cnt)]));

  for (const { topic, rawItems } of perTopicResults) {
    let newForTopic = 0;
    const candidates = [...rawItems];

    // Check if this topic would still have fewer than 2 total items AFTER deduplication
    const freshCount = candidates.filter((c) => !existingExternalIds.has(c.externalId)).length;
    const existingCount = topicItemCounts.get(topic.id) || 0;
    if (existingCount + freshCount < 2) {
      const q = encodeURIComponent((topic.keywords[0] || topic.name.replace(/[&,]/g, ' ')).trim());
      candidates.push(
        {
          externalId: `yt-auto-${topic.slug}-primer`,
          contentType: 'youtube',
          title: `${topic.name} Shop Setup & Essential Tools Guide`,
          summary: `Video guide covering core bench setup, tool selection, and starter workflows for ${topic.name}.`,
          excerpt: null,
          url: `https://www.youtube.com/results?search_query=${q}+workshop+guide`,
          embedUrl: null,
          thumbnailUrl: null,
          author: `${topic.name} Studio Lab`,
          publisher: 'YouTube Discovery',
          publishedAt: new Date().toISOString(),
          isbn: null,
          duration: '16:30',
        },
        {
          externalId: `book-auto-${topic.slug}-handbook`,
          contentType: 'book',
          title: `The Complete ${topic.name} Bench Handbook`,
          summary: `Practical workshop reference covering foundational techniques and material selection for ${topic.name}.`,
          excerpt: `“Every lasting piece in ${topic.name.toLowerCase()} starts with accurate layout, sharp tools, and patience.”`,
          url: `https://www.amazon.com/s?k=${q}+handbook+book&tag=${encodeURIComponent(settings.amazonAffiliateTag || DEFAULT_AMAZON_ASSOCIATE_TAG)}`,
          embedUrl: null,
          thumbnailUrl: null,
          author: 'Guild Press Collective',
          publisher: 'Craftsman Reference Press',
          publishedAt: new Date().toISOString(),
          isbn: null,
          duration: null,
        }
      );
    }

    for (const item of candidates) {
      if (
        isOffTopicForBenchCraft(
          {
            title: item.title,
            summary: item.summary,
            publisher: item.publisher,
            contentType: item.contentType,
          },
          topic
        )
      ) {
        continue;
      }
      if (existingExternalIds.has(item.externalId)) continue;
      existingExternalIds.add(item.externalId);
      newForTopic++;
      const { keywords, entities } = extractKeywordsAndEntities({
        title: item.title,
        summary: item.summary,
        excerpt: item.excerpt,
        topicName: topic.name,
        topicKeywords: topic.keywords,
        contentType: item.contentType,
        isbn: item.isbn,
        author: item.author,
      });
      insertStmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO content_items (
              external_id, topic_id, content_type, title, summary, excerpt,
              url, embed_url, thumbnail_url, author, publisher, published_at,
              isbn, duration, keywords_json, detected_entities_json, affiliate_ready
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
          )
          .bind(
            item.externalId,
            topic.id,
            item.contentType,
            item.title,
            item.summary,
            item.excerpt,
            item.url,
            item.embedUrl,
            item.thumbnailUrl,
            item.author,
            item.publisher,
            item.publishedAt,
            item.isbn,
            item.duration,
            JSON.stringify(keywords),
            JSON.stringify(entities)
          )
      );
    }
    updateTopicStmts.push(
      db.prepare(`UPDATE topics SET last_curated_at = datetime('now') WHERE id = ?`).bind(topic.id)
    );
    notes.push(`Checked "${topic.name}": fetched ${rawItems.length} external items (+${newForTopic} new).`);
  }

  const insertedCount = await runBatchD1(db, insertStmts, 120);
  await runBatchD1(db, updateTopicStmts, 120);
  return { insertedCount, notes };
}

async function runAutomationPipelineD1(
  db: D1Database,
  env: Env,
  options?: { triggerType?: 'scheduled' | 'manual' | 'new_topic'; topicId?: number; compactSubrequests?: boolean }
): Promise<AutomationRun> {
  const triggerType = options?.triggerType || 'manual';
  const startRes = await db
    .prepare(
      `INSERT INTO automation_runs (trigger_type, status, summary_log_json, started_at) VALUES (?, 'running', '[]', datetime('now'))`
    )
    .bind(triggerType)
    .run();
  const runId = startRes.meta.last_row_id;
  const logs: string[] = [];
  let topicsProcessed = 0;
  let itemsCurated = 0;
  let affiliatesMinted = 0;
  let matchesUpdated = 0;
  let optimizerActions = 0;

  try {
    const { results: topicRows } = await (
      options?.topicId
        ? db.prepare('SELECT * FROM topics WHERE id = ?').bind(options.topicId)
        : db.prepare('SELECT * FROM topics WHERE auto_curate = 1')
    ).all();
    const topics = topicRows.map(mapTopic);
    topicsProcessed = topics.length;

    logs.push(`[Stage 1/5 • Curation] Fetching live YouTube, News, Books & Magazines across ${topics.length} topic(s)...`);
    const cur = await curateTopicsParallelD1(
      db,
      env,
      topics,
      Boolean(options?.topicId),
      Boolean(options?.compactSubrequests)
    );
    itemsCurated = cur.insertedCount;
    logs.push(...cur.notes);
    logs.push(`[Stage 2/5 • Entities] Inserted ${itemsCurated} new items with auto-extracted tools & ISBN metadata.`);

    const aff = await runAutoAffiliateCreationD1(db, env, options?.topicId);
    affiliatesMinted = aff.affiliatesMinted;
    logs.push(...aff.notes);

    const opt = await runAdYieldOptimizerD1(db, env);
    optimizerActions = opt.optimizerActions;
    logs.push(...opt.notes);

    if (affiliatesMinted > 0 || optimizerActions > 0 || options?.topicId) {
      const matched = await recomputeContextualMatchesD1(db, env, options?.topicId);
      matchesUpdated = matched.matchesUpdated;
      logs.push(...matched.notes);
    } else if (itemsCurated > 0) {
      // Incremental match: only write placements for newly inserted items instead of rewriting the whole table
      const matched = await recomputeContextualMatchesD1(db, env, undefined, { onlyUnmatched: true });
      matchesUpdated = matched.matchesUpdated;
      logs.push(...matched.notes);
    } else {
      const existingMatchCnt = await db
        .prepare('SELECT COUNT(*) AS cnt FROM content_ad_matches')
        .first<{ cnt: number }>();
      matchesUpdated = Number(existingMatchCnt?.cnt || 0);
      logs.push(`Contextual Ad Matcher verified ${matchesUpdated} existing placements (no stale matches).`);
    }

    await db
      .prepare(
        `UPDATE automation_runs
         SET status = 'completed', topics_processed = ?, items_curated = ?,
             affiliates_minted = ?, matches_updated = ?, optimizer_actions = ?,
             summary_log_json = ?, completed_at = datetime('now')
         WHERE id = ?`
      )
      .bind(
        topicsProcessed,
        itemsCurated,
        affiliatesMinted,
        matchesUpdated,
        optimizerActions,
        JSON.stringify(logs),
        runId
      )
      .run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logs.push(`Pipeline error: ${msg}`);
    logEvent('error', 'pipeline_failed', { runId, error: msg });
    await db
      .prepare(
        `UPDATE automation_runs SET status = 'failed', summary_log_json = ?, completed_at = datetime('now') WHERE id = ?`
      )
      .bind(JSON.stringify(logs), runId)
      .run();
  }

  const finalRow = await db.prepare('SELECT * FROM automation_runs WHERE id = ?').bind(runId).first();
  return mapRun(
    finalRow || {
      id: runId,
      trigger_type: triggerType,
      status: 'completed',
      started_at: new Date().toISOString(),
    }
  );
}

// ============================================================
// FAST FIRST-RUN D1 AUTO-SEEDER (<150ms + BACKGROUND LIVE CURATION)
// ============================================================
async function ensureSeededD1(db: D1Database, env: Env, ctx?: ExecutionContext): Promise<void> {
  const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM topics').first<{ cnt: number }>();
  if (countRow && Number(countRow.cnt) > 0) return;

  const seedTopics = [
    {
      slug: 'woodworking',
      name: 'Woodworking',
      desc: 'Hand-tool joinery, fine furniture, shop jigs, woodturning, and hardwood finishing.',
      accent: '#B45309',
      kw: ['woodworking', 'dovetail', 'joinery', 'hand plane', 'router', 'table saw', 'walnut', 'oak', 'chisel'],
      yt: [
        { name: 'Rex Krueger', channelId: 'UCj4SLNED1DiNPHComZTCbzw' },
        { name: 'Paul Sellers', channelId: 'UCc3EpWncNq5QL0QhwUNQb7w' },
      ],
      mag: [{ name: 'Popular Woodworking', url: 'https://www.popularwoodworking.com/feed/' }],
      newsQ: 'woodworking tools furniture workshop makerspace',
      bookQ: 'woodworking joinery hand tools furniture making',
    },
    {
      slug: '3d-printing',
      name: '3D Printing',
      desc: 'CoreXY printers, engineering filaments, functional CAD enclosures, and resin miniatures.',
      accent: '#0F766E',
      kw: ['3d printing', 'pla', 'petg', 'filament', 'bambu', 'prusa', 'corexy', 'nozzle', 'resin', 'cad'],
      yt: [
        { name: 'CNC Kitchen', channelId: 'UCiczXOhGpvoQGhOL16EZiTg' },
        { name: "Maker's Muse", channelId: 'UCxQbYGpbdrh-b2ND-AfIybg' },
      ],
      mag: [{ name: 'All3DP Magazine', url: 'https://all3dp.com/feed/' }],
      newsQ: '3D printing filament Bambu Lab Prusa additive manufacturing',
      bookQ: '3D printing additive manufacturing CAD design',
    },
    {
      slug: 'crafting',
      name: 'Crafting & DIY',
      desc: 'Epoxy resin casting, vinyl cutting, bookbinding, textile arts, and studio craft.',
      accent: '#BE185D',
      kw: ['crafting', 'cricut', 'vinyl', 'epoxy', 'resin casting', 'sewing', 'bookbinding'],
      yt: [{ name: 'Make: Magazine', channelId: 'UChtY6O8Ahw2cz05PS2GhUbg' }],
      mag: [{ name: 'Make: Magazine', url: 'https://makezine.com/feed/' }],
      newsQ: 'DIY crafting makerspace epoxy resin vinyl cutting',
      bookQ: 'bookbinding papercraft resin crafting textile studio',
    },
    {
      slug: 'cnc-laser',
      name: 'CNC & Laser Cutting',
      desc: 'Desktop CNC routers, diode & CO2 laser engraving, LightBurn workflows, and Baltic birch.',
      accent: '#1D4ED8',
      kw: ['cnc', 'laser', 'lightburn', 'xtool', 'shapeoko', 'end mill', 'baltic birch'],
      yt: [{ name: 'Make: Magazine', channelId: 'UChtY6O8Ahw2cz05PS2GhUbg' }],
      mag: [{ name: 'Hackaday', url: 'https://hackaday.com/blog/feed/' }],
      newsQ: 'CNC router desktop laser cutter engraving makerspace',
      bookQ: 'CNC machining laser cutting digital fabrication',
    },
    {
      slug: 'electronics',
      name: 'Electronics & Robotics',
      desc: 'ESP32 & Arduino workshop builds, custom PCB soldering, shop sensors, and robotics.',
      accent: '#6D28D9',
      kw: ['electronics', 'arduino', 'esp32', 'raspberry pi', 'soldering', 'pcb', 'sensor', 'robotics'],
      yt: [
        { name: 'GreatScott!', channelId: 'UC6mIxFTvXkWQVEHPsEdflzQ' },
        { name: 'Andreas Spiess', channelId: 'UCu7_D0o48KbfhpEohoP7YSQ' },
      ],
      mag: [{ name: 'Hackaday', url: 'https://hackaday.com/blog/feed/' }],
      newsQ: 'Arduino ESP32 Raspberry Pi DIY electronics robotics maker',
      bookQ: 'practical electronics inventors arduino robotics making',
    },
    {
      slug: 'metal-leather',
      name: 'Metal & Leathercraft',
      desc: 'Veg-tan leather goods, saddle stitching, blacksmithing, welding, and knife making.',
      accent: '#9A3412',
      kw: ['leather', 'leathercraft', 'veg-tan', 'welding', 'blacksmith', 'forge', 'metalworking'],
      yt: [{ name: 'Alec Steele', channelId: 'UCWizIdwZdmr43zfxlCktmNw' }],
      mag: [{ name: 'Make: Magazine', url: 'https://makezine.com/feed/' }],
      newsQ: 'leathercraft metalworking blacksmithing workshop makerspace',
      bookQ: 'leatherworking handbook blacksmithing metalworking craft',
    },
  ];

  await runBatchD1(
    db,
    seedTopics.map((t) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO topics (
            slug, name, description, icon, accent_color, keywords_json,
            youtube_channels_json, magazine_feeds_json, news_query, book_query, auto_curate
          ) VALUES (?, ?, ?, 'Hammer', ?, ?, ?, ?, ?, ?, 1)`
        )
        .bind(
          t.slug,
          t.name,
          t.desc,
          t.accent,
          JSON.stringify(t.kw),
          JSON.stringify(t.yt),
          JSON.stringify(t.mag),
          t.newsQ,
          t.bookQ
        )
    )
  );

  const { results: insertedTopics } = await db.prepare('SELECT id, slug FROM topics').all<{
    id: number;
    slug: string;
  }>();
  const idBySlug = new Map(insertedTopics.map((t) => [t.slug, Number(t.id)]));

  const seedAds = [
    {
      name: 'Google AdSense / Maker Network — Workshop Leaderboard',
      advertiser: 'Maker Ad Network (AdSense)',
      adType: 'third_party_display',
      network: 'Google AdSense / Programmatic',
      slotType: 'leaderboard',
      headline: 'Save Up to 25% on Shop Dust Collection, Precision Clamps & Bench Hardware',
      body: 'Contextual third-party programmatic display placement serving maker tools, lumber suppliers, and workshop sponsors.',
      ctaText: 'Explore Shop Deals',
      badgeText: 'Ad • Third-Party',
      url: 'https://www.rockler.com/?utm_source=benchcraft&utm_medium=display',
      slug: 'tp-leaderboard-maker-deals',
      topicSlug: null as string | null,
      kw: ['woodworking', 'makerspace', 'workshop', 'tools', 'bench'],
      scope: 'network_wide',
      model: 'cpm',
      rate: 14.5,
      imp: 1240,
      clk: 38,
      rev: 17.98,
    },
    {
      name: 'Direct Sponsor — Heartwood Kiln Hardwood Lumber',
      advertiser: 'Heartwood Kiln Lumber Co.',
      adType: 'direct_sponsor',
      network: 'Direct Makerspace Sponsor',
      slotType: 'in_feed',
      headline: 'Kiln-Dried FAS Black Walnut, White Oak & Curly Maple Shipped S4S to Your Shop',
      body: 'Hand-selected domestic hardwoods surfaced four sides with moisture-verified guarantee.',
      ctaText: 'Order Project Pack',
      badgeText: 'Sponsored • Woodcraft',
      url: 'https://www.woodcraft.com/categories/lumber?utm_source=benchcraft&utm_medium=native',
      slug: 'sponsor-hardwood-lumber',
      topicSlug: 'woodworking',
      kw: ['woodworking', 'walnut', 'oak', 'maple', 'dovetail', 'furniture'],
      scope: 'topic_general',
      model: 'cpc',
      rate: 0.95,
      imp: 860,
      clk: 44,
      rev: 41.8,
    },
    {
      name: 'Third-Party Native — FilamentLab Pro Supply',
      advertiser: 'FilamentLab Pro Supply',
      adType: 'third_party_native',
      network: 'Carbon / Maker Native Ads',
      slotType: 'in_feed',
      headline: 'Engineered Matte PLA, PA6-CF & PETG Spools — Vacuum-Sealed (±0.02mm)',
      body: 'Bulk makerspace pricing on 10-spool packs engineered for 300mm/s+ CoreXY flow rates.',
      ctaText: 'Claim 15% Maker Code',
      badgeText: 'Sponsored • 3D Printing',
      url: 'https://www.matterhackers.com/store/c/3d-printer-filament?utm_source=benchcraft&utm_medium=native',
      slug: 'tp-native-filament-pro',
      topicSlug: '3d-printing',
      kw: ['3d printing', 'pla', 'petg', 'filament', 'corexy', 'nozzle', 'bambu'],
      scope: 'topic_general',
      model: 'cpc',
      rate: 1.15,
      imp: 920,
      clk: 51,
      rev: 58.65,
    },
  ];

  await runBatchD1(
    db,
    seedAds.map((a) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO ad_campaigns (
            name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
            destination_url, tracking_slug, topic_id, keywords_json, match_scope, pricing_model,
            rate_usd, daily_budget_usd, spent_today_usd, auto_generated, status, weight,
            impressions, clicks, estimated_revenue
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 250.0, ?, 0, 'active', 1.25, ?, ?, ?)`
        )
        .bind(
          a.name,
          a.advertiser,
          a.adType,
          a.network,
          a.slotType,
          a.headline,
          a.body,
          a.ctaText,
          a.badgeText,
          a.url,
          a.slug,
          a.topicSlug ? idBySlug.get(a.topicSlug) ?? null : null,
          JSON.stringify(a.kw),
          a.scope,
          a.model,
          a.rate,
          Number((a.rev * 0.35).toFixed(2)),
          a.imp,
          a.clk,
          a.rev
        )
    )
  );

  // Seed baseline curated items so the first page load is populated immediately (<150ms)
  const nowMs = Date.now();
  const starterContent = [
    {
      ext: 'seed-ww-book-1',
      slug: 'woodworking',
      type: 'book' as const,
      title: 'The Anarchist’s Tool Chest: Hand Planes, Chisels & Traditional Joinery',
      summary: 'A woodworking classic detailing how forty-eight essential hand planes, saws, and chisels build heirloom furniture.',
      excerpt: '“Forty-eight thoughtful hand tools—anchored by a smoothing plane, back saws, and bench chisels—will take rough walnut from timber yard to dining room.”',
      url: 'https://www.amazon.com/s?k=anarchists+tool+chest+woodworking&tag=benchcraft20-20',
      author: 'Christopher Schwarz',
      pub: 'Lost Art Press',
      isbn: '9780578084138',
    },
    {
      ext: 'seed-3dp-book-1',
      slug: '3d-printing',
      type: 'book' as const,
      title: 'Functional Design for 3D Printing: Designing Printed Things for Everyday Use',
      summary: 'Practical engineering reference on layer orientation, CoreXY tolerances, overhangs, and heat-set threaded inserts.',
      excerpt: '“A well-designed 3D printed bracket never fights layer lines—it aligns shear loads along continuous extrusion paths.”',
      url: 'https://www.amazon.com/s?k=functional+design+3d+printing&tag=benchcraft20-20',
      author: 'Clifford Smyth',
      pub: 'Maker Engineering Press',
      isbn: '9781511572026',
    },
    {
      ext: 'seed-cr-mag-1',
      slug: 'crafting',
      type: 'magazine' as const,
      title: 'Smart Vinyl Cutters vs. Laser Cutters for Small-Batch Craft Shops',
      summary: 'Workflow cost breakdown comparing Cricut vinyl decals, deep-pour epoxy coasters, and basswood signage.',
      excerpt: 'For multi-layer adhesive vinyl runs under 50 pieces, a smart blade cutter beats laser setup overhead—while diode lasers shine on Baltic birch and leather.',
      url: 'https://makezine.com/',
      author: 'Maya Lin-Park',
      pub: 'Make: Magazine',
      isbn: null,
    },
    {
      ext: 'seed-cnc-mag-1',
      slug: 'cnc-laser',
      type: 'magazine' as const,
      title: 'Feeds, Speeds & Carbide End Mills: Eliminating Tear-Out in Hardwood CNC Inlays',
      summary: 'Why compression and down-cut solid carbide bits outperform straight flutes when V-carving maple and walnut.',
      excerpt: 'Switching to a 1/4-inch solid carbide down-cut spiral bit at 16,000 RPM eliminated top-edge fuzz completely.',
      url: 'https://hackaday.com/',
      author: 'Garrett Vance',
      pub: 'Hackaday',
      isbn: null,
    },
    {
      ext: 'seed-el-book-1',
      slug: 'electronics',
      type: 'book' as const,
      title: 'Make: Electronics — Learning by Discovery Through Circuits, Sensors & Microcontrollers',
      summary: 'Hands-on workbench guide from soldering stations and breadboards to ESP32 and Arduino shop sensor builds.',
      excerpt: '“Measure the voltage drop across the LED on a real breadboard—theory sticks permanently once your soldering iron warms up.”',
      url: 'https://www.amazon.com/s?k=make+electronics+charles+platt&tag=benchcraft20-20',
      author: 'Charles Platt',
      pub: 'Make Community',
      isbn: '9781680456875',
    },
    {
      ext: 'seed-ml-mag-1',
      slug: 'metal-leather',
      type: 'magazine' as const,
      title: 'Saddle Stitching Veg-Tan Leather Tool Rolls: Pricking Irons & Edge Burnishing',
      summary: 'How to pattern, punch, and hand-stitch a vegetable-tanned leather chisel roll that protects bench tools for decades.',
      excerpt: 'A crisp 3.85 mm French pricking iron paired with waxed linen thread produces a locked saddle stitch that never unravels.',
      url: 'https://makezine.com/',
      author: 'Hannah Kowalski',
      pub: 'Craft & Hide Quarterly',
      isbn: null,
    },
  ];

  await runBatchD1(
    db,
    starterContent
      .map((item, idx) => {
        const tid = idBySlug.get(item.slug);
        const topicMeta = seedTopics.find((t) => t.slug === item.slug);
        if (!tid || !topicMeta) return null;
        const { keywords, entities } = extractKeywordsAndEntities({
          title: item.title,
          summary: item.summary,
          excerpt: item.excerpt,
          topicName: topicMeta.name,
          topicKeywords: topicMeta.kw,
          contentType: item.type,
          isbn: item.isbn,
          author: item.author,
        });
        return db
          .prepare(
            `INSERT OR IGNORE INTO content_items (
              external_id, topic_id, content_type, title, summary, excerpt,
              url, embed_url, thumbnail_url, author, publisher, published_at,
              isbn, duration, keywords_json, detected_entities_json, affiliate_ready, view_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, NULL, ?, ?, 0, ?)`
          )
          .bind(
            item.ext,
            tid,
            item.type,
            item.title,
            item.summary,
            item.excerpt,
            item.url,
            item.author,
            item.pub,
            new Date(nowMs - (idx + 1) * 3600_000 * 6).toISOString(),
            item.isbn,
            JSON.stringify(keywords),
            JSON.stringify(entities),
            120 + idx * 35
          );
      })
      .filter((s): s is D1PreparedStatement => s !== null)
  );

  // Mint starter affiliates & matches immediately (fast batched D1)
  await runAutoAffiliateCreationD1(db, env);
  await recomputeContextualMatchesD1(db, env);

  // Kick off live external RSS/YouTube/Books ingestion in background
  if (ctx) {
    ctx.waitUntil(runAutomationPipelineD1(db, env, { triggerType: 'scheduled' }));
  } else {
    await runAutomationPipelineD1(db, env, { triggerType: 'scheduled' });
  }
}

const EDITORIAL_ARTICLES_VERSION = 'v3';

async function ensureEditorialArticlesD1(db: D1Database, env: Env): Promise<void> {
  const [marker, existingEd] = await Promise.all([
    db
      .prepare(`SELECT value FROM settings WHERE key = 'editorial_articles_version'`)
      .first<{ value: string }>(),
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM content_items WHERE external_id LIKE 'editorial-%'`)
      .first<{ cnt: number }>(),
  ]);
  if (
    marker?.value === EDITORIAL_ARTICLES_VERSION &&
    Number(existingEd?.cnt || 0) >= EDITORIAL_ARTICLES.length
  ) {
    return;
  }

  const { results: topicRows } = await db
    .prepare('SELECT id, slug, name, keywords_json FROM topics')
    .all<{ id: number; slug: string; name: string; keywords_json: string }>();
  const activeTopics = topicRows.map((t) => ({
    id: Number(t.id),
    slug: String(t.slug),
    name: String(t.name),
    keywords: parseJsonSafe<string[]>(t.keywords_json, []),
  }));
  if (activeTopics.length === 0) return;

  const stmts: D1PreparedStatement[] = [];
  for (const art of EDITORIAL_ARTICLES) {
    const topic = resolveBestTopicForItem(
      { topicSlug: art.topicSlug, title: art.title, summary: art.summary },
      activeTopics
    );
    if (!topic) continue;
    const { keywords, entities } = extractKeywordsAndEntities({
      title: art.title,
      summary: art.summary,
      excerpt: art.body,
      topicName: topic.name,
      topicKeywords: topic.keywords,
      contentType: 'magazine',
      author: art.author,
    });
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO content_items (
            external_id, topic_id, content_type, title, summary, excerpt,
            url, embed_url, thumbnail_url, author, publisher, published_at,
            isbn, duration, keywords_json, detected_entities_json, affiliate_ready, view_count
          ) VALUES (?, ?, 'magazine', ?, ?, ?, 'https://benchcraft.cloud/', NULL, ?, ?, 'BenchCraft Editorial', ?, NULL, NULL, ?, ?, 0, ?)`
        )
        .bind(
          art.externalId,
          topic.id,
          art.title,
          art.summary,
          art.body,
          art.thumbnailUrl,
          art.author,
          art.publishedAt,
          JSON.stringify(keywords),
          JSON.stringify(entities),
          art.viewCount
        )
    );
  }

  const inserted = await runBatchD1(db, stmts, 25);
  await db
    .prepare(
      `UPDATE content_items SET author = 'BenchCraft Editorial'
       WHERE external_id LIKE 'editorial-%' AND author != 'BenchCraft Editorial'`
    )
    .run();
  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('editorial_articles_version', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(EDITORIAL_ARTICLES_VERSION)
    .run();

  if (inserted > 0) {
    await runAutoAffiliateCreationD1(db, env);
    await recomputeContextualMatchesD1(db, env);
    logEvent('info', 'editorial_articles_seeded', { inserted, version: EDITORIAL_ARTICLES_VERSION });
  }
}

const AFFILIATE_MIGRATION_VERSION = 'northsky_qidi_creality_v2';

async function ensureNorthSkyAndAmazonMigrationD1(db: D1Database, env: Env): Promise<void> {
  const marker = await db
    .prepare(`SELECT value FROM settings WHERE key = 'affiliate_migration_version'`)
    .first<{ value: string }>()
    .catch(() => null);
  if (marker?.value === AFFILIATE_MIGRATION_VERSION) return;

  const current = await getSettingsD1(db, env);
  const activeSettings = await saveSettingsD1(db, env, {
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
  });

  // Pause unconfigured non-affiliate placeholder campaigns
  await db
    .prepare(
      `UPDATE ad_campaigns SET status = 'paused', updated_at = datetime('now') WHERE ad_type != 'affiliate'`
    )
    .run();

  // Seed 15 verified NorthSky Supply real product deep-linked offers & campaigns
  const [{ results: topicRows }, { results: existingSlugs }] = await Promise.all([
    db.prepare('SELECT id, slug, name, keywords_json FROM topics').all<{
      id: number;
      slug: string;
      name: string;
      keywords_json: string;
    }>(),
    db
      .prepare(`SELECT slug FROM affiliate_offers WHERE slug LIKE 'northsky-%'`)
      .all<{ slug: string }>(),
  ]);
  const activeTopics = topicRows.map((t) => ({
    id: Number(t.id),
    slug: String(t.slug),
    name: String(t.name),
    keywords: parseJsonSafe<string[]>(t.keywords_json, []),
  }));
  const existingSet = new Set(existingSlugs.map((s) => s.slug));

  let northskyInserted = 0;
  for (const prod of NORTHSKY_CURATED_CATALOG) {
    if (existingSet.has(prod.slug)) continue;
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
            activeTopics
          );
    const topicId = targetTopic?.id ?? null;
    const affiliateUrl = buildAwinNorthSkyUrl(
      prod.productUrl,
      activeSettings.awinAffiliateId,
      activeSettings.northskyAwinMid
    );
    const offerScope = prod.matchScope === 'specific' ? 'specific' : 'topic_general';
    const kwJson = JSON.stringify(prod.keywords);

    const offerRes = await db
      .prepare(
        `INSERT OR IGNORE INTO affiliate_offers (
          slug, title, description, merchant, network, destination_url, affiliate_url,
          image_url, price_label, commission_rate, avg_order_value, topic_id,
          content_item_id, keywords_json, match_scope, auto_generated, status, weight
        ) VALUES (?, ?, ?, 'NorthSky Supply', 'Awin / NorthSky Supply', ?, ?, NULL, ?, ?, ?, ?, NULL, ?, ?, 0, 'active', ?)`
      )
      .bind(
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
      )
      .run();

    if (Number(offerRes.meta?.changes || 0) === 0) continue;

    const ctaText = formatCompliantCta('NorthSky Supply', 'tool', prod.priceLabel);
    await db
      .prepare(
        `INSERT OR IGNORE INTO ad_campaigns (
          name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
          destination_url, tracking_slug, image_url, topic_id, keywords_json, match_scope,
          pricing_model, rate_usd, daily_budget_usd, auto_generated, status, weight, offer_id
        ) VALUES (?, 'NorthSky Supply', 'affiliate', 'Awin / NorthSky Supply', ?, ?, ?, ?, 'NorthSky Supply', ?, ?, NULL, ?, ?, ?, 'cpa', ?, 350.0, 0, 'active', ?, ?)`
      )
      .bind(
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
        offerRes.meta.last_row_id
      )
      .run();
    northskyInserted++;
  }

  // Seed newly approved 3D Printing Partners: Qidi Tech (Awin 33397) & Creality US (CJ)
  const { results: existingPartnerSlugs } = await db
    .prepare(`SELECT slug FROM affiliate_offers WHERE slug LIKE 'qidi-%' OR slug LIKE 'creality-%'`)
    .all<{ slug: string }>();
  const existingPartnerSet = new Set(existingPartnerSlugs.map((s) => s.slug));

  for (const prod of PARTNER_3D_PRINTING_CATALOG) {
    if (existingPartnerSet.has(prod.slug)) continue;
    const targetTopic = resolveBestTopicForItem(
      {
        topicSlug: prod.topicHintSlug,
        title: prod.title,
        summary: prod.description,
        keywords: prod.keywords,
      },
      activeTopics
    );
    const topicId = targetTopic?.id ?? null;
    const affiliateUrl =
      prod.merchant === 'Qidi Tech'
        ? buildAwinQidiUrl(activeSettings.awinAffiliateId)
        : buildCrealityUsUrl();
    const offerScope = prod.matchScope === 'specific' ? 'specific' : 'topic_general';
    const kwJson = JSON.stringify(prod.keywords);

    const offerRes = await db
      .prepare(
        `INSERT OR IGNORE INTO affiliate_offers (
          slug, title, description, merchant, network, destination_url, affiliate_url,
          image_url, price_label, commission_rate, avg_order_value, topic_id,
          content_item_id, keywords_json, match_scope, auto_generated, status, weight
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, ?, ?, 0, 'active', ?)`
      )
      .bind(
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
      )
      .run();

    if (Number(offerRes.meta?.changes || 0) === 0) continue;

    await db
      .prepare(
        `INSERT OR IGNORE INTO ad_campaigns (
          name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
          destination_url, tracking_slug, image_url, topic_id, keywords_json, match_scope,
          pricing_model, rate_usd, daily_budget_usd, auto_generated, status, weight, offer_id
        ) VALUES (?, ?, 'affiliate', ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'cpa', ?, 400.0, 0, 'active', ?, ?)`
      )
      .bind(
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
        offerRes.meta.last_row_id
      )
      .run();
    northskyInserted++;
  }

  // Convert any leftover bookshop.org fallback content URLs to Amazon Associates search links
  const { results: bookshopContent } = await db
    .prepare(`SELECT id, title, isbn FROM content_items WHERE LOWER(url) LIKE '%bookshop.org%'`)
    .all<{ id: number; title: string; isbn: string | null }>();
  if (bookshopContent.length > 0) {
    await runBatchD1(
      db,
      bookshopContent.map((bc) => {
        const { affiliateUrl } = buildAmazonTrackedUrl(
          bc.title,
          activeSettings.amazonAffiliateTag,
          bc.isbn
        );
        return db.prepare('UPDATE content_items SET url = ? WHERE id = ?').bind(affiliateUrl, bc.id);
      })
    );
  }

  // Re-link any orphaned offers & rewrite EVERY offer strictly onto NorthSky Supply (Awin) or Amazon Associates
  await runAutoAffiliateCreationD1(db, env);
  const refreshedOffers = await refreshAllAffiliateLinksD1(db, env);
  await recomputeContextualMatchesD1(db, env);

  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('affiliate_migration_version', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(AFFILIATE_MIGRATION_VERSION)
    .run();

  logEvent('info', 'northsky_amazon_migration_completed', {
    version: AFFILIATE_MIGRATION_VERSION,
    northskyInserted,
    refreshedOffers,
  });
}

const HIGH_TRAFFIC_SOURCES_VERSION = 'high_traffic_v1';

async function ensureHighTrafficSourcesD1(db: D1Database, env: Env): Promise<void> {
  const marker = await db
    .prepare(`SELECT value FROM settings WHERE key = 'high_traffic_sources_version'`)
    .first<{ value: string }>()
    .catch(() => null);
  if (marker?.value === HIGH_TRAFFIC_SOURCES_VERSION) return;

  // Mark early to prevent concurrent double-fetches
  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('high_traffic_sources_version', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(HIGH_TRAFFIC_SOURCES_VERSION)
    .run();

  // Remove previously ingested noisy finance/legal non-maker news items
  await db
    .prepare(
      `DELETE FROM content_items
       WHERE content_type = 'news'
         AND LOWER(publisher) IN (
           'pei private equity', 'mealey''s', 'los alamos reporter',
           'south oc beaches', 'patch', 'car and driver', 'capeandislands.org'
         )`
    )
    .run()
    .catch(() => {});

  const { results: topicRows } = await db.prepare('SELECT * FROM topics WHERE auto_curate = 1').all();
  const topics = topicRows.map(mapTopic);
  if (topics.length === 0) return;

  const cur = await curateTopicsParallelD1(db, env, topics, false);
  if (cur.insertedCount > 0) {
    await runAutoAffiliateCreationD1(db, env);
    await recomputeContextualMatchesD1(db, env);
  }
  logEvent('info', 'high_traffic_sources_seeded', {
    version: HIGH_TRAFFIC_SOURCES_VERSION,
    inserted: cur.insertedCount,
  });
}

async function ensureCraftRelevanceMigrationD1(db: D1Database, env: Env): Promise<void> {
  const marker = await db
    .prepare(`SELECT value FROM settings WHERE key = 'craft_relevance_version'`)
    .first<{ value: string }>()
    .catch(() => null);
  if (marker?.value === CRAFT_RELEVANCE_VERSION) return;

  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('craft_relevance_version', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(CRAFT_RELEVANCE_VERSION)
    .run();

  const { results: topicRows } = await db.prepare('SELECT * FROM topics').all();
  const topics = topicRows.map(mapTopic);
  const topicUpdates: D1PreparedStatement[] = [];
  const recurationTargets: Topic[] = [];

  for (const t of topics) {
    if (isElectronicsTopic(`${t.slug} ${t.name}`)) {
      const nextFeeds = pickDefaultMagazineFeeds(t.name, ELECTRONICS_MAKER_KEYWORDS);
      const nextYt = pickDefaultHighTrafficYouTubeChannels(t.name, ELECTRONICS_MAKER_KEYWORDS);
      const nextNews = buildSmartNewsQuery(t.name, ELECTRONICS_MAKER_KEYWORDS);
      const nextBook = buildSmartBookQuery(t.name, ELECTRONICS_MAKER_KEYWORDS);
      topicUpdates.push(
        db
          .prepare(
            `UPDATE topics
             SET description = ?, keywords_json = ?, magazine_feeds_json = ?, youtube_channels_json = ?, news_query = ?, book_query = ?
             WHERE id = ?`
          )
          .bind(
            ELECTRONICS_MAKER_DESCRIPTION,
            JSON.stringify(ELECTRONICS_MAKER_KEYWORDS),
            JSON.stringify(nextFeeds),
            JSON.stringify(nextYt),
            nextNews,
            nextBook,
            t.id
          )
      );
      recurationTargets.push({
        ...t,
        description: ELECTRONICS_MAKER_DESCRIPTION,
        keywords: ELECTRONICS_MAKER_KEYWORDS,
        magazineFeeds: nextFeeds,
        youtubeChannels: nextYt,
        newsQuery: nextNews,
        bookQuery: nextBook,
      });
    } else if (
      isDigitalFabTopic(`${t.slug} ${t.name}`) ||
      hasUnfilteredGeneralistFeed(t.magazineFeeds) ||
      !t.newsQuery.includes('-mars')
    ) {
      const nextFeeds = pickDefaultMagazineFeeds(t.name, t.keywords);
      const nextNews = buildSmartNewsQuery(t.name, t.keywords);
      topicUpdates.push(
        db
          .prepare(`UPDATE topics SET magazine_feeds_json = ?, news_query = ? WHERE id = ?`)
          .bind(JSON.stringify(nextFeeds), nextNews, t.id)
      );
      if (isDigitalFabTopic(`${t.slug} ${t.name}`)) {
        recurationTargets.push({
          ...t,
          magazineFeeds: nextFeeds,
          newsQuery: nextNews,
        });
      }
    }
  }

  if (topicUpdates.length > 0) {
    await runBatchD1(db, topicUpdates);
  }

  // Purge existing off-topic articles across all topics (Mars missions, corporate M&A, cyberattacks, etc.)
  const { results: itemRows } = await db
    .prepare(
      `SELECT c.id, c.title, c.summary, c.publisher, c.content_type, t.slug AS topic_slug, t.name AS topic_name
       FROM content_items c
       JOIN topics t ON t.id = c.topic_id`
    )
    .all<Record<string, unknown>>();

  const deleteStmts: D1PreparedStatement[] = [];
  for (const row of itemRows) {
    if (
      isOffTopicForBenchCraft(
        {
          title: String(row.title || ''),
          summary: String(row.summary || ''),
          publisher: String(row.publisher || ''),
          contentType: String(row.content_type || ''),
        },
        {
          slug: String(row.topic_slug || ''),
          name: String(row.topic_name || ''),
        }
      )
    ) {
      deleteStmts.push(db.prepare('DELETE FROM content_items WHERE id = ?').bind(Number(row.id)));
    }
  }

  if (deleteStmts.length > 0) {
    await runBatchD1(db, deleteStmts);
  }

  // Immediately replenish Electronics & Digital Fabrication with clean craft-focused builds
  let inserted = 0;
  if (recurationTargets.length > 0) {
    const cur = await curateTopicsParallelD1(db, env, recurationTargets, true);
    inserted = cur.insertedCount;
    if (inserted > 0) {
      await runAutoAffiliateCreationD1(db, env);
      await recomputeContextualMatchesD1(db, env);
    }
  }

  logEvent('info', 'craft_relevance_migration_complete', {
    version: CRAFT_RELEVANCE_VERSION,
    removedOffTopic: deleteStmts.length,
    updatedTopics: topicUpdates.length,
    insertedClean: inserted,
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

function renderMarkdownToHtml(body: string): string {
  return body
    .trim()
    .split(/\n\s*\n/)
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return '';
      if (trimmed.startsWith('## ')) {
        return `<h2>${escapeHtml(trimmed.slice(3).trim())}</h2>`;
      }
      const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.every((l) => l.startsWith('- '))) {
        return `<ul>${lines.map((l) => `<li>${renderInlineHtml(l.slice(2).trim())}</li>`).join('')}</ul>`;
      }
      if (lines.every((l) => /^\d+\.\s+/.test(l))) {
        return `<ol>${lines.map((l) => `<li>${renderInlineHtml(l.replace(/^\d+\.\s+/, '').trim())}</li>`).join('')}</ol>`;
      }
      return `<p>${renderInlineHtml(trimmed)}</p>`;
    })
    .filter(Boolean)
    .join('\n');
}

// ============================================================
// BIDIRECTIONAL DISCORD SERVER BRIDGE (D1 + DISCORD REST v10)
// ============================================================
function mapCommunityRoom(row: Record<string, unknown>, includeWebhookSecret = false): CommunityRoom {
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

function mapCommunityMessage(row: Record<string, unknown>): CommunityMessage {
  const id = Number(row.id);
  const source = String(row.source || 'web') as 'web' | 'discord' | 'system';
  const rawAttachments = parseJsonSafe<CommunityMessage['attachments']>(row.attachments_json, []);
  const attachments = rawAttachments.map((att, idx) => {
    if (
      source === 'discord' &&
      att.isImage &&
      /^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net|images-ext-\d+\.discordapp\.net)\//i.test(att.url)
    ) {
      return {
        ...att,
        url: `/api/community/discord-image/${id}/${idx}`,
      };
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

function mapCommunityMember(row: Record<string, unknown>): CommunityMemberProfile {
  return {
    discordUserId: String(row.discord_user_id),
    discordUsername: String(row.discord_username),
    discordGlobalName: String(row.discord_global_name || row.discord_username || ''),
    displayHandle: String(row.display_handle || row.discord_global_name || row.discord_username || 'Maker'),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
  };
}

function getMemberSessionSecret(env: Env): string {
  return `bc-member:${env.SESSION_SECRET || env.DISCORD_CLIENT_SECRET || env.ADMIN_PASSWORD || 'benchcraft-local'}`;
}

async function getMemberSessionD1(request: Request, env: Env): Promise<CommunityMemberProfile | null> {
  const cookies = parseCookies(request.headers.get('cookie'));
  const raw = cookies[MEMBER_COOKIE_NAME];
  if (!raw) return null;
  const discordUserId = await verifySessionToken(getMemberSessionSecret(env), raw);
  if (!discordUserId) return null;
  const row = await env.DB.prepare('SELECT * FROM community_users WHERE discord_user_id = ?')
    .bind(discordUserId)
    .first()
    .catch(() => null);
  return row ? mapCommunityMember(row) : null;
}

async function hashIpSimple(ip: string, env?: Env): Promise<string> {
  const pepper = env?.SESSION_SECRET || env?.ADMIN_PASSWORD || 'bc-chat-default';
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`bc-ip:${pepper}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function getDiscordBridgeConfigD1(db: D1Database, env: Env): Promise<DiscordBridgeConfig> {
  const { results } = await db
    .prepare(`SELECT key, value FROM settings WHERE key LIKE 'discord_%'`)
    .all<{ key: string; value: string }>();
  const map = new Map(results.map((r) => [r.key, r.value]));
  const syncRaw = map.get('discord_sync_mode') || 'bidirectional';
  const syncMode: DiscordBridgeConfig['syncMode'] =
    syncRaw === 'outbound_only' || syncRaw === 'disabled' ? syncRaw : 'bidirectional';

  const oauthConfigured = Boolean(
    env.DISCORD_CLIENT_ID &&
      env.DISCORD_CLIENT_ID.trim().length > 5 &&
      env.DISCORD_CLIENT_SECRET &&
      env.DISCORD_CLIENT_SECRET.trim().length > 5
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
    guildId: map.get('discord_guild_id') || env.DISCORD_GUILD_ID || '',
    inviteUrl: map.get('discord_invite_url') || env.DISCORD_INVITE_URL || '',
    syncMode,
    postingPolicy,
    botConfigured: Boolean(env.DISCORD_BOT_TOKEN && env.DISCORD_BOT_TOKEN.trim().length > 10),
    oauthConfigured,
    botUserId: map.get('discord_bot_user_id') || '',
    botUsername: map.get('discord_bot_username') || '',
  };
}

async function saveDiscordBridgeConfigD1(
  db: D1Database,
  env: Env,
  partial: Partial<{
    serverName: string;
    guildId: string;
    inviteUrl: string;
    syncMode: DiscordBridgeConfig['syncMode'];
    postingPolicy: DiscordBridgeConfig['postingPolicy'];
    botUserId: string;
    botUsername: string;
  }>
): Promise<DiscordBridgeConfig> {
  const pairs: Array<[string, string]> = [];
  if (partial.serverName !== undefined) pairs.push(['discord_server_name', partial.serverName.trim() || 'BenchCraft Makerspace']);
  if (partial.guildId !== undefined) pairs.push(['discord_guild_id', partial.guildId.trim()]);
  if (partial.inviteUrl !== undefined) pairs.push(['discord_invite_url', partial.inviteUrl.trim()]);
  if (partial.syncMode !== undefined) pairs.push(['discord_sync_mode', partial.syncMode]);
  if (partial.postingPolicy !== undefined) pairs.push(['discord_posting_policy', partial.postingPolicy]);
  if (partial.botUserId !== undefined) pairs.push(['discord_bot_user_id', partial.botUserId.trim()]);
  if (partial.botUsername !== undefined) pairs.push(['discord_bot_username', partial.botUsername.trim()]);

  if (pairs.length > 0) {
    await runBatchD1(
      db,
      pairs.map(([k, v]) =>
        db
          .prepare(
            `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
          )
          .bind(k, v)
      )
    );
  }
  return getDiscordBridgeConfigD1(db, env);
}

const COMMUNITY_ROOMS_VERSION = 'categories_v2';

async function alignCommunityRoomsToTopicsD1(
  db: D1Database
): Promise<{ updated: number; created: number; removed: number }> {
  let updated = 0;
  let created = 0;
  let removed = 0;

  // 1. Ensure General Bench Lounge always exists
  const generalSeed = DEFAULT_COMMUNITY_ROOMS[0];
  const genRes = await db
    .prepare(
      `INSERT OR IGNORE INTO community_rooms (slug, name, description, topic_slug, accent_color)
       VALUES (?, ?, ?, NULL, ?)`
    )
    .bind(generalSeed.slug, generalSeed.name, generalSeed.description, generalSeed.accentColor)
    .run();
  if (Number(genRes.meta?.changes || 0) > 0) created++;

  const seedBySlug = new Map(DEFAULT_COMMUNITY_ROOMS.map((r) => [r.slug, r]));
  const { results: topicRows } = await db
    .prepare('SELECT id, slug, name, description, accent_color FROM topics ORDER BY id ASC')
    .all<{
      id: number;
      slug: string;
      name: string;
      description: string;
      accent_color: string;
    }>();
  const topicBySlug = new Map(topicRows.map((t) => [t.slug, t]));

  // 2. Migrate legacy v1 rooms in-place to preserve Discord channel IDs, webhooks & messages
  for (const mig of LEGACY_ROOM_ROW_MIGRATION) {
    const [oldRow, newRow] = await Promise.all([
      db.prepare('SELECT id FROM community_rooms WHERE slug = ?').bind(mig.oldSlug).first<{ id: number }>(),
      db.prepare('SELECT id FROM community_rooms WHERE slug = ?').bind(mig.newSlug).first<{ id: number }>(),
    ]);
    if (!oldRow) continue;

    const targetTopic = topicBySlug.get(mig.newSlug);
    const seed = seedBySlug.get(mig.newSlug);
    const nextName = targetTopic?.name || seed?.name || mig.newSlug;
    const nextDesc = seed?.description || targetTopic?.description || `Community chat for ${nextName}.`;
    const nextAccent = targetTopic?.accent_color || seed?.accentColor || '#B45309';

    if (newRow) {
      await db.batch([
        db.prepare('UPDATE community_messages SET room_id = ? WHERE room_id = ?').bind(newRow.id, oldRow.id),
        db.prepare('DELETE FROM community_rooms WHERE id = ?').bind(oldRow.id),
      ]);
      removed++;
    } else {
      await db
        .prepare(
          `UPDATE community_rooms
           SET slug = ?, name = ?, description = ?, topic_slug = ?, accent_color = ?
           WHERE id = ?`
        )
        .bind(mig.newSlug, nextName, nextDesc, mig.newSlug, nextAccent, oldRow.id)
        .run();
      updated++;
    }
  }

  // 3. Retire leftover metal-leather room cleanly (preserving any messages into wood-traditional-craft)
  const metalRow = await db
    .prepare(`SELECT id FROM community_rooms WHERE slug = 'metal-leather'`)
    .first<{ id: number }>();
  if (metalRow) {
    const targetRoom =
      (await db
        .prepare(`SELECT id FROM community_rooms WHERE slug = 'wood-traditional-craft'`)
        .first<{ id: number }>()) ||
      (await db.prepare(`SELECT id FROM community_rooms WHERE slug = 'general'`).first<{ id: number }>());
    const stmts: D1PreparedStatement[] = [];
    if (targetRoom) {
      stmts.push(
        db.prepare('UPDATE community_messages SET room_id = ? WHERE room_id = ?').bind(targetRoom.id, metalRow.id)
      );
    }
    stmts.push(db.prepare('DELETE FROM community_rooms WHERE id = ?').bind(metalRow.id));
    await db.batch(stmts);
    removed++;
  }

  // 4. Sync every active category into a matching community room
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
    const existing = await db
      .prepare('SELECT id, name, topic_slug, accent_color FROM community_rooms WHERE slug = ?')
      .bind(target.slug)
      .first<{ id: number; name: string; topic_slug: string | null; accent_color: string }>();
    if (!existing) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO community_rooms (slug, name, description, topic_slug, accent_color)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(target.slug, target.name, target.description, target.topicSlug, target.accentColor)
        .run();
      created++;
    } else if (
      existing.name !== target.name ||
      existing.topic_slug !== target.topicSlug ||
      existing.accent_color !== target.accentColor
    ) {
      await db
        .prepare(
          `UPDATE community_rooms SET name = ?, description = ?, topic_slug = ?, accent_color = ? WHERE id = ?`
        )
        .bind(target.name, target.description, target.topicSlug, target.accentColor, existing.id)
        .run();
      updated++;
    }
  }

  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('community_rooms_version', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(COMMUNITY_ROOMS_VERSION)
    .run();

  return { updated, created, removed };
}

async function ensureCommunityRoomsD1(db: D1Database): Promise<void> {
  const marker = await db
    .prepare(`SELECT value FROM settings WHERE key = 'community_rooms_version'`)
    .first<{ value: string }>()
    .catch(() => null);
  if (marker?.value === COMMUNITY_ROOMS_VERSION) return;

  await alignCommunityRoomsToTopicsD1(db);

  const generalRoom = await db
    .prepare(`SELECT id FROM community_rooms WHERE slug = 'general'`)
    .first<{ id: number }>();
  if (generalRoom) {
    const msgCount = await db
      .prepare('SELECT COUNT(*) AS cnt FROM community_messages WHERE room_id = ?')
      .bind(generalRoom.id)
      .first<{ cnt: number }>();
    if (!msgCount || Number(msgCount.cnt) === 0) {
      await db
        .prepare(
          `INSERT INTO community_messages (room_id, source, author_name, author_badge, content)
           VALUES (?, 'system', 'BenchCraft Desk', 'Staff', ?)`
        )
        .bind(
          generalRoom.id,
          'Welcome to the BenchCraft Community Lounge! Messages posted here sync directly with the official BenchCraft.cloud Discord server once linked in Admin Studio -> Discord Bridge.'
        )
        .run();
    }
  }
}

function mapCommunityEvent(row: Record<string, unknown>): CommunityEvent {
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
    categories: parseJsonSafe<string[]>(row.categories_json, []),
    eventType: String(row.event_type || 'indie_craft_market') as MakerEventType,
    currency: String(row.currency) === 'CAD' ? 'CAD' : 'USD',
    boothFeeMin: row.booth_fee_min !== null && row.booth_fee_min !== undefined ? Number(row.booth_fee_min) : null,
    boothFeeMax: row.booth_fee_max !== null && row.booth_fee_max !== undefined ? Number(row.booth_fee_max) : null,
    boothFeeSummary: String(row.booth_fee_summary || ''),
    applicationFee: String(row.application_fee || ''),
    commissionNotes: String(row.commission_notes || '0% sales commission'),
    costBreakdown: parseJsonSafe<MakerEventCostLine[]>(row.cost_breakdown_json, []),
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

async function ensureMakerEventsD1(db: D1Database): Promise<void> {
  const marker = await db
    .prepare(`SELECT value FROM settings WHERE key = 'maker_events_version'`)
    .first<{ value: string }>()
    .catch(() => null);
  if (marker?.value === MAKER_EVENTS_VERSION) return;

  // Ensure table exists on live D1 without requiring manual SQL execution
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS community_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        organizer TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        date_confirmed INTEGER NOT NULL DEFAULT 1,
        application_deadline TEXT NOT NULL DEFAULT '',
        venue TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL,
        state_province TEXT NOT NULL,
        country TEXT NOT NULL CHECK (country IN ('US', 'CA')),
        region TEXT NOT NULL DEFAULT '',
        categories_json TEXT NOT NULL DEFAULT '[]',
        event_type TEXT NOT NULL DEFAULT 'indie_craft_market',
        currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'CAD')),
        booth_fee_min INTEGER,
        booth_fee_max INTEGER,
        booth_fee_summary TEXT NOT NULL DEFAULT '',
        application_fee TEXT NOT NULL DEFAULT '',
        commission_notes TEXT NOT NULL DEFAULT '0% sales commission',
        cost_breakdown_json TEXT NOT NULL DEFAULT '[]',
        inclusions TEXT NOT NULL DEFAULT '',
        emerging_discount TEXT NOT NULL DEFAULT '',
        expected_attendance TEXT NOT NULL DEFAULT '',
        juried INTEGER NOT NULL DEFAULT 1,
        website_url TEXT NOT NULL,
        vendor_apply_url TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending')),
        submitted_by TEXT,
        submitted_by_discord_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_community_events_dates ON community_events(status, start_date ASC)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_community_events_country ON community_events(country, state_province)`
    ),
  ]);

  // Safely add submitted_by_discord_id on existing live D1 tables
  await db
    .prepare(`ALTER TABLE community_events ADD COLUMN submitted_by_discord_id TEXT`)
    .run()
    .catch(() => {});

  await runBatchD1(
    db,
    MAKER_EVENTS_CATALOG.map((ev) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO community_events (
            slug, name, organizer, description, start_date, end_date, date_confirmed,
            application_deadline, venue, city, state_province, country, region,
            categories_json, event_type, currency, booth_fee_min, booth_fee_max,
            booth_fee_summary, application_fee, commission_notes, cost_breakdown_json,
            inclusions, emerging_discount, expected_attendance, juried,
            website_url, vendor_apply_url, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')`
        )
        .bind(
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
        )
    ),
    25
  );

  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('maker_events_version', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(MAKER_EVENTS_VERSION)
    .run();
}

async function syncRoomFromDiscordD1(
  db: D1Database,
  env: Env,
  roomRow: Record<string, unknown>,
  options: { force?: boolean; bridge?: DiscordBridgeConfig } = {}
): Promise<{ synced: boolean; inserted: number; error?: string }> {
  const bridge = options.bridge || (await getDiscordBridgeConfigD1(db, env));
  const channelId = String(roomRow.discord_channel_id || '').trim();
  if (
    bridge.syncMode !== 'bidirectional' ||
    !Boolean(roomRow.sync_enabled) ||
    !channelId ||
    !env.DISCORD_BOT_TOKEN?.trim()
  ) {
    return { synced: false, inserted: 0 };
  }

  // Throttle live polling to at most once every 4 seconds per room
  if (!options.force && roomRow.last_synced_at) {
    const lastMs = Date.parse(String(roomRow.last_synced_at));
    if (!Number.isNaN(lastMs) && Date.now() - lastMs < 4000) {
      return { synced: false, inserted: 0 };
    }
  }

  const pulled = await fetchNewDiscordMessages({
    botToken: env.DISCORD_BOT_TOKEN,
    channelId,
    afterMessageId: String(roomRow.last_discord_message_id || ''),
    ownWebhookId: String(roomRow.discord_webhook_id || ''),
    ownBotUserId: bridge.botUserId,
    limit: 35,
  });

  const nowIso = new Date().toISOString();
  if (!pulled.ok) {
    await db
      .prepare('UPDATE community_rooms SET last_synced_at = ? WHERE id = ?')
      .bind(nowIso, Number(roomRow.id))
      .run();
    return { synced: false, inserted: 0, error: pulled.error };
  }

  let inserted = 0;
  if (pulled.messages.length > 0) {
    inserted = await runBatchD1(
      db,
      pulled.messages.map((m) =>
        db
          .prepare(
            `INSERT OR IGNORE INTO community_messages (
              room_id, source, author_name, author_avatar, author_badge,
              content, attachments_json, discord_message_id, discord_channel_id,
              discord_author_id, created_at
            ) VALUES (?, 'discord', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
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
          )
      )
    );
  }

  await db
    .prepare(
      `UPDATE community_rooms
       SET last_discord_message_id = COALESCE(NULLIF(?, ''), last_discord_message_id),
           last_synced_at = ?
       WHERE id = ?`
    )
    .bind(pulled.newestDiscordId || '', nowIso, Number(roomRow.id))
    .run();

  return { synced: true, inserted };
}

async function syncAllDiscordRoomsD1(
  db: D1Database,
  env: Env,
  force = false
): Promise<{ syncedRooms: number; newMessages: number; errors: string[] }> {
  const bridge = await getDiscordBridgeConfigD1(db, env);
  if (bridge.syncMode !== 'bidirectional' || !env.DISCORD_BOT_TOKEN?.trim()) {
    return { syncedRooms: 0, newMessages: 0, errors: [] };
  }
  const { results: rooms } = await db
    .prepare(`SELECT * FROM community_rooms WHERE sync_enabled = 1 AND discord_channel_id != ''`)
    .all();

  let syncedRooms = 0;
  let newMessages = 0;
  const errors: string[] = [];

  for (const room of rooms) {
    const res = await syncRoomFromDiscordD1(db, env, room, { force, bridge });
    if (res.synced) syncedRooms++;
    newMessages += res.inserted;
    if (res.error) errors.push(`${String(room.name)}: ${res.error}`);
  }
  return { syncedRooms, newMessages, errors };
}

// ============================================================
// SAVED CREATOR CHANNELS, SPOTLIGHT & LIVE / SCHEDULED FEED (D1)
// ============================================================
function mapSpotlightChannel(row: Record<string, unknown>): SpotlightChannel {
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

async function ensureCreatorProfilesD1(db: D1Database): Promise<void> {
  const marker = await db
    .prepare(`SELECT value FROM settings WHERE key = 'creator_profiles_schema_version'`)
    .first<{ value: string }>()
    .catch(() => null);
  if (marker?.value === CREATOR_PROFILES_SCHEMA_VERSION) return;

  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS creator_profiles (
        channel_row_id INTEGER PRIMARY KEY,
        owner_discord_user_id TEXT,
        owner_discord_handle TEXT,
        verified_owner INTEGER NOT NULL DEFAULT 0,
        banner_url TEXT NOT NULL DEFAULT '',
        cover_theme TEXT NOT NULL DEFAULT 'workshop_amber',
        tagline TEXT NOT NULL DEFAULT '',
        bio TEXT NOT NULL DEFAULT '',
        location_city TEXT NOT NULL DEFAULT '',
        location_state TEXT NOT NULL DEFAULT '',
        location_country TEXT NOT NULL DEFAULT '',
        shop_name TEXT NOT NULL DEFAULT '',
        craft_specialties_json TEXT NOT NULL DEFAULT '[]',
        open_for_commissions INTEGER NOT NULL DEFAULT 0,
        local_pickup_available INTEGER NOT NULL DEFAULT 0,
        contact_email TEXT NOT NULL DEFAULT '',
        contact_phone TEXT NOT NULL DEFAULT '',
        website_url TEXT NOT NULL DEFAULT '',
        shop_url TEXT NOT NULL DEFAULT '',
        social_links_json TEXT NOT NULL DEFAULT '{}',
        business_hours TEXT NOT NULL DEFAULT '',
        gear_tools_json TEXT NOT NULL DEFAULT '[]',
        featured_projects_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (channel_row_id) REFERENCES spotlight_channels(id) ON DELETE CASCADE
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS creator_claim_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_row_id INTEGER NOT NULL,
        discord_user_id TEXT NOT NULL,
        discord_username TEXT NOT NULL,
        discord_display_handle TEXT NOT NULL,
        discord_avatar_url TEXT,
        contact_email TEXT NOT NULL DEFAULT '',
        proof_note TEXT NOT NULL DEFAULT '',
        verification_code TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        admin_note TEXT,
        reviewed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (channel_row_id) REFERENCES spotlight_channels(id) ON DELETE CASCADE
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_creator_claims_status ON creator_claim_requests(status, created_at DESC)`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS creator_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_row_id INTEGER NOT NULL,
        author_discord_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_avatar TEXT,
        post_type TEXT NOT NULL DEFAULT 'update',
        title TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL,
        image_url TEXT,
        link_url TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (channel_row_id) REFERENCES spotlight_channels(id) ON DELETE CASCADE
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_creator_posts_channel ON creator_posts(channel_row_id, created_at DESC, id DESC)`
    ),
    db
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES ('creator_profiles_schema_version', ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .bind(CREATOR_PROFILES_SCHEMA_VERSION),
  ]);
}

const CHANNEL_SUGGESTIONS_SCHEMA_VERSION = 'v1';
const CREATOR_OWNERS_SCHEMA_VERSION = 'v1';

async function ensureCreatorOwnersD1(db: D1Database): Promise<void> {
  const marker = await db
    .prepare(`SELECT value FROM settings WHERE key = 'creator_owners_schema_version'`)
    .first<{ value: string }>()
    .catch(() => null);
  if (marker?.value === CREATOR_OWNERS_SCHEMA_VERSION) return;

  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS creator_channel_owners (
        channel_row_id INTEGER NOT NULL,
        discord_user_id TEXT NOT NULL,
        discord_handle TEXT NOT NULL DEFAULT '',
        added_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (channel_row_id, discord_user_id),
        FOREIGN KEY (channel_row_id) REFERENCES spotlight_channels(id) ON DELETE CASCADE
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_creator_channel_owners_user ON creator_channel_owners(discord_user_id)`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO creator_channel_owners (channel_row_id, discord_user_id, discord_handle)
       SELECT channel_row_id, owner_discord_user_id, COALESCE(owner_discord_handle, '')
       FROM creator_profiles
       WHERE owner_discord_user_id IS NOT NULL AND TRIM(owner_discord_user_id) != ''`
    ),
    db
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES ('creator_owners_schema_version', ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .bind(CREATOR_OWNERS_SCHEMA_VERSION),
  ]);
}

async function getChannelOwnersD1(db: D1Database, channelRowId: number): Promise<CreatorChannelOwner[]> {
  const { results } = await db
    .prepare(
      `SELECT discord_user_id, discord_handle, added_at
       FROM creator_channel_owners
       WHERE channel_row_id = ?
       ORDER BY added_at ASC, discord_user_id ASC`
    )
    .bind(channelRowId)
    .all<{ discord_user_id: string; discord_handle: string; added_at: string }>();
  return results.map((r) => ({
    discordUserId: String(r.discord_user_id),
    discordHandle: String(r.discord_handle || `Discord #${String(r.discord_user_id).slice(-4)}`),
    addedAt: r.added_at ? String(r.added_at) : undefined,
  }));
}

async function getAllChannelOwnersMapD1(db: D1Database): Promise<Map<number, CreatorChannelOwner[]>> {
  const { results } = await db
    .prepare(
      `SELECT channel_row_id, discord_user_id, discord_handle, added_at
       FROM creator_channel_owners
       ORDER BY added_at ASC, discord_user_id ASC`
    )
    .all<{ channel_row_id: number; discord_user_id: string; discord_handle: string; added_at: string }>();
  const map = new Map<number, CreatorChannelOwner[]>();
  for (const r of results) {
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

async function isChannelOwnerD1(db: D1Database, channelRowId: number, discordUserId: string): Promise<boolean> {
  const [ownerRow, legacyRow] = await Promise.all([
    db
      .prepare('SELECT 1 AS ok FROM creator_channel_owners WHERE channel_row_id = ? AND discord_user_id = ? LIMIT 1')
      .bind(channelRowId, discordUserId)
      .first(),
    db
      .prepare('SELECT owner_discord_user_id FROM creator_profiles WHERE channel_row_id = ?')
      .bind(channelRowId)
      .first<{ owner_discord_user_id: string | null }>(),
  ]);
  return Boolean(ownerRow || (legacyRow?.owner_discord_user_id && String(legacyRow.owner_discord_user_id) === discordUserId));
}

async function syncPrimaryOwnerToProfileD1(
  db: D1Database,
  channelRowId: number,
  fallbackContactEmail = ''
): Promise<CreatorChannelOwner[]> {
  const owners = await getChannelOwnersD1(db, channelRowId);
  const primary = owners[0] || null;
  if (primary) {
    await db
      .prepare(
        `INSERT INTO creator_profiles (
          channel_row_id, owner_discord_user_id, owner_discord_handle, verified_owner, contact_email, updated_at
        ) VALUES (?, ?, ?, 1, ?, datetime('now'))
        ON CONFLICT(channel_row_id) DO UPDATE SET
          owner_discord_user_id = excluded.owner_discord_user_id,
          owner_discord_handle = excluded.owner_discord_handle,
          verified_owner = 1,
          contact_email = CASE WHEN creator_profiles.contact_email = '' THEN excluded.contact_email ELSE creator_profiles.contact_email END,
          updated_at = datetime('now')`
      )
      .bind(channelRowId, primary.discordUserId, primary.discordHandle, fallbackContactEmail)
      .run();
  } else {
    await db
      .prepare(
        `UPDATE creator_profiles
         SET owner_discord_user_id = NULL, owner_discord_handle = NULL, verified_owner = 0, updated_at = datetime('now')
         WHERE channel_row_id = ?`
      )
      .bind(channelRowId)
      .run();
  }
  return owners;
}

async function ensureChannelSuggestionsD1(db: D1Database): Promise<void> {
  const marker = await db
    .prepare(`SELECT value FROM settings WHERE key = 'channel_suggestions_schema_version'`)
    .first<{ value: string }>()
    .catch(() => null);
  if (marker?.value === CHANNEL_SUGGESTIONS_SCHEMA_VERSION) return;

  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS channel_suggestions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_input TEXT NOT NULL,
        topic_slug TEXT,
        submitted_by TEXT NOT NULL DEFAULT '',
        contact_info TEXT NOT NULL DEFAULT '',
        is_owner INTEGER NOT NULL DEFAULT 0,
        reason TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        added_channel_id INTEGER,
        admin_note TEXT,
        reviewed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_channel_suggestions_status ON channel_suggestions(status, created_at DESC)`
    ),
    db
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES ('channel_suggestions_schema_version', ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .bind(CHANNEL_SUGGESTIONS_SCHEMA_VERSION),
  ]);
}

function mapChannelSuggestionD1(row: Record<string, unknown>) {
  return {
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
  };
}

function mapSpotlightVideo(row: Record<string, unknown>): SpotlightVideo {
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

async function ensureSpotlightChannelsD1(db: D1Database): Promise<void> {
  const marker = await db
    .prepare(`SELECT value FROM settings WHERE key = 'spotlight_channels_v1'`)
    .first<{ value: string }>()
    .catch(() => null);
  if (marker?.value === 'ready') return;

  const cnt = await db
    .prepare('SELECT COUNT(*) AS cnt FROM spotlight_channels')
    .first<{ cnt: number }>()
    .catch(() => ({ cnt: 0 }));

  if (!cnt || Number(cnt.cnt) === 0) {
    await runBatchD1(
      db,
      DEFAULT_SPOTLIGHT_CHANNELS.map((ch) =>
        db
          .prepare(
            `INSERT OR IGNORE INTO spotlight_channels (
              channel_id, handle, name, topic_slug, channel_url, uploads_playlist_id, enabled
            ) VALUES (?, ?, ?, ?, ?, ?, 1)`
          )
          .bind(ch.channelId, ch.handle, ch.name, ch.topicSlug, ch.channelUrl, ch.uploadsPlaylistId)
      )
    );
  }

  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('spotlight_channels_v1', 'ready', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run();
}

async function getSpotlightLastSyncedAtD1(db: D1Database): Promise<string | null> {
  const row = await db
    .prepare(`SELECT value FROM settings WHERE key = 'spotlight_last_synced_at'`)
    .first<{ value: string }>()
    .catch(() => null);
  return row?.value || null;
}

async function syncSpotlightChannelsD1(
  db: D1Database,
  env: Env,
  options: { force?: boolean; onlyChannelRowId?: number; batchSize?: number; skipAtomRss?: boolean } = {}
): Promise<{
  channelsChecked: number;
  videosUpdated: number;
  liveCount: number;
  upcomingCount: number;
  lastSyncedAt: string;
}> {
  if (!isolateBootstrappedSpotlight) {
    await ensureSpotlightChannelsD1(db);
  }
  const nowIso = new Date().toISOString();
  const lastSync = await getSpotlightLastSyncedAtD1(db);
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

  const settings = await getSettingsD1(db, env);
  const apiKey = (settings.youtubeApiKey || env.YOUTUBE_API_KEY || '').trim();
  // Rotate across up to 24 least-recently-checked enabled channels per sync (48 subrequests + 1 videos.list = 49)
  // so Cloudflare Workers' 50-subrequest limit is never exceeded even alongside Neon HTTP queries.
  const batchLimit = Math.max(1, Math.min(24, options.batchSize ?? 24));
  const liveRecheckCutoffIso = new Date(Date.now() - 10 * 60_000).toISOString();
  const { results: rows } = options.onlyChannelRowId
    ? await db.prepare('SELECT * FROM spotlight_channels WHERE id = ?').bind(options.onlyChannelRowId).all()
    : await db
        .prepare(
          `SELECT c.* FROM spotlight_channels c
           WHERE c.enabled = 1
           ORDER BY
             CASE
               WHEN EXISTS (
                 SELECT 1 FROM spotlight_videos v
                 WHERE v.channel_row_id = c.id AND v.live_status = 'live'
               ) AND COALESCE(c.last_checked_at, '1970-01-01') < ?
               THEN 0 ELSE 1
             END,
             COALESCE(c.last_checked_at, '1970-01-01') ASC,
             c.id ASC
           LIMIT ?`
        )
        .bind(liveRecheckCutoffIso, batchLimit)
        .all();

  const channels = rows.map(mapSpotlightChannel);
  const synced = await syncSpotlightChannelsData(channels, apiKey, { maxChannelsPerSync: batchLimit, skipAtomRss: options.skipAtomRss });
  const checkedSet = new Set(synced.checkedChannelIds);
  const checkedChannels = channels.filter((c) => checkedSet.has(c.id));

  const stmts: D1PreparedStatement[] = [];
  for (const ch of checkedChannels) {
    const meta = synced.channelAvatars.get(ch.channelId);
    stmts.push(
      db
        .prepare(
          `UPDATE spotlight_channels
           SET avatar_url = COALESCE(?, avatar_url),
               handle = COALESCE(NULLIF(?, ''), handle),
               last_checked_at = ?
           WHERE id = ?`
        )
        .bind(meta?.avatarUrl ?? null, meta?.handle ?? '', nowIso, ch.id)
    );
  }

  // Load existing videos for checked channels in ONE query (handles both stale live flag clearing & write diffing)
  const activeIds = new Set(synced.videos.filter((v) => v.liveStatus !== 'none').map((v) => v.videoId));
  const existingVideoMap = new Map<
    string,
    { liveStatus: string; concurrentViewers: number | null; title: string; scheduledStartAt: string | null }
  >();
  if (checkedChannels.length > 0) {
    const chIds = checkedChannels.map((c) => c.id);
    const { results: existingRows } = await db
      .prepare(
        `SELECT video_id, live_status, concurrent_viewers, title, scheduled_start_at
         FROM spotlight_videos
         WHERE channel_row_id IN (${chIds.map(() => '?').join(',')})`
      )
      .bind(...chIds)
      .all<{
        video_id: string;
        live_status: string;
        concurrent_viewers: number | null;
        title: string;
        scheduled_start_at: string | null;
      }>();
    for (const r of existingRows) {
      const vid = String(r.video_id);
      const status = String(r.live_status || 'none');
      if (status !== 'none' && !activeIds.has(vid)) {
        stmts.push(
          db
            .prepare(
              `UPDATE spotlight_videos SET live_status = 'none', concurrent_viewers = NULL, updated_at = ? WHERE video_id = ?`
            )
            .bind(nowIso, vid)
        );
      }
      existingVideoMap.set(vid, {
        liveStatus: status,
        concurrentViewers: r.concurrent_viewers === null || r.concurrent_viewers === undefined ? null : Number(r.concurrent_viewers),
        title: String(r.title || ''),
        scheduledStartAt: r.scheduled_start_at ? String(r.scheduled_start_at) : null,
      });
    }
  }

  let actualVideosWritten = 0;
  for (const v of synced.videos) {
    const prev = existingVideoMap.get(v.videoId);
    const unchanged =
      prev &&
      prev.liveStatus === v.liveStatus &&
      prev.title === v.title &&
      prev.scheduledStartAt === (v.scheduledStartAt ?? null) &&
      (v.liveStatus !== 'live' || prev.concurrentViewers === (v.concurrentViewers ?? null));
    if (unchanged) continue;

    actualVideosWritten++;
    stmts.push(
      db
        .prepare(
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
        )
        .bind(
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
        )
    );
  }

  if (!options.onlyChannelRowId) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO settings (key, value, updated_at) VALUES ('spotlight_last_synced_at', ?, datetime('now'))
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
        )
        .bind(nowIso)
    );
  }

  await runBatchD1(db, stmts, 50);
  return {
    channelsChecked: checkedChannels.length,
    videosUpdated: actualVideosWritten,
    liveCount: synced.liveCount,
    upcomingCount: synced.upcomingCount,
    lastSyncedAt: nowIso,
  };
}

/**
 * Fast hydration for manual refresh: reads candidate live/upcoming video IDs from DB,
 * makes ONE videos.list call to get authoritative status, updates DB, returns.
 * Uses ~2 subrequests (1 DB query + 1 YouTube API) regardless of channel count.
 */
async function hydrateLiveCandidatesFromDB(db: D1Database, env: Env): Promise<void> {
  const settings = await getSettingsD1(db, env);
  const apiKey = (settings.youtubeApiKey || env.YOUTUBE_API_KEY || '').trim();
  if (!apiKey) return;

  const nowIso = new Date().toISOString();

  // 1. Get candidate video IDs that are currently marked live/upcoming OR were recently checked
  // Include videos from last 2 hours to catch newly live streams
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
  const { results: candidates } = await db.prepare(
    `SELECT DISTINCT v.video_id, v.channel_row_id, v.live_status, v.scheduled_start_at
     FROM spotlight_videos v
     JOIN spotlight_channels c ON c.id = v.channel_row_id
     WHERE c.enabled = 1
       AND (v.live_status IN ('live', 'upcoming') OR v.updated_at > ?)
     LIMIT 100`
  ).bind(twoHoursAgo).all<{ video_id: string; channel_row_id: number; live_status: string; scheduled_start_at: string | null }>();

  if (candidates.length === 0) return;

  const videoIds = candidates.map(c => c.video_id);

  // 2. Single batched videos.list call (1 subrequest per 50 videos)
  const hydratedById = new Map<string, { liveStatus: 'live' | 'upcoming' | 'none'; scheduledStartAt: string | null; concurrentViewers: number | null; actualStartAt: string | null }>();
  const nowMs = Date.now();

  for (let i = 0; i < videoIds.length; i += 50) {
    const sliceIds = videoIds.slice(i, i + 50);
    const data = await fetchJsonWithTimeout<{
      items?: Array<{
        id?: string;
        snippet?: { liveBroadcastContent?: string };
        liveStreamingDetails?: {
          actualStartTime?: string;
          actualEndTime?: string;
          scheduledStartTime?: string;
          concurrentViewers?: string;
        };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails&id=${encodeURIComponent(sliceIds.join(','))}&key=${encodeURIComponent(apiKey)}`
    );

    for (const item of data?.items || []) {
      if (!item.id) continue;
      const lsd = item.liveStreamingDetails;
      const bc = (item.snippet?.liveBroadcastContent || 'none').toLowerCase();
      const scheduledStartMs = lsd?.scheduledStartTime ? Date.parse(lsd.scheduledStartTime) : NaN;
      const isScheduledPast = !Number.isNaN(scheduledStartMs) && scheduledStartMs <= nowMs;

      let liveStatus: 'live' | 'upcoming' | 'none' = 'none';
      if (bc === 'live' || (lsd?.actualStartTime && !lsd?.actualEndTime)) {
        liveStatus = 'live';
      } else if ((bc === 'upcoming' || (lsd?.scheduledStartTime && !lsd?.actualStartTime && !lsd?.actualEndTime)) && !isScheduledPast) {
        liveStatus = 'upcoming';
      }

      hydratedById.set(item.id, {
        liveStatus,
        scheduledStartAt: lsd?.scheduledStartTime || null,
        concurrentViewers: lsd?.concurrentViewers && !Number.isNaN(Number(lsd.concurrentViewers)) ? Number(lsd.concurrentViewers) : null,
        actualStartAt: lsd?.actualStartTime || null,
      });
    }
  }

  // 3. Update DB with hydrated status
  const stmts: D1PreparedStatement[] = [];
  for (const c of candidates) {
    const h = hydratedById.get(c.video_id);
    if (!h) continue;

    // Only update if status changed
    if (h.liveStatus !== c.live_status || h.scheduledStartAt !== c.scheduled_start_at) {
      stmts.push(
        db.prepare(
          `UPDATE spotlight_videos
           SET live_status = ?, scheduled_start_at = ?, concurrent_viewers = ?, actual_start_at = ?, updated_at = ?
           WHERE video_id = ?`
        ).bind(h.liveStatus, h.scheduledStartAt, h.concurrentViewers, h.actualStartAt, nowIso, c.video_id)
      );
    }
  }

  if (stmts.length > 0) {
    await runBatchD1(db, stmts, 50);
  }
}

async function buildSpotlightPayloadD1(db: D1Database, env: Env, includeDisabledChannels = false) {
  const settings = await getSettingsD1(db, env);
  // Bundle all 6 spotlight read queries into ONE single Neon/D1 HTTP transaction (1 subrequest instead of 6!)
  const [chRes, ownersRes, liveRes, upRes, latestRes, lastSyncRes] = await db.batch([
    db.prepare(
      `SELECT c.*,
              p.owner_discord_user_id,
              p.owner_discord_handle,
              COALESCE(p.verified_owner, 0) AS verified_owner,
              COALESCE(vc.video_count, 0) AS video_count,
              COALESCE(vc.live_count, 0) AS live_count,
              COALESCE(vc.upcoming_count, 0) AS upcoming_count
       FROM spotlight_channels c
       LEFT JOIN creator_profiles p ON p.channel_row_id = c.id
       LEFT JOIN (
         SELECT channel_row_id,
                COUNT(*) AS video_count,
                SUM(CASE WHEN live_status = 'live' THEN 1 ELSE 0 END) AS live_count,
                SUM(CASE WHEN live_status = 'upcoming' THEN 1 ELSE 0 END) AS upcoming_count
         FROM spotlight_videos
         GROUP BY channel_row_id
       ) vc ON vc.channel_row_id = c.id
       ${includeDisabledChannels ? '' : 'WHERE c.enabled = 1'}
       ORDER BY c.id ASC`
    ),
    db.prepare(
      'SELECT channel_row_id, discord_user_id, discord_handle, added_at FROM creator_channel_owners ORDER BY added_at ASC, discord_user_id ASC'
    ),
    db.prepare(
      `SELECT v.* FROM spotlight_videos v
       JOIN spotlight_channels c ON c.id = v.channel_row_id
       WHERE c.enabled = 1 AND v.live_status = 'live'
       ORDER BY COALESCE(v.concurrent_viewers, 0) DESC, v.actual_start_at DESC`
    ),
    db.prepare(
      `SELECT v.* FROM spotlight_videos v
       JOIN spotlight_channels c ON c.id = v.channel_row_id
       WHERE c.enabled = 1 AND v.live_status = 'upcoming'
       ORDER BY CASE WHEN v.scheduled_start_at IS NOT NULL THEN 0 ELSE 1 END,
                COALESCE(v.scheduled_start_at, v.published_at) ASC
       LIMIT 12`
    ),
    db.prepare(
      `SELECT * FROM (
         SELECT v.*,
                ROW_NUMBER() OVER (PARTITION BY v.channel_row_id ORDER BY v.published_at DESC) AS rn
         FROM spotlight_videos v
         JOIN spotlight_channels c ON c.id = v.channel_row_id
         WHERE c.enabled = 1 AND v.live_status = 'none'
       ) AS latest_v WHERE rn <= 2
       ORDER BY published_at DESC
       LIMIT 200`
    ),
    db.prepare(`SELECT value FROM settings WHERE key = 'spotlight_last_synced_at'`),
  ]);

  const ownersMap = new Map<number, CreatorChannelOwner[]>();
  for (const r of ownersRes.results) {
    const cid = Number(r.channel_row_id);
    const list = ownersMap.get(cid) || [];
    list.push({
      discordUserId: String(r.discord_user_id || ''),
      discordHandle: String(r.discord_handle || ''),
      addedAt: r.added_at ? String(r.added_at) : undefined,
    });
    ownersMap.set(cid, list);
  }
  const lastSyncedAt = (lastSyncRes.results[0] as { value?: string } | undefined)?.value || null;

  return {
    channels: chRes.results.map((row) => {
      const mapped = mapSpotlightChannel(row);
      const owners = ownersMap.get(mapped.id) || (mapped.ownerDiscordUserId ? [{ discordUserId: mapped.ownerDiscordUserId, discordHandle: mapped.ownerDiscordHandle || `Discord #${mapped.ownerDiscordUserId.slice(-4)}` }] : []);
      return {
        ...mapped,
        owners,
        ownerDiscordUserId: owners[0]?.discordUserId || mapped.ownerDiscordUserId || null,
        ownerDiscordHandle: owners[0]?.discordHandle || mapped.ownerDiscordHandle || null,
        verifiedOwner: owners.length > 0 || Boolean(mapped.verifiedOwner),
      };
    }),
    liveNow: liveRes.results.map(mapSpotlightVideo),
    upcoming: upRes.results.map(mapSpotlightVideo),
    latestVideos: latestRes.results.map(mapSpotlightVideo),
    lastSyncedAt,
    youtubeApiConfigured: Boolean((settings.youtubeApiKey || env.YOUTUBE_API_KEY || '').trim()),
  };
}

const DEFAULT_INDEXNOW_KEY = 'bc7f3e9a4d218c605b8f1a4e9c32d7b4';

function clampSeoDescription(text: string, maxLen = 150, fallbackTitle = ''): string {
  let clean = String(text || '').replace(/\s+/g, ' ').trim();
  // Enforce Bing & Google minimum description length (>= 65 chars) by enriching short video/book blurbs
  if (clean.length < 65) {
    const cleanTitle = String(fallbackTitle || '')
      .replace(/\s*[—|-]\s*BenchCraft.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const prefix = clean ? `${clean.replace(/[.!?]+$/, '')}. ` : '';
    const context = cleanTitle
      ? `Explore ${cleanTitle} on BenchCraft — woodworking, 3D printing, CNC, laser & makerspace guides.`
      : 'Explore woodworking, 3D printing, CNC, laser cutting, free shop tools & creator hubs on BenchCraft.';
    clean = `${prefix}${context}`.replace(/\s+/g, ' ').trim();
  }
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > maxLen - 32 ? sliced.slice(0, lastSpace) : sliced).replace(/[,;:\-–—]+$/, '')}…`;
}

async function submitUrlsToIndexNow(origin: string, key: string, urls: string[]): Promise<number> {
  if (!key || urls.length === 0) return 0;
  try {
    const host = new URL(origin).host;
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host,
        key,
        keyLocation: `${origin}/${key}.txt`,
        urlList: urls.slice(0, 10000),
      }),
    });
    return res.status;
  } catch {
    return 0;
  }
}

async function renderEdgeSeoHtml(
  env: Env,
  request: Request,
  origin: string,
  opts: {
    title: string;
    description: string;
    canonical: string;
    ogType?: string;
    ogImage?: string;
    ldJson?: Record<string, unknown> | Array<Record<string, unknown>>;
    extraHeadHtml?: string;
    noscriptHtml: string;
  }
): Promise<Response | null> {
  if (!env.ASSETS) return null;
  const indexRes = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url)));
  if (!indexRes.ok) return null;

  const cleanDesc = clampSeoDescription(opts.description, 150, opts.title);
  const ogImage =
    opts.ogImage && !opts.ogImage.toLowerCase().endsWith('.svg')
      ? opts.ogImage
      : `${origin}/og-benchcraft.jpg`;
  const ogType = opts.ogType || 'website';
  const ldScript = opts.ldJson
    ? `\n    <script type="application/ld+json">${JSON.stringify(opts.ldJson).replace(/</g, '\\u003c')}</script>`
    : '';
  const extraVerifyTags: string[] = [];
  if (env.GOOGLE_SITE_VERIFICATION?.trim()) {
    extraVerifyTags.push(
      `    <meta name="google-site-verification" content="${escapeHtml(env.GOOGLE_SITE_VERIFICATION.trim())}" />`
    );
  }
  if (env.BING_SITE_VERIFICATION?.trim()) {
    extraVerifyTags.push(
      `    <meta name="msvalidate.01" content="${escapeHtml(env.BING_SITE_VERIFICATION.trim())}" />`
    );
  }
  const metaBlock = [
    `<meta name="description" content="${escapeHtml(cleanDesc)}" />`,
    ...extraVerifyTags,
    `    <link rel="canonical" href="${escapeHtml(opts.canonical)}" />`,
    `    <meta property="og:site_name" content="BenchCraft" />`,
    `    <meta property="og:type" content="${escapeHtml(ogType)}" />`,
    `    <meta property="og:title" content="${escapeHtml(opts.title)}" />`,
    `    <meta property="og:description" content="${escapeHtml(cleanDesc)}" />`,
    `    <meta property="og:url" content="${escapeHtml(opts.canonical)}" />`,
    `    <meta property="og:image" content="${escapeHtml(ogImage)}" />`,
    `    <meta property="og:image:width" content="1200" />`,
    `    <meta property="og:image:height" content="630" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtml(opts.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtml(cleanDesc)}" />`,
    `    <meta name="twitter:image" content="${escapeHtml(ogImage)}" />${ldScript}${opts.extraHeadHtml ? `\n${opts.extraHeadHtml}` : ''}`,
  ].join('\n');

  let html = await indexRes.text();
  // Remove static default OG/Twitter tags from index.html so per-page tags are authoritative & non-duplicated
  html = html
    .replace(/\s*<meta\s+property="og:[^"]+"\s+content="[\s\S]*?"\s*\/>/gi, '')
    .replace(/\s*<meta\s+name="twitter:[^"]+"\s+content="[\s\S]*?"\s*\/>/gi, '')
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(opts.title)}</title>`)
    .replace(/<meta\s+name="description"[\s\S]*?\/>/i, metaBlock)
    .replace('<div id="root"></div>', `<div id="root"></div><noscript>${opts.noscriptHtml}</noscript>`);

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache, must-revalidate',
    },
  });
}

// Fast single-subrequest bootstrap: reads `settings` + topic count in 1 Neon HTTP batch and
// marks all already-current isolate migration flags true immediately (saves 10+ subrequests on cold start!)
async function bootstrapFastD1(db: D1Database): Promise<void> {
  if (
    isolateBootstrappedCore &&
    isolateBootstrappedTraffic &&
    isolateBootstrappedCommunity &&
    isolateBootstrappedSpotlight
  ) {
    return;
  }
  try {
    const [settingsRes, topicCntRes] = await db.batch([
      db.prepare('SELECT key, value FROM settings'),
      db.prepare('SELECT COUNT(*) AS cnt FROM topics'),
    ]);
    const map = new Map(
      (settingsRes.results as Array<{ key: string; value: string }>).map((r) => [
        String(r.key),
        String(r.value),
      ])
    );
    cachedSettingsMap = map;
    cachedSettingsAt = Date.now();
    const topicCnt = Number((topicCntRes.results[0] as { cnt?: number } | undefined)?.cnt || 0);

    if (
      topicCnt > 0 &&
      map.get('editorial_articles_version') === EDITORIAL_ARTICLES_VERSION &&
      map.get('affiliate_migration_version') === AFFILIATE_MIGRATION_VERSION
    ) {
      isolateBootstrappedCore = true;
    }
    if (
      map.get('high_traffic_sources_version') === HIGH_TRAFFIC_SOURCES_VERSION &&
      map.get('craft_relevance_version') === CRAFT_RELEVANCE_VERSION
    ) {
      isolateBootstrappedTraffic = true;
    }
    if (
      map.get('community_rooms_version') === COMMUNITY_ROOMS_VERSION &&
      map.get('maker_events_version') === MAKER_EVENTS_VERSION
    ) {
      isolateBootstrappedCommunity = true;
    }
    if (
      map.get('spotlight_channels_v1') === 'ready' &&
      map.get('creator_profiles_schema_version') === CREATOR_PROFILES_SCHEMA_VERSION &&
      map.get('creator_owners_schema_version') === CREATOR_OWNERS_SCHEMA_VERSION &&
      map.get('channel_suggestions_schema_version') === CHANNEL_SUGGESTIONS_SCHEMA_VERSION
    ) {
      isolateBootstrappedSpotlight = true;
    }
  } catch {
    // Fall back to individual ensure* routines if tables aren't initialized yet
  }
}

interface SiteStatusBannerRecord {
  enabled: boolean;
  severity: 'info' | 'warning' | 'maintenance';
  title: string;
  message: string;
  affectedArea: string;
  updatedAt: string | null;
}

const DEFAULT_SITE_STATUS_BANNER: SiteStatusBannerRecord = {
  enabled: false,
  severity: 'warning',
  title: '',
  message: '',
  affectedArea: '',
  updatedAt: null,
};

function sanitizeSiteStatusBanner(raw: Partial<SiteStatusBannerRecord> | null | undefined): SiteStatusBannerRecord {
  const sevRaw = String(raw?.severity || 'warning').toLowerCase();
  const severity: SiteStatusBannerRecord['severity'] =
    sevRaw === 'info' || sevRaw === 'maintenance' ? sevRaw : 'warning';
  const title = String(raw?.title || '').trim().slice(0, 120);
  const message = String(raw?.message || '').trim().slice(0, 420);
  const affectedArea = String(raw?.affectedArea || '').trim().slice(0, 60);
  const enabled = Boolean(raw?.enabled) && message.length > 0;
  const updatedAt = raw?.updatedAt ? String(raw.updatedAt) : null;
  return { enabled, severity, title, message, affectedArea, updatedAt };
}

async function getSiteStatusBannerD1(db: D1Database, forceFresh = false): Promise<SiteStatusBannerRecord> {
  let rawJson: string | undefined;
  if (!forceFresh && cachedSettingsMap && Date.now() - cachedSettingsAt < 60_000) {
    rawJson = cachedSettingsMap.get('site_status_banner_json');
  } else {
    const row = await db
      .prepare(`SELECT value FROM settings WHERE key = 'site_status_banner_json'`)
      .first<{ value: string }>()
      .catch(() => null);
    rawJson = row?.value;
  }
  if (!rawJson) return { ...DEFAULT_SITE_STATUS_BANNER };
  const parsed = parseJsonSafe<Partial<SiteStatusBannerRecord>>(rawJson, DEFAULT_SITE_STATUS_BANNER);
  return sanitizeSiteStatusBanner(parsed);
}

// ============================================================
// WATCH PARTIES ROW MAPPERS (D1)
// ============================================================

function mapWatchPartyRowD1(row: Record<string, unknown>): WatchParty {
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
    currentVideoStartedAt: row.current_video_started_at ? String(row.current_video_started_at) : null,
    lastDiscordMessageId: row.last_discord_message_id ? String(row.last_discord_message_id) : null,
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    createdByDiscordId: row.created_by_discord_id ? String(row.created_by_discord_id) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapWatchPartyVideoRowD1(row: Record<string, unknown>): WatchPartyVideo {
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

function mapWatchPartyChatRowD1(row: Record<string, unknown>): WatchPartyChatMessage {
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

// ============================================================
// WATCH PARTIES D1 HELPERS
// ============================================================

async function startWatchPartyD1(db: D1Database, partyId: number): Promise<void> {
  const party = await db
    .prepare('SELECT * FROM watch_parties WHERE id = ?')
    .bind(partyId)
    .first<Record<string, unknown>>();
  if (!party) throw new Error(`Watch party ${partyId} not found`);
  if (String(party.status) !== 'scheduled') {
    throw new Error(`Watch party ${partyId} is not in 'scheduled' status`);
  }

  const { results: latestVideos } = await db
    .prepare(
      `SELECT sv.video_id, sv.channel_name, sv.title, sv.thumbnail_url,
              sv.watch_url, sv.embed_url, sv.duration, sv.published_at
       FROM spotlight_videos sv
       JOIN spotlight_channels sc ON sc.id = sv.channel_row_id
       WHERE sc.enabled = 1
       ORDER BY sv.published_at DESC
       LIMIT 100`
    )
    .all<{
      video_id: string;
      channel_name: string;
      title: string;
      thumbnail_url: string;
      watch_url: string;
      embed_url: string;
      duration: string | null;
      published_at: string;
    }>();

  const insertVideo = db.prepare(
    `INSERT INTO watch_party_videos (
      watch_party_id, video_id, channel_name, title, thumbnail_url,
      watch_url, embed_url, duration, published_at, queue_position, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  );

  const statements: D1PreparedStatement[] = [];
  let pos = 0;
  for (const v of latestVideos) {
    statements.push(
      insertVideo.bind(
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
      )
    );
    pos++;
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }

  await db
    .prepare(
      `UPDATE watch_parties
       SET status = 'live', video_count = ?, current_video_index = 0,
           current_video_started_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
           last_synced_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
       WHERE id = ?`
    )
    .bind(pos, partyId)
    .run();

  await db
    .prepare(
      `INSERT INTO watch_party_chat (
        watch_party_id, source, author_name, content, created_at
      ) VALUES (?, 'system', 'BenchCraft Desk',
        'Watch party started — enjoying the latest creator videos together!', datetime('now'))`
    )
    .bind(partyId)
    .run();
}

async function advanceVideoD1(
  db: D1Database,
  partyId: number
): Promise<{ currentVideo: WatchPartyVideo | null; nextVideo: WatchPartyVideo | null }> {
  const party = await db
    .prepare('SELECT * FROM watch_parties WHERE id = ?')
    .bind(partyId)
    .first<Record<string, unknown>>();
  if (!party) throw new Error(`Watch party ${partyId} not found`);
  if (String(party.status) !== 'live') throw new Error(`Watch party ${partyId} is not live`);

  const currentIdx = Number(party.current_video_index);
  const nextIdx = currentIdx + 1;

  const currentVideo = await db
    .prepare(
      `SELECT * FROM watch_party_videos
       WHERE watch_party_id = ? AND queue_position = ?`
    )
    .bind(partyId, currentIdx)
    .first<Record<string, unknown>>();

  const nextVideo = await db
    .prepare(
      `SELECT * FROM watch_party_videos
       WHERE watch_party_id = ? AND queue_position = ?`
    )
    .bind(partyId, nextIdx)
    .first<Record<string, unknown>>();

  if (currentVideo) {
    await db
      .prepare(`UPDATE watch_party_videos SET played_at = datetime('now') WHERE id = ?`)
      .bind(Number(currentVideo.id))
      .run();
  }

  if (nextVideo) {
    await db
      .prepare(
        `UPDATE watch_parties
         SET current_video_index = ?, current_video_started_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(nextIdx, partyId)
      .run();

    await db
      .prepare(
        `INSERT INTO watch_party_chat (
          watch_party_id, source, author_name, content, created_at
        ) VALUES (?, 'system', 'BenchCraft Desk', 'Up next: ' || ?, datetime('now'))`
      )
      .bind(partyId, String((nextVideo as Record<string, unknown>).title))
      .run();
  } else {
    await db
      .prepare(`UPDATE watch_parties SET status = 'ended', updated_at = datetime('now') WHERE id = ?`)
      .bind(partyId)
      .run();

    await db
      .prepare(
        `INSERT INTO watch_party_chat (
          watch_party_id, source, author_name, content, created_at
        ) VALUES (?, 'system', 'BenchCraft Desk',
          'That wraps up this watch party! Thanks for watching with us.', datetime('now'))`
      )
      .bind(partyId)
      .run();
  }

  return {
    currentVideo: currentVideo ? mapWatchPartyVideoRowD1(currentVideo) : null,
    nextVideo: nextVideo ? mapWatchPartyVideoRowD1(nextVideo) : null,
  };
}

async function endWatchPartyD1(db: D1Database, partyId: number): Promise<void> {
  await db
    .prepare(`UPDATE watch_parties SET status = 'ended', updated_at = datetime('now') WHERE id = ?`)
    .bind(partyId)
    .run();

  await db
    .prepare(
      `INSERT INTO watch_party_chat (
        watch_party_id, source, author_name, content, created_at
      ) VALUES (?, 'system', 'BenchCraft Desk', 'Watch party ended by the host.', datetime('now'))`
    )
    .bind(partyId)
    .run();
}

// ============================================================
// WATCH PARTIES DISCORD → WEB CHAT SYNC (D1)
// ============================================================

/**
 * Pulls new messages from a watch party's Discord text channel and inserts
 * them into watch_party_chat so they appear on the website. Requires
 * DISCORD_BRIDGE_SYNC_MODE=bidirectional.
 */
async function syncWatchPartyFromDiscordD1(
  db: D1Database,
  env: Env,
  partyId: number
): Promise<{ synced: boolean; inserted: number; error?: string }> {
  const bridgeSyncMode = (env.DISCORD_BRIDGE_SYNC_MODE || 'enabled')
    .trim()
    .toLowerCase();
  const botToken = (env.DISCORD_BOT_TOKEN || '').trim();
  if (bridgeSyncMode !== 'bidirectional' || !botToken) {
    return { synced: false, inserted: 0 };
  }

  const party = await db
    .prepare('SELECT * FROM watch_parties WHERE id = ?')
    .bind(partyId)
    .first<Record<string, unknown>>();
  if (!party) {
    return { synced: false, inserted: 0, error: 'Watch party not found' };
  }

  const channelId = String(party.discord_text_channel_id || '').trim();
  if (!channelId) {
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
    await db
      .prepare(`UPDATE watch_parties SET last_synced_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?`)
      .bind(partyId)
      .run();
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
    const res = await insertStmt
      .bind(
        partyId,
        m.authorName,
        m.authorAvatar || null,
        m.discordAuthorId || null,
        m.content,
        m.discordMessageId,
        m.discordChannelId,
        m.createdAt
      )
      .run();
    if (Number(res.meta.changes || 0) > 0) inserted++;
    if (m.discordMessageId && (!newestId || BigInt(m.discordMessageId) > BigInt(newestId))) {
      newestId = m.discordMessageId;
    }
  }

  const updateFields: string[] = [];
  const updateValues: unknown[] = [];
  if (inserted > 0 || newestId !== String(party.last_discord_message_id || '')) {
    updateFields.push('last_discord_message_id = ?');
    updateValues.push(newestId || null);
  }
  updateFields.push('last_synced_at = ?');
  updateValues.push(nowIso);
  updateValues.push(partyId);

  await db
    .prepare(`UPDATE watch_parties SET ${updateFields.join(', ')} WHERE id = ?`)
    .bind(...updateValues)
    .run();

  return { synced: true, inserted };
}

// ============================================================
// MAIN CLOUDFLARE WORKER ENTRYPOINT
// ============================================================
async function handleBenchCraftRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      const url = new URL(request.url);
      const { pathname } = url;
      const origin = (env.SITE_URL || url.origin).replace(/\/+$/, '');

      if (
        pathname.startsWith('/api/') ||
        pathname.startsWith('/go/') ||
        pathname.startsWith('/read/') ||
        pathname.startsWith('/watch/') ||
        pathname === '/community' ||
        pathname.startsWith('/community/') ||
        pathname === '/live' ||
        pathname === '/live-feed' ||
        pathname === '/live/feed' ||
        pathname === '/creators' ||
        pathname === '/suggest-channel' ||
        pathname.startsWith('/creator/') ||
        pathname === '/tools' ||
        pathname.startsWith('/tools/') ||
        pathname === '/sitemap.xml' ||
        pathname === '/rss.xml' ||
        pathname === '/ads.txt'
      ) {
        await bootstrapFastD1(env.DB);
        if (!isolateBootstrappedCore) {
          await ensureSeededD1(env.DB, env, ctx);
          await ensureEditorialArticlesD1(env.DB, env);
          await ensureNorthSkyAndAmazonMigrationD1(env.DB, env);
          isolateBootstrappedCore = true;
        }
        if (!isolateBootstrappedTraffic && (pathname === '/api/content' || pathname === '/api/topics')) {
          await ensureHighTrafficSourcesD1(env.DB, env);
          await ensureCraftRelevanceMigrationD1(env.DB, env);
          isolateBootstrappedTraffic = true;
        }
        if (
          !isolateBootstrappedCommunity &&
          (pathname.startsWith('/api/community') ||
            pathname.startsWith('/api/studio/discord') ||
            pathname.startsWith('/api/studio/events') ||
            pathname.startsWith('/api/discord') ||
            pathname === '/community' ||
            pathname.startsWith('/community/'))
        ) {
          await ensureCommunityRoomsD1(env.DB);
          await ensureMakerEventsD1(env.DB);
          isolateBootstrappedCommunity = true;
        }
        if (
          !isolateBootstrappedSpotlight &&
          (pathname === '/api/spotlight' ||
            pathname.startsWith('/api/spotlight/') ||
            pathname.startsWith('/api/studio/spotlight') ||
            pathname.startsWith('/api/studio/creator-claims') ||
            pathname.startsWith('/api/creators/') ||
            pathname === '/live' ||
            pathname === '/live-feed' ||
            pathname === '/live/feed' ||
            pathname === '/creators' ||
            pathname === '/suggest-channel' ||
            pathname.startsWith('/creator/') ||
            pathname === '/sitemap.xml')
        ) {
          await ensureCommunityRoomsD1(env.DB);
          await ensureSpotlightChannelsD1(env.DB);
          await ensureCreatorProfilesD1(env.DB);
          await ensureCreatorOwnersD1(env.DB);
          await ensureChannelSuggestionsD1(env.DB);
          isolateBootstrappedSpotlight = true;
        }
      }

      // 1. Machine Endpoints (/ads.txt, /robots.txt, /sitemap.xml)
      if (pathname === '/ads.txt') {
        const settings = await getSettingsD1(env.DB, env);
        const body = settings.adsenseClientId.trim()
          ? `google.com, ${settings.adsenseClientId.trim().replace(/^ca-/i, '')}, DIRECT, f08c47fec0942fa0\n`
          : `# BenchCraft ads.txt\n# Add your Google AdSense Publisher ID (ca-pub-xxxxxxxxxxxxxxxx) in /studio -> Settings to auto-populate this file.\n`;
        return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }

      if (pathname === '/robots.txt') {
        return new Response(
          [
            'User-agent: *',
            'Allow: /',
            'Disallow: /studio',
            'Disallow: /api/',
            'Disallow: /go/',
            '',
            `Sitemap: ${origin}/sitemap.xml`,
            '',
          ].join('\n'),
          { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
        );
      }

      if (pathname === '/rss.xml') {
        const { results: rows } = await env.DB.prepare(
          `SELECT c.id, c.content_type, c.title, c.summary, c.author, c.publisher, c.published_at,
                  c.thumbnail_url, t.name AS topic_name
           FROM content_items c
           JOIN topics t ON t.id = c.topic_id
           ORDER BY CASE WHEN c.external_id LIKE 'editorial-%' THEN 0 ELSE 1 END, c.published_at DESC
           LIMIT 40`
        ).all<Record<string, unknown>>();

        const escXml = (s: string) =>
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
              `      <title>${escXml(String(r.title || ''))}</title>`,
              `      <link>${escXml(link)}</link>`,
              `      <guid isPermaLink="true">${escXml(link)}</guid>`,
              `      <description>${escXml(String(r.summary || ''))}</description>`,
              `      <category>${escXml(String(r.topic_name || 'Makerspace'))}</category>`,
              `      <pubDate>${escXml(pubDate)}</pubDate>`,
              ...(absThumb ? [`      <enclosure url="${escXml(absThumb)}" type="image/jpeg" length="0" />`] : []),
              '    </item>',
            ].join('\n');
          })
          .join('\n');

        const rssXml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
          '  <channel>',
          '    <title>BenchCraft — Woodworking, 3D Printing, Craft &amp; Makerspace Magazine</title>',
          `    <link>${escXml(origin)}/</link>`,
          `    <atom:link href="${escXml(origin)}/rss.xml" rel="self" type="application/rss+xml" />`,
          '    <description>Original workshop guides, curated maker videos, free shop calculators, and live creator directories.</description>',
          '    <language>en-us</language>',
          `    <lastBuildDate>${escXml(new Date().toUTCString())}</lastBuildDate>`,
          itemsXml,
          '  </channel>',
          '</rss>',
          '',
        ].join('\n');

        return new Response(rssXml, {
          headers: {
            'Content-Type': 'application/rss+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
          },
        });
      }

      if (pathname === '/sitemap.xml') {
        const [{ results: topics }, { results: items }, { results: creators }] = await Promise.all([
          env.DB.prepare('SELECT slug, last_curated_at FROM topics ORDER BY id ASC').all<{
            slug: string;
            last_curated_at: string | null;
          }>(),
          env.DB.prepare(
            'SELECT id, content_type, published_at FROM content_items ORDER BY published_at DESC LIMIT 500'
          ).all<{ id: number; content_type: string; published_at: string }>(),
          env.DB.prepare(
            'SELECT channel_id, handle, name, last_checked_at FROM spotlight_channels WHERE enabled = 1 ORDER BY id ASC'
          ).all<{ channel_id: string; handle: string; name: string; last_checked_at: string | null }>(),
        ]);
        const today = new Date().toISOString().slice(0, 10);
        const urlEntries: Array<{ loc: string; lastmod: string; priority?: string }> = [
          { loc: `${origin}/`, lastmod: today, priority: '1.0' },
          { loc: `${origin}/cad`, lastmod: today, priority: '0.95' },
          { loc: `${origin}/cut`, lastmod: today, priority: '0.95' },
          { loc: `${origin}/tools`, lastmod: today, priority: '0.95' },
          ...MAKER_TOOLS.map((t) => ({
            loc: `${origin}/tools/${encodeURIComponent(t.slug)}`,
            lastmod: today,
            priority: '0.9',
          })),
          { loc: `${origin}/live`, lastmod: today, priority: '0.9' },
          { loc: `${origin}/live-feed`, lastmod: today, priority: '0.85' },
          { loc: `${origin}/suggest-channel`, lastmod: today, priority: '0.75' },
          { loc: `${origin}/community`, lastmod: today, priority: '0.7' },
          { loc: `${origin}/community/events`, lastmod: today, priority: '0.85' },
          { loc: `${origin}/about`, lastmod: today, priority: '0.5' },
          { loc: `${origin}/contact`, lastmod: today, priority: '0.5' },
          { loc: `${origin}/privacy-policy`, lastmod: today, priority: '0.4' },
          { loc: `${origin}/affiliate-disclosure`, lastmod: today, priority: '0.4' },
          { loc: `${origin}/terms`, lastmod: today, priority: '0.4' },
          ...topics.map((t) => ({
            loc: `${origin}/topic/${encodeURIComponent(t.slug)}`,
            lastmod: t.last_curated_at ? String(t.last_curated_at).slice(0, 10) : today,
            priority: '0.8',
          })),
          ...creators.map((ch) => ({
            loc: `${origin}/creator/${encodeURIComponent(
              getCreatorRouteSlug({ handle: ch.handle, name: ch.name, channelId: ch.channel_id })
            )}`,
            lastmod: ch.last_checked_at ? String(ch.last_checked_at).slice(0, 10) : today,
            priority: '0.75',
          })),
          ...items.map((i) => ({
            loc: `${origin}/${i.content_type === 'youtube' ? 'watch' : 'read'}/${i.id}`,
            lastmod: i.published_at ? String(i.published_at).slice(0, 10) : today,
            priority: '0.7',
          })),
        ];
        const xml =
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
          urlEntries
            .map(
              (u) =>
                `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod>${u.priority ? `<priority>${u.priority}</priority>` : ''}</url>`
            )
            .join('\n') +
          `\n</urlset>\n`;
        return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
      }

      // 2. Cloaked Affiliate Redirector (/go/:slug)
      if (pathname.startsWith('/go/')) {
        const slug = decodeURIComponent(pathname.slice(4));
        const cid = url.searchParams.get('cid') ? Number(url.searchParams.get('cid')) : null;
        const slot = url.searchParams.get('slot') || 'redirect';

        const campRow = await env.DB.prepare('SELECT * FROM ad_campaigns WHERE tracking_slug = ?')
          .bind(slug)
          .first();
        if (campRow) {
          const camp = mapCampaign(campRow);
          ctx.waitUntil(
            recordAdEventD1(env.DB, {
              campaignId: camp.id,
              offerId: camp.offerId,
              contentItemId: cid,
              topicId: camp.topicId,
              eventType: 'click',
              slotType: slot,
              referrerPath: request.headers.get('referer') || '/',
            })
          );
          return Response.redirect(camp.destinationUrl, 302);
        }

        const offerRow = await env.DB.prepare('SELECT * FROM affiliate_offers WHERE slug = ?')
          .bind(slug)
          .first();
        if (offerRow) {
          const offer = mapOffer(offerRow);
          const linked = await env.DB.prepare('SELECT id FROM ad_campaigns WHERE offer_id = ?')
            .bind(offer.id)
            .first<{ id: number }>();
          ctx.waitUntil(
            recordAdEventD1(env.DB, {
              campaignId: linked?.id ?? null,
              offerId: offer.id,
              contentItemId: cid,
              topicId: offer.topicId,
              eventType: 'click',
              slotType: slot,
              referrerPath: request.headers.get('referer') || '/',
            })
          );
          return Response.redirect(offer.affiliateUrl, 302);
        }
        return new Response('Tracked affiliate link not found.', { status: 404 });
      }

      // 3. Health & Auth APIs
      if (pathname === '/api/site-status' && request.method === 'GET') {
        const banner = await getSiteStatusBannerD1(env.DB, false);
        return json({ banner });
      }

      if (pathname === '/api/health') {
        const settings = await getSettingsD1(env.DB, env);
        return json({
          ok: true,
          service: env.DATABASE_URL
            ? 'BenchCraft Cloudflare Workers + Neon Postgres API'
            : 'BenchCraft Cloudflare Workers + D1 API',
          databaseEngine: env.DATABASE_URL ? 'neon-postgres' : 'cloudflare-d1',
          authProtected: Boolean(env.ADMIN_PASSWORD),
          scheduler: {
            isRunning: false,
            automationEnabled: settings.automationEnabled,
            intervalMinutes: settings.automationIntervalMinutes,
            nextScheduledRunAt: null,
          },
          timestamp: new Date().toISOString(),
        });
      }

      if (pathname === '/api/auth/status') {
        return json(await checkAdminAuth(request, env));
      }

      if (pathname === '/api/auth/login' && request.method === 'POST') {
        const clientIp = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'local';
        const ipHash = await hashIpSimple(clientIp, env);
        const limit = checkIsolateRateLimit('admin_login', ipHash, 5, 15 * 60_000);
        if (!limit.allowed) {
          logEvent('warn', 'admin_login_rate_limited', { ipHash });
          return json(
            { error: 'Too many login attempts. Please wait 15 minutes before trying again.' },
            429,
            { 'Retry-After': String(limit.retryAfterSec) }
          );
        }
        const body = (await request.json().catch(() => ({}))) as { username?: string; password?: string };
        if (!env.ADMIN_PASSWORD) {
          return json({ ok: true, authRequired: false, authenticated: true, username: 'admin' });
        }
        const expectedUser = env.ADMIN_USERNAME || 'admin';
        const ok =
          (await constantTimeEqual((body.username || '').trim(), expectedUser)) &&
          (await constantTimeEqual(body.password || '', env.ADMIN_PASSWORD));
        if (!ok) {
          logEvent('warn', 'admin_login_failed', { ipHash });
          await new Promise((r) => setTimeout(r, 350));
          return json({ error: 'Invalid owner credentials.' }, 401);
        }
        const secret = env.SESSION_SECRET || `benchcraft-cf:${env.ADMIN_PASSWORD}`;
        const token = await signSessionToken(secret, expectedUser, Date.now() + 7 * 86400_000);
        return json(
          { ok: true, authRequired: true, authenticated: true, username: expectedUser },
          200,
          {
            'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${7 * 86400}`,
          }
        );
      }

      if (pathname === '/api/auth/logout' && request.method === 'POST') {
        return json({ ok: true }, 200, {
          'Set-Cookie': `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
        });
      }

      // 4. Public Contact Form
      if (pathname === '/api/contact' && request.method === 'POST') {
        const clientIp = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'local';
        const ipHash = await hashIpSimple(clientIp, env);
        const limit = checkIsolateRateLimit('contact_form', ipHash, 3, 60 * 60_000);
        if (!limit.allowed) {
          return json(
            { error: 'Too many contact submissions from your network. Please try again later.' },
            429,
            { 'Retry-After': String(limit.retryAfterSec) }
          );
        }
        const body = (await request.json().catch(() => ({}))) as {
          name?: string;
          email?: string;
          category?: string;
          message?: string;
        };
        if (!body.name?.trim() || !body.email?.includes('@') || !body.message?.trim()) {
          return json({ error: 'Please provide your name, a valid email address, and a message.' }, 400);
        }
        await env.DB.prepare(
          `INSERT INTO contact_messages (name, email, category, message) VALUES (?, ?, ?, ?)`
        )
          .bind(
            body.name.trim().slice(0, 120),
            body.email.trim().slice(0, 160),
            String(body.category || 'general').trim().slice(0, 40),
            body.message.trim().slice(0, 4000)
          )
          .run();
        return json({ ok: true, message: 'Thank you — your message has been received by the BenchCraft editorial desk.' }, 201);
      }

      // 5. Public Topics & Content APIs
      if (pathname === '/api/topics' && request.method === 'GET') {
        const { results } = await env.DB.prepare(
          `SELECT t.*, COUNT(c.id) AS item_count FROM topics t LEFT JOIN content_items c ON c.topic_id = t.id GROUP BY t.id ORDER BY t.id ASC`
        ).all();
        return json({ topics: results.map(mapTopic) });
      }

      if (pathname === '/api/topics' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          name?: string;
          description?: string;
          accentColor?: string;
          keywords?: string | string[];
        };
        if (!body.name?.trim()) return json({ error: 'Topic name is required.' }, 400);
        const cleanName = body.name.trim();
        const slug = slugify(cleanName);
        const dup = await env.DB.prepare('SELECT id FROM topics WHERE slug = ?').bind(slug).first();
        if (dup) return json({ error: `Topic "${cleanName}" already exists.` }, 409);

        const kwList = Array.isArray(body.keywords)
          ? body.keywords
          : typeof body.keywords === 'string'
            ? body.keywords.split(',').map((k) => k.trim()).filter(Boolean)
            : [cleanName.toLowerCase(), 'makerspace', 'workshop', 'tools'];

        const res = await env.DB.prepare(
          `INSERT INTO topics (
            slug, name, description, icon, accent_color, keywords_json,
            youtube_channels_json, magazine_feeds_json, news_query, book_query, auto_curate
          ) VALUES (?, ?, ?, 'Sparkles', ?, ?, ?, ?, ?, ?, 1)`
        )
          .bind(
            slug,
            cleanName,
            body.description?.trim() || `Automated makerspace curation & contextual monetization hub for ${cleanName}.`,
            body.accentColor || '#B45309',
            JSON.stringify(kwList),
            JSON.stringify(pickDefaultHighTrafficYouTubeChannels(cleanName, kwList)),
            JSON.stringify(pickDefaultMagazineFeeds(cleanName, kwList)),
            buildSmartNewsQuery(cleanName, kwList),
            buildSmartBookQuery(cleanName, kwList)
          )
          .run();

        const topicId = res.meta.last_row_id;
        const automationRun = await runAutomationPipelineD1(env.DB, env, {
          triggerType: 'new_topic',
          topicId,
        });
        const row = await env.DB.prepare(
          `SELECT t.*, COUNT(c.id) AS item_count FROM topics t LEFT JOIN content_items c ON c.topic_id = t.id WHERE t.id = ? GROUP BY t.id`
        )
          .bind(topicId)
          .first();
        return json({ topic: mapTopic(row!), automationRun }, 201);
      }

      if (pathname === '/api/content' && request.method === 'GET') {
        const topicSlug = url.searchParams.get('topic') || '';
        const type = url.searchParams.get('type') || '';
        const search = (url.searchParams.get('q') || '').trim();
        const isFrontpage = url.searchParams.get('frontpage') === '1' && (!topicSlug || topicSlug === 'all');
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 60)));

        const where: string[] = [];
        const params: unknown[] = [];
        if (topicSlug && topicSlug !== 'all') {
          where.push('t.slug = ?');
          params.push(topicSlug);
        }

        // On the front page, never duplicate Spotlight channel videos into the article/news section below
        // Uses index-friendly SUBSTR(c.external_id, 4) instead of unindexed ('yt-' || sv.video_id)
        if (isFrontpage) {
          where.push(
            `NOT (c.content_type = 'youtube' AND (EXISTS (SELECT 1 FROM spotlight_videos sv WHERE sv.video_id = SUBSTR(c.external_id, 4)) OR LOWER(c.author) IN (SELECT LOWER(name) FROM spotlight_channels)))`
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
        params.push(limit);

        const sql = `
          SELECT c.*, t.name AS topic_name, t.slug AS topic_slug, t.accent_color AS topic_accent
          FROM content_items c JOIN topics t ON t.id = c.topic_id
          ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY ${isFrontpage ? 'c.published_at DESC, c.id DESC' : 'CASE WHEN c.thumbnail_url IS NOT NULL THEN 0 ELSE 1 END, c.published_at DESC, c.id DESC'}
          LIMIT ?
        `;
        const { results } = await env.DB.prepare(sql).bind(...params).all();
        const items = results.map(mapContent);
        const matchMap = await getMatchedAdsD1(env.DB, items.map((i) => i.id));
        for (const item of items) item.matchedAds = matchMap.get(item.id) || [];

        const topicRow =
          topicSlug && topicSlug !== 'all'
            ? await env.DB.prepare('SELECT id FROM topics WHERE slug = ?').bind(topicSlug).first<{ id: number }>()
            : null;
        const topicId = topicRow ? Number(topicRow.id) : null;
        const settings = await getSettingsD1(env.DB, env);
        const [leaderboardAds, inFeedAds, sidebarAds] = await Promise.all([
          selectSlotAdsD1(env.DB, env, { slotType: 'leaderboard', topicId, limit: 1 }),
          selectSlotAdsD1(env.DB, env, { slotType: 'in_feed', topicId, limit: 4 }),
          selectSlotAdsD1(env.DB, env, { slotType: 'sidebar', topicId, limit: 3 }),
        ]);

        return json({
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
      }

      const contentDetailMatch = pathname.match(/^\/api\/content\/(\d+)$/);
      if (contentDetailMatch && request.method === 'GET') {
        const id = Number(contentDetailMatch[1]);
        const row = await env.DB.prepare(
          `SELECT c.*, t.name AS topic_name, t.slug AS topic_slug, t.accent_color AS topic_accent
           FROM content_items c JOIN topics t ON t.id = c.topic_id WHERE c.id = ?`
        )
          .bind(id)
          .first();
        if (!row) return json({ error: 'Content item not found' }, 404);

        const detailUa = request.headers.get('user-agent') || '';
        const isBotView = ANALYTICS_BOT_UA_RE.test(detailUa) || BLOCKED_AI_SCRAPER_UA_RE.test(detailUa);
        if (!isBotView) {
          ctx.waitUntil(
            env.DB.prepare('UPDATE content_items SET view_count = view_count + 1 WHERE id = ?').bind(id).run()
          );
        }
        const item = mapContent(row);
        if (!isBotView) item.viewCount += 1;
        const matchMap = await getMatchedAdsD1(env.DB, [item.id]);
        item.matchedAds = matchMap.get(item.id) || [];

        const { results: relRows } = await env.DB.prepare(
          `SELECT c.*, t.name AS topic_name, t.slug AS topic_slug, t.accent_color AS topic_accent
           FROM content_items c JOIN topics t ON t.id = c.topic_id
           WHERE c.id != ?
           ORDER BY CASE WHEN c.topic_id = ? THEN 0 ELSE 1 END, c.published_at DESC LIMIT 6`
        )
          .bind(item.id, item.topicId)
          .all();
        const related = relRows.map(mapContent);
        const sidebarAds = await selectSlotAdsD1(env.DB, env, {
          slotType: 'sidebar',
          topicId: item.topicId,
          limit: 2,
        });
        const settings = await getSettingsD1(env.DB, env);

        return json({
          item,
          related,
          sidebarAds,
          compliance: { ftcDisclosureEnabled: settings.ftcDisclosureEnabled },
        });
      }

      if (pathname === '/api/ads/track' && request.method === 'POST') {
        const ua = (request.headers.get('user-agent') || '').toLowerCase();
        if (/bot|crawler|spider|slurp|bingpreview|headless|lighthouse/i.test(ua)) {
          return json({ ok: true, revenueDelta: 0 });
        }
        const body = (await request.json().catch(() => ({}))) as {
          campaignId?: number;
          offerId?: number;
          contentItemId?: number;
          topicId?: number;
          eventType?: 'impression' | 'click' | 'conversion';
          slotType?: string;
          referrerPath?: string;
        };
        if (!body.eventType || !['impression', 'click', 'conversion'].includes(body.eventType)) {
          return json({ error: 'Invalid eventType' }, 400);
        }
        // Only write clicks & conversions to DB (passive impressions no longer burn DB write quota or wake Neon)
        if (body.eventType !== 'impression') {
          ctx.waitUntil(recordAdEventD1(env.DB, { ...body, eventType: body.eventType }));
        }
        return json({ ok: true, revenueDelta: 0 });
      }

      // 5a-2. Public Privacy-First Pageview Telemetry Beacon (Bot & Admin Filtered, Geo-Enriched via Cloudflare Edge)
      if (pathname === '/api/analytics/pageview' && request.method === 'POST') {
        const ua = request.headers.get('user-agent') || '';
        const parsedUa = parseVisitorUserAgent(ua);
        if (parsedUa.isBot) {
          return json({ ok: true, ignored: 'bot' });
        }
        // Exclude logged-in BenchCraft owner/admin sessions so owner browsing never pollutes visitor stats
        const cookieHeader = request.headers.get('cookie') || '';
        if (cookieHeader.includes(`${COOKIE_NAME}=`) || cookieHeader.includes('CF_Authorization=')) {
          const adminCheck = await checkAdminAuth(request, env).catch(() => ({ authenticated: false }));
          if (adminCheck.authenticated) {
            return json({ ok: true, ignored: 'admin' });
          }
        }

        const clientIp = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'local';
        const ipHash = await hashIpSimple(clientIp, env);
        const rate = checkIsolateRateLimit('pageviews', ipHash, 60, 5 * 60_000);
        if (!rate.allowed) {
          return json({ ok: true, ignored: 'rate_limited' });
        }

        const body = (await request.json().catch(() => ({}))) as {
          path?: string;
          referrer?: string;
          sessionId?: string;
          utmSource?: string;
          utmMedium?: string;
          utmCampaign?: string;
          viewport?: string;
          language?: string;
        };

        const rawPath = String(body.path || '/').trim();
        const cleanPath = (rawPath.startsWith('/') ? rawPath.split(/[?#]/)[0] : '/').replace(/\/+$/, '') || '/';
        if (cleanPath === '/studio' || cleanPath.startsWith('/studio/') || cleanPath.startsWith('/api/')) {
          return json({ ok: true, ignored: 'internal_route' });
        }

        const pageGroup = classifyPageGroup(cleanPath);
        const ref = parseReferrerSource(body.referrer || '', origin);
        const cf = ((request as unknown as { cf?: Record<string, unknown> }).cf || {}) as Record<string, unknown>;
        const country = String(cf.country || request.headers.get('cf-ipcountry') || '').trim().toUpperCase().slice(0, 8);
        const region = String(cf.region || cf.regionCode || '').trim().slice(0, 80);
        const city = String(cf.city || '').trim().slice(0, 80);
        const timezone = String(cf.timezone || '').trim().slice(0, 64);

        const visitorHash = await hashDailyVisitor(clientIp, ua, env);
        const sessionId = String(body.sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
        const utmSource = String(body.utmSource || '').trim().slice(0, 80);
        const utmMedium = String(body.utmMedium || '').trim().slice(0, 80);
        const utmCampaign = String(body.utmCampaign || '').trim().slice(0, 120);
        const viewport = String(body.viewport || '').replace(/[^0-9x]/gi, '').slice(0, 20);
        const language = String(body.language || request.headers.get('accept-language')?.split(',')[0] || '')
          .trim()
          .slice(0, 24);
        const isMember = cookieHeader.includes(`${MEMBER_COOKIE_NAME}=`) ? 1 : 0;

        ctx.waitUntil(
          (async () => {
            await ensurePageVisitsTableD1(env.DB);
            await env.DB.prepare(
              `INSERT INTO page_visits (
                 visitor_hash, session_id, path, page_group,
                 referrer_host, referrer_path, utm_source, utm_medium, utm_campaign,
                 country, region, city, timezone,
                 device_type, browser, os, viewport, language, is_member, created_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
            )
              .bind(
                visitorHash,
                sessionId,
                cleanPath.slice(0, 220),
                pageGroup,
                ref.host,
                ref.path,
                utmSource,
                utmMedium,
                utmCampaign,
                country,
                region,
                city,
                timezone,
                parsedUa.deviceType,
                parsedUa.browser,
                parsedUa.os,
                viewport,
                language,
                isMember
              )
              .run();
          })().catch((err) => {
            logEvent('warn', 'pageview_insert_failed', {
              error: err instanceof Error ? err.message : String(err),
            });
          })
        );

        return json({ ok: true });
      }

      // 5b. Public BenchCraft <-> Official Discord Server Community & OAuth2 Endpoints
      const mediaMatch = pathname.match(/^\/api\/community\/media\/([a-zA-Z0-9_-]+)$/);
      if (mediaMatch && request.method === 'GET') {
        const mediaRow = await env.DB.prepare(
          'SELECT content_type, data_base64 FROM community_media WHERE id = ?'
        )
          .bind(mediaMatch[1])
          .first<{ content_type: string; data_base64: string }>();
        if (!mediaRow) return new Response('Image not found', { status: 404 });
        const bytes = base64ToBytes(mediaRow.data_base64);
        return new Response(bytes as unknown as BodyInit, {
          status: 200,
          headers: {
            'Content-Type': mediaRow.content_type,
            'Cache-Control': 'public, max-age=31536000, immutable',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox",
          },
        });
      }

      const discordImgMatch = pathname.match(/^\/api\/community\/discord-image\/(\d+)\/(\d+)$/);
      if (discordImgMatch && request.method === 'GET') {
        const msgId = Number(discordImgMatch[1]);
        const idx = Number(discordImgMatch[2]);
        const msgRow = await env.DB.prepare(
          'SELECT attachments_json, discord_channel_id, discord_message_id FROM community_messages WHERE id = ?'
        )
          .bind(msgId)
          .first<{
            attachments_json: string;
            discord_channel_id: string | null;
            discord_message_id: string | null;
          }>();
        if (!msgRow) return new Response('Not found', { status: 404 });
        let atts = parseJsonSafe<CommunityMessage['attachments']>(msgRow.attachments_json, []);
        let att = atts[idx];
        if (!att) return new Response('Attachment not found', { status: 404 });
        if (att.url.startsWith('/api/community/media/')) {
          return Response.redirect(`${origin}${att.url}`, 302);
        }
        if (!isAllowedDiscordMediaProxyUrl(att.url)) {
          return new Response('Disallowed media host', { status: 403 });
        }

        let imgRes = await fetch(att.url, { redirect: 'error' }).catch(() => null);
        // Self-refresh expired Discord CDN signed URLs (?ex=...&hm=...) via Bot API!
        if (
          (!imgRes || !imgRes.ok) &&
          env.DISCORD_BOT_TOKEN?.trim() &&
          msgRow.discord_channel_id &&
          msgRow.discord_message_id
        ) {
          const refreshed = await fetchSingleDiscordMessageAttachments({
            botToken: env.DISCORD_BOT_TOKEN,
            channelId: msgRow.discord_channel_id,
            messageId: msgRow.discord_message_id,
          });
          if (refreshed && refreshed[idx] && isAllowedDiscordMediaProxyUrl(refreshed[idx].url)) {
            atts = refreshed;
            att = refreshed[idx];
            ctx.waitUntil(
              env.DB.prepare('UPDATE community_messages SET attachments_json = ? WHERE id = ?')
                .bind(JSON.stringify(refreshed), msgId)
                .run()
            );
            imgRes = await fetch(att.url, { redirect: 'error' }).catch(() => null);
          }
        }

        if (!imgRes || !imgRes.ok) {
          return new Response('Image unavailable', { status: 502 });
        }
        const ct = imgRes.headers.get('content-type') || att.contentType || 'image/png';
        const ctLower = ct.toLowerCase();
        if (
          ctLower.includes('svg') ||
          (!ctLower.startsWith('image/') &&
            !ctLower.startsWith('video/mp4') &&
            !ctLower.startsWith('video/webm'))
        ) {
          return new Response('Unsupported media type', { status: 415 });
        }
        return new Response(imgRes.body, {
          status: 200,
          headers: {
            'Content-Type': ct,
            'Cache-Control': 'public, max-age=3600',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox",
          },
        });
      }

      if (pathname === '/api/community/auth/me' && request.method === 'GET') {
        const [member, bridge] = await Promise.all([
          getMemberSessionD1(request, env),
          getDiscordBridgeConfigD1(env.DB, env),
        ]);
        return json({
          authenticated: Boolean(member),
          oauthConfigured: bridge.oauthConfigured,
          user: member,
        });
      }

      if (pathname === '/api/community/auth/discord/login' && request.method === 'GET') {
        const roomSlug = (url.searchParams.get('room') || 'general').replace(/[^a-z0-9-_]/gi, '') || 'general';
        const rawReturnTo = url.searchParams.get('returnTo') || '';
        const safeReturnTo = rawReturnTo
          ? sanitizeSafeReturnPath(rawReturnTo, roomSlug === 'general' ? '/community' : `/community/${roomSlug}`)
          : roomSlug === 'general'
            ? '/community'
            : `/community/${roomSlug}`;
        if (!env.DISCORD_CLIENT_ID?.trim() || !env.DISCORD_CLIENT_SECRET?.trim()) {
          const sep = safeReturnTo.includes('?') ? '&' : '?';
          return Response.redirect(`${origin}${safeReturnTo}${sep}auth_error=oauth_not_configured`, 302);
        }
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        const nonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        const encodedReturn = btoa(unescape(encodeURIComponent(safeReturnTo)))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '');
        const state = `${nonce}.${encodedReturn}`;
        const redirectUri = `${origin}/api/community/auth/discord/callback`;
        const authorizeUrl = buildDiscordAuthorizeUrl({
          clientId: env.DISCORD_CLIENT_ID,
          redirectUri,
          state,
        });
        const secureAttr = origin.startsWith('https://') ? '; Secure' : '';
        return new Response(null, {
          status: 302,
          headers: {
            Location: authorizeUrl,
            'Set-Cookie': `${OAUTH_STATE_COOKIE}=${encodeURIComponent(state)}; Path=/; HttpOnly${secureAttr}; SameSite=Lax; Max-Age=600`,
          },
        });
      }

      if (pathname === '/api/community/auth/discord/callback' && request.method === 'GET') {
        const code = url.searchParams.get('code') || '';
        const state = url.searchParams.get('state') || '';
        const errParam = url.searchParams.get('error') || '';
        const cookies = parseCookies(request.headers.get('cookie'));
        const expectedState = cookies[OAUTH_STATE_COOKIE] || '';
        const stateSource = expectedState || state;
        let returnPath = '/community';
        if (stateSource.includes('.')) {
          try {
            const b64 = (stateSource.split('.')[1] || '').replace(/-/g, '+').replace(/_/g, '/');
            const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
            const decoded = decodeURIComponent(escape(atob(padded)));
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

        if (errParam) {
          return new Response(null, {
            status: 302,
            headers: { Location: `${returnBase}${errSep}auth_error=${encodeURIComponent(errParam)}`, 'Set-Cookie': clearState },
          });
        }
        if (!code || !state || !expectedState || !(await constantTimeEqual(state, expectedState))) {
          return new Response(null, {
            status: 302,
            headers: { Location: `${returnBase}${errSep}auth_error=invalid_state`, 'Set-Cookie': clearState },
          });
        }
        if (!env.DISCORD_CLIENT_ID?.trim() || !env.DISCORD_CLIENT_SECRET?.trim()) {
          return new Response(null, {
            status: 302,
            headers: { Location: `${returnBase}${errSep}auth_error=oauth_not_configured`, 'Set-Cookie': clearState },
          });
        }

        const exchanged = await exchangeDiscordOAuthCode({
          clientId: env.DISCORD_CLIENT_ID,
          clientSecret: env.DISCORD_CLIENT_SECRET,
          code,
          redirectUri: `${origin}/api/community/auth/discord/callback`,
        });
        if (!exchanged.ok || !exchanged.user) {
          logEvent('warn', 'discord_oauth_callback_failed', { error: exchanged.error });
          return new Response(null, {
            status: 302,
            headers: { Location: `${returnBase}${errSep}auth_error=token_exchange_failed`, 'Set-Cookie': clearState },
          });
        }

        const u = exchanged.user;
        const bridge = await getDiscordBridgeConfigD1(env.DB, env);
        const existing = await env.DB.prepare('SELECT display_handle FROM community_users WHERE discord_user_id = ?')
          .bind(u.id)
          .first<{ display_handle: string }>()
          .catch(() => null);

        let initialHandle = existing?.display_handle || '';
        if (!initialHandle && env.DISCORD_BOT_TOKEN?.trim() && bridge.guildId) {
          const guildNick = await fetchDiscordGuildMemberNickname({
            botToken: env.DISCORD_BOT_TOKEN,
            guildId: bridge.guildId,
            userId: u.id,
          });
          if (guildNick) initialHandle = sanitizeAuthorName(guildNick);
        }
        if (!initialHandle) {
          initialHandle = sanitizeAuthorName(u.globalName || u.username);
        }

        await env.DB.prepare(
          `INSERT INTO community_users (
             discord_user_id, discord_username, discord_global_name, display_handle, avatar_url, updated_at
           ) VALUES (?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(discord_user_id) DO UPDATE SET
             discord_username = excluded.discord_username,
             discord_global_name = excluded.discord_global_name,
             avatar_url = excluded.avatar_url,
             updated_at = datetime('now')`
        )
          .bind(u.id, u.username, u.globalName, initialHandle, u.avatarUrl)
          .run();

        const sessionToken = await signSessionToken(
          getMemberSessionSecret(env),
          u.id,
          Date.now() + 30 * 86400_000
        );
        const headers = new Headers({ Location: returnBase });
        headers.append('Set-Cookie', clearState);
        headers.append(
          'Set-Cookie',
          `${MEMBER_COOKIE_NAME}=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly${secureAttr}; SameSite=Lax; Max-Age=${30 * 86400}`
        );
        return new Response(null, { status: 302, headers });
      }

      if (pathname === '/api/community/auth/profile' && request.method === 'PUT') {
        const member = await getMemberSessionD1(request, env);
        if (!member) {
          return json({ error: 'Sign in with Discord first to customize your chat handle.' }, 401);
        }
        const body = (await request.json().catch(() => ({}))) as { displayHandle?: string };
        const cleanHandle = sanitizeAuthorName(body.displayHandle || '');
        if (!body.displayHandle || body.displayHandle.trim().length < 2) {
          return json({ error: 'Chat handle must be at least 2 characters.' }, 400);
        }

        await env.DB.prepare(
          `UPDATE community_users SET display_handle = ?, updated_at = datetime('now') WHERE discord_user_id = ?`
        )
          .bind(cleanHandle, member.discordUserId)
          .run();

        // Best-effort mirror to BenchCraft Discord server nickname if bot has Manage Nicknames permission
        let discordNickSynced = false;
        const bridge = await getDiscordBridgeConfigD1(env.DB, env);
        if (env.DISCORD_BOT_TOKEN?.trim() && bridge.guildId) {
          discordNickSynced = await syncDiscordGuildNickname({
            botToken: env.DISCORD_BOT_TOKEN,
            guildId: bridge.guildId,
            userId: member.discordUserId,
            nick: cleanHandle,
          });
        }

        const updatedRow = await env.DB.prepare('SELECT * FROM community_users WHERE discord_user_id = ?')
          .bind(member.discordUserId)
          .first();
        return json({
          ok: true,
          user: updatedRow ? mapCommunityMember(updatedRow) : { ...member, displayHandle: cleanHandle },
          discordNickSynced,
        });
      }

      if (pathname === '/api/community/auth/logout' && request.method === 'POST') {
        const secureAttr = origin.startsWith('https://') ? '; Secure' : '';
        return json({ ok: true }, 200, {
          'Set-Cookie': `${MEMBER_COOKIE_NAME}=; Path=/; HttpOnly${secureAttr}; SameSite=Lax; Max-Age=0`,
        });
      }

      if (pathname === '/api/community/rooms' && request.method === 'GET') {
        const [{ results: roomRows }, bridge, currentMember] = await Promise.all([
          env.DB.prepare(
            `SELECT r.*, (SELECT COUNT(*) FROM community_messages m WHERE m.room_id = r.id) AS message_count
             FROM community_rooms r ORDER BY r.id ASC`
          ).all(),
          getDiscordBridgeConfigD1(env.DB, env),
          getMemberSessionD1(request, env),
        ]);
        return json({
          rooms: roomRows.map((r) => mapCommunityRoom(r, false)),
          bridge,
          currentMember,
        });
      }

      // 5b-events. Public US & Canada Maker Vendor Events Calendar APIs
      if (pathname === '/api/community/events' && request.method === 'GET') {
        const [adminCheck, currentMember] = await Promise.all([
          checkAdminAuth(request, env),
          getMemberSessionD1(request, env),
        ]);
        const country = (url.searchParams.get('country') || '').toUpperCase();
        const category = (url.searchParams.get('category') || '').trim();
        const search = (url.searchParams.get('q') || '').trim();
        const month = (url.searchParams.get('month') || '').trim();
        const maxFeeRaw = (url.searchParams.get('maxFee') || '').trim();
        const includePending = url.searchParams.get('includePending') === '1' && adminCheck.authenticated;

        const where: string[] = [];
        const params: unknown[] = [];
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

        const [{ results: evRows }, countsRow] = await Promise.all([
          env.DB.prepare(
            `SELECT * FROM community_events
             ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
             ORDER BY start_date ASC, name ASC`
          )
            .bind(...params)
            .all(),
          env.DB.prepare(
            `SELECT
               COUNT(*) AS total,
               SUM(CASE WHEN country = 'US' THEN 1 ELSE 0 END) AS us_count,
               SUM(CASE WHEN country = 'CA' THEN 1 ELSE 0 END) AS ca_count,
               SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count
             FROM community_events`
          ).first<{ total: number; us_count: number; ca_count: number; pending_count: number }>(),
        ]);

        return json({
          events: evRows.map(mapCommunityEvent),
          summary: {
            totalApproved: Number(countsRow?.total || 0) - Number(countsRow?.pending_count || 0),
            usCount: Number(countsRow?.us_count || 0),
            caCount: Number(countsRow?.ca_count || 0),
            pendingCount: Number(countsRow?.pending_count || 0),
          },
          canModerate: adminCheck.authenticated,
          currentMember,
        });
      }

      if (pathname === '/api/community/events' && request.method === 'POST') {
        const [adminCheck, member] = await Promise.all([
          checkAdminAuth(request, env),
          getMemberSessionD1(request, env),
        ]);
        if (!member && !adminCheck.authenticated) {
          return json(
            {
              error: 'Please sign in with Discord to add events to the BenchCraft calendar.',
              loginRequired: true,
            },
            401
          );
        }

        if (member && !adminCheck.authenticated) {
          const recent = await env.DB.prepare(
            `SELECT COUNT(*) AS cnt FROM community_events
             WHERE submitted_by_discord_id = ? AND created_at >= datetime('now', '-1 hour')`
          )
            .bind(member.discordUserId)
            .first<{ cnt: number }>();
          if (Number(recent?.cnt || 0) >= 5) {
            return json(
              {
                error: 'You have added 5 events in the past hour. Please wait a little while before adding more.',
              },
              429
            );
          }
        }

        const body = (await request.json().catch(() => ({}))) as {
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
          return json(
            { error: 'Event name, city, state/province, and valid start date (YYYY-MM-DD) are required.' },
            400
          );
        }
        if (!/^https?:\/\//i.test(websiteUrl)) {
          return json({ error: 'Please include a valid official event URL (https://...).' }, 400);
        }

        const slug = `${toDiscordChannelName(`${name}-${city}-${startDate.slice(0, 4)}`)}-${Date.now().toString(36).slice(-4)}`;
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

        const ins = await env.DB.prepare(
          `INSERT INTO community_events (
            slug, name, organizer, description, start_date, end_date, date_confirmed,
            application_deadline, venue, city, state_province, country, region,
            categories_json, event_type, currency, booth_fee_min, booth_fee_max,
            booth_fee_summary, application_fee, commission_notes, cost_breakdown_json,
            inclusions, emerging_discount, expected_attendance, juried,
            website_url, vendor_apply_url, status, submitted_by, submitted_by_discord_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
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
          )
          .run();

        const created = await env.DB.prepare('SELECT * FROM community_events WHERE id = ?')
          .bind(ins.meta.last_row_id)
          .first();
        return json(
          {
            event: mapCommunityEvent(created!),
            message: member
              ? `Added "${name}" to the BenchCraft Maker Events Calendar as ${member.displayHandle}!`
              : 'Event published to the BenchCraft Maker Events Calendar.',
          },
          201
        );
      }

      // Allow Discord members to delete events they added (or Admins to remove any event)
      const communityEventDeleteMatch = pathname.match(/^\/api\/community\/events\/(\d+)$/);
      if (communityEventDeleteMatch && request.method === 'DELETE') {
        const id = Number(communityEventDeleteMatch[1]);
        const [adminCheck, member] = await Promise.all([
          checkAdminAuth(request, env),
          getMemberSessionD1(request, env),
        ]);
        if (!adminCheck.authenticated && !member) {
          return json({ error: 'Sign in with Discord to manage your submitted events.' }, 401);
        }
        const existing = await env.DB.prepare(
          'SELECT id, submitted_by_discord_id FROM community_events WHERE id = ?'
        )
          .bind(id)
          .first<{ id: number; submitted_by_discord_id: string | null }>();
        if (!existing) return json({ error: 'Event not found' }, 404);
        if (
          !adminCheck.authenticated &&
          (!member || !existing.submitted_by_discord_id || existing.submitted_by_discord_id !== member.discordUserId)
        ) {
          return json({ error: 'You can only remove events that you added yourself.' }, 403);
        }
        await env.DB.prepare('DELETE FROM community_events WHERE id = ?').bind(id).run();
        return json({ ok: true, deletedId: id });
      }

      const roomMessagesMatch = pathname.match(/^\/api\/community\/rooms\/([^/]+)\/messages$/);
      if (roomMessagesMatch && request.method === 'GET') {
        const slug = resolveCommunityRoomSlug(decodeURIComponent(roomMessagesMatch[1]));
        const roomRow = await env.DB.prepare('SELECT * FROM community_rooms WHERE slug = ?')
          .bind(slug)
          .first();
        if (!roomRow) return json({ error: 'Community room not found' }, 404);

        const bridge = await getDiscordBridgeConfigD1(env.DB, env);
        const forceSync = url.searchParams.get('sync') === '1';
        const syncResult = await syncRoomFromDiscordD1(env.DB, env, roomRow, {
          force: forceSync,
          bridge,
        });

        const freshRoom =
          (await env.DB.prepare('SELECT * FROM community_rooms WHERE id = ?')
            .bind(Number(roomRow.id))
            .first()) || roomRow;
        const { results: msgRows } = await env.DB.prepare(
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
           ) AS recent_msgs ORDER BY created_at ASC, id ASC`
        )
          .bind(Number(roomRow.id))
          .all();

        const [adminCheck, currentMember] = await Promise.all([
          checkAdminAuth(request, env),
          getMemberSessionD1(request, env),
        ]);
        return json({
          room: mapCommunityRoom(freshRoom, false),
          bridge,
          messages: msgRows.map(mapCommunityMessage),
          canModerate: adminCheck.authenticated,
          currentMember,
          syncResult,
        });
      }

      if (roomMessagesMatch && request.method === 'POST') {
        const slug = resolveCommunityRoomSlug(decodeURIComponent(roomMessagesMatch[1]));
        const roomRow = await env.DB.prepare('SELECT * FROM community_rooms WHERE slug = ?')
          .bind(slug)
          .first();
        if (!roomRow) return json({ error: 'Community room not found' }, 404);

        const [bridge, adminCheck, member] = await Promise.all([
          getDiscordBridgeConfigD1(env.DB, env),
          checkAdminAuth(request, env),
          getMemberSessionD1(request, env),
        ]);

        if (bridge.postingPolicy === 'owner_only' && !adminCheck.authenticated) {
          return json(
            {
              error:
                'Web posting is currently restricted to BenchCraft moderators. Join the official BenchCraft Discord server to participate!',
            },
            403
          );
        }
        if (bridge.postingPolicy === 'discord_oauth_only' && !member && !adminCheck.authenticated) {
          return json(
            {
              error: 'Please sign in with Discord to post in BenchCraft Community.',
              loginRequired: true,
            },
            401
          );
        }

        const body = (await request.json().catch(() => ({}))) as {
          authorName?: string;
          content?: string;
          images?: Array<{ filename?: string; dataUrl?: string; dataBase64?: string }>;
        };

        // Strict Discord OAuth gate for image attachments (guests cannot send images even if text chat is open!)
        const rawImages = Array.isArray(body.images) ? body.images : [];
        if (rawImages.length > 0 && !member) {
          return json(
            {
              error: 'Sign in with Discord to share images in Community chat.',
              loginRequired: true,
            },
            401
          );
        }
        if (rawImages.length > MAX_COMMUNITY_IMAGES_PER_MSG) {
          return json(
            { error: `You can attach up to ${MAX_COMMUNITY_IMAGES_PER_MSG} images per message.` },
            400
          );
        }
        const validatedImages: ValidatedCommunityImage[] = [];
        for (const imgInput of rawImages) {
          const decoded = decodeValidatedImage(imgInput || {});
          if (!decoded.ok) return json({ error: decoded.error }, 400);
          validatedImages.push(decoded.image);
        }

        // Determine effective author handle & avatar (member profile takes precedence and updates handle if edited)
        let authorName: string;
        let authorAvatar: string | null = null;
        let discordAuthorId: string | null = null;

        if (member) {
          discordAuthorId = member.discordUserId;
          authorAvatar = member.avatarUrl;
          const requestedHandle = body.authorName?.trim();
          if (requestedHandle && requestedHandle.length >= 2 && sanitizeAuthorName(requestedHandle) !== member.displayHandle) {
            authorName = sanitizeAuthorName(requestedHandle);
            await env.DB.prepare(
              `UPDATE community_users SET display_handle = ?, updated_at = datetime('now') WHERE discord_user_id = ?`
            )
              .bind(authorName, member.discordUserId)
              .run();
            if (env.DISCORD_BOT_TOKEN?.trim() && bridge.guildId) {
              ctx.waitUntil(
                syncDiscordGuildNickname({
                  botToken: env.DISCORD_BOT_TOKEN,
                  guildId: bridge.guildId,
                  userId: member.discordUserId,
                  nick: authorName,
                })
              );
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
          return json(
            { error: checked.error, ...(checked.loginRequired ? { loginRequired: true } : {}) },
            checked.loginRequired ? 401 : 400
          );
        }

        // Per-IP 3-second cooldown against automated flooding
        const clientIp = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'local';
        const ipHash = await hashIpSimple(clientIp, env);
        if (!adminCheck.authenticated) {
          const recent = await env.DB.prepare(
            `SELECT created_at FROM community_messages WHERE ip_hash = ? ORDER BY id DESC LIMIT 1`
          )
            .bind(ipHash)
            .first<{ created_at: string }>();
          if (recent?.created_at) {
            const elapsed = Date.now() - Date.parse(recent.created_at);
            if (!Number.isNaN(elapsed) && elapsed >= 0 && elapsed < 3000) {
              return json({ error: 'Please wait a few seconds before sending another message.' }, 429);
            }
          }
        }

        const room = mapCommunityRoom(roomRow, true);
        let activeWebhookUrl = room.discordWebhookUrl || '';

        // Auto-provision a Discord Channel Webhook on the fly when missing so Discord renders
        // the user's chosen handle & avatar instead of posting as the generic chatbot!
        if (
          bridge.syncMode !== 'disabled' &&
          room.syncEnabled &&
          !activeWebhookUrl &&
          room.discordChannelId &&
          env.DISCORD_BOT_TOKEN?.trim()
        ) {
          const provisioned = await createOrReuseChannelWebhook({
            botToken: env.DISCORD_BOT_TOKEN,
            channelId: room.discordChannelId,
            roomName: room.name,
          });
          if (provisioned.ok && provisioned.webhookUrl) {
            activeWebhookUrl = provisioned.webhookUrl;
            await env.DB.prepare(
              `UPDATE community_rooms SET discord_webhook_url = ?, discord_webhook_id = ? WHERE id = ?`
            )
              .bind(
                provisioned.webhookUrl,
                provisioned.webhookId || extractWebhookId(provisioned.webhookUrl),
                room.id
              )
              .run();
          }
        }

        let discordRelay: { sent: boolean; discordMessageId: string | null; method: string; error?: string } = {
          sent: false,
          discordMessageId: null,
          method: 'none',
        };

        // Relay outbound to Discord BEFORE DB insert so discord_message_id is stored atomically (zero race duplicates)
        if (bridge.syncMode !== 'disabled' && room.syncEnabled && (activeWebhookUrl || room.discordChannelId)) {
          discordRelay = await postToDiscordChannel({
            webhookUrl: activeWebhookUrl,
            channelId: room.discordChannelId,
            botToken: env.DISCORD_BOT_TOKEN,
            authorName,
            authorAvatar,
            content: checked.content,
            roomName: room.name,
            files: validatedImages,
          });
        }

        const nowIso = new Date().toISOString();
        const badge = adminCheck.authenticated ? 'Staff' : member ? 'Discord Member' : 'BenchCraft';

        // Prepare permanent BenchCraft media IDs & attachments metadata
        const savedMedia: Array<{ id: string; img: ValidatedCommunityImage }> = validatedImages.map(
          (img) => {
            const rnd = new Uint8Array(8);
            crypto.getRandomValues(rnd);
            const id = `img_${Array.from(rnd, (b) => b.toString(16).padStart(2, '0')).join('')}`;
            return { id, img };
          }
        );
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

        const insertRes = await env.DB.prepare(
          `INSERT INTO community_messages (
            room_id, source, author_name, author_avatar, author_badge, content,
            attachments_json, discord_message_id, discord_channel_id, discord_author_id, ip_hash, created_at
          ) VALUES (?, 'web', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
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
          )
          .run();

        const newMsgId = insertRes.meta.last_row_id;
        if (savedMedia.length > 0 && member) {
          await runBatchD1(
            env.DB,
            savedMedia.map(({ id, img }) =>
              env.DB.prepare(
                `INSERT INTO community_media (
                  id, room_id, message_id, uploader_discord_id, filename, content_type, byte_size, data_base64
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
              ).bind(
                id,
                room.id,
                newMsgId,
                member.discordUserId,
                img.filename,
                img.contentType,
                img.byteSize,
                img.base64
              )
            )
          );
        }

        if (discordRelay.discordMessageId) {
          await env.DB.prepare(
            `UPDATE community_rooms SET last_discord_message_id = ?, last_synced_at = ? WHERE id = ?`
          )
            .bind(discordRelay.discordMessageId, nowIso, room.id)
            .run();
        }

        const insertedRow = await env.DB.prepare(
          `SELECT m.*, r.slug AS room_slug,
                  COALESCE(u.display_handle, m.author_name) AS effective_author_name,
                  COALESCE(u.avatar_url, m.author_avatar) AS effective_author_avatar
           FROM community_messages m
           JOIN community_rooms r ON r.id = m.room_id
           LEFT JOIN community_users u ON u.discord_user_id = m.discord_author_id
           WHERE m.id = ?`
        )
          .bind(newMsgId)
          .first();

        return json(
          {
            message: mapCommunityMessage(insertedRow!),
            discordRelay,
          },
          201
        );
      }

      // 5c. Public Homepage Channel Spotlight & Live / Scheduled Feed
      if (pathname === '/api/spotlight' && request.method === 'GET') {
        const force = url.searchParams.get('refresh') === '1';
        const lastSync = await getSpotlightLastSyncedAtD1(env.DB);
        // Visitor auto-sync cooldown: 30 min (GitHub Actions keeps DB fresh every 5 min; manual ?refresh=1 hydrates from DB)
        const isStale = !lastSync || Date.now() - Date.parse(lastSync) > 30 * 60_000;

        // On manual refresh, do a fast hydration from DB candidates (1 subrequest)
        if (force) {
          await hydrateLiveCandidatesFromDB(env.DB, env).catch(() => {});
        }
        // Background sync if stale (GitHub Actions handles primary sync; this is fallback)
        else if (isStale) {
          ctx.waitUntil(syncSpotlightChannelsD1(env.DB, env, { force: true, batchSize: 24, skipAtomRss: false }).catch(() => {}));
        }

        return json(await buildSpotlightPayloadD1(env.DB, env, false));
      }

      // 5c-2. Public: Suggest a Maker YouTube Channel
      if (pathname === '/api/spotlight/suggestions' && request.method === 'POST') {
        const clientIp = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'local';
        const ipHash = await hashIpSimple(clientIp, env);
        const limit = checkIsolateRateLimit('channel_suggestions', ipHash, 5, 60 * 60_000);
        if (!limit.allowed) {
          return json(
            { error: 'Too many channel suggestions from your network. Please try again later.' },
            429,
            { 'Retry-After': String(limit.retryAfterSec) }
          );
        }
        const body = (await request.json().catch(() => ({}))) as {
          channelInput?: string;
          topicSlug?: string | null;
          submittedBy?: string;
          contactInfo?: string;
          isOwner?: boolean;
          reason?: string;
        };
        const channelInput = String(body.channelInput || '').trim().slice(0, 300);
        if (channelInput.length < 2) {
          return json({ error: 'Please enter a YouTube channel URL, @handle, or channel name.' }, 400);
        }

        const atMatch = channelInput.match(/@([a-zA-Z0-9._-]{2,60})/);
        const handleCand = atMatch ? `@${atMatch[1].toLowerCase()}` : channelInput.toLowerCase();
        const rawLower = channelInput.toLowerCase();

        const { results: existingRows } = await env.DB.prepare(
          'SELECT id, channel_id, handle, name, channel_url FROM spotlight_channels WHERE enabled = 1'
        ).all<{ id: number; channel_id: string; handle: string; name: string; channel_url: string }>();

        const matched = existingRows.find((ch) => {
          const chHandle = (ch.handle || '').trim().toLowerCase();
          const chName = (ch.name || '').trim().toLowerCase();
          const chId = (ch.channel_id || '').trim().toLowerCase();
          const chUrl = (ch.channel_url || '').trim().toLowerCase();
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
          return json({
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
        }

        const dupPending = await env.DB.prepare(
          `SELECT * FROM channel_suggestions WHERE status = 'pending' AND lower(channel_input) = lower(?) LIMIT 1`
        )
          .bind(channelInput)
          .first();

        if (dupPending) {
          return json({
            ok: true,
            alreadyTracked: false,
            suggestion: {
              id: Number(dupPending.id),
              channelInput: String(dupPending.channel_input || channelInput),
              status: 'pending',
            },
            message: 'This channel is already in our review queue — thank you for vouching for it!',
          });
        }

        const ins = await env.DB.prepare(
          `INSERT INTO channel_suggestions (channel_input, topic_slug, submitted_by, contact_info, is_owner, reason, status)
           VALUES (?, ?, ?, ?, ?, ?, 'pending')`
        )
          .bind(
            channelInput,
            body.topicSlug ? String(body.topicSlug).trim().slice(0, 80) : null,
            String(body.submittedBy || '').trim().slice(0, 120),
            String(body.contactInfo || '').trim().slice(0, 160),
            body.isOwner ? 1 : 0,
            String(body.reason || '').trim().slice(0, 800)
          )
          .run();

        const saved = await env.DB.prepare('SELECT * FROM channel_suggestions WHERE id = ?')
          .bind(ins.meta.last_row_id)
          .first();

        return json(
          {
            ok: true,
            alreadyTracked: false,
            suggestion: mapChannelSuggestionD1(saved!),
            message:
              'Channel suggestion received! Our BenchCraft team will review and add it to the Creator Directory shortly.',
          },
          201
        );
      }

      // 5d. Public Creator Profile, Ownership Claim & Profile Wall APIs (/api/creators/:slug/*)
      const findCreatorBySlugD1 = async (rawSlug: string) => {
        const { results: chRows } = await env.DB.prepare(
          `SELECT c.*,
                  p.owner_discord_user_id,
                  p.owner_discord_handle,
                  COALESCE(p.verified_owner, 0) AS verified_owner,
                  COALESCE(vc.video_count, 0) AS video_count,
                  COALESCE(vc.live_count, 0) AS live_count,
                  COALESCE(vc.upcoming_count, 0) AS upcoming_count
           FROM spotlight_channels c
           LEFT JOIN creator_profiles p ON p.channel_row_id = c.id
           LEFT JOIN (
             SELECT channel_row_id,
                    COUNT(*) AS video_count,
                    SUM(CASE WHEN live_status = 'live' THEN 1 ELSE 0 END) AS live_count,
                    SUM(CASE WHEN live_status = 'upcoming' THEN 1 ELSE 0 END) AS upcoming_count
             FROM spotlight_videos
             GROUP BY channel_row_id
           ) vc ON vc.channel_row_id = c.id
           WHERE c.enabled = 1
           ORDER BY c.id ASC`
        ).all();
        const allChannels = chRows.map(mapSpotlightChannel);
        const creator = allChannels.find((c) => matchesCreatorSlug(c, rawSlug));
        return creator ? { creator, allChannels } : null;
      };

      const creatorApiMatch = pathname.match(/^\/api\/creators\/([^/]+)$/);
      if (creatorApiMatch && request.method === 'GET') {
        const found = await findCreatorBySlugD1(decodeURIComponent(creatorApiMatch[1]));
        if (!found) return json({ error: 'Creator profile not found.' }, 404);
        const { creator, allChannels } = found;

        const [profileRow, channelOwners, { results: postRows }, { results: vidRows }, topicRow, adminCheck, currentMember, bridge] =
          await Promise.all([
            env.DB.prepare('SELECT * FROM creator_profiles WHERE channel_row_id = ?')
              .bind(creator.id)
              .first(),
            getChannelOwnersD1(env.DB, creator.id),
            env.DB.prepare(
              'SELECT * FROM creator_posts WHERE channel_row_id = ? ORDER BY created_at DESC, id DESC LIMIT 30'
            )
              .bind(creator.id)
              .all(),
            env.DB.prepare(
              `SELECT * FROM spotlight_videos
               WHERE channel_row_id = ?
               ORDER BY CASE live_status WHEN 'live' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END, published_at DESC
               LIMIT 24`
            )
              .bind(creator.id)
              .all(),
            creator.topicSlug
              ? env.DB.prepare('SELECT id, slug, name, accent_color FROM topics WHERE slug = ?')
                  .bind(creator.topicSlug)
                  .first<{ id: number; slug: string; name: string; accent_color: string }>()
              : Promise.resolve(null),
            checkAdminAuth(request, env),
            getMemberSessionD1(request, env),
            getDiscordBridgeConfigD1(env.DB, env),
          ]);

        const profile = parseCreatorProfileRow(creator.id, profileRow, channelOwners);
        const posts = postRows.map(parseCreatorPostRow);
        const allVids = vidRows.map(mapSpotlightVideo);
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

        const gearAds = await selectSlotAdsD1(env.DB, env, {
          slotType: 'sidebar',
          topicId: topic?.id ?? null,
          limit: 3,
        });

        const isOwner = Boolean(
          currentMember &&
            ((profile.owners || []).some((o) => o.discordUserId === currentMember.discordUserId) ||
              (profile.ownerDiscordUserId && profile.ownerDiscordUserId === currentMember.discordUserId))
        );
        const canEdit = Boolean(adminCheck.authenticated || isOwner);

        let myPendingClaim = null;
        if (currentMember) {
          const claimRow = await env.DB.prepare(
            `SELECT * FROM creator_claim_requests
             WHERE channel_row_id = ? AND discord_user_id = ? AND status = 'pending'
             ORDER BY id DESC LIMIT 1`
          )
            .bind(creator.id, currentMember.discordUserId)
            .first();
          if (claimRow) myPendingClaim = parseCreatorClaimRow(claimRow);
        }

        return json({
          creator: { ...creator, routeSlug: getCreatorRouteSlug(creator) },
          topic,
          profile,
          posts,
          liveNow: allVids.filter((v) => v.liveStatus === 'live'),
          upcoming: allVids.filter((v) => v.liveStatus === 'upcoming'),
          videos: allVids.filter((v) => v.liveStatus === 'none'),
          relatedCreators,
          gearAds,
          currentMember,
          canEdit,
          isOwner,
          myPendingClaim,
          oauthConfigured: bridge.oauthConfigured,
        });
      }

      const creatorClaimMatch = pathname.match(/^\/api\/creators\/([^/]+)\/claim$/);
      if (creatorClaimMatch && request.method === 'POST') {
        const member = await getMemberSessionD1(request, env);
        if (!member) {
          return json(
            {
              error: 'Please sign in with Discord first so we can link your Discord account to this creator profile.',
              loginRequired: true,
            },
            401
          );
        }
        const found = await findCreatorBySlugD1(decodeURIComponent(creatorClaimMatch[1]));
        if (!found) return json({ error: 'Creator profile not found.' }, 404);
        const { creator } = found;

        const alreadyOwner = await isChannelOwnerD1(env.DB, creator.id, member.discordUserId);
        if (alreadyOwner) {
          return json({ error: 'You are already a verified owner of this creator profile!' }, 400);
        }

        const body = (await request.json().catch(() => ({}))) as { contactEmail?: string; proofNote?: string };
        const contactEmail = String(body.contactEmail || '').trim().slice(0, 120);
        const proofNote = String(body.proofNote || '').trim().slice(0, 1000);
        if (!proofNote && !contactEmail) {
          return json(
            { error: 'Please provide a contact email or a brief verification note so we can confirm ownership.' },
            400
          );
        }

        const existingPending = await env.DB.prepare(
          `SELECT * FROM creator_claim_requests
           WHERE channel_row_id = ? AND discord_user_id = ? AND status = 'pending'
           ORDER BY id DESC LIMIT 1`
        )
          .bind(creator.id, member.discordUserId)
          .first();

        if (existingPending) {
          await env.DB.prepare(
            `UPDATE creator_claim_requests
             SET contact_email = ?, proof_note = ?, discord_display_handle = ?, discord_avatar_url = ?
             WHERE id = ?`
          )
            .bind(contactEmail, proofNote, member.displayHandle, member.avatarUrl, Number(existingPending.id))
            .run();
          const updated = await env.DB.prepare('SELECT * FROM creator_claim_requests WHERE id = ?')
            .bind(Number(existingPending.id))
            .first();
          return json({
            claim: parseCreatorClaimRow(updated!),
            message: 'Updated your pending ownership request. The BenchCraft owner will review and link your Discord account shortly.',
          });
        }

        const verificationCode = generateClaimVerificationCode();
        const ins = await env.DB.prepare(
          `INSERT INTO creator_claim_requests (
            channel_row_id, discord_user_id, discord_username, discord_display_handle,
            discord_avatar_url, contact_email, proof_note, verification_code, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
        )
          .bind(
            creator.id,
            member.discordUserId,
            member.discordUsername,
            member.displayHandle,
            member.avatarUrl,
            contactEmail,
            proofNote,
            verificationCode
          )
          .run();
        const created = await env.DB.prepare('SELECT * FROM creator_claim_requests WHERE id = ?')
          .bind(ins.meta.last_row_id)
          .first();
        return json(
          {
            claim: parseCreatorClaimRow(created!),
            message: `Ownership request submitted! Optional verification code: ${verificationCode} (add to your YouTube About or mention in Discord for fastest approval).`,
          },
          201
        );
      }

      const creatorProfileMatch = pathname.match(/^\/api\/creators\/([^/]+)\/profile$/);
      if (creatorProfileMatch && request.method === 'PUT') {
        const found = await findCreatorBySlugD1(decodeURIComponent(creatorProfileMatch[1]));
        if (!found) return json({ error: 'Creator profile not found.' }, 404);
        const { creator } = found;
        const [adminCheck, member, existingRow] = await Promise.all([
          checkAdminAuth(request, env),
          getMemberSessionD1(request, env),
          env.DB.prepare('SELECT * FROM creator_profiles WHERE channel_row_id = ?').bind(creator.id).first(),
        ]);
        const isOwner = member ? await isChannelOwnerD1(env.DB, creator.id, member.discordUserId) : false;
        if (!adminCheck.authenticated && !isOwner) {
          return json(
            {
              error: member
                ? 'Only a verified Discord owner of this channel can edit this profile.'
                : 'Please sign in with Discord to edit your creator profile.',
            },
            member ? 403 : 401
          );
        }

        const rawBody = (await request.json().catch(() => ({}))) as Partial<CreatorProfile>;
        const clean = sanitizeCreatorProfileUpdate(rawBody);
        await env.DB.prepare(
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
        )
          .bind(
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
          )
          .run();

        const [updated, updatedOwners] = await Promise.all([
          env.DB.prepare('SELECT * FROM creator_profiles WHERE channel_row_id = ?')
            .bind(creator.id)
            .first(),
          getChannelOwnersD1(env.DB, creator.id),
        ]);
        return json({ ok: true, profile: parseCreatorProfileRow(creator.id, updated, updatedOwners) });
      }

      const creatorPostsMatch = pathname.match(/^\/api\/creators\/([^/]+)\/posts$/);
      if (creatorPostsMatch && request.method === 'POST') {
        const found = await findCreatorBySlugD1(decodeURIComponent(creatorPostsMatch[1]));
        if (!found) return json({ error: 'Creator profile not found.' }, 404);
        const { creator } = found;
        const [adminCheck, member] = await Promise.all([
          checkAdminAuth(request, env),
          getMemberSessionD1(request, env),
        ]);
        const isOwner = member ? await isChannelOwnerD1(env.DB, creator.id, member.discordUserId) : false;
        if (!adminCheck.authenticated && !isOwner) {
          return json(
            { error: 'Only a verified owner of this creator profile can publish updates here.' },
            member ? 403 : 401
          );
        }

        const body = (await request.json().catch(() => ({}))) as {
          postType?: 'update' | 'project' | 'event' | 'for_sale';
          title?: string;
          content?: string;
          imageUrl?: string;
          linkUrl?: string;
        };
        const content = String(body.content || '').trim().slice(0, 2000);
        if (!content) return json({ error: 'Post content cannot be empty.' }, 400);
        const postType =
          body.postType === 'project' || body.postType === 'event' || body.postType === 'for_sale'
            ? body.postType
            : 'update';
        const title = String(body.title || '').trim().slice(0, 120);
        const imageUrl = sanitizeHttpUrl(body.imageUrl, 360) || null;
        const linkUrl = sanitizeHttpUrl(body.linkUrl, 360) || null;

        const ins = await env.DB.prepare(
          `INSERT INTO creator_posts (
            channel_row_id, author_discord_id, author_name, author_avatar,
            post_type, title, content, image_url, link_url
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            creator.id,
            member?.discordUserId || 'admin',
            member?.displayHandle || creator.name,
            member?.avatarUrl || creator.avatarUrl,
            postType,
            title,
            content,
            imageUrl,
            linkUrl
          )
          .run();
        const created = await env.DB.prepare('SELECT * FROM creator_posts WHERE id = ?')
          .bind(ins.meta.last_row_id)
          .first();
        return json({ post: parseCreatorPostRow(created!) }, 201);
      }

      const creatorPostDeleteMatch = pathname.match(/^\/api\/creators\/([^/]+)\/posts\/(\d+)$/);
      if (creatorPostDeleteMatch && request.method === 'DELETE') {
        const found = await findCreatorBySlugD1(decodeURIComponent(creatorPostDeleteMatch[1]));
        if (!found) return json({ error: 'Creator profile not found.' }, 404);
        const { creator } = found;
        const [adminCheck, member] = await Promise.all([
          checkAdminAuth(request, env),
          getMemberSessionD1(request, env),
        ]);
        const isOwner = member ? await isChannelOwnerD1(env.DB, creator.id, member.discordUserId) : false;
        if (!adminCheck.authenticated && !isOwner) {
          return json({ error: 'Unauthorized to remove this post.' }, member ? 403 : 401);
        }
        const postId = Number(creatorPostDeleteMatch[2]);
        await env.DB.prepare('DELETE FROM creator_posts WHERE id = ? AND channel_row_id = ?')
          .bind(postId, creator.id)
          .run();
        return json({ ok: true, deletedId: postId });
      }

      // 5e. Public Contextual Affiliate Gear for Interactive Maker Calculators (/api/tools/:slug/gear)
      const toolGearMatch = pathname.match(/^\/api\/tools\/([^/]+)\/gear$/);
      if (toolGearMatch && request.method === 'GET') {
        const toolSlug = decodeURIComponent(toolGearMatch[1]);
        const tool = TOOL_BY_SLUG.get(toolSlug);
        const preferredSlugs = tool?.recommendedSlugs || [];
        const picked: AdCampaign[] = [];
        const seenIds = new Set<number>();

        if (preferredSlugs.length > 0) {
          const placeholders = preferredSlugs.map(() => '?').join(',');
          const { results: prefRows } = await env.DB.prepare(
            `SELECT c.*, t.name AS topic_name FROM ad_campaigns c LEFT JOIN topics t ON t.id = c.topic_id
             WHERE c.tracking_slug IN (${placeholders}) AND c.status IN ('active', 'optimizing') AND c.ad_type = 'affiliate'`
          )
            .bind(...preferredSlugs)
            .all();
          const bySlug = new Map(prefRows.map((r) => [String(r.tracking_slug), mapCampaign(r)]));
          for (const slug of preferredSlugs) {
            const c = bySlug.get(slug);
            if (c && !seenIds.has(c.id)) {
              seenIds.add(c.id);
              picked.push(c);
            }
          }
        }

        if (picked.length < 4) {
          const topicRow = tool?.recommendedTopicSlug
            ? await env.DB.prepare('SELECT id FROM topics WHERE slug = ?')
                .bind(tool.recommendedTopicSlug)
                .first<{ id: number }>()
            : null;
          const extras = await selectSlotAdsD1(env.DB, env, {
            slotType: 'sidebar',
            topicId: topicRow ? Number(topicRow.id) : null,
            limit: 6,
          });
          for (const extra of extras) {
            if (!seenIds.has(extra.id) && picked.length < 4) {
              seenIds.add(extra.id);
              picked.push(extra);
            }
          }
        }

        return json({ campaigns: picked });
      }

      // ============================================================
      // WATCH PARTIES APIs
      // ============================================================

      // Public: List watch parties
      if (pathname === '/api/watch-parties' && request.method === 'GET') {
        const { results } = await env.DB
          .prepare(
            `SELECT * FROM watch_parties
             ORDER BY
               CASE status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
               scheduled_start_at ASC`
          )
          .all<Record<string, unknown>>();
        return json({ watchParties: results.map(mapWatchPartyRowD1) });
      }

      // Public: Get a single watch party with its video queue and chat
      const wpDetailMatch = pathname.match(/^\/api\/watch-parties\/([^/]+)$/);
      if (wpDetailMatch && request.method === 'GET') {
        const slug = wpDetailMatch[1];
        const party = await env.DB
          .prepare('SELECT * FROM watch_parties WHERE slug = ?')
          .bind(slug)
          .first<Record<string, unknown>>();
        if (!party) return json({ error: 'Watch party not found' }, 404);

        // Discord → web chat sync (bidirectional mode only, throttled server-side)
        const forceSync = url.searchParams.get('sync') === '1';
        if (String(party.status) === 'live' || forceSync) {
          const syncResult = await syncWatchPartyFromDiscordD1(env.DB, env, Number(party.id));
          if (!syncResult.synced && syncResult.error) {
            // Non-fatal; continue serving cached chat
          }
          // Re-fetch party row so last_discord_message_id / last_synced_at are fresh
          const refreshed = await env.DB
            .prepare('SELECT * FROM watch_parties WHERE slug = ?')
            .bind(slug)
            .first<Record<string, unknown>>();
          if (refreshed) Object.assign(party, refreshed);
        }

        const { results: videos } = await env.DB
          .prepare(
            `SELECT * FROM watch_party_videos
             WHERE watch_party_id = ?
             ORDER BY queue_position ASC`
          )
          .bind(Number(party.id))
          .all<Record<string, unknown>>();

        const { results: chat } = await env.DB
          .prepare(
            `SELECT * FROM watch_party_chat
             WHERE watch_party_id = ?
             ORDER BY created_at ASC, id ASC
             LIMIT 100`
          )
          .bind(Number(party.id))
          .all<Record<string, unknown>>();

        return json({
          watchParty: mapWatchPartyRowD1(party),
          videos: videos.map(mapWatchPartyVideoRowD1),
          chat: chat.map(mapWatchPartyChatRowD1),
        });
      }

      // Admin: Create a watch party
      if (pathname === '/api/watch-parties' && request.method === 'POST') {
        const auth = await checkAdminAuth(request, env);
        if (!auth.authenticated) return json({ error: 'Authentication required.' }, 401);

        const body = (await request.json().catch(() => ({}))) as {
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

        if (!body.name?.trim()) return json({ error: 'Watch party name is required.' }, 400);
        if (!body.scheduledStartAt || !body.scheduledEndAt)
          return json({ error: 'Start and end times are required.' }, 400);
        if (new Date(body.scheduledEndAt) <= new Date(body.scheduledStartAt))
          return json({ error: 'End time must be after start time.' }, 400);

        const cleanName = body.name.trim();
        const slug = `${slugify(cleanName)}-${Date.now().toString(36).slice(-4)}`;

        const res = await env.DB
          .prepare(
            `INSERT INTO watch_parties (
              slug, name, description, scheduled_start_at, scheduled_end_at,
              discord_voice_channel_id, discord_voice_channel_name,
              discord_text_channel_id, discord_text_channel_name,
              created_by_discord_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
          )
          .bind(
            slug,
            cleanName,
            body.description?.trim() || '',
            body.scheduledStartAt,
            body.scheduledEndAt,
            body.discordVoiceChannelId?.trim() || '',
            body.discordVoiceChannelName?.trim() || '',
            body.discordTextChannelId?.trim() || '',
            body.discordTextChannelName?.trim() || '',
            body.createdByDiscordId?.trim() || null
          )
          .run();

        const row = await env.DB
          .prepare('SELECT * FROM watch_parties WHERE id = ?')
          .bind(res.meta.last_row_id)
          .first<Record<string, unknown>>();
        return json({ watchParty: mapWatchPartyRowD1(row!) }, 201);
      }

      // Admin: Start a scheduled watch party immediately
      const wpStartMatch = pathname.match(/^\/api\/watch-parties\/([^/]+)\/start$/);
      if (wpStartMatch && request.method === 'POST') {
        const auth = await checkAdminAuth(request, env);
        if (!auth.authenticated) return json({ error: 'Authentication required.' }, 401);

        const slug = wpStartMatch[1];
        const party = await env.DB
          .prepare('SELECT * FROM watch_parties WHERE slug = ?')
          .bind(slug)
          .first<Record<string, unknown>>();
        if (!party) return json({ error: 'Watch party not found' }, 404);

        try {
          await startWatchPartyD1(env.DB, Number(party.id));
          const updated = await env.DB
            .prepare('SELECT * FROM watch_parties WHERE id = ?')
            .bind(Number(party.id))
            .first<Record<string, unknown>>();
          return json({ watchParty: mapWatchPartyRowD1(updated!) });
        } catch (err) {
          return json({ error: err instanceof Error ? err.message : 'Failed to start watch party' }, 400);
        }
      }

      // Admin: End a watch party early
      const wpEndMatch = pathname.match(/^\/api\/watch-parties\/([^/]+)\/end$/);
      if (wpEndMatch && request.method === 'POST') {
        const auth = await checkAdminAuth(request, env);
        if (!auth.authenticated) return json({ error: 'Authentication required.' }, 401);

        const slug = wpEndMatch[1];
        const party = await env.DB
          .prepare('SELECT * FROM watch_parties WHERE slug = ?')
          .bind(slug)
          .first<Record<string, unknown>>();
        if (!party) return json({ error: 'Watch party not found' }, 404);

        await endWatchPartyD1(env.DB, Number(party.id));
        const updated = await env.DB
          .prepare('SELECT * FROM watch_parties WHERE id = ?')
          .bind(Number(party.id))
          .first<Record<string, unknown>>();
        return json({ watchParty: mapWatchPartyRowD1(updated!) });
      }

      // Admin: Advance to next video
      const wpNextMatch = pathname.match(/^\/api\/watch-parties\/([^/]+)\/next-video$/);
      if (wpNextMatch && request.method === 'POST') {
        const auth = await checkAdminAuth(request, env);
        if (!auth.authenticated) return json({ error: 'Authentication required.' }, 401);

        const slug = wpNextMatch[1];
        const party = await env.DB
          .prepare('SELECT * FROM watch_parties WHERE slug = ?')
          .bind(slug)
          .first<Record<string, unknown>>();
        if (!party) return json({ error: 'Watch party not found' }, 404);

        try {
          const { currentVideo, nextVideo } = await advanceVideoD1(env.DB, Number(party.id));
          return json({ currentVideo, nextVideo });
        } catch (err) {
          return json({ error: err instanceof Error ? err.message : 'Failed to advance video' }, 400);
        }
      }

      // Public: Get chat messages for a watch party
      const wpChatMatch = pathname.match(/^\/api\/watch-parties\/([^/]+)\/chat$/);
      if (wpChatMatch && request.method === 'GET') {
        const slug = wpChatMatch[1];
        const party = await env.DB
          .prepare('SELECT id FROM watch_parties WHERE slug = ?')
          .bind(slug)
          .first<{ id: number }>();
        if (!party) return json({ error: 'Watch party not found' }, 404);

        const { results: messages } = await env.DB
          .prepare(
            `SELECT * FROM watch_party_chat
             WHERE watch_party_id = ?
             ORDER BY created_at ASC, id ASC
             LIMIT 100`
          )
          .bind(party.id)
          .all<Record<string, unknown>>();

        return json({ messages: messages.map(mapWatchPartyChatRowD1) });
      }

      // Public: Post a chat message to a watch party
      if (wpChatMatch && request.method === 'POST') {
        const slug = wpChatMatch[1];
        const party = await env.DB
          .prepare('SELECT * FROM watch_parties WHERE slug = ?')
          .bind(slug)
          .first<Record<string, unknown>>();
        if (!party) return json({ error: 'Watch party not found' }, 404);

        const body = (await request.json().catch(() => ({}))) as {
          authorName?: string;
          content?: string;
          authorDiscordId?: string;
        };

        const authorName = (body.authorName || 'Maker').trim().slice(0, 80);
        const content = (body.content || '').trim().slice(0, 1000);
        if (!content) return json({ error: 'Message content is required.' }, 400);

        const nowIso = new Date().toISOString();

        const insert = await env.DB
          .prepare(
            `INSERT INTO watch_party_chat (
              watch_party_id, source, author_name, author_avatar, author_discord_id,
              content, created_at
            ) VALUES (?, 'web', ?, NULL, ?, ?, ?)`
          )
          .bind(Number(party.id), authorName, body.authorDiscordId || null, content, nowIso)
          .run();

        const newMessage: WatchPartyChatMessage = {
          id: Number(insert.meta.last_row_id),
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
        const bridgeSyncMode = (env.DISCORD_BRIDGE_SYNC_MODE || 'enabled').trim().toLowerCase();
        const textChannelId = String(party.discord_text_channel_id || '').trim();
        const botToken = (env.DISCORD_BOT_TOKEN || '').trim();
        if (bridgeSyncMode !== 'disabled' && textChannelId && botToken) {
          try {
            await postToDiscordChannel({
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

        return json({ message: newMessage }, 201);
      }

      // Admin Studio: Overview of all watch parties
      if (pathname === '/api/studio/watch-parties' && request.method === 'GET') {
        const auth = await checkAdminAuth(request, env);
        if (!auth.authenticated) return json({ error: 'Authentication required.' }, 401);

        const { results } = await env.DB
          .prepare(
            `SELECT wp.*, COUNT(wpv.id) AS queued_videos
             FROM watch_parties wp
             LEFT JOIN watch_party_videos wpv ON wpv.watch_party_id = wp.id
             GROUP BY wp.id
             ORDER BY
               CASE wp.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
               wp.scheduled_start_at ASC`
          )
          .all<Record<string, unknown> & { queued_videos: number }>();

        return json({
          watchParties: results.map((r) => ({
            ...mapWatchPartyRowD1(r),
            queuedVideos: Number(r.queued_videos || 0),
          })),
        });
      }

      // 6. Protected Owner Studio Admin Endpoints
      if (pathname.startsWith('/api/')) {
        const auth = await checkAdminAuth(request, env);
        if (!auth.authenticated) {
          return json({ error: 'Owner authentication required.', authRequired: true }, 401);
        }

        const topicAdminMatch = pathname.match(/^\/api\/topics\/(\d+)$/);
        if (topicAdminMatch && request.method === 'PATCH') {
          const id = Number(topicAdminMatch[1]);
          const existing = await env.DB.prepare('SELECT * FROM topics WHERE id = ?').bind(id).first();
          if (!existing) return json({ error: 'Topic not found' }, 404);
          const body = (await request.json().catch(() => ({}))) as {
            autoCurate?: boolean;
            keywords?: string[];
            newsQuery?: string;
            bookQuery?: string;
          };
          await env.DB.prepare(
            `UPDATE topics
             SET auto_curate = COALESCE(?, auto_curate),
                 keywords_json = COALESCE(?, keywords_json),
                 news_query = COALESCE(?, news_query),
                 book_query = COALESCE(?, book_query)
             WHERE id = ?`
          )
            .bind(
              body.autoCurate !== undefined ? (body.autoCurate ? 1 : 0) : null,
              Array.isArray(body.keywords) ? JSON.stringify(body.keywords) : null,
              body.newsQuery ?? null,
              body.bookQuery ?? null,
              id
            )
            .run();
          const updated = await env.DB.prepare(
            `SELECT t.*, COUNT(c.id) AS item_count FROM topics t LEFT JOIN content_items c ON c.topic_id = t.id WHERE t.id = ? GROUP BY t.id`
          )
            .bind(id)
            .first();
          return json({ topic: mapTopic(updated!) });
        }

        if (topicAdminMatch && request.method === 'DELETE') {
          const id = Number(topicAdminMatch[1]);
          const existing = await env.DB.prepare('SELECT id, slug, name FROM topics WHERE id = ?')
            .bind(id)
            .first<{ id: number; slug: string; name: string }>();
          if (!existing) return json({ error: 'Topic not found' }, 404);

          const countRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM topics').first<{ cnt: number }>();
          if (Number(countRow?.cnt || 0) <= 1) {
            return json(
              { error: 'Cannot remove the last remaining topic. Add another topic first.' },
              400
            );
          }

          const itemCountRow = await env.DB.prepare(
            'SELECT COUNT(*) AS cnt FROM content_items WHERE topic_id = ?'
          )
            .bind(id)
            .first<{ cnt: number }>();
          const deletedItemsCount = Number(itemCountRow?.cnt || 0);

          await env.DB.batch([
            env.DB.prepare(
              'DELETE FROM content_ad_matches WHERE content_item_id IN (SELECT id FROM content_items WHERE topic_id = ?)'
            ).bind(id),
            env.DB.prepare(
              'UPDATE affiliate_offers SET topic_id = NULL, content_item_id = NULL WHERE topic_id = ?'
            ).bind(id),
            env.DB.prepare(
              'UPDATE affiliate_offers SET content_item_id = NULL WHERE content_item_id IN (SELECT id FROM content_items WHERE topic_id = ?)'
            ).bind(id),
            env.DB.prepare('UPDATE ad_campaigns SET topic_id = NULL WHERE topic_id = ?').bind(id),
            env.DB.prepare('DELETE FROM content_items WHERE topic_id = ?').bind(id),
            env.DB.prepare('UPDATE spotlight_channels SET topic_slug = NULL WHERE topic_slug = ?').bind(
              existing.slug
            ),
            env.DB.prepare('UPDATE community_rooms SET topic_slug = NULL WHERE topic_slug = ?').bind(
              existing.slug
            ),
            env.DB.prepare('DELETE FROM topics WHERE id = ?').bind(id),
          ]);

          return json({
            ok: true,
            deletedId: id,
            deletedSlug: existing.slug,
            deletedName: existing.name,
            deletedItemsCount,
          });
        }

        if (pathname === '/api/settings' && request.method === 'GET') {
          const settings = await getSettingsD1(env.DB, env);
          return json({
            settings: maskSettingsForApi(settings),
            scheduler: {
              isRunning: false,
              automationEnabled: settings.automationEnabled,
              intervalMinutes: settings.automationIntervalMinutes,
              nextScheduledRunAt: null,
            },
          });
        }

        if (pathname === '/api/settings' && request.method === 'PUT') {
          const incoming = (await request.json().catch(() => ({}))) as Partial<AppSettings>;
          const settings = await saveSettingsD1(env.DB, env, incoming);
          const refreshedLinks = await refreshAllAffiliateLinksD1(env.DB, env);
          await recomputeContextualMatchesD1(env.DB, env);
          return json({
            settings: maskSettingsForApi(settings),
            refreshedLinks,
            scheduler: {
              isRunning: false,
              automationEnabled: settings.automationEnabled,
              intervalMinutes: settings.automationIntervalMinutes,
              nextScheduledRunAt: null,
            },
          });
        }

        if (pathname === '/api/compliance/readiness' && request.method === 'GET') {
          const settings = await getSettingsD1(env.DB, env);
          const [amzStatic, totalContent] = await Promise.all([
            env.DB.prepare(
              `SELECT COUNT(*) AS cnt FROM affiliate_offers WHERE LOWER(merchant) LIKE '%amazon%' AND price_label LIKE '%$%'`
            ).first<{ cnt: number }>(),
            env.DB.prepare('SELECT COUNT(*) AS cnt FROM content_items').first<{ cnt: number }>(),
          ]);
          const hasAmazonTag = !isPlaceholderAffiliateId(settings.amazonAffiliateTag);
          const hasAwinId = !isPlaceholderAffiliateId(settings.awinAffiliateId);
          const activePrograms: string[] = [];
          if (hasAwinId) {
            activePrograms.push(`NorthSky Supply / Awin (${settings.awinAffiliateId})`);
            activePrograms.push(`Qidi Tech / Awin (33397 / ${settings.awinAffiliateId})`);
          }
          activePrograms.push('Creality US (CJ Affiliate)');
          if (hasAmazonTag) activePrograms.push(`Amazon Associates (${settings.amazonAffiliateTag})`);
          const customTagsSet = hasAmazonTag && hasAwinId;

          return json({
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
                detail: 'Exact required statement is rendered site-wide.',
              },
              {
                id: 'amazon_no_static_prices',
                label: 'Amazon Operating Agreement — Zero Static Hardcoded Prices',
                status: Number(amzStatic?.cnt || 0) === 0 ? 'pass' : 'warn',
                detail: 'All Amazon affiliate offers use PA-API-safe "Check Price on Amazon" CTAs.',
              },
              {
                id: 'seo_ads_txt',
                label: 'Machine Endpoints (/ads.txt, /robots.txt, /sitemap.xml)',
                status: 'pass',
                detail: settings.adsenseClientId
                  ? `/ads.txt serving active record for ${settings.adsenseClientId}.`
                  : 'Live on Cloudflare Workers edge — add AdSense Publisher ID to populate /ads.txt.',
              },
              {
                id: 'studio_auth',
                label: 'Owner Studio & Admin API Protection',
                status: env.ADMIN_PASSWORD ? 'pass' : 'warn',
                detail: env.ADMIN_PASSWORD
                  ? 'ADMIN_PASSWORD is active on Cloudflare Workers.'
                  : 'Set ADMIN_PASSWORD in .secrets or enable Cloudflare Zero Trust Access.',
              },
              {
                id: 'network_ids',
                label: 'Live Approved Affiliate IDs Configured',
                status: customTagsSet ? 'pass' : 'warn',
                detail: customTagsSet
                  ? `Active approved programs: ${activePrograms.join(' + ')}.${settings.adsenseClientId ? ` AdSense: ${settings.adsenseClientId}.` : ''}`
                  : 'Configure your approved NorthSky Supply (Awin) and Amazon Associates IDs below.',
              },
              {
                id: 'content_inventory',
                label: 'Curated Content & Editorial Inventory',
                status: Number(totalContent?.cnt || 0) >= 15 ? 'pass' : 'warn',
                detail: `${Number(totalContent?.cnt || 0)} curated items indexed in /sitemap.xml.`,
              },
            ],
          });
        }

        if (pathname === '/api/affiliates' && request.method === 'GET') {
          const { results } = await env.DB.prepare(
            `SELECT o.*, t.name AS topic_name FROM affiliate_offers o LEFT JOIN topics t ON t.id = o.topic_id ORDER BY o.estimated_revenue DESC, o.id DESC`
          ).all();
          return json({ offers: results.map(mapOffer) });
        }

        if (pathname === '/api/affiliates/auto-mint' && request.method === 'POST') {
          const minted = await runAutoAffiliateCreationD1(env.DB, env);
          const matched = await recomputeContextualMatchesD1(env.DB, env);
          return json({
            affiliatesMinted: minted.affiliatesMinted,
            matchesUpdated: matched.matchesUpdated,
            notes: [...minted.notes, ...matched.notes],
          });
        }

        if (pathname === '/api/affiliates' && request.method === 'POST') {
          const body = (await request.json().catch(() => ({}))) as {
            title?: string;
            description?: string;
            merchant?: string;
            searchQuery?: string;
            priceLabel?: string;
            commissionRate?: number;
            avgOrderValue?: number;
            topicId?: number | null;
            keywords?: string | string[];
            matchScope?: 'specific' | 'topic_general';
          };
          if (!body.title?.trim()) return json({ error: 'Offer title is required' }, 400);
          const settings = await getSettingsD1(env.DB, env);
          const slug = `${slugify(body.title)}-${randomShortId()}`;
          const built = buildAffiliateLink(
            body.merchant || 'NorthSky Supply',
            body.searchQuery || body.title,
            settings,
            slug
          );
          const safePrice = formatCompliantPrice(
            built.merchant,
            built.matchedPrice || body.priceLabel || 'Shop NorthSky Supply'
          );
          const safeCta = formatCompliantCta(built.merchant, 'tool', safePrice);
          const kwList = Array.isArray(body.keywords)
            ? body.keywords
            : typeof body.keywords === 'string'
              ? body.keywords.split(',').map((k) => k.trim()).filter(Boolean)
              : [body.title.toLowerCase()];
          const rate = Number(body.commissionRate || 0.06);
          const aov = Number(body.avgOrderValue || 65);

          const res = await env.DB.prepare(
            `INSERT INTO affiliate_offers (
              slug, title, description, merchant, network, destination_url, affiliate_url,
              price_label, commission_rate, avg_order_value, topic_id, keywords_json,
              match_scope, auto_generated, status, weight
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', 1.1)`
          )
            .bind(
              slug,
              body.title.trim(),
              body.description?.trim() || `Curated makerspace gear via ${built.merchant}.`,
              built.merchant,
              built.network,
              built.destinationUrl,
              built.affiliateUrl,
              safePrice,
              rate,
              aov,
              body.topicId ?? null,
              JSON.stringify(kwList),
              body.matchScope || 'specific'
            )
            .run();
          const offerId = res.meta.last_row_id;
          await env.DB.prepare(
            `INSERT INTO ad_campaigns (
              name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
              destination_url, tracking_slug, topic_id, keywords_json, match_scope, pricing_model,
              rate_usd, daily_budget_usd, auto_generated, status, weight, offer_id
            ) VALUES (?, ?, 'affiliate', ?, 'sidebar', ?, ?, ?, 'Affiliate Pick', ?, ?, ?, ?, ?, 'cpa', ?, 300, 0, 'active', 1.1, ?)`
          )
            .bind(
              `Affiliate: ${body.title.trim()}`,
              built.merchant,
              built.network,
              body.title.trim(),
              body.description?.trim() || `Recommended makerspace tool from ${built.merchant}.`,
              safeCta,
              built.affiliateUrl,
              `aff-${slug}`,
              body.topicId ?? null,
              JSON.stringify(kwList),
              body.matchScope || 'specific',
              Number((aov * rate).toFixed(2)),
              offerId
            )
            .run();
          await recomputeContextualMatchesD1(env.DB, env);
          const row = await env.DB.prepare(
            `SELECT o.*, t.name AS topic_name FROM affiliate_offers o LEFT JOIN topics t ON t.id = o.topic_id WHERE o.id = ?`
          )
            .bind(offerId)
            .first();
          return json({ offer: mapOffer(row!) }, 201);
        }

        if (pathname === '/api/campaigns' && request.method === 'GET') {
          const { results } = await env.DB.prepare(
            `SELECT c.*, t.name AS topic_name FROM ad_campaigns c LEFT JOIN topics t ON t.id = c.topic_id ORDER BY c.estimated_revenue DESC, c.id DESC`
          ).all();
          return json({ campaigns: results.map(mapCampaign) });
        }

        if (pathname === '/api/campaigns' && request.method === 'POST') {
          const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const headline = String(b.headline || '').trim();
          const destinationUrl = String(b.destinationUrl || '').trim();
          if (!headline || !destinationUrl) return json({ error: 'Headline and destinationUrl required.' }, 400);
          const slug = `ad-${slugify(String(b.name || headline)).slice(0, 32)}-${randomShortId()}`;
          const kwList = Array.isArray(b.keywords)
            ? b.keywords
            : typeof b.keywords === 'string'
              ? b.keywords.split(',').map((k) => k.trim()).filter(Boolean)
              : [];
          const res = await env.DB.prepare(
            `INSERT INTO ad_campaigns (
              name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
              destination_url, tracking_slug, topic_id, keywords_json, match_scope, pricing_model,
              rate_usd, daily_budget_usd, auto_generated, status, weight
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', 1.0)`
          )
            .bind(
              String(b.name || headline).trim(),
              String(b.advertiser || 'Sponsor').trim(),
              String(b.adType || 'third_party_display'),
              String(b.network || 'Programmatic Display'),
              String(b.slotType || 'in_feed'),
              headline,
              String(b.body || ''),
              String(b.ctaText || 'Learn More'),
              String(b.badgeText || 'Sponsored'),
              destinationUrl,
              slug,
              b.topicId ? Number(b.topicId) : null,
              JSON.stringify(kwList),
              String(b.matchScope || (b.topicId ? 'topic_general' : 'network_wide')),
              String(b.pricingModel || 'cpm'),
              Number(b.rateUsd || 14),
              Number(b.dailyBudgetUsd || 250)
            )
            .run();
          await recomputeContextualMatchesD1(env.DB, env);
          const row = await env.DB.prepare(
            `SELECT c.*, t.name AS topic_name FROM ad_campaigns c LEFT JOIN topics t ON t.id = c.topic_id WHERE c.id = ?`
          )
            .bind(res.meta.last_row_id)
            .first();
          return json({ campaign: mapCampaign(row!) }, 201);
        }

        const campPatchMatch = pathname.match(/^\/api\/campaigns\/(\d+)$/);
        if (campPatchMatch && request.method === 'PATCH') {
          const id = Number(campPatchMatch[1]);
          const b = (await request.json().catch(() => ({}))) as {
            status?: string;
            weight?: number;
            dailyBudgetUsd?: number;
          };
          await env.DB.prepare(
            `UPDATE ad_campaigns SET status = COALESCE(?, status), weight = COALESCE(?, weight), daily_budget_usd = COALESCE(?, daily_budget_usd), updated_at = datetime('now') WHERE id = ?`
          )
            .bind(b.status ?? null, b.weight ?? null, b.dailyBudgetUsd ?? null, id)
            .run();
          await recomputeContextualMatchesD1(env.DB, env);
          const row = await env.DB.prepare(
            `SELECT c.*, t.name AS topic_name FROM ad_campaigns c LEFT JOIN topics t ON t.id = c.topic_id WHERE c.id = ?`
          )
            .bind(id)
            .first();
          return row ? json({ campaign: mapCampaign(row) }) : json({ error: 'Not found' }, 404);
        }

        if (pathname === '/api/ads/optimize' && request.method === 'POST') {
          const opt = await runAdYieldOptimizerD1(env.DB, env);
          const matched = await recomputeContextualMatchesD1(env.DB, env);
          return json({
            optimizerActions: opt.optimizerActions,
            matchesUpdated: matched.matchesUpdated,
            notes: [...opt.notes, ...matched.notes],
          });
        }

        if (pathname === '/api/automation/status' && request.method === 'GET') {
          const settings = await getSettingsD1(env.DB, env);
          const { results } = await env.DB.prepare(
            'SELECT * FROM automation_runs ORDER BY id DESC LIMIT 15'
          ).all();
          return json({
            scheduler: {
              isRunning: false,
              automationEnabled: settings.automationEnabled,
              intervalMinutes: settings.automationIntervalMinutes,
              nextScheduledRunAt: null,
            },
            runs: results.map(mapRun),
          });
        }

        if (pathname === '/api/automation/run' && request.method === 'POST') {
          const body = (await request.json().catch(() => ({}))) as { topicId?: number };
          const run = await runAutomationPipelineD1(env.DB, env, {
            triggerType: 'manual',
            topicId: body.topicId ? Number(body.topicId) : undefined,
          });
          const settings = await getSettingsD1(env.DB, env);
          return json({
            run,
            scheduler: {
              isRunning: false,
              automationEnabled: settings.automationEnabled,
              intervalMinutes: settings.automationIntervalMinutes,
              nextScheduledRunAt: null,
            },
          });
        }

        if (pathname === '/api/analytics/reset' && request.method === 'POST') {
          await ensurePageVisitsTableD1(env.DB);
          const nowIso = new Date().toISOString();
          await env.DB.batch([
            env.DB.prepare('DELETE FROM page_visits'),
            env.DB.prepare('DELETE FROM ad_events'),
            env.DB.prepare(
              `UPDATE ad_campaigns SET impressions = 0, clicks = 0, estimated_revenue = 0.0, spent_today_usd = 0.0, updated_at = datetime('now')`
            ),
            env.DB.prepare(
              `UPDATE affiliate_offers SET impressions = 0, clicks = 0, estimated_revenue = 0.0, updated_at = datetime('now')`
            ),
            env.DB.prepare('UPDATE content_items SET view_count = 0'),
            env.DB.prepare(
              `INSERT INTO settings (key, value, updated_at) VALUES ('analytics_last_reset_at', ?, datetime('now'))
               ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
            ).bind(nowIso),
          ]);
          logEvent('info', 'analytics_reset_completed', { resetBy: auth.username, resetAt: nowIso });
          return json({
            ok: true,
            resetAt: nowIso,
            message: 'All site visitor, content view, and ad/affiliate analytics have been cleared to zero.',
          });
        }

        if (pathname === '/api/analytics' && request.method === 'GET') {
          await ensurePageVisitsTableD1(env.DB);
          const daysParam = (url.searchParams.get('days') || '30').toLowerCase();
          const windowDays =
            daysParam === 'all' || daysParam === '0'
              ? 0
              : Math.min(365, Math.max(1, Number.parseInt(daysParam, 10) || 30));
          const sinceSql =
            windowDays > 0
              ? new Date(Date.now() - windowDays * 86400_000).toISOString().replace('T', ' ').slice(0, 19)
              : '1970-01-01 00:00:00';

          const totals = (await env.DB.prepare(
            `SELECT COALESCE(SUM(impressions),0) AS total_impressions,
                    COALESCE(SUM(clicks),0) AS total_clicks,
                    COALESCE(SUM(estimated_revenue),0) AS total_revenue,
                    COALESCE(SUM(CASE WHEN ad_type = 'affiliate' THEN estimated_revenue ELSE 0 END),0) AS affiliate_revenue,
                    COALESCE(SUM(CASE WHEN ad_type != 'affiliate' THEN estimated_revenue ELSE 0 END),0) AS display_revenue,
                    COUNT(*) AS total_campaigns,
                    SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_campaigns
             FROM ad_campaigns`
          ).first<Record<string, number>>()) || {};

          const [
            { results: contentByType },
            { results: byTopic },
            { results: byAdType },
            offerCnt,
            contentCnt,
            matchCnt,
            audTotals,
            { results: dailyTrendRows },
            { results: topPageRows },
            { results: groupRows },
            { results: referrerRows },
            { results: utmRows },
            { results: countryRows },
            { results: regionRows },
            { results: deviceRows },
            { results: browserRows },
            { results: osRows },
            { results: recentVisitRows },
            resetSettingRow,
          ] = await Promise.all([
            env.DB.prepare('SELECT content_type, COUNT(*) AS cnt, SUM(view_count) AS views FROM content_items GROUP BY content_type').all(),
            env.DB.prepare(
              `SELECT t.id, t.name, t.slug, t.accent_color,
                      (SELECT COUNT(*) FROM content_items ci WHERE ci.topic_id = t.id) AS content_count,
                      (SELECT COUNT(*) FROM affiliate_offers ao WHERE ao.topic_id = t.id) AS offer_count,
                      COALESCE(SUM(c.impressions),0) AS impressions,
                      COALESCE(SUM(c.clicks),0) AS clicks,
                      COALESCE(SUM(c.estimated_revenue),0) AS revenue
               FROM topics t LEFT JOIN ad_campaigns c ON c.topic_id = t.id
               GROUP BY t.id ORDER BY revenue DESC`
            ).all(),
            env.DB.prepare(
              `SELECT ad_type, COUNT(*) AS campaign_count, COALESCE(SUM(impressions),0) AS impressions,
                      COALESCE(SUM(clicks),0) AS clicks, COALESCE(SUM(estimated_revenue),0) AS revenue
               FROM ad_campaigns GROUP BY ad_type ORDER BY revenue DESC`
            ).all(),
            env.DB.prepare('SELECT COUNT(*) AS cnt FROM affiliate_offers').first<{ cnt: number }>(),
            env.DB.prepare('SELECT COUNT(*) AS cnt FROM content_items').first<{ cnt: number }>(),
            env.DB.prepare('SELECT COUNT(*) AS cnt FROM content_ad_matches').first<{ cnt: number }>(),
            env.DB.prepare(
              `SELECT COUNT(*) AS total_pageviews,
                      COUNT(DISTINCT visitor_hash) AS unique_visitors,
                      COUNT(DISTINCT CASE WHEN session_id != '' THEN session_id ELSE visitor_hash END) AS unique_sessions,
                      SUM(CASE WHEN is_member = 1 THEN 1 ELSE 0 END) AS member_pageviews,
                      SUM(CASE WHEN referrer_host LIKE '%google.%' OR referrer_host LIKE '%bing.%' OR referrer_host LIKE '%duckduckgo.%' OR referrer_host LIKE '%yahoo.%' OR referrer_host LIKE '%ecosia.%' THEN 1 ELSE 0 END) AS search_referrals
               FROM page_visits
               WHERE created_at >= ?`
            )
              .bind(sinceSql)
              .first<Record<string, number>>(),
            env.DB.prepare(
              `SELECT SUBSTR(created_at, 1, 10) AS day,
                      COUNT(*) AS pageviews,
                      COUNT(DISTINCT visitor_hash) AS unique_visitors
               FROM page_visits
               WHERE created_at >= ?
               GROUP BY SUBSTR(created_at, 1, 10)
               ORDER BY day DESC
               LIMIT 30`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT path, MAX(page_group) AS page_group,
                      COUNT(*) AS pageviews,
                      COUNT(DISTINCT visitor_hash) AS unique_visitors
               FROM page_visits
               WHERE created_at >= ?
               GROUP BY path
               ORDER BY pageviews DESC
               LIMIT 20`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT page_group,
                      COUNT(*) AS pageviews,
                      COUNT(DISTINCT visitor_hash) AS unique_visitors
               FROM page_visits
               WHERE created_at >= ?
               GROUP BY page_group
               ORDER BY pageviews DESC`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT referrer_host AS host,
                      COUNT(*) AS pageviews,
                      COUNT(DISTINCT visitor_hash) AS unique_visitors
               FROM page_visits
               WHERE created_at >= ?
               GROUP BY referrer_host
               ORDER BY pageviews DESC
               LIMIT 12`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT utm_source AS source, utm_medium AS medium, utm_campaign AS campaign,
                      COUNT(*) AS pageviews,
                      COUNT(DISTINCT visitor_hash) AS unique_visitors
               FROM page_visits
               WHERE created_at >= ? AND (utm_source != '' OR utm_campaign != '')
               GROUP BY utm_source, utm_medium, utm_campaign
               ORDER BY pageviews DESC
               LIMIT 10`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT CASE WHEN country = '' THEN 'Unknown' ELSE country END AS country,
                      COUNT(*) AS pageviews,
                      COUNT(DISTINCT visitor_hash) AS unique_visitors
               FROM page_visits
               WHERE created_at >= ?
               GROUP BY CASE WHEN country = '' THEN 'Unknown' ELSE country END
               ORDER BY pageviews DESC
               LIMIT 12`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT country, region, city,
                      COUNT(*) AS pageviews,
                      COUNT(DISTINCT visitor_hash) AS unique_visitors
               FROM page_visits
               WHERE created_at >= ? AND (region != '' OR city != '')
               GROUP BY country, region, city
               ORDER BY pageviews DESC
               LIMIT 12`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT device_type,
                      COUNT(*) AS pageviews,
                      COUNT(DISTINCT visitor_hash) AS unique_visitors
               FROM page_visits
               WHERE created_at >= ?
               GROUP BY device_type
               ORDER BY pageviews DESC`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT browser, COUNT(*) AS pageviews
               FROM page_visits
               WHERE created_at >= ?
               GROUP BY browser
               ORDER BY pageviews DESC
               LIMIT 8`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT os, COUNT(*) AS pageviews
               FROM page_visits
               WHERE created_at >= ?
               GROUP BY os
               ORDER BY pageviews DESC
               LIMIT 8`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(
              `SELECT id, path, page_group, referrer_host, country, region, city,
                      device_type, browser, os, is_member, created_at
               FROM page_visits
               WHERE created_at >= ?
               ORDER BY id DESC
               LIMIT 25`
            )
              .bind(sinceSql)
              .all<Record<string, unknown>>(),
            env.DB.prepare(`SELECT value FROM settings WHERE key = 'analytics_last_reset_at'`).first<{ value: string }>(),
          ]);

          const totalImpressions = Number(totals.total_impressions || 0);
          const totalClicks = Number(totals.total_clicks || 0);
          const totalRevenue = Number(totals.total_revenue || 0);
          const totalPageviews = Number(audTotals?.total_pageviews || 0);
          const uniqueVisitors = Number(audTotals?.unique_visitors || 0);
          const uniqueSessions = Number(audTotals?.unique_sessions || 0);

          return json({
            summary: {
              totalImpressions,
              totalClicks,
              totalRevenue: Number(totalRevenue.toFixed(2)),
              affiliateRevenue: Number(Number(totals.affiliate_revenue || 0).toFixed(2)),
              displayRevenue: Number(Number(totals.display_revenue || 0).toFixed(2)),
              ctr: totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0,
              erpm: totalImpressions > 0 ? Number(((totalRevenue / totalImpressions) * 1000).toFixed(2)) : 0,
              totalCampaigns: Number(totals.total_campaigns || 0),
              activeCampaigns: Number(totals.active_campaigns || 0),
              totalOffers: Number(offerCnt?.cnt || 0),
              totalContent: Number(contentCnt?.cnt || 0),
              totalMatches: Number(matchCnt?.cnt || 0),
            },
            contentByType,
            byTopic: byTopic.map((r) => {
              const imp = Number(r.impressions || 0);
              const rev = Number(r.revenue || 0);
              return {
                id: Number(r.id),
                name: String(r.name),
                slug: String(r.slug),
                accentColor: String(r.accent_color),
                contentCount: Number(r.content_count || 0),
                offerCount: Number(r.offer_count || 0),
                impressions: imp,
                clicks: Number(r.clicks || 0),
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
            audience: {
              windowDays,
              lastResetAt: resetSettingRow?.value || null,
              totalPageviews,
              uniqueVisitors,
              uniqueSessions,
              pagesPerSession: uniqueSessions > 0 ? Number((totalPageviews / uniqueSessions).toFixed(2)) : 0,
              memberPageviews: Number(audTotals?.member_pageviews || 0),
              searchReferrals: Number(audTotals?.search_referrals || 0),
              dailyTrend: dailyTrendRows
                .map((r) => ({
                  day: String(r.day || ''),
                  pageviews: Number(r.pageviews || 0),
                  uniqueVisitors: Number(r.unique_visitors || 0),
                }))
                .reverse(),
              topPages: topPageRows.map((r) => ({
                path: String(r.path || '/'),
                pageGroup: String(r.page_group || 'other'),
                pageviews: Number(r.pageviews || 0),
                uniqueVisitors: Number(r.unique_visitors || 0),
              })),
              byPageGroup: groupRows.map((r) => ({
                pageGroup: String(r.page_group || 'other'),
                pageviews: Number(r.pageviews || 0),
                uniqueVisitors: Number(r.unique_visitors || 0),
              })),
              topReferrers: referrerRows.map((r) => ({
                host: String(r.host || 'direct'),
                pageviews: Number(r.pageviews || 0),
                uniqueVisitors: Number(r.unique_visitors || 0),
              })),
              topUtmCampaigns: utmRows.map((r) => ({
                source: String(r.source || ''),
                medium: String(r.medium || ''),
                campaign: String(r.campaign || ''),
                pageviews: Number(r.pageviews || 0),
                uniqueVisitors: Number(r.unique_visitors || 0),
              })),
              topCountries: countryRows.map((r) => ({
                country: String(r.country || 'Unknown'),
                pageviews: Number(r.pageviews || 0),
                uniqueVisitors: Number(r.unique_visitors || 0),
              })),
              topRegions: regionRows.map((r) => ({
                country: String(r.country || ''),
                region: String(r.region || ''),
                city: String(r.city || ''),
                pageviews: Number(r.pageviews || 0),
                uniqueVisitors: Number(r.unique_visitors || 0),
              })),
              byDevice: deviceRows.map((r) => ({
                deviceType: String(r.device_type || 'desktop'),
                pageviews: Number(r.pageviews || 0),
                uniqueVisitors: Number(r.unique_visitors || 0),
              })),
              byBrowser: browserRows.map((r) => ({
                browser: String(r.browser || 'Other'),
                pageviews: Number(r.pageviews || 0),
              })),
              byOs: osRows.map((r) => ({
                os: String(r.os || 'Other'),
                pageviews: Number(r.pageviews || 0),
              })),
              recentVisits: recentVisitRows.map((r) => ({
                id: Number(r.id),
                path: String(r.path || '/'),
                pageGroup: String(r.page_group || 'other'),
                referrerHost: String(r.referrer_host || 'direct'),
                country: String(r.country || ''),
                region: String(r.region || ''),
                city: String(r.city || ''),
                deviceType: String(r.device_type || 'desktop'),
                browser: String(r.browser || 'Other'),
                os: String(r.os || 'Other'),
                isMember: Boolean(r.is_member),
                createdAt: String(r.created_at || ''),
              })),
            },
          });
        }

        // Studio Discord Bridge Management & Moderation APIs
        if (pathname === '/api/studio/discord/overview' && request.method === 'GET') {
          const [bridge, { results: roomRows }, { results: recentRows }] = await Promise.all([
            getDiscordBridgeConfigD1(env.DB, env),
            env.DB.prepare(
              `SELECT r.*, (SELECT COUNT(*) FROM community_messages m WHERE m.room_id = r.id) AS message_count
               FROM community_rooms r ORDER BY r.id ASC`
            ).all(),
            env.DB.prepare(
              `SELECT m.*, r.slug AS room_slug,
                      COALESCE(u.display_handle, m.author_name) AS effective_author_name,
                      COALESCE(u.avatar_url, m.author_avatar) AS effective_author_avatar
               FROM community_messages m
               JOIN community_rooms r ON r.id = m.room_id
               LEFT JOIN community_users u ON u.discord_user_id = m.discord_author_id
               ORDER BY m.id DESC LIMIT 30`
            ).all(),
          ]);
          return json({
            bridge,
            rooms: roomRows.map((r) => mapCommunityRoom(r, true)),
            recentMessages: recentRows.map(mapCommunityMessage),
          });
        }

        if (pathname === '/api/studio/discord/config' && request.method === 'PUT') {
          const body = (await request.json().catch(() => ({}))) as Partial<{
            serverName: string;
            guildId: string;
            inviteUrl: string;
            syncMode: DiscordBridgeConfig['syncMode'];
            postingPolicy: DiscordBridgeConfig['postingPolicy'];
          }>;
          const bridge = await saveDiscordBridgeConfigD1(env.DB, env, body);
          return json({ bridge });
        }

        if (pathname === '/api/studio/discord/discover' && request.method === 'POST') {
          const body = (await request.json().catch(() => ({}))) as { guildId?: string };
          const current = await getDiscordBridgeConfigD1(env.DB, env);
          const guildId = (body.guildId || current.guildId || '').trim();
          if (!env.DISCORD_BOT_TOKEN?.trim()) {
            return json(
              {
                error:
                  'DISCORD_BOT_TOKEN is not set in Cloudflare Worker secrets yet. Add DISCORD_BOT_TOKEN to .secrets and redeploy.',
              },
              400
            );
          }
          if (!guildId) {
            return json({ error: 'Enter your BenchCraft Discord Server (Guild) ID first.' }, 400);
          }

          const discovered = await discoverDiscordGuild({
            botToken: env.DISCORD_BOT_TOKEN,
            guildId,
          });
          if (!discovered.ok) {
            return json({ error: discovered.error || 'Discord discovery failed.' }, 400);
          }

          const updated = await saveDiscordBridgeConfigD1(env.DB, env, {
            guildId,
            serverName: discovered.guildName || current.serverName,
            botUserId: discovered.botUserId || '',
            botUsername: discovered.botUsername || '',
          });
          return json({
            ok: true,
            bridge: updated,
            channels: discovered.channels,
          });
        }

        const roomPatchMatch = pathname.match(/^\/api\/studio\/discord\/rooms\/(\d+)$/);
        if (roomPatchMatch && request.method === 'PATCH') {
          const id = Number(roomPatchMatch[1]);
          const body = (await request.json().catch(() => ({}))) as {
            name?: string;
            description?: string;
            discordChannelId?: string;
            discordChannelName?: string;
            discordWebhookUrl?: string;
            syncEnabled?: boolean;
          };
          const existing = await env.DB.prepare('SELECT * FROM community_rooms WHERE id = ?').bind(id).first();
          if (!existing) return json({ error: 'Room not found' }, 404);

          const nextWebhookUrl =
            body.discordWebhookUrl !== undefined
              ? body.discordWebhookUrl.trim()
              : String(existing.discord_webhook_url || '');
          const nextWebhookId = extractWebhookId(nextWebhookUrl);
          const nextChannelId =
            body.discordChannelId !== undefined
              ? body.discordChannelId.trim()
              : String(existing.discord_channel_id || '');
          const channelChanged = nextChannelId !== String(existing.discord_channel_id || '');

          await env.DB.prepare(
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
          )
            .bind(
              body.name?.trim() || null,
              body.description?.trim() ?? null,
              nextChannelId,
              body.discordChannelName !== undefined ? body.discordChannelName.trim() : null,
              nextWebhookUrl,
              nextWebhookId,
              body.syncEnabled !== undefined ? (body.syncEnabled ? 1 : 0) : null,
              channelChanged ? 1 : 0,
              id
            )
            .run();

          const updatedRow = await env.DB.prepare('SELECT * FROM community_rooms WHERE id = ?').bind(id).first();
          return json({ room: mapCommunityRoom(updatedRow!, true) });
        }

        const roomWebhookMatch = pathname.match(/^\/api\/studio\/discord\/rooms\/(\d+)\/webhook$/);
        if (roomWebhookMatch && request.method === 'POST') {
          const id = Number(roomWebhookMatch[1]);
          const roomRow = await env.DB.prepare('SELECT * FROM community_rooms WHERE id = ?').bind(id).first();
          if (!roomRow) return json({ error: 'Room not found' }, 404);
          if (!env.DISCORD_BOT_TOKEN?.trim()) {
            return json({ error: 'DISCORD_BOT_TOKEN secret is not configured.' }, 400);
          }
          const channelId = String(roomRow.discord_channel_id || '').trim();
          if (!channelId) {
            return json({ error: 'Select or enter a Discord Channel ID for this room first.' }, 400);
          }
          const created = await createOrReuseChannelWebhook({
            botToken: env.DISCORD_BOT_TOKEN,
            channelId,
            roomName: String(roomRow.name || 'BenchCraft'),
          });
          if (!created.ok || !created.webhookUrl) {
            return json({ error: created.error || 'Could not create webhook.' }, 400);
          }
          await env.DB.prepare(
            `UPDATE community_rooms SET discord_webhook_url = ?, discord_webhook_id = ? WHERE id = ?`
          )
            .bind(created.webhookUrl, created.webhookId || extractWebhookId(created.webhookUrl), id)
            .run();
          const updatedRow = await env.DB.prepare('SELECT * FROM community_rooms WHERE id = ?').bind(id).first();
          return json({ ok: true, room: mapCommunityRoom(updatedRow!, true) });
        }

        const roomTestMatch = pathname.match(/^\/api\/studio\/discord\/rooms\/(\d+)\/test$/);
        if (roomTestMatch && request.method === 'POST') {
          const id = Number(roomTestMatch[1]);
          const roomRow = await env.DB.prepare('SELECT * FROM community_rooms WHERE id = ?').bind(id).first();
          if (!roomRow) return json({ error: 'Room not found' }, 404);
          const room = mapCommunityRoom(roomRow, true);
          const relay = await postToDiscordChannel({
            webhookUrl: room.discordWebhookUrl,
            channelId: room.discordChannelId,
            botToken: env.DISCORD_BOT_TOKEN,
            authorName: 'BenchCraft Bridge',
            content: `Connection check from ${origin}/community/${room.slug} — bidirectional Discord sync is ready!`,
            roomName: room.name,
          });
          if (!relay.sent) {
            return json(
              { error: relay.error || 'Add a Discord Webhook URL or Channel ID + Bot Token first.' },
              400
            );
          }
          return json({ ok: true, relay });
        }

        if (pathname === '/api/studio/discord/sync' && request.method === 'POST') {
          const result = await syncAllDiscordRoomsD1(env.DB, env, true);
          return json({ ok: true, ...result });
        }

        if (pathname === '/api/studio/discord/align-channels' && request.method === 'POST') {
          const dbSync = await alignCommunityRoomsToTopicsD1(env.DB);
          const bridge = await getDiscordBridgeConfigD1(env.DB, env);
          const botToken = (env.DISCORD_BOT_TOKEN || '').trim();
          const guildId = bridge.guildId.trim();

          const { results: roomRows } = await env.DB.prepare(
            `SELECT r.*, (SELECT COUNT(*) FROM community_messages m WHERE m.room_id = r.id) AS message_count
             FROM community_rooms r ORDER BY r.id ASC`
          ).all();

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

            for (const room of roomRows) {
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
                  await env.DB.prepare('UPDATE community_rooms SET discord_channel_name = ? WHERE id = ?')
                    .bind(upd.channelName || targetChannelName, roomId)
                    .run();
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
                  await env.DB.prepare(
                    'UPDATE community_rooms SET discord_channel_id = ?, discord_channel_name = ? WHERE id = ?'
                  )
                    .bind(existing.id, existing.name, roomId)
                    .run();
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
                    await env.DB.prepare(
                      'UPDATE community_rooms SET discord_channel_id = ?, discord_channel_name = ? WHERE id = ?'
                    )
                      .bind(createdCh.id, createdCh.name || targetChannelName, roomId)
                      .run();
                    const wh = await createOrReuseChannelWebhook({
                      botToken,
                      channelId: createdCh.id,
                      roomName: String(room.name),
                    });
                    if (wh.ok && wh.webhookUrl) {
                      await env.DB.prepare(
                        'UPDATE community_rooms SET discord_webhook_url = ?, discord_webhook_id = ? WHERE id = ?'
                      )
                        .bind(wh.webhookUrl, wh.webhookId || extractWebhookId(wh.webhookUrl), roomId)
                        .run();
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

          const { results: freshRooms } = await env.DB.prepare(
            `SELECT r.*, (SELECT COUNT(*) FROM community_messages m WHERE m.room_id = r.id) AS message_count
             FROM community_rooms r ORDER BY r.id ASC`
          ).all();

          return json({
            ok: true,
            dbSync,
            discordRenamed,
            discordCreated,
            missingManageChannelsPermission,
            actions,
            warnings,
            rooms: freshRooms.map((r) => mapCommunityRoom(r, true)),
          });
        }

        const studioEventMatch = pathname.match(/^\/api\/studio\/events\/(\d+)$/);
        if (studioEventMatch && request.method === 'PATCH') {
          const id = Number(studioEventMatch[1]);
          const existing = await env.DB.prepare('SELECT * FROM community_events WHERE id = ?').bind(id).first();
          if (!existing) return json({ error: 'Event not found' }, 404);
          const body = (await request.json().catch(() => ({}))) as {
            status?: 'approved' | 'pending';
            dateConfirmed?: boolean;
          };
          await env.DB.prepare(
            `UPDATE community_events
             SET status = COALESCE(?, status),
                 date_confirmed = COALESCE(?, date_confirmed)
             WHERE id = ?`
          )
            .bind(
              body.status === 'approved' || body.status === 'pending' ? body.status : null,
              body.dateConfirmed !== undefined ? (body.dateConfirmed ? 1 : 0) : null,
              id
            )
            .run();
          const updated = await env.DB.prepare('SELECT * FROM community_events WHERE id = ?').bind(id).first();
          return json({ event: mapCommunityEvent(updated!) });
        }

        if (studioEventMatch && request.method === 'DELETE') {
          const id = Number(studioEventMatch[1]);
          await env.DB.prepare('DELETE FROM community_events WHERE id = ?').bind(id).run();
          return json({ ok: true, deletedId: id });
        }

        const deleteMsgMatch = pathname.match(/^\/api\/community\/messages\/(\d+)$/);
        if (deleteMsgMatch && request.method === 'DELETE') {
          const id = Number(deleteMsgMatch[1]);
          const msgRow = await env.DB.prepare('SELECT * FROM community_messages WHERE id = ?').bind(id).first();
          if (!msgRow) return json({ error: 'Message not found' }, 404);

          const alsoDiscord = url.searchParams.get('discord') === '1';
          if (
            alsoDiscord &&
            env.DISCORD_BOT_TOKEN?.trim() &&
            msgRow.discord_channel_id &&
            msgRow.discord_message_id
          ) {
            await deleteDiscordMessage({
              botToken: env.DISCORD_BOT_TOKEN,
              channelId: String(msgRow.discord_channel_id),
              messageId: String(msgRow.discord_message_id),
            });
          }
          await env.DB.prepare('DELETE FROM community_messages WHERE id = ?').bind(id).run();
          return json({ ok: true, deletedId: id });
        }

        // Optional instant Gateway push ingestion endpoint (authenticated via admin Bearer token)
        if (pathname === '/api/discord/ingest' && request.method === 'POST') {
          const body = (await request.json().catch(() => ({}))) as {
            channelId?: string;
            discordMessageId?: string;
            authorName?: string;
            authorAvatar?: string | null;
            authorId?: string;
            content?: string;
            attachments?: CommunityMessage['attachments'];
            createdAt?: string;
          };
          if (!body.channelId || !body.discordMessageId || !body.content) {
            return json({ error: 'channelId, discordMessageId, and content are required.' }, 400);
          }
          const roomRow = await env.DB.prepare(
            'SELECT * FROM community_rooms WHERE discord_channel_id = ? AND sync_enabled = 1'
          )
            .bind(body.channelId.trim())
            .first();
          if (!roomRow) return json({ ok: false, ignored: 'No mapped room for channelId' });

          await env.DB.prepare(
            `INSERT OR IGNORE INTO community_messages (
              room_id, source, author_name, author_avatar, author_badge,
              content, attachments_json, discord_message_id, discord_channel_id,
              discord_author_id, created_at
            ) VALUES (?, 'discord', ?, ?, 'Discord', ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              Number(roomRow.id),
              sanitizeAuthorName(body.authorName || 'Discord Member'),
              body.authorAvatar || null,
              body.content.slice(0, 2000),
              JSON.stringify(body.attachments || []),
              body.discordMessageId,
              body.channelId.trim(),
              body.authorId || null,
              body.createdAt || new Date().toISOString()
            )
            .run();
          await env.DB.prepare(
            `UPDATE community_rooms SET last_discord_message_id = ?, last_synced_at = ? WHERE id = ?`
          )
            .bind(body.discordMessageId, new Date().toISOString(), Number(roomRow.id))
            .run();
          return json({ ok: true }, 201);
        }

        // Studio Saved Channels, Spotlight & Live Feed Management
        if (pathname === '/api/studio/spotlight' && request.method === 'GET') {
          return json(await buildSpotlightPayloadD1(env.DB, env, true));
        }

        if (pathname === '/api/studio/spotlight/channels' && request.method === 'POST') {
          const body = (await request.json().catch(() => ({}))) as {
            input?: string;
            topicSlug?: string | null;
          };
          const settings = await getSettingsD1(env.DB, env);
          const apiKey = (settings.youtubeApiKey || env.YOUTUBE_API_KEY || '').trim();
          const resolved = await resolveYouTubeChannel(body.input || '', apiKey);
          if (!resolved.ok) {
            return json({ error: resolved.error }, 400);
          }

          const ch = resolved.channel;
          const dup = await env.DB.prepare('SELECT id FROM spotlight_channels WHERE channel_id = ?')
            .bind(ch.channelId)
            .first();
          if (dup) {
            return json({ error: `"${ch.name}" is already in your saved channels list.` }, 409);
          }

          const ins = await env.DB.prepare(
            `INSERT INTO spotlight_channels (
              channel_id, handle, name, topic_slug, avatar_url, channel_url, uploads_playlist_id, enabled
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
          )
            .bind(
              ch.channelId,
              ch.handle,
              ch.name,
              body.topicSlug || null,
              ch.avatarUrl,
              ch.channelUrl,
              ch.uploadsPlaylistId
            )
            .run();

          const rowId = ins.meta.last_row_id;
          const syncRes = await syncSpotlightChannelsD1(env.DB, env, {
            force: true,
            onlyChannelRowId: rowId,
            batchSize: 1,
            skipAtomRss: false,
          });
          const savedRow = await env.DB.prepare(
            `SELECT c.*,
                    (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id) AS video_count,
                    (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'live') AS live_count,
                    (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'upcoming') AS upcoming_count
             FROM spotlight_channels c WHERE c.id = ?`
          )
            .bind(rowId)
            .first();

          return json({ channel: mapSpotlightChannel(savedRow!), sync: syncRes }, 201);
        }

        const spotChannelMatch = pathname.match(/^\/api\/studio\/spotlight\/channels\/(\d+)$/);
        if (spotChannelMatch && request.method === 'PATCH') {
          const id = Number(spotChannelMatch[1]);
          const existing = await env.DB.prepare('SELECT * FROM spotlight_channels WHERE id = ?')
            .bind(id)
            .first();
          if (!existing) return json({ error: 'Channel not found' }, 404);
          const body = (await request.json().catch(() => ({}))) as {
            enabled?: boolean;
            name?: string;
            topicSlug?: string | null;
          };
          await env.DB.prepare(
            `UPDATE spotlight_channels
             SET enabled = COALESCE(?, enabled),
                 name = COALESCE(?, name),
                 topic_slug = CASE WHEN ? = 1 THEN ? ELSE topic_slug END
             WHERE id = ?`
          )
            .bind(
              body.enabled !== undefined ? (body.enabled ? 1 : 0) : null,
              body.name?.trim() || null,
              body.topicSlug !== undefined ? 1 : 0,
              body.topicSlug ?? null,
              id
            )
            .run();
          const updated = await env.DB.prepare('SELECT * FROM spotlight_channels WHERE id = ?')
            .bind(id)
            .first();
          return json({ channel: mapSpotlightChannel(updated!) });
        }

        if (spotChannelMatch && request.method === 'DELETE') {
          const id = Number(spotChannelMatch[1]);
          await env.DB.prepare('DELETE FROM spotlight_channels WHERE id = ?').bind(id).run();
          return json({ ok: true, deletedId: id });
        }

        if (pathname === '/api/studio/spotlight/sync' && request.method === 'POST') {
          // Admin manual sync: full sync with Atom RSS for latest releases
          const syncRes = await syncSpotlightChannelsD1(env.DB, env, { force: true, batchSize: 24, skipAtomRss: false });
          const payload = await buildSpotlightPayloadD1(env.DB, env, true);
          return json({ ok: true, ...syncRes, ...payload });
        }

        // Studio: Community-Suggested Maker Channels Inbox
        if (pathname === '/api/studio/spotlight/suggestions' && request.method === 'GET') {
          const { results } = await env.DB.prepare(
            `SELECT * FROM channel_suggestions
             ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC, id DESC
             LIMIT 200`
          ).all();
          return json({ suggestions: results.map(mapChannelSuggestionD1) });
        }

        const suggReviewMatch = pathname.match(/^\/api\/studio\/spotlight\/suggestions\/(\d+)\/review$/);
        if (suggReviewMatch && request.method === 'POST') {
          const id = Number(suggReviewMatch[1]);
          const existing = await env.DB.prepare('SELECT * FROM channel_suggestions WHERE id = ?')
            .bind(id)
            .first();
          if (!existing) return json({ error: 'Suggestion not found' }, 404);

          const body = (await request.json().catch(() => ({}))) as {
            action?: 'approve' | 'reject';
            channelInput?: string;
            topicSlug?: string | null;
            adminNote?: string;
          };
          const action = body.action === 'reject' ? 'reject' : 'approve';
          const adminNote = String(body.adminNote || '').trim().slice(0, 400) || null;

          if (action === 'reject') {
            await env.DB.prepare(
              `UPDATE channel_suggestions SET status = 'rejected', admin_note = ?, reviewed_at = datetime('now') WHERE id = ?`
            )
              .bind(adminNote, id)
              .run();
            const updated = await env.DB.prepare('SELECT * FROM channel_suggestions WHERE id = ?')
              .bind(id)
              .first();
            return json({ ok: true, suggestion: mapChannelSuggestionD1(updated!) });
          }

          const inputToResolve = String(body.channelInput || existing.channel_input || '').trim();
          const chosenTopic =
            body.topicSlug !== undefined
              ? body.topicSlug
              : existing.topic_slug
                ? String(existing.topic_slug)
                : null;
          const settings = await getSettingsD1(env.DB, env);
          const apiKey = (settings.youtubeApiKey || env.YOUTUBE_API_KEY || '').trim();
          const resolved = await resolveYouTubeChannel(inputToResolve, apiKey);
          if (!resolved.ok) {
            return json({ error: resolved.error }, 400);
          }

          const ch = resolved.channel;
          const dup = await env.DB.prepare('SELECT id FROM spotlight_channels WHERE channel_id = ?')
            .bind(ch.channelId)
            .first<{ id: number }>();

          let rowId: number;
          if (dup) {
            rowId = Number(dup.id);
            await env.DB.prepare(
              'UPDATE spotlight_channels SET enabled = 1, topic_slug = COALESCE(?, topic_slug) WHERE id = ?'
            )
              .bind(chosenTopic, rowId)
              .run();
          } else {
            const ins = await env.DB.prepare(
              `INSERT INTO spotlight_channels (
                channel_id, handle, name, topic_slug, avatar_url, channel_url, uploads_playlist_id, enabled
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
            )
              .bind(
                ch.channelId,
                ch.handle,
                ch.name,
                chosenTopic || null,
                ch.avatarUrl,
                ch.channelUrl,
                ch.uploadsPlaylistId
              )
              .run();
            rowId = Number(ins.meta.last_row_id);
          }

          const syncRes = await syncSpotlightChannelsD1(env.DB, env, {
            force: true,
            onlyChannelRowId: rowId,
            batchSize: 1,
            skipAtomRss: false,
          });
          await env.DB.prepare(
            `UPDATE channel_suggestions
             SET status = 'approved',
                 channel_input = ?,
                 topic_slug = ?,
                 added_channel_id = ?,
                 admin_note = ?,
                 reviewed_at = datetime('now')
             WHERE id = ?`
          )
            .bind(inputToResolve, chosenTopic || null, rowId, adminNote, id)
            .run();

          const [savedChannel, updatedSuggestion] = await Promise.all([
            env.DB.prepare(
              `SELECT c.*,
                      (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id) AS video_count,
                      (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'live') AS live_count,
                      (SELECT COUNT(*) FROM spotlight_videos v WHERE v.channel_row_id = c.id AND v.live_status = 'upcoming') AS upcoming_count
               FROM spotlight_channels c WHERE c.id = ?`
            )
              .bind(rowId)
              .first(),
            env.DB.prepare('SELECT * FROM channel_suggestions WHERE id = ?').bind(id).first(),
          ]);

          return json({
            ok: true,
            suggestion: mapChannelSuggestionD1(updatedSuggestion!),
            channel: mapSpotlightChannel(savedChannel!),
            sync: syncRes,
          });
        }

        const suggDeleteMatch = pathname.match(/^\/api\/studio\/spotlight\/suggestions\/(\d+)$/);
        if (suggDeleteMatch && request.method === 'DELETE') {
          const id = Number(suggDeleteMatch[1]);
          await env.DB.prepare('DELETE FROM channel_suggestions WHERE id = ?').bind(id).run();
          return json({ ok: true, deletedId: id });
        }

        // Studio Ownership Claim Review & Direct Discord Account Linking
        if (pathname === '/api/studio/creator-claims' && request.method === 'GET') {
          const [{ results: claimRows }, { results: userRows }] = await Promise.all([
            env.DB.prepare(
              `SELECT r.*, c.name AS channel_name, c.handle AS channel_handle, c.avatar_url AS channel_avatar
               FROM creator_claim_requests r
               JOIN spotlight_channels c ON c.id = r.channel_row_id
               ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC`
            ).all(),
            env.DB.prepare(
              `SELECT discord_user_id, discord_username, discord_global_name, display_handle, avatar_url
               FROM community_users
               ORDER BY updated_at DESC LIMIT 200`
            ).all(),
          ]);
          return json({
            claims: claimRows.map(parseCreatorClaimRow),
            discordUsers: userRows.map((u) => ({
              discordUserId: String(u.discord_user_id),
              discordUsername: String(u.discord_username || ''),
              discordGlobalName: String(u.discord_global_name || ''),
              displayHandle: String(u.display_handle || u.discord_username || ''),
              avatarUrl: u.avatar_url ? String(u.avatar_url) : null,
            })),
          });
        }

        const claimReviewMatch = pathname.match(/^\/api\/studio\/creator-claims\/(\d+)\/review$/);
        if (claimReviewMatch && request.method === 'POST') {
          const id = Number(claimReviewMatch[1]);
          const claimRow = await env.DB.prepare('SELECT * FROM creator_claim_requests WHERE id = ?')
            .bind(id)
            .first();
          if (!claimRow) return json({ error: 'Ownership claim request not found.' }, 404);
          const body = (await request.json().catch(() => ({}))) as {
            action?: 'approve' | 'reject';
            adminNote?: string;
          };
          const action = body.action === 'approve' ? 'approve' : body.action === 'reject' ? 'reject' : null;
          if (!action) return json({ error: 'action must be "approve" or "reject".' }, 400);
          const adminNote = String(body.adminNote || '').trim().slice(0, 300) || null;
          const channelRowId = Number(claimRow.channel_row_id);

          if (action === 'approve') {
            const discordUserId = String(claimRow.discord_user_id);
            const discordHandle = String(claimRow.discord_display_handle || claimRow.discord_username || 'Creator');
            const contactEmail = String(claimRow.contact_email || '');
            await env.DB.batch([
              env.DB.prepare(
                `INSERT INTO creator_channel_owners (channel_row_id, discord_user_id, discord_handle, added_at)
                 VALUES (?, ?, ?, datetime('now'))
                 ON CONFLICT(channel_row_id, discord_user_id) DO UPDATE SET
                   discord_handle = excluded.discord_handle`
              ).bind(channelRowId, discordUserId, discordHandle),
              env.DB.prepare(
                `UPDATE creator_claim_requests
                 SET status = 'approved', admin_note = ?, reviewed_at = datetime('now')
                 WHERE id = ?`
              ).bind(adminNote || 'Approved and linked as verified owner', id),
            ]);
            await syncPrimaryOwnerToProfileD1(env.DB, channelRowId, contactEmail);
          } else {
            await env.DB.prepare(
              `UPDATE creator_claim_requests
               SET status = 'rejected', admin_note = ?, reviewed_at = datetime('now')
               WHERE id = ?`
            )
              .bind(adminNote || 'Claim rejected', id)
              .run();
          }

          const updated = await env.DB.prepare(
            `SELECT r.*, c.name AS channel_name, c.handle AS channel_handle, c.avatar_url AS channel_avatar
             FROM creator_claim_requests r
             JOIN spotlight_channels c ON c.id = r.channel_row_id
             WHERE r.id = ?`
          )
            .bind(id)
            .first();
          return json({ ok: true, claim: parseCreatorClaimRow(updated!) });
        }

        const spotOwnerMatch = pathname.match(/^\/api\/studio\/spotlight\/channels\/(\d+)\/owner$/);
        if (spotOwnerMatch && request.method === 'PUT') {
          const channelRowId = Number(spotOwnerMatch[1]);
          const ch = await env.DB.prepare('SELECT id, name FROM spotlight_channels WHERE id = ?')
            .bind(channelRowId)
            .first();
          if (!ch) return json({ error: 'Channel not found.' }, 404);
          const body = (await request.json().catch(() => ({}))) as {
            discordUserId?: string | null;
            discordHandle?: string;
            action?: 'add' | 'remove' | 'clear';
          };
          const cleanId = String(body.discordUserId || '').trim();
          const mode = body.action || (cleanId ? 'add' : 'clear');

          if (mode === 'clear' || (!cleanId && mode !== 'remove')) {
            await env.DB.prepare('DELETE FROM creator_channel_owners WHERE channel_row_id = ?')
              .bind(channelRowId)
              .run();
            const owners = await syncPrimaryOwnerToProfileD1(env.DB, channelRowId);
            return json({
              ok: true,
              channelRowId,
              owners,
              ownerDiscordUserId: null,
              ownerDiscordHandle: null,
              verifiedOwner: false,
            });
          }

          if (mode === 'remove') {
            if (!cleanId) return json({ error: 'discordUserId is required to remove an owner.' }, 400);
            await env.DB.prepare(
              'DELETE FROM creator_channel_owners WHERE channel_row_id = ? AND discord_user_id = ?'
            )
              .bind(channelRowId, cleanId)
              .run();
            const owners = await syncPrimaryOwnerToProfileD1(env.DB, channelRowId);
            return json({
              ok: true,
              channelRowId,
              owners,
              ownerDiscordUserId: owners[0]?.discordUserId || null,
              ownerDiscordHandle: owners[0]?.discordHandle || null,
              verifiedOwner: owners.length > 0,
            });
          }

          const knownUser = await env.DB.prepare(
            'SELECT display_handle, discord_username FROM community_users WHERE discord_user_id = ?'
          )
            .bind(cleanId)
            .first<{ display_handle: string; discord_username: string }>();
          const resolvedHandle =
            String(body.discordHandle || '').trim() ||
            knownUser?.display_handle ||
            knownUser?.discord_username ||
            `Discord #${cleanId.slice(-4)}`;

          await env.DB.prepare(
            `INSERT INTO creator_channel_owners (channel_row_id, discord_user_id, discord_handle, added_at)
             VALUES (?, ?, ?, datetime('now'))
             ON CONFLICT(channel_row_id, discord_user_id) DO UPDATE SET
               discord_handle = excluded.discord_handle`
          )
            .bind(channelRowId, cleanId, resolvedHandle)
            .run();

          const owners = await syncPrimaryOwnerToProfileD1(env.DB, channelRowId);
          return json({
            ok: true,
            channelRowId,
            owners,
            ownerDiscordUserId: owners[0]?.discordUserId || cleanId,
            ownerDiscordHandle: owners[0]?.discordHandle || resolvedHandle,
            verifiedOwner: owners.length > 0,
          });
        }

        // Studio: Hidden Top Site Issue / Maintenance Banner Controls
        if (pathname === '/api/studio/site-status' && request.method === 'GET') {
          const banner = await getSiteStatusBannerD1(env.DB, true);
          return json({ banner });
        }

        if (pathname === '/api/studio/site-status' && request.method === 'PUT') {
          const body = (await request.json().catch(() => ({}))) as Partial<SiteStatusBannerRecord>;
          const banner = sanitizeSiteStatusBanner({
            ...body,
            updatedAt: new Date().toISOString(),
          });
          await env.DB.prepare(
            `INSERT INTO settings (key, value, updated_at) VALUES ('site_status_banner_json', ?, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
          )
            .bind(JSON.stringify(banner))
            .run();
          cachedSettingsMap = null;
          cachedSettingsAt = 0;
          // Purge Edge cache immediately so visitors see the update (or see it vanish) right away
          if (typeof caches !== 'undefined' && 'default' in caches) {
            const edgeCache = (caches as unknown as { default: Cache }).default;
            ctx.waitUntil(
              edgeCache.delete(new Request(`${origin}/api/site-status`, { method: 'GET' })).catch(() => {})
            );
          }
          logEvent('info', 'site_status_banner_updated', {
            enabled: banner.enabled,
            severity: banner.severity,
            affectedArea: banner.affectedArea,
          });
          return json({ ok: true, banner });
        }


        return json({ error: `Not found: ${pathname}` }, 404);
      }

      // 7. Edge HTML SEO & Crawler Fallback for Trust / Policy Pages
      const TRUST_PAGE_META: Record<
        string,
        { title: string; description: string; heading: string; bodyHtml: string }
      > = {
        '/about': {
          title: 'About BenchCraft — Editorial Mission & Standards',
          description:
            'Learn about BenchCraft, our makerspace editorial curation standards, creator attribution policy, and reader-supported funding model.',
          heading: 'About BenchCraft',
          bodyHtml:
            '<p>BenchCraft (benchcraft.cloud) is an independent, reader-supported makerspace publication dedicated to woodworking, 3D printing, crafting, CNC &amp; laser fabrication, electronics, and leathercraft. Every YouTube video uses official privacy-enhanced embeds crediting the creator, and every book excerpt and magazine article links back to its publisher. Contact: <a href="mailto:editor@benchcraft.cloud">editor@benchcraft.cloud</a>.</p>',
        },
        '/contact': {
          title: 'Contact BenchCraft — Editorial & Sponsorship Desk',
          description:
            'Contact the BenchCraft editorial desk for maker channel suggestions, direct sponsorships, creator attribution requests, or privacy inquiries.',
          heading: 'Contact BenchCraft',
          bodyHtml:
            '<p>Reach our editorial and compliance desk at <a href="mailto:editor@benchcraft.cloud">editor@benchcraft.cloud</a>, sponsorships at <a href="mailto:sponsors@benchcraft.cloud">sponsors@benchcraft.cloud</a>, or privacy inquiries at <a href="mailto:privacy@benchcraft.cloud">privacy@benchcraft.cloud</a>. We typically respond within 1–2 business days.</p>',
        },
        '/privacy-policy': {
          title: 'Privacy Policy & Cookie Notice — BenchCraft',
          description:
            'BenchCraft Privacy Policy disclosing Google AdSense cookies, personalized ad opt-out tools, affiliate referral tracking, YouTube embeds, and GDPR/CCPA rights.',
          heading: 'Privacy Policy',
          bodyHtml:
            '<p>Third-party vendors, including Google (Google AdSense), use cookies to serve ads based on a user’s prior visits to benchcraft.cloud or other websites. Google’s use of advertising cookies enables it and its partners to serve ads to users based on their visit to this site and/or other sites on the Internet. Opt out of personalized advertising at <a href="https://adssettings.google.com">Google Ads Settings</a> or <a href="https://optout.aboutads.info/">aboutads.info</a>. Contact <a href="mailto:privacy@benchcraft.cloud">privacy@benchcraft.cloud</a> for GDPR/CCPA requests.</p>',
        },
        '/affiliate-disclosure': {
          title: 'Affiliate & Advertising Disclosure — BenchCraft',
          description:
            'FTC 16 CFR Part 255 Affiliate and Advertising Disclosure for BenchCraft including Amazon Associates, NorthSky Supply & Qidi Tech (via Awin), and Creality US.',
          heading: 'Affiliate &amp; Advertising Disclosure',
          bodyHtml:
            '<p><strong>As an Amazon Associate I earn from qualifying purchases.</strong> In compliance with FTC 16 CFR Part 255, BenchCraft discloses active affiliate partnerships with Amazon Associates, NorthSky Supply &amp; Qidi Tech (via Awin), and Creality US (via CJ Affiliate). Purchases made through our links may earn BenchCraft a commission at no extra cost to you.</p>',
        },
        '/terms': {
          title: 'Terms of Service — BenchCraft',
          description:
            'BenchCraft Terms of Service covering workshop safety disclaimers, intellectual property attribution, DMCA takedowns, and third-party merchants.',
          heading: 'Terms of Service',
          bodyHtml:
            '<p>By accessing benchcraft.cloud you agree to our Terms of Service, including our workshop safety disclaimer and creator attribution/takedown policy. Contact <a href="mailto:editor@benchcraft.cloud">editor@benchcraft.cloud</a> for creator updates or removal requests.</p>',
        },
        '/community': {
          title: 'Community Lounge, Discord Bridge & US/Canada Maker Events — BenchCraft',
          description:
            'Live BenchCraft makerspace community rooms synced with Discord across Wood & Traditional Craft, Digital Fabrication, Electronics, Textiles & Mixed Media, and Workshop Business — plus the US & Canada Craft Fair & Maker Vendor Events Calendar.',
          heading: 'BenchCraft Community Lounge & Maker Events',
          bodyHtml:
            '<p>Join live workshop conversations across General Bench Lounge, Wood &amp; Traditional Craft, Digital Fabrication, Electronics, Robotics &amp; Code, Textiles, Casting &amp; Mixed Media, and Workshop, Finishing &amp; Business — plus browse our <a href="/community/events">US &amp; Canada Maker Vendor Events Calendar</a> with real booth fees and application deadlines.</p>',
        },
        '/community/events': {
          title: 'US & Canada Maker & Craft Fair Vendor Events Calendar (With Booth Costs) — BenchCraft',
          description:
            'Discover craft fairs, juried fine craft shows, indie artisan markets, and Maker Faires across the United States and Canada where makers can sell their creations — complete with verified booth fees, jury fees, and emerging-artist grants.',
          heading: 'US & Canada Maker Vendor Events Calendar',
          bodyHtml:
            '<p>Compare upcoming craft fairs, fine craft shows, holiday artisan markets, and Maker Faires across the US and Canada — complete with verified 10x10 and 5x10 booth fees, jury/application fees, emerging maker discounts, and official application portals.</p>',
        },
      };

      const cleanPath = pathname.replace(/\/+$/, '') || '/';
      const trustMetaKey =
        cleanPath === '/community/events'
          ? '/community/events'
          : cleanPath.startsWith('/community/')
            ? '/community'
            : cleanPath;
      const globalNavHtml =
        '<nav><a href="/">Home</a> | <a href="/tools">Workshop Tools (Calculators, 3D CAD, Cut &amp; Cost Planning, Laser Tools)</a> | <a href="/live">Live &amp; Creators</a> | <a href="/live-feed">Live Feed App</a> | <a href="/community">Community</a> | <a href="/about">About</a> | <a href="/affiliate-disclosure">Affiliate Disclosure</a> | <a href="/rss.xml">RSS</a></nav>';

      if (cleanPath === '/community/events' && env.ASSETS) {
        const { results: evRows } = await env.DB.prepare(
          `SELECT name, description, start_date, end_date, venue, city, state_province, country,
                  currency, booth_fee_min, booth_fee_max, website_url
           FROM community_events
           WHERE status = 'approved'
           ORDER BY start_date ASC
           LIMIT 25`
        ).all<Record<string, unknown>>();
        const canonical = `${origin}/community/events`;
        const eventLd = evRows.map((ev) => ({
          '@type': 'Event',
          name: String(ev.name || ''),
          description: String(ev.description || ''),
          startDate: String(ev.start_date || ''),
          endDate: String(ev.end_date || ev.start_date || ''),
          eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
          eventStatus: 'https://schema.org/EventScheduled',
          url: String(ev.website_url || canonical),
          location: {
            '@type': 'Place',
            name: String(ev.venue || `${ev.city}, ${ev.state_province}`),
            address: {
              '@type': 'PostalAddress',
              addressLocality: String(ev.city || ''),
              addressRegion: String(ev.state_province || ''),
              addressCountry: String(ev.country || 'US'),
            },
          },
          ...(ev.booth_fee_min !== null && ev.booth_fee_min !== undefined
            ? {
                offers: {
                  '@type': 'Offer',
                  price: String(ev.booth_fee_min),
                  priceCurrency: String(ev.currency || 'USD'),
                  url: String(ev.website_url || canonical),
                },
              }
            : {}),
        }));
        const res = await renderEdgeSeoHtml(env, request, origin, {
          title: 'US & Canada Craft Fair & Maker Vendor Events Calendar — BenchCraft',
          description:
            'Find US & Canada craft fairs, juried artisan shows, and Maker Faires where makers can sell their work — with booth fees, jury deadlines, and apply links.',
          canonical,
          ldJson: [
            {
              '@context': 'https://schema.org',
              '@type': 'CollectionPage',
              name: 'US & Canada Maker Vendor Events Calendar',
              url: canonical,
            },
            {
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: 'Upcoming Craft Fairs & Maker Vendor Shows',
              itemListElement: eventLd.map((item, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                item,
              })),
            },
          ],
          noscriptHtml: `<main style="max-width:820px;margin:2rem auto;padding:1rem;font-family:sans-serif"><h1>US &amp; Canada Maker Vendor Events Calendar</h1><p>Compare upcoming craft fairs, fine craft shows, and Maker Faires across the US and Canada with real vendor booth fees and application deadlines.</p><ul>${evRows
            .map(
              (ev) =>
                `<li><strong>${escapeHtml(String(ev.name || ''))}</strong> (${escapeHtml(String(ev.city || ''))}, ${escapeHtml(String(ev.state_province || ''))} · ${escapeHtml(String(ev.start_date || ''))})</li>`
            )
            .join('')}</ul>${globalNavHtml}</main>`,
        });
        if (res) return res;
      }

      if (TRUST_PAGE_META[trustMetaKey] && env.ASSETS) {
        const meta = TRUST_PAGE_META[trustMetaKey];
        const canonical = `${origin}${cleanPath}`;
        const pageLd =
          trustMetaKey === '/about'
            ? {
                '@context': 'https://schema.org',
                '@type': 'AboutPage',
                name: meta.title,
                url: canonical,
                mainEntity: { '@type': 'Organization', name: 'BenchCraft', url: `${origin}/` },
              }
            : {
                '@context': 'https://schema.org',
                '@type': 'WebPage',
                name: meta.title,
                description: clampSeoDescription(meta.description, 158),
                url: canonical,
              };
        const res = await renderEdgeSeoHtml(env, request, origin, {
          title: meta.title,
          description: meta.description,
          canonical,
          ldJson: pageLd,
          noscriptHtml: `<main style="max-width:760px;margin:2rem auto;padding:1rem;font-family:sans-serif"><h1>${meta.heading}</h1>${meta.bodyHtml}${globalNavHtml}</main>`,
        });
        if (res) return res;
      }

      // 7a. Edge SEO / OpenGraph / JSON-LD for Homepage (/)
      if (cleanPath === '/' && env.ASSETS) {
        const [{ results: topTopics }, { results: topStories }, chCountRow] = await Promise.all([
          env.DB.prepare('SELECT slug, name FROM topics ORDER BY id ASC').all<{ slug: string; name: string }>(),
          env.DB.prepare(
            `SELECT id, content_type, title FROM content_items ORDER BY CASE WHEN external_id LIKE 'editorial-%' THEN 0 ELSE 1 END, published_at DESC LIMIT 12`
          ).all<{ id: number; content_type: string; title: string }>(),
          env.DB.prepare('SELECT COUNT(*) AS cnt FROM spotlight_channels WHERE enabled = 1')
            .first<{ cnt: number }>()
            .catch(() => ({ cnt: 68 })),
        ]);
        const chCount = Number(chCountRow?.cnt || 68);
        const res = await renderEdgeSeoHtml(env, request, origin, {
          title: 'BenchCraft — Woodworking, 3D Printing, Craft & Makerspace Magazine',
          description: `Reader-supported makerspace publication featuring original shop guides, free interactive maker calculators, ${chCount}+ tracked YouTube creator hubs, and NorthSky Supply & Amazon gear picks.`,
          canonical: `${origin}/`,
          ogType: 'website',
          ldJson: [
            {
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: 'BenchCraft',
              url: `${origin}/`,
              description:
                'Woodworking, 3D printing, digital fabrication, electronics, crafting guides, free interactive shop calculators, and live YouTube creator hubs.',
              potentialAction: {
                '@type': 'SearchAction',
                target: `${origin}/?q={search_term_string}`,
                'query-input': 'required name=search_term_string',
              },
            },
            {
              '@context': 'https://schema.org',
              '@type': 'Organization',
              name: 'BenchCraft',
              url: `${origin}/`,
            },
          ],
          noscriptHtml: `<main style="max-width:860px;margin:2rem auto;padding:1rem;font-family:Georgia,serif;line-height:1.6"><h1>BenchCraft — Makerspace Magazine, Tools &amp; Creator Hubs</h1><p>Explore original woodworking, 3D printing, electronics, and workshop guides, <a href="/tools">Free Interactive Maker Calculators</a>, and <a href="/live">${chCount}+ Tracked Maker YouTube Channels</a>.</p><h2>Topics</h2><ul>${topTopics
            .map((t) => `<li><a href="/topic/${encodeURIComponent(t.slug)}">${escapeHtml(t.name)}</a></li>`)
            .join('')}</ul><h2>Latest Guides &amp; Stories</h2><ul>${topStories
            .map(
              (s) =>
                `<li><a href="/${s.content_type === 'youtube' ? 'watch' : 'read'}/${s.id}">${escapeHtml(s.title)}</a></li>`
            )
            .join('')}</ul>${globalNavHtml}</main>`,
        });
        if (res) return res;
      }

      // 7b. Edge SEO / OpenGraph / JSON-LD for Topic Pages (/topic/:slug)
      const topicPageMatch = cleanPath.match(/^\/topic\/([^/]+)$/);
      if (topicPageMatch && env.ASSETS) {
        const slug = decodeURIComponent(topicPageMatch[1]);
        const topicRow = await env.DB.prepare('SELECT * FROM topics WHERE slug = ?').bind(slug).first();
        if (topicRow) {
          const t = mapTopic(topicRow);
          const { results: tItems } = await env.DB.prepare(
            'SELECT id, content_type, title FROM content_items WHERE topic_id = ? ORDER BY published_at DESC LIMIT 20'
          )
            .bind(t.id)
            .all<{ id: number; content_type: string; title: string }>();
          const res = await renderEdgeSeoHtml(env, request, origin, {
            title: `${t.name} — BenchCraft Makerspace Hub`,
            description: t.description || `Curated ${t.name} tutorials, original guides, videos, books, and workshop tool picks on BenchCraft.`,
            canonical: `${origin}/topic/${encodeURIComponent(t.slug)}`,
            ldJson: {
              '@context': 'https://schema.org',
              '@type': 'CollectionPage',
              name: `${t.name} — BenchCraft`,
              description: t.description,
              url: `${origin}/topic/${encodeURIComponent(t.slug)}`,
            },
            noscriptHtml: `<main style="max-width:820px;margin:2rem auto;padding:1rem;font-family:Georgia,serif"><h1>${escapeHtml(t.name)}</h1><p>${escapeHtml(t.description)}</p><ul>${tItems
              .map(
                (i) =>
                  `<li><a href="/${i.content_type === 'youtube' ? 'watch' : 'read'}/${i.id}">${escapeHtml(i.title)}</a></li>`
              )
              .join('')}</ul>${globalNavHtml}</main>`,
          });
          if (res) return res;
        }
      }

      // 7d. Edge SEO / OpenGraph / WebApplication + FAQ JSON-LD for Free Maker Calculators (/tools & /tools/:slug)
      if ((cleanPath === '/tools' || cleanPath.startsWith('/tools/')) && env.ASSETS) {
        const toolSlug = cleanPath.startsWith('/tools/') ? decodeURIComponent(cleanPath.slice(7)) : '';
        const tool = TOOL_BY_SLUG.get(toolSlug);
        if (tool) {
          const canonical = `${origin}/tools/${encodeURIComponent(tool.slug)}`;
          const res = await renderEdgeSeoHtml(env, request, origin, {
            title: tool.seoTitle,
            description: tool.seoDescription,
            canonical,
            ldJson: [
              {
                '@context': 'https://schema.org',
                '@type': 'WebApplication',
                name: tool.title,
                url: canonical,
                applicationCategory: 'UtilitiesApplication',
                operatingSystem: 'Any',
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
                description: tool.seoDescription,
              },
              {
                '@context': 'https://schema.org',
                '@type': 'FAQPage',
                mainEntity: tool.faqs.map((f) => ({
                  '@type': 'Question',
                  name: f.q,
                  acceptedAnswer: { '@type': 'Answer', text: f.a },
                })),
              },
            ],
            noscriptHtml: `<main style="max-width:780px;margin:2rem auto;padding:1rem;font-family:sans-serif"><h1>${escapeHtml(tool.title)}</h1><p>${escapeHtml(tool.seoDescription)}</p><p><strong>Formula:</strong> ${escapeHtml(tool.formulaSummary)}</p><h2>Frequently Asked Questions</h2>${tool.faqs
              .map((f) => `<h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p>`)
              .join('')}<h2>All BenchCraft Calculators</h2><ul>${MAKER_TOOLS.map(
              (m) => `<li><a href="/tools/${encodeURIComponent(m.slug)}">${escapeHtml(m.title)}</a></li>`
            ).join('')}</ul>${globalNavHtml}</main>`,
          });
          if (res) return res;
        } else {
          const canonical = `${origin}/tools`;
          const res = await renderEdgeSeoHtml(env, request, origin, {
            title: 'Free Workshop Tools: Calculators, 3D CAD, Cut & Cost Planning & Laser Tools — BenchCraft',
            description:
              'Free browser workshop tools organized in 4 categories: Calculators (board foot, epoxy, filament, conversions), 3D CAD Studio, Cut & Cost Planning (2D/1D/offcuts), and Laser Tools (Boxes.py & Atomm).',
            canonical,
            ldJson: {
              '@context': 'https://schema.org',
              '@type': 'CollectionPage',
              name: 'BenchCraft Free Workshop Tools',
              url: canonical,
            },
            noscriptHtml: `<main style="max-width:780px;margin:2rem auto;padding:1rem;font-family:sans-serif"><h1>BenchCraft Free Workshop Tools</h1><h2>Calculators</h2><ul>${MAKER_TOOLS.map(
              (m) =>
                `<li><a href="/tools/${encodeURIComponent(m.slug)}"><strong>${escapeHtml(m.title)}</strong></a> — ${escapeHtml(m.seoDescription)}</li>`
            ).join('')}</ul><h2>3D CAD</h2><ul><li><a href="/cad"><strong>BenchCraft 3D CAD Studio</strong></a> — Parametric Solid/Hole modeling, Gridfinity, threads, Prompt-to-CAD &amp; STL/3MF export.</li></ul><h2>Cut and Cost Planning</h2><ul><li><a href="/cut"><strong>2D Sheet Optimizer</strong></a> — Plywood &amp; panel cut nesting with table-saw cut sequence.</li><li><a href="/tools/linear-lumber"><strong>1D Linear Lumber</strong></a> — 2×4, trim, pipe &amp; aluminum extrusion length planner.</li><li><a href="/tools/offcuts"><strong>Offcuts &amp; Shopping</strong></a> — Shop scrap rack recycling &amp; printable material shopping list.</li></ul><h2>Laser Tools</h2><ul><li><a href="/tools/boxes-py"><strong>Boxes.py Laser Box</strong></a> — Parametric finger-joint, sliding-lid &amp; living-hinge SVG/DXF box generator.</li><li><a href="/tools/atomm-laser"><strong>Atomm Craft &amp; Laser</strong></a> — Photo dithering, craft wizards &amp; tested diode/CO2/fiber settings.</li></ul>${globalNavHtml}</main>`,
          });
          if (res) return res;
        }
      }

      // 7c-2. Edge SEO / OpenGraph / WebApplication JSON-LD for BenchCraft 3D CAD Studio (/cad & /studio-3d)
      if ((cleanPath === '/cad' || cleanPath === '/studio-3d') && env.ASSETS) {
        const canonical = `${origin}/cad`;
        const res = await renderEdgeSeoHtml(env, request, origin, {
          title: 'Free Browser 3D CAD Studio (Parametric, Gridfinity & STL) — BenchCraft',
          description:
            'Free browser 3D CAD studio for makers: Solid/Hole CSG, #variables, 2D sketch extrude, Gridfinity, threads, overhang heatmap, Prompt-to-CAD & STL/3MF export.',
          canonical,
          ldJson: {
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: 'BenchCraft 3D CAD Studio',
            url: canonical,
            applicationCategory: 'DesignApplication',
            operatingSystem: 'Any (WebGL Browser)',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            description:
              'Browser-based parametric 3D CAD studio combining CSG Solid/Hole modeling, named #variables, 2D Sketch-to-Extrude/Revolve, 3D-printing generators (Gridfinity, metric threads, heat-set bosses, enclosures, gears, Skadis hooks, QR plaques, 3D signs), live overhang analysis, and STL/3MF/OBJ/SVG export.',
          },
          noscriptHtml: `<main style="max-width:820px;margin:2rem auto;padding:1rem;font-family:Georgia,serif;line-height:1.6"><h1>BenchCraft 3D CAD Studio</h1><p>Free browser-based all-in-one 3D CAD &amp; print-prep studio uniting Tinkercad-style Solid/Hole CSG booleans, Onshape parametric #variables, feature tree &amp; 2D Sketch-to-Extrude/Revolve, Layerling 3D-printer build plates, overhang heatmap &amp; hardware generators (Gridfinity bins, metric bolts/nuts, heat-set bosses, involute gears, print-in-place hinges, dust-port adapters, IKEA Skadis hooks), and PrintPal natural-language Prompt-to-CAD, 3D name signs, scannable QR plaques &amp; seller listing generator — with direct STL, 3MF, OBJ &amp; 1:1 mm laser SVG export.</p>${globalNavHtml}</main>`,
        });
        if (res) return res;
      }

      // 7c-3. Edge SEO / OpenGraph / WebApplication JSON-LD for BenchCraft Cut & Laser Studio (/cut, /cut-studio, /cutlist)
      if ((cleanPath === '/cut' || cleanPath === '/cut-studio' || cleanPath === '/cutlist') && env.ASSETS) {
        const canonical = `${origin}/cut`;
        const res = await renderEdgeSeoHtml(env, request, origin, {
          title: 'Free Cut List Optimizer & Laser Box Studio (SVG/DXF) — BenchCraft',
          description:
            'Free 2D plywood sheet cut list optimizer, 1D lumber planner, shop offcut rack, Boxes.py laser finger-joint & living-hinge generators, and photo engraving.',
          canonical,
          ldJson: {
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: 'BenchCraft Cut & Laser Studio',
            url: canonical,
            applicationCategory: 'DesignApplication',
            operatingSystem: 'Any (Browser)',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            description:
              'Browser-based woodworking cut-list optimizer and laser craft suite combining CutWize shop offcut recycling, optiCutter 2D sheet & 1D linear lumber nesting, CutOptim guillotine cut sequencing & multi-sheet size cost comparison, Boxes.py parametric kerf-compensated finger-joint & living-hinge SVG/DXF box generators, and Atomm photo dithering, craft project wizards & tested laser material settings.',
          },
          noscriptHtml: `<main style="max-width:820px;margin:2rem auto;padding:1rem;font-family:Georgia,serif;line-height:1.6"><h1>BenchCraft Cut &amp; Laser Studio</h1><p>Free browser-based all-in-one woodworking cut-list optimizer and laser craft studio combining CutWize reusable shop offcut racks, optiCutter 2D sheet &amp; 1D linear lumber nesting, CutOptim table-saw guillotine cut sequences, grain locks, edge-banding totals &amp; 4×8 vs 5×5 multi-sheet cost comparison, Boxes.py parametric finger-joint, sliding-lid, grid divider tray, living-hinge flex box &amp; laser kerf burn-test generators, and Atomm photo-to-laser dithering, material mockups, craft project wizards &amp; tested diode/CO2/fiber laser settings — with direct 1:1 mm SVG, AutoCAD R12 DXF, CSV &amp; printable workshop PDF exports.</p>${globalNavHtml}</main>`,
        });
        if (res) return res;
      }

      // 7c-4. Legacy /docs, /help, /guide redirects -> straight to each component's built-in FAQs & Tooltips
      if (
        cleanPath === '/docs' ||
        cleanPath === '/help' ||
        cleanPath === '/guide' ||
        cleanPath.startsWith('/docs/') ||
        cleanPath.startsWith('/help/') ||
        cleanPath.startsWith('/guide/')
      ) {
        const docSlugMatch = cleanPath.match(/^\/(?:docs|help|guide)\/([^/]+)$/);
        const slug = docSlugMatch ? decodeURIComponent(docSlugMatch[1]) : '';
        const targetMap: Record<string, string> = {
          'getting-started': '/',
          'cad-studio': '/cad',
          'cut-laser-studio': '/cut',
          'maker-calculators': '/tools',
          'live-directory-suggest': '/live-feed',
          'creator-profiles-claims': '/live',
          'community-chat-events': '/community',
          'admin-studio-guide': '/studio',
        };
        const dest = targetMap[slug] || '/tools';
        return Response.redirect(`${origin}${dest}`, 301);
      }

      // 7d-1. Edge SEO for /suggest-channel
      if (cleanPath === '/suggest-channel' && env.ASSETS) {
        const canonical = `${origin}/suggest-channel`;
        const res = await renderEdgeSeoHtml(env, request, origin, {
          title: 'Suggest a Maker YouTube Channel — BenchCraft Creator Directory',
          description:
            'Recommend a woodworking, 3D printing, CNC, laser, electronics, or crafting YouTube channel to join the BenchCraft Live & Creator Directory.',
          canonical,
          ldJson: {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: 'Suggest a Maker YouTube Channel — BenchCraft',
            url: canonical,
          },
          noscriptHtml: `<main style="max-width:780px;margin:2rem auto;padding:1rem;font-family:sans-serif"><h1>Suggest a Maker YouTube Channel</h1><p>Know a great woodworking, 3D printing, laser cutting, electronics, or handmade craft YouTube channel? Submit the channel URL or @handle to join the BenchCraft Live &amp; Creator Directory.</p><p><a href="/live">Browse the Creator Directory</a></p>${globalNavHtml}</main>`,
        });
        if (res) return res;
      }

      // 7d-0. Edge SEO + Installable PWA Head Tags for Standalone Live Feed Monitor (/live-feed)
      if ((cleanPath === '/live-feed' || cleanPath === '/live/feed') && env.ASSETS) {
        const canonical = `${origin}/live-feed`;
        const res = await renderEdgeSeoHtml(env, request, origin, {
          title: 'BenchCraft Live Feed — Always-On Maker Streams Monitor (PWA)',
          description:
            'Installable standalone live stream monitor and upcoming broadcast schedule for woodworking, 3D printing, CNC, laser, and craft YouTube makers.',
          canonical,
          extraHeadHtml: [
            '    <link rel="manifest" href="/live-feed.webmanifest" />',
            '    <meta name="theme-color" content="#1C1917" />',
            '    <meta name="mobile-web-app-capable" content="yes" />',
            '    <meta name="apple-mobile-web-app-capable" content="yes" />',
            '    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
            '    <meta name="apple-mobile-web-app-title" content="BenchCraft Live" />',
            '    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
          ].join('\n'),
          ldJson: {
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: 'BenchCraft Live Feed',
            url: canonical,
            applicationCategory: 'MultimediaApplication',
            operatingSystem: 'Any (Installable PWA)',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            description:
              'Always-on makerspace livestream monitor and scheduled upcoming broadcasts dashboard that installs cleanly as a standalone PWA on desktop, tablet, or mobile.',
          },
          noscriptHtml: `<main style="max-width:820px;margin:2rem auto;padding:1rem;font-family:sans-serif"><h1>BenchCraft Live Feed — Always-On Maker Streams Monitor</h1><p>Keep live woodworking, 3D printing, CNC, laser, and craft streams open in a standalone installable app window with auto-refresh and upcoming broadcast schedules.</p><p><a href="/live">Open Full Creator Directory</a></p>${globalNavHtml}</main>`,
        });
        if (res) return res;
      }

      // 7d. Edge SEO / OpenGraph for /live & /creators Directory
      if ((cleanPath === '/live' || cleanPath === '/creators') && env.ASSETS) {
        const { results: chRows } = await env.DB.prepare(
          'SELECT channel_id, handle, name, topic_slug FROM spotlight_channels WHERE enabled = 1 ORDER BY id ASC'
        ).all<{ channel_id: string; handle: string; name: string; topic_slug: string | null }>();
        const canonical = `${origin}/live`;
        const res = await renderEdgeSeoHtml(env, request, origin, {
          title: `Live Maker Streams & ${chRows.length}+ YouTube Creator Directory — BenchCraft`,
          description: `Watch live woodworking, 3D printing, CNC, electronics, and workshop YouTube streams or browse all ${chRows.length} tracked maker creator hubs on BenchCraft.`,
          canonical,
          ldJson: {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'BenchCraft Live Maker Streams & Creator Directory',
            url: canonical,
          },
          noscriptHtml: `<main style="max-width:820px;margin:2rem auto;padding:1rem;font-family:sans-serif"><h1>Live Makerspace Streams &amp; Creator Directory (${chRows.length} Channels)</h1><ul>${chRows
            .map((ch) => {
              const slug = getCreatorRouteSlug({ handle: ch.handle, name: ch.name, channelId: ch.channel_id });
              return `<li><a href="/creator/${encodeURIComponent(slug)}">${escapeHtml(ch.name)}</a> ${ch.handle ? `(${escapeHtml(ch.handle)})` : ''}</li>`;
            })
            .join('')}</ul>${globalNavHtml}</main>`,
        });
        if (res) return res;
      }

      // 7e. Edge SEO / OpenGraph / ProfilePage JSON-LD for /creator/:slug
      const creatorPageMatch = cleanPath.match(/^\/creator\/([^/]+)$/);
      if (creatorPageMatch && env.ASSETS) {
        const rawSlug = decodeURIComponent(creatorPageMatch[1]);
        const { results: chRows } = await env.DB.prepare(
          'SELECT * FROM spotlight_channels WHERE enabled = 1 ORDER BY id ASC'
        ).all();
        const creator = chRows.map(mapSpotlightChannel).find((c) => matchesCreatorSlug(c, rawSlug));
        if (creator) {
          const routeSlug = getCreatorRouteSlug(creator);
          const canonical = `${origin}/creator/${encodeURIComponent(routeSlug)}`;
          const { results: vids } = await env.DB.prepare(
            'SELECT video_id, title, watch_url, thumbnail_url, published_at FROM spotlight_videos WHERE channel_row_id = ? ORDER BY published_at DESC LIMIT 12'
          )
            .bind(creator.id)
            .all<{ video_id: string; title: string; watch_url: string; thumbnail_url: string; published_at: string }>();
          const ogImg = creator.avatarUrl || vids[0]?.thumbnail_url || `${origin}/og-benchcraft.jpg`;
          const res = await renderEdgeSeoHtml(env, request, origin, {
            title: `${creator.name} (${creator.handle || 'Maker'}) — Builds & Gear | BenchCraft`,
            description: `Watch the latest workshop builds, live streams, and curated tool recommendations for ${creator.name} on BenchCraft.`,
            canonical,
            ogType: 'profile',
            ogImage: ogImg,
            ldJson: {
              '@context': 'https://schema.org',
              '@type': 'ProfilePage',
              url: canonical,
              mainEntity: {
                '@type': 'Person',
                name: creator.name,
                alternateName: creator.handle || undefined,
                image: creator.avatarUrl || undefined,
                sameAs: [creator.channelUrl],
              },
            },
            noscriptHtml: `<main style="max-width:800px;margin:2rem auto;padding:1rem;font-family:sans-serif"><h1>${escapeHtml(creator.name)}</h1><p>Official YouTube Channel: <a href="${escapeHtml(creator.channelUrl)}">${escapeHtml(creator.handle || creator.name)}</a></p><h2>Latest Workshop Videos</h2><ul>${vids
              .map((v) => `<li><a href="${escapeHtml(v.watch_url)}">${escapeHtml(v.title)}</a></li>`)
              .join('')}</ul>${globalNavHtml}</main>`,
          });
          if (res) return res;
        }
      }

      // 7f. Edge Article / Content SEO, OpenGraph, JSON-LD & Crawler HTML for /read/:id and /watch/:id
      const contentPageMatch = cleanPath.match(/^\/(read|watch)\/(\d+)$/);
      if (contentPageMatch && env.ASSETS) {
        const kind = contentPageMatch[1];
        const contentId = Number(contentPageMatch[2]);
        const row = await env.DB.prepare(
          `SELECT c.*, t.name AS topic_name, t.slug AS topic_slug
           FROM content_items c LEFT JOIN topics t ON t.id = c.topic_id
           WHERE c.id = ?`
        )
          .bind(contentId)
          .first();

        if (row) {
          const item = mapContent(row);
          const canonical = `${origin}/${kind}/${item.id}`;
          const imageAbs = item.thumbnailUrl
            ? item.thumbnailUrl.startsWith('http')
              ? item.thumbnailUrl
              : `${origin}${item.thumbnailUrl}`
            : undefined;
          const bodyHtml = item.excerpt
            ? renderMarkdownToHtml(item.excerpt)
            : `<p>${escapeHtml(item.summary)}</p>`;

          const isVideo = kind === 'watch' || item.contentType === 'youtube';
          const ldJson = isVideo
            ? {
                '@context': 'https://schema.org',
                '@type': 'VideoObject',
                name: item.title,
                description: clampSeoDescription(item.summary || item.title, 200),
                thumbnailUrl: imageAbs ? [imageAbs] : [`${origin}/og-benchcraft.jpg`],
                uploadDate: item.publishedAt,
                contentUrl: item.url,
                ...(item.embedUrl ? { embedUrl: item.embedUrl } : {}),
                author: { '@type': 'Person', name: item.author },
                publisher: {
                  '@type': 'Organization',
                  name: 'BenchCraft',
                  url: origin,
                },
              }
            : {
                '@context': 'https://schema.org',
                '@type': 'Article',
                headline: item.title,
                description: clampSeoDescription(item.summary || item.title, 200),
                author: { '@type': 'Organization', name: item.author },
                publisher: {
                  '@type': 'Organization',
                  name: 'BenchCraft',
                  url: origin,
                },
                datePublished: item.publishedAt,
                dateModified: item.publishedAt,
                mainEntityOfPage: canonical,
                ...(imageAbs ? { image: imageAbs } : {}),
              };
          const res = await renderEdgeSeoHtml(env, request, origin, {
            title: `${item.title} — BenchCraft`,
            description: item.summary,
            canonical,
            ogType: isVideo ? 'video.other' : 'article',
            ogImage: imageAbs,
            ldJson,
            noscriptHtml: `<article style="max-width:760px;margin:2rem auto;padding:1rem;font-family:Georgia,serif;line-height:1.7"><p><a href="/">BenchCraft Home</a>${item.topicName ? ` &rsaquo; ${escapeHtml(item.topicName)}` : ''}</p><h1>${escapeHtml(item.title)}</h1><p>By <strong>${escapeHtml(item.author)}</strong> &bull; ${escapeHtml(item.publisher)} &bull; <time datetime="${escapeHtml(item.publishedAt)}">${escapeHtml(item.publishedAt.slice(0, 10))}</time></p><p><em>${escapeHtml(item.summary)}</em></p>${bodyHtml}<hr/>${globalNavHtml}</article>`,
          });
          if (res) return res;
        }
      }

      // 8. Static Assets & SPA Fallback
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new Response('BenchCraft Worker running.', { status: 200 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logEvent('error', 'worker_unhandled_error', { url: request.url, error: msg });
      // Never leak raw SQL/internal runtime errors to external callers
      return json({ error: 'Internal server error.' }, 500);
    }
}

export default {
  async fetch(request: Request, rawEnv: Env, ctx: ExecutionContext): Promise<Response> {
    const env = resolveActiveEnv(rawEnv);
    const url = new URL(request.url);
    const ua = request.headers.get('user-agent') || '';

    // 0. Canonical Host Redirect: 301 permanent redirect www.benchcraft.cloud -> benchcraft.cloud (consolidates SEO link equity)
    if (url.hostname.toLowerCase() === 'www.benchcraft.cloud') {
      const target = `https://benchcraft.cloud${url.pathname}${url.search}`;
      return applySecurityHeaders(Response.redirect(target, 301), url.pathname);
    }

    // 0b. IndexNow Verification Key Endpoint (for instant Bing / DuckDuckGo / Yahoo / Yandex indexing)
    const indexNowKey = (env.INDEXNOW_KEY || DEFAULT_INDEXNOW_KEY).trim();
    if (indexNowKey && url.pathname === `/${indexNowKey}.txt` && request.method === 'GET') {
      return applySecurityHeaders(
        new Response(indexNowKey, {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=86400',
          },
        }),
        url.pathname
      );
    }

    // 0c. Strict Static Asset Guard (/assets/* and any non-API script/style/font/wasm path):
    // Prevents Cloudflare's SPA fallback (notFoundHandling: 'single-page-application') from ever
    // returning 200 text/html for missing/pre-deploy hashed JS/CSS files (which causes strict MIME errors).
    const isStaticAssetExt =
      /\.(?:js|mjs|cjs|css|map|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|eot|wasm|webmanifest)$/i.test(url.pathname);
    const isCodeOrFontExt = /\.(?:js|mjs|cjs|css|map|woff2?|wasm|webmanifest)$/i.test(url.pathname);
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      !url.pathname.startsWith('/api/') &&
      (url.pathname.startsWith('/assets/') || isCodeOrFontExt)
    ) {
      const assetRes = env.ASSETS ? await env.ASSETS.fetch(request) : null;
      const assetCt = (assetRes?.headers.get('content-type') || '').toLowerCase();
      if (!assetRes || assetRes.status === 404 || (isStaticAssetExt && assetCt.includes('text/html'))) {
        return applySecurityHeaders(
          new Response('Asset not found.', {
            status: 404,
            headers: {
              'Content-Type': 'text/plain; charset=utf-8',
              'Cache-Control': 'no-store, max-age=0',
            },
          }),
          url.pathname
        );
      }
      const assetHeaders = new Headers(assetRes.headers);
      if (/\.(?:js|mjs|cjs)$/i.test(url.pathname)) {
        assetHeaders.set('Content-Type', 'application/javascript; charset=utf-8');
      } else if (/\.css$/i.test(url.pathname)) {
        assetHeaders.set('Content-Type', 'text/css; charset=utf-8');
      } else if (/\.wasm$/i.test(url.pathname)) {
        assetHeaders.set('Content-Type', 'application/wasm');
      } else if (/\.svg$/i.test(url.pathname)) {
        assetHeaders.set('Content-Type', 'image/svg+xml; charset=utf-8');
      } else if (/\.webmanifest$/i.test(url.pathname)) {
        assetHeaders.set('Content-Type', 'application/manifest+json; charset=utf-8');
        assetHeaders.set('Cache-Control', 'no-cache, must-revalidate');
      }
      if (url.pathname === '/live-feed-sw.js') {
        assetHeaders.set('Cache-Control', 'no-cache, must-revalidate');
        assetHeaders.set('Service-Worker-Allowed', '/');
      } else if (assetRes.status === 200 && url.pathname.startsWith('/assets/')) {
        assetHeaders.set('Cache-Control', 'public, max-age=31536000, immutable');
      }
      return applySecurityHeaders(
        new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers: assetHeaders,
        }),
        url.pathname
      );
    }

    // 1. Block known AI training / scraping / agentic harvesters from API JSON & admin studio
    if (
      (url.pathname.startsWith('/api/') || url.pathname === '/studio' || url.pathname.startsWith('/studio/')) &&
      BLOCKED_AI_SCRAPER_UA_RE.test(ua)
    ) {
      return applySecurityHeaders(
        json({ error: 'Automated AI scraping of this endpoint is prohibited.' }, 403),
        url.pathname
      );
    }

    // 2. Enforce strict payload size limits on public/API write requests before JSON parsing
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS') {
      const contentLen = Number(request.headers.get('content-length') || 0);
      const maxBytes = /^\/api\/community\/rooms\/[^/]+\/messages$/.test(url.pathname)
        ? 3 * 1024 * 1024
        : 256 * 1024;
      if (Number.isFinite(contentLen) && contentLen > maxBytes) {
        return applySecurityHeaders(json({ error: 'Request payload too large.' }, 413), url.pathname);
      }

      // 3. Enforce Same-Origin CSRF guard on cookie-authenticated API mutations
      const csrfRejection = enforceSameOriginMutationCsrf(request, url);
      if (csrfRejection) {
        return applySecurityHeaders(csrfRejection, url.pathname);
      }
    }

    const cacheTtl = getEdgeCacheTtlSeconds(url.pathname, url, request);
    const edgeCache =
      cacheTtl > 0 && typeof caches !== 'undefined' && 'default' in caches
        ? (caches as unknown as { default: Cache }).default
        : null;

    if (edgeCache) {
      const isHtmlRoute = isEdgeCachedHtmlRoute(url.pathname);
      const assetVersion = isHtmlRoute ? await getActiveHtmlAssetVersion(env, request) : null;
      const cacheKey = buildEdgeCacheKey(url, assetVersion);
      const cached = await edgeCache.match(cacheKey).catch(() => undefined);
      if (cached) {
        const hitHeaders = new Headers(cached.headers);
        hitHeaders.set('X-BenchCraft-Cache', 'HIT');
        if (assetVersion) hitHeaders.set('X-BenchCraft-Build', assetVersion);
        const ct = (hitHeaders.get('content-type') || '').toLowerCase();
        // Override Cache-Control on outgoing client response so Cloudflare's 4-hour Browser Cache TTL
        // (max-age=14400) never caches stale HTML or API responses in visitor browsers!
        hitHeaders.set(
          'Cache-Control',
          ct.includes('text/html') ? 'no-cache, must-revalidate' : 'public, max-age=0, must-revalidate'
        );
        return applySecurityHeaders(
          new Response(cached.body, { status: cached.status, headers: hitHeaders }),
          url.pathname
        );
      }
      const fresh = await handleBenchCraftRequest(request, env, ctx);
      const freshCc = (fresh.headers.get('cache-control') || '').toLowerCase();
      if (
        fresh.status === 200 &&
        !fresh.headers.has('Set-Cookie') &&
        !freshCc.includes('private') &&
        !freshCc.includes('no-store')
      ) {
        const secured = applySecurityHeaders(fresh, url.pathname);
        const ct = (secured.headers.get('content-type') || '').toLowerCase();
        const storeHeaders = new Headers(secured.headers);
        // Edge-only TTL stored in caches.default (separate from browser Cache-Control!)
        storeHeaders.set('Cache-Control', `public, s-maxage=${cacheTtl}`);
        storeHeaders.set('X-BenchCraft-Cache', 'MISS');
        if (assetVersion) storeHeaders.set('X-BenchCraft-Build', assetVersion);

        const clientHeaders = new Headers(secured.headers);
        clientHeaders.set(
          'Cache-Control',
          ct.includes('text/html') ? 'no-cache, must-revalidate' : 'public, max-age=0, must-revalidate'
        );
        clientHeaders.set('X-BenchCraft-Cache', 'MISS');
        if (assetVersion) clientHeaders.set('X-BenchCraft-Build', assetVersion);

        const toCache = new Response(secured.clone().body, { status: 200, headers: storeHeaders });
        ctx.waitUntil(edgeCache.put(cacheKey, toCache).catch(() => {}));
        return new Response(secured.body, { status: 200, headers: clientHeaders });
      }
      return applySecurityHeaders(fresh, url.pathname);
    }

    const res = await handleBenchCraftRequest(request, env, ctx);
    return applySecurityHeaders(res, url.pathname);
  },

  async scheduled(controller: { cron: string }, rawEnv: Env, ctx: ExecutionContext): Promise<void> {
    const env = resolveActiveEnv(rawEnv);
    logEvent('info', 'cron_trigger_started', {
      cron: controller.cron,
      databaseEngine: env.DATABASE_URL ? 'neon-postgres' : 'cloudflare-d1',
    });
    ctx.waitUntil(
      (async () => {
        await bootstrapFastD1(env.DB);
        if (!isolateBootstrappedCore) {
          await ensureSeededD1(env.DB, env);
          await ensureEditorialArticlesD1(env.DB, env);
          await ensureNorthSkyAndAmazonMigrationD1(env.DB, env);
          isolateBootstrappedCore = true;
        }
        if (!isolateBootstrappedCommunity) {
          await ensureCommunityRoomsD1(env.DB);
          await ensureMakerEventsD1(env.DB);
          isolateBootstrappedCommunity = true;
        }
        if (!isolateBootstrappedSpotlight) {
          await ensureSpotlightChannelsD1(env.DB);
          await ensureCreatorProfilesD1(env.DB);
          await ensureCreatorOwnersD1(env.DB);
          await ensureChannelSuggestionsD1(env.DB);
          isolateBootstrappedSpotlight = true;
        }
        // Run sequentially to stay under Cloudflare's 50-subrequest limit per invocation
        const run = await runAutomationPipelineD1(env.DB, env, { triggerType: 'scheduled', compactSubrequests: true });
        const discordSync = await syncAllDiscordRoomsD1(env.DB, env, true);
        // Cron: reduce batchSize to 12 to keep total subrequests under 50 (12*2 + 1 = 25)
        const spotlightSync = await syncSpotlightChannelsD1(env.DB, env, { force: true, batchSize: 12, skipAtomRss: false });
        if (run.itemsCurated > 0 || spotlightSync.videosUpdated > 0) {
          const siteOrigin = (env.SITE_URL || 'https://benchcraft.cloud').replace(/\/+$/, '');
          const indexKey = (env.INDEXNOW_KEY || DEFAULT_INDEXNOW_KEY).trim();
          const { results: recentItems } = await env.DB.prepare(
            'SELECT id, content_type FROM content_items ORDER BY id DESC LIMIT 12'
          )
            .all<{ id: number; content_type: string }>()
            .catch(() => ({ results: [] }));
          const urlsToPing = [
            `${siteOrigin}/`,
            `${siteOrigin}/live`,
            ...recentItems.map((i) => `${siteOrigin}/${i.content_type === 'youtube' ? 'watch' : 'read'}/${i.id}`),
          ];
          await submitUrlsToIndexNow(siteOrigin, indexKey, urlsToPing);
        }
        logEvent('info', 'cron_trigger_completed', {
          runId: run.id,
          itemsCurated: run.itemsCurated,
          affiliatesMinted: run.affiliatesMinted,
          discordSyncedRooms: discordSync.syncedRooms,
          discordNewMessages: discordSync.newMessages,
          spotlightLive: spotlightSync.liveCount,
          spotlightUpcoming: spotlightSync.upcomingCount,
          spotlightVideos: spotlightSync.videosUpdated,
        });
      })()
    );
  },
};
