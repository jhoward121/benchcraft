/**
 * Shared Web-Standard YouTube Channel Spotlight & Live/Scheduled Stream Detector.
 * Uses zero Node-only imports so both Cloudflare Workers and Express run identical logic.
 *
 * Quota-efficient design (~1-2 YouTube Data API units per full sync of up to 50 videos):
 * - Zero-quota Atom RSS feed + bounded `/channel/{id}/live` HTML probe discovers latest
 *   releases and currently live/upcoming stream IDs.
 * - One batched `videos.list?part=snippet,liveStreamingDetails,contentDetails` call (1 unit)
 *   hydrates authoritative live status, scheduled start times, viewer counts, and durations.
 */

export interface SpotlightChannelSeed {
  channelId: string;
  handle: string;
  name: string;
  topicSlug: string | null;
  channelUrl: string;
  uploadsPlaylistId: string;
}

export const DEFAULT_SPOTLIGHT_CHANNELS: SpotlightChannelSeed[] = [
  {
    channelId: 'UCj4SLNED1DiNPHComZTCbzw',
    handle: '@RexKrueger',
    name: 'Rex Krueger',
    topicSlug: 'woodworking',
    channelUrl: 'https://www.youtube.com/channel/UCj4SLNED1DiNPHComZTCbzw',
    uploadsPlaylistId: 'UUj4SLNED1DiNPHComZTCbzw',
  },
  {
    channelId: 'UCc3EpWncNq5QL0QhwUNQb7w',
    handle: '@Paul.Sellers',
    name: 'Paul Sellers',
    topicSlug: 'woodworking',
    channelUrl: 'https://www.youtube.com/channel/UCc3EpWncNq5QL0QhwUNQb7w',
    uploadsPlaylistId: 'UUc3EpWncNq5QL0QhwUNQb7w',
  },
  {
    channelId: 'UCiczXOhGpvoQGhOL16EZiTg',
    handle: '@CNCKitchen',
    name: 'CNC Kitchen',
    topicSlug: '3d-printing',
    channelUrl: 'https://www.youtube.com/channel/UCiczXOhGpvoQGhOL16EZiTg',
    uploadsPlaylistId: 'UUiczXOhGpvoQGhOL16EZiTg',
  },
  {
    channelId: 'UCxQbYGpbdrh-b2ND-AfIybg',
    handle: '@MakersMuse',
    name: "Maker's Muse",
    topicSlug: '3d-printing',
    channelUrl: 'https://www.youtube.com/channel/UCxQbYGpbdrh-b2ND-AfIybg',
    uploadsPlaylistId: 'UUxQbYGpbdrh-b2ND-AfIybg',
  },
  {
    channelId: 'UChtY6O8Ahw2cz05PS2GhUbg',
    handle: '@Make',
    name: 'Make: Magazine',
    topicSlug: 'crafting',
    channelUrl: 'https://www.youtube.com/channel/UChtY6O8Ahw2cz05PS2GhUbg',
    uploadsPlaylistId: 'UUhtY6O8Ahw2cz05PS2GhUbg',
  },
];

export interface ResolvedYouTubeChannel {
  channelId: string;
  handle: string;
  name: string;
  avatarUrl: string | null;
  channelUrl: string;
  uploadsPlaylistId: string;
}

export interface HydratedSpotlightVideo {
  videoId: string;
  channelRowId: number;
  channelName: string;
  channelAvatar: string | null;
  title: string;
  description: string;
  thumbnailUrl: string;
  watchUrl: string;
  embedUrl: string;
  liveStatus: 'live' | 'upcoming' | 'none';
  scheduledStartAt: string | null;
  actualStartAt: string | null;
  actualEndAt: string | null;
  concurrentViewers: number | null;
  duration: string | null;
  publishedAt: string;
}

/**
 * Returns true if a scheduled ("upcoming") livestream is already in the past
 * (or is an unscheduled placeholder older than 24 hours with no start time).
 * Past-scheduled streams that never went live should be removed from the app.
 */
export function isExpiredUpcomingStream(
  scheduledStartAt?: string | null,
  nowMs = Date.now(),
  publishedAt?: string | null
): boolean {
  if (scheduledStartAt) {
    const ms = Date.parse(scheduledStartAt);
    if (!Number.isNaN(ms) && ms <= nowMs) {
      return true;
    }
    return false;
  }
  if (publishedAt) {
    const pubMs = Date.parse(publishedAt);
    if (!Number.isNaN(pubMs) && nowMs - pubMs > 24 * 60 * 60_000) {
      return true;
    }
  }
  return false;
}

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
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
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Produces a deterministic, SEO-friendly Creator Hub URL slug such as `@rexkrueger`
 * or `paul-sellers` for any Spotlight YouTube channel.
 */
export function getCreatorRouteSlug(channel: {
  handle?: string | null;
  name?: string | null;
  channelId?: string | null;
}): string {
  const rawHandle = (channel.handle || '').trim();
  if (rawHandle) {
    const clean = rawHandle
      .replace(/^@+/, '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '')
      .slice(0, 60);
    if (clean) return `@${clean}`;
  }
  const cleanName = (channel.name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  if (cleanName) return cleanName;
  return String(channel.channelId || 'creator').trim();
}

export function matchesCreatorSlug(
  channel: { handle?: string | null; name?: string | null; channelId?: string | null },
  rawSlug: string
): boolean {
  const target = decodeURIComponent(rawSlug || '').trim().toLowerCase();
  if (!target) return false;
  const routeSlug = getCreatorRouteSlug(channel).toLowerCase();
  const bareRoute = routeSlug.replace(/^@+/, '');
  const bareTarget = target.replace(/^@+/, '');
  const nameSlug = (channel.name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const cid = (channel.channelId || '').trim().toLowerCase();
  return (
    target === routeSlug ||
    bareTarget === bareRoute ||
    (nameSlug.length > 0 && bareTarget === nameSlug) ||
    (cid.length > 0 && target === cid)
  );
}

export function parseIsoDuration(iso?: string | null): string | null {
  if (!iso) return null;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  if (h === 0 && min === 0 && s === 0) return null;
  if (h > 0) {
    return `${h}:${String(min).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${min}:${String(s).padStart(2, '0')}`;
}

async function fetchBounded(
  url: string,
  maxBytes = 75000,
  timeoutMs = 3500
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; BenchCraftBot/1.0; +https://benchcraft.cloud)',
        Accept: 'text/html,application/atom+xml,application/xml,application/json,*/*',
        'Accept-Language': 'en-US,en;q=0.9',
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

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolves any YouTube channel URL, @handle, UC... channel ID, or video URL into a normalized channel record.
 */
export async function resolveYouTubeChannel(
  rawInput: string,
  apiKey?: string
): Promise<{ ok: true; channel: ResolvedYouTubeChannel } | { ok: false; error: string }> {
  const trimmed = rawInput.trim();
  if (!trimmed) return { ok: false, error: 'Enter a YouTube channel URL, @handle, or Channel ID.' };

  let directChannelId = '';
  let handle = '';
  let videoId = '';

  const ucMatch = trimmed.match(/\b(UC[a-zA-Z0-9_-]{22})\b/);
  if (ucMatch) {
    directChannelId = ucMatch[1];
  } else {
    const watchMatch =
      trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
      trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/) ||
      trimmed.match(/youtube\.com\/(?:live|shorts)\/([a-zA-Z0-9_-]{11})/);
    if (watchMatch) {
      videoId = watchMatch[1];
    } else {
      const handleMatch =
        trimmed.match(/youtube\.com\/(@[a-zA-Z0-9._-]+)/i) ||
        trimmed.match(/^(@[a-zA-Z0-9._-]+)$/);
      if (handleMatch) {
        handle = handleMatch[1];
      } else {
        const plainSlug = trimmed
          .replace(/^https?:\/\/(www\.)?youtube\.com\/(c\/|user\/)?/i, '')
          .replace(/\/.*$/, '')
          .trim();
        if (plainSlug) handle = plainSlug.startsWith('@') ? plainSlug : `@${plainSlug}`;
      }
    }
  }

  const key = (apiKey || '').trim();

  // If user pasted a video URL, resolve its owning channel via videos.list (1 unit)
  if (videoId && key) {
    const vData = await fetchJsonWithTimeout<{
      items?: Array<{ snippet?: { channelId?: string } }>;
    }>(`${YT_API_BASE}/videos?part=snippet&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(key)}`);
    if (vData?.items?.[0]?.snippet?.channelId) {
      directChannelId = vData.items[0].snippet.channelId;
    }
  }

  // Resolve via YouTube Data API v3 (authoritative name, avatar, customUrl, uploads playlist)
  if (key && (directChannelId || handle)) {
    const queryParam = directChannelId
      ? `id=${encodeURIComponent(directChannelId)}`
      : `forHandle=${encodeURIComponent(handle.replace(/^@/, ''))}`;
    const cData = await fetchJsonWithTimeout<{
      items?: Array<{
        id?: string;
        snippet?: {
          title?: string;
          customUrl?: string;
          thumbnails?: { medium?: { url?: string }; default?: { url?: string }; high?: { url?: string } };
        };
        contentDetails?: { relatedPlaylists?: { uploads?: string } };
      }>;
    }>(`${YT_API_BASE}/channels?part=snippet,contentDetails&${queryParam}&key=${encodeURIComponent(key)}`);

    const item = cData?.items?.[0];
    if (item?.id) {
      const resolvedHandle = item.snippet?.customUrl
        ? item.snippet.customUrl.startsWith('@')
          ? item.snippet.customUrl
          : `@${item.snippet.customUrl}`
        : handle;
      const avatar =
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.default?.url ||
        null;
      const uploads =
        item.contentDetails?.relatedPlaylists?.uploads ||
        (item.id.startsWith('UC') ? `UU${item.id.slice(2)}` : '');
      return {
        ok: true,
        channel: {
          channelId: item.id,
          handle: resolvedHandle,
          name: (item.snippet?.title || resolvedHandle || item.id).trim(),
          avatarUrl: avatar,
          channelUrl: resolvedHandle
            ? `https://www.youtube.com/${resolvedHandle}`
            : `https://www.youtube.com/channel/${item.id}`,
          uploadsPlaylistId: uploads,
        },
      };
    }

    // Legacy /user/ fallback when forHandle doesn't find an older username
    if (handle && !directChannelId) {
      const legacy = await fetchJsonWithTimeout<{
        items?: Array<{
          id?: string;
          snippet?: {
            title?: string;
            customUrl?: string;
            thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
          };
          contentDetails?: { relatedPlaylists?: { uploads?: string } };
        }>;
      }>(
        `${YT_API_BASE}/channels?part=snippet,contentDetails&forUsername=${encodeURIComponent(
          handle.replace(/^@/, '')
        )}&key=${encodeURIComponent(key)}`
      );
      const lItem = legacy?.items?.[0];
      if (lItem?.id) {
        return {
          ok: true,
          channel: {
            channelId: lItem.id,
            handle: lItem.snippet?.customUrl || handle,
            name: (lItem.snippet?.title || handle).trim(),
            avatarUrl: lItem.snippet?.thumbnails?.medium?.url || lItem.snippet?.thumbnails?.default?.url || null,
            channelUrl: `https://www.youtube.com/channel/${lItem.id}`,
            uploadsPlaylistId:
              lItem.contentDetails?.relatedPlaylists?.uploads || `UU${lItem.id.slice(2)}`,
          },
        };
      }
    }
  }

  // Zero-API fallback: fetch channel HTML to extract UC... channelId and title
  if (!directChannelId && handle) {
    const pageHtml = await fetchBounded(`https://www.youtube.com/${handle}`, 140000, 4500);
    if (pageHtml) {
      const idMatch =
        pageHtml.match(/"externalId":"(UC[a-zA-Z0-9_-]{22})"/) ||
        pageHtml.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{22})"/);
      if (idMatch?.[1]) {
        directChannelId = idMatch[1];
      }
    }
  }

  if (directChannelId) {
    // Try zero-quota Atom feed for channel title
    const atom = await fetchBounded(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(directChannelId)}`,
      30000,
      3500
    );
    const titleMatch = atom?.match(/<title>([\s\S]*?)<\/title>/i);
    const name = titleMatch?.[1] ? decodeXmlEntities(titleMatch[1]) : handle || directChannelId;
    return {
      ok: true,
      channel: {
        channelId: directChannelId,
        handle: handle || '',
        name,
        avatarUrl: null,
        channelUrl: handle
          ? `https://www.youtube.com/${handle}`
          : `https://www.youtube.com/channel/${directChannelId}`,
        uploadsPlaylistId: directChannelId.startsWith('UC') ? `UU${directChannelId.slice(2)}` : '',
      },
    };
  }

  return {
    ok: false,
    error: `Could not resolve YouTube channel from "${trimmed}". Paste a full channel URL (e.g. https://www.youtube.com/@RexKrueger) or UC... Channel ID.`,
  };
}

interface CandidateVideo {
  videoId: string;
  channelRowId: number;
  channelName: string;
  channelAvatar: string | null;
  title: string;
  description: string;
  thumbnailUrl: string;
  publishedAt: string;
  hintLiveStatus?: 'live' | 'upcoming' | 'none';
  hintConcurrentViewers?: number;
}

function parseAtomEntries(
  xml: string,
  channel: { id: number; name: string; avatarUrl: string | null },
  maxItems = 5
): CandidateVideo[] {
  const results: CandidateVideo[] = [];
  let pos = 0;
  while (results.length < maxItems) {
    const start = xml.indexOf('<entry', pos);
    if (start === -1) break;
    const end = xml.indexOf('</entry>', start);
    if (end === -1) break;
    const block = xml.slice(start, end + 8);
    pos = end + 8;

    const vid = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i)?.[1]?.trim();
    if (!vid) continue;
    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '';
    const pubRaw = block.match(/<published>([^<]+)<\/published>/i)?.[1] || '';
    const descRaw = block.match(/<media:description>([\s\S]*?)<\/media:description>/i)?.[1] || '';
    const thumb =
      block.match(/<media:thumbnail[^>]*url=["']([^"']+)["']/i)?.[1] ||
      `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;

    results.push({
      videoId: vid,
      channelRowId: channel.id,
      channelName: channel.name,
      channelAvatar: channel.avatarUrl,
      title: decodeXmlEntities(titleRaw) || 'New Video',
      description: decodeXmlEntities(descRaw).slice(0, 320),
      thumbnailUrl: thumb,
      publishedAt: pubRaw && !Number.isNaN(Date.parse(pubRaw)) ? new Date(pubRaw).toISOString() : new Date().toISOString(),
    });
  }
  return results;
}

/**
 * Zero-quota lightweight probe of a channel's live page.
 * Uses the channel's actual URL (handle-based or channel-id-based) to find currently live
 * or upcoming scheduled streams, extracting the videoId for authoritative hydration via `videos.list`.
 */
async function probeChannelLiveEndpoint(channelUrl: string): Promise<{
  videoId: string;
  hint: 'live' | 'upcoming' | 'none';
  concurrentViewers?: number;
} | null> {
  // Build the live page URL from the channel's actual URL
  // Handles formats like:
  // - https://www.youtube.com/channel/UCxxx
  // - https://www.youtube.com/@handle
  // - https://www.youtube.com/c/customname
  // - https://www.youtube.com/user/username
  let livePageUrl: string;
  try {
    const url = new URL(channelUrl);
    // Ensure we're on youtube.com
    if (!url.hostname.includes('youtube.com')) return null;
    // Append /live to the pathname
    livePageUrl = `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}/live`;
  } catch {
    // Fallback: try to construct from channelId if URL parsing fails
    livePageUrl = `https://www.youtube.com/channel/${encodeURIComponent(channelUrl)}/live`;
  }

  const html = await fetchBounded(livePageUrl, 110000, 3200);
  if (!html) return null;

  // Try canonical link first
  let videoId: string | null = null;
  const canonMatch = html.match(
    /<link\s+rel="canonical"\s+href="https:\/\/www\.youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})"/i
  );
  if (canonMatch?.[1]) videoId = canonMatch[1];

  // Fallback: try to find videoId in ytInitialData or other JSON structures
  if (!videoId) {
    const ytDataMatch = html.match(/"videoId"\s*:\s*"([a-zA-Z0-9_-]{11})"/i);
    if (ytDataMatch?.[1]) videoId = ytDataMatch[1];
  }

  // Fallback: try to find in player response
  if (!videoId) {
    const playerMatch = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/i);
    if (playerMatch?.[1]) videoId = playerMatch[1];
  }

  if (!videoId) return null;

  // More robust live detection - check multiple indicators
  const isLiveNow =
    /"isLiveNow"\s*:\s*true/i.test(html) ||
    /"isLive"\s*:\s*true/i.test(html) ||
    /"liveBroadcastDetails"\s*:\s*\{[^}]*"isLiveNow"\s*:\s*true/i.test(html) ||
    /"concurrentViewers"\s*:\s*"?\d+"?/i.test(html) ||  // concurrent viewers present = live
    /watching\s+now/i.test(html) ||  // "X watching now" text
    /"viewerCount"\s*:\s*\d+/i.test(html) ||  // viewerCount in ytInitialData
    /"liveBroadcastContent"\s*:\s*"live"/i.test(html) ||  // liveBroadcastContent in ytInitialData
    /"badgeStyle"\s*:\s*"LIVE"/i.test(html) ||  // LIVE badge style
    /"LIVE_NOW"/i.test(html) ||  // LIVE_NOW badge
    /"isLiveStream"\s*:\s*true/i.test(html);  // isLiveStream indicator

  const isUpcoming = /"isUpcoming"\s*:\s*true/i.test(html) || /"scheduledStartTime"\s*:/i.test(html);

  // Extract concurrent viewers if present
  let concurrentViewers: number | undefined;
  const ccMatch = html.match(/"concurrentViewers"\s*:\s*"?(\d+)"?/i);
  if (ccMatch?.[1]) concurrentViewers = parseInt(ccMatch[1], 10);
  const vcMatch = html.match(/"viewerCount"\s*:\s*(\d+)/i);
  if (vcMatch?.[1]) concurrentViewers = parseInt(vcMatch[1], 10);

  // If we have concurrent viewers, it's definitely live
  if (concurrentViewers && concurrentViewers > 0) {
    return { videoId, hint: 'live', concurrentViewers };
  }

  if (isLiveNow) return { videoId, hint: 'live' };
  if (isUpcoming) return { videoId, hint: 'upcoming' };

  // If we found a video ID but couldn't determine live status, return it anyway
  // so it gets hydrated by the API (which has authoritative live status)
  return { videoId, hint: 'none' };
}

/**
 * Fetches latest releases AND detects live / scheduled broadcasts across all enabled saved channels.
 * Total YouTube Data API v3 cost: ~1-2 quota units per entire sync (out of 10,000 daily free units).
 */
export interface SyncSpotlightOptions {
  maxChannelsPerSync?: number;
  skipAtomRss?: boolean; // Skip Atom RSS fetch (for latest releases) - saves 1 subrequest per channel
  /**
   * When YouTube's free Atom RSS feed fails (e.g. HTTP 503), fall back to the Data API
   * `playlistItems.list` on the channel's uploads playlist (1 quota unit each) for up to
   * this many channels per sync. Default 0 (disabled) to protect Worker subrequest limits.
   */
  apiFallbackMaxChannels?: number;
}

export async function syncSpotlightChannelsData(
  channels: Array<{
    id: number;
    channelId: string;
    name: string;
    avatarUrl: string | null;
    uploadsPlaylistId: string;
    channelUrl: string;
  }>,
  apiKey?: string,
  options: SyncSpotlightOptions = {}
): Promise<{
  videos: HydratedSpotlightVideo[];
  channelAvatars: Map<string, { avatarUrl: string | null; handle?: string; name?: string }>;
  liveCount: number;
  upcomingCount: number;
  checkedChannelIds: number[];
  /** Channels whose latest-release feed was actually retrieved (safe to reconcile stale live/upcoming flags). */
  discoveredChannelIds?: number[];
  atomFailures?: number;
  apiFallbackUsed?: number;
}> {
  const key = (apiKey || '').trim();
  const channelAvatars = new Map<string, { avatarUrl: string | null; handle?: string; name?: string }>();
  const { maxChannelsPerSync = 100, skipAtomRss = false, apiFallbackMaxChannels = 0 } = options;
  const discoveredChannelIds: number[] = [];
  let atomFailures = 0;
  let apiFallbackUsed = 0;

  const targetChannels = channels.slice(0, Math.max(1, maxChannelsPerSync));
  const checkedChannelIds = targetChannels.map((c) => c.id);

  if (targetChannels.length === 0) {
    return { videos: [], channelAvatars, liveCount: 0, upcomingCount: 0, checkedChannelIds: [] };
  }

  // 1. Optional 1-unit batch to hydrate missing avatars/handles for any channels missing avatarUrl
  const needAvatarIds = targetChannels.filter((c) => !c.avatarUrl).map((c) => c.channelId);
  if (key && needAvatarIds.length > 0) {
    const chMeta = await fetchJsonWithTimeout<{
      items?: Array<{
        id?: string;
        snippet?: {
          title?: string;
          customUrl?: string;
          thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
        };
      }>;
    }>(
      `${YT_API_BASE}/channels?part=snippet&id=${encodeURIComponent(
        needAvatarIds.slice(0, 50).join(',')
      )}&key=${encodeURIComponent(key)}`
    );
    for (const item of chMeta?.items || []) {
      if (!item.id) continue;
      const avatarUrl =
        item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || null;
      channelAvatars.set(item.id, {
        avatarUrl,
        handle: item.snippet?.customUrl
          ? item.snippet.customUrl.startsWith('@')
            ? item.snippet.customUrl
            : `@${item.snippet.customUrl}`
          : undefined,
        name: item.snippet?.title,
      });
    }
  }

  // 2. Parallel per-channel Atom RSS (0 units) + /live probe (0 units)
  // Skip Atom RSS if skipAtomRss=true (saves 1 subrequest/channel - critical for Cloudflare Workers 50-subrequest limit)
  const candidateMap = new Map<string, CandidateVideo>();
  const perChannelTasks = targetChannels.map(async (ch) => {
    const avatar = channelAvatars.get(ch.channelId)?.avatarUrl ?? ch.avatarUrl;

    if (skipAtomRss) {
      // Fast path: only live probe (1 subrequest) - for live/upcoming detection only
      const liveProbe = await probeChannelLiveEndpoint(ch.channelUrl);
      if (liveProbe) {
        candidateMap.set(liveProbe.videoId, {
          videoId: liveProbe.videoId,
          channelRowId: ch.id,
          channelName: ch.name,
          channelAvatar: avatar,
          title: `${ch.name} Live Broadcast`,
          description: '',
          thumbnailUrl: `https://i.ytimg.com/vi/${liveProbe.videoId}/hqdefault.jpg`,
          publishedAt: new Date().toISOString(),
          hintLiveStatus: liveProbe.hint,
          hintConcurrentViewers: liveProbe.concurrentViewers,
        });
      }
    } else {
      // Full path: Atom RSS (latest releases) + live probe
      const [atomXml, liveProbe] = await Promise.all([
        fetchBounded(
          `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(ch.channelId)}`,
          55000,
          3200
        ),
        probeChannelLiveEndpoint(ch.channelUrl),
      ]);

      let entries = atomXml ? parseAtomEntries(atomXml, { id: ch.id, name: ch.name, avatarUrl: avatar }, 4) : [];
      if (atomXml) {
        discoveredChannelIds.push(ch.id);
      } else {
        atomFailures++;
        // Fallback: YouTube Data API uploads playlist (1 unit) when the free Atom feed is down
        const uploadsId =
          ch.uploadsPlaylistId || (ch.channelId.startsWith('UC') ? `UU${ch.channelId.slice(2)}` : '');
        if (key && uploadsId && apiFallbackUsed < apiFallbackMaxChannels) {
          apiFallbackUsed++;
          const pl = await fetchJsonWithTimeout<{
            items?: Array<{
              snippet?: {
                title?: string;
                description?: string;
                publishedAt?: string;
                resourceId?: { videoId?: string };
                thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
              };
              contentDetails?: { videoId?: string; videoPublishedAt?: string };
            }>;
          }>(
            `${YT_API_BASE}/playlistItems?part=snippet,contentDetails&maxResults=4&playlistId=${encodeURIComponent(
              uploadsId
            )}&key=${encodeURIComponent(key)}`
          );
          if (pl?.items) {
            discoveredChannelIds.push(ch.id);
            entries = pl.items
              .map((it): CandidateVideo | null => {
                const vid = it.contentDetails?.videoId || it.snippet?.resourceId?.videoId;
                if (!vid) return null;
                return {
                  videoId: vid,
                  channelRowId: ch.id,
                  channelName: ch.name,
                  channelAvatar: avatar,
                  title: it.snippet?.title || `${ch.name} Video`,
                  description: (it.snippet?.description || '').replace(/\s+/g, ' ').trim().slice(0, 320),
                  thumbnailUrl:
                    it.snippet?.thumbnails?.high?.url ||
                    it.snippet?.thumbnails?.medium?.url ||
                    `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                  publishedAt:
                    it.contentDetails?.videoPublishedAt || it.snippet?.publishedAt || new Date().toISOString(),
                };
              })
              .filter((c): c is CandidateVideo => c !== null);
          }
        }
      }
      for (const e of entries) {
        if (!candidateMap.has(e.videoId)) candidateMap.set(e.videoId, e);
      }

      if (liveProbe) {
        const existing = candidateMap.get(liveProbe.videoId);
        if (existing) {
          existing.hintLiveStatus = liveProbe.hint;
          if (liveProbe.concurrentViewers) existing.hintConcurrentViewers = liveProbe.concurrentViewers;
        } else {
          candidateMap.set(liveProbe.videoId, {
            videoId: liveProbe.videoId,
            channelRowId: ch.id,
            channelName: ch.name,
            channelAvatar: avatar,
            title: `${ch.name} Live Broadcast`,
            description: '',
            thumbnailUrl: `https://i.ytimg.com/vi/${liveProbe.videoId}/hqdefault.jpg`,
            publishedAt: new Date().toISOString(),
            hintLiveStatus: liveProbe.hint,
            hintConcurrentViewers: liveProbe.concurrentViewers,
          });
        }
      }
    }
  });

  await Promise.all(perChannelTasks);
  if (skipAtomRss) discoveredChannelIds.push(...checkedChannelIds);

  const candidates = Array.from(candidateMap.values());
  if (candidates.length === 0) {
    return {
      videos: [],
      channelAvatars,
      liveCount: 0,
      upcomingCount: 0,
      checkedChannelIds,
      discoveredChannelIds,
      atomFailures,
      apiFallbackUsed,
    };
  }

  // 3. Single batched `videos.list` call (1 unit per 50 videos!) to get authoritative live/upcoming/viewer/duration data
  const hydratedById = new Map<string, Partial<HydratedSpotlightVideo>>();
  const nowMs = Date.now();
  if (key) {
    for (let i = 0; i < candidates.length; i += 50) {
      const sliceIds = candidates.slice(i, i + 50).map((c) => c.videoId);
      const data = await fetchJsonWithTimeout<{
        items?: Array<{
          id?: string;
          snippet?: {
            title?: string;
            description?: string;
            publishedAt?: string;
            liveBroadcastContent?: string;
            thumbnails?: {
              maxres?: { url?: string };
              high?: { url?: string };
              medium?: { url?: string };
            };
          };
          contentDetails?: { duration?: string };
          liveStreamingDetails?: {
            actualStartTime?: string;
            actualEndTime?: string;
            scheduledStartTime?: string;
            concurrentViewers?: string;
          };
        }>;
      }>(
        `${YT_API_BASE}/videos?part=snippet,liveStreamingDetails,contentDetails&id=${encodeURIComponent(
          sliceIds.join(',')
        )}&key=${encodeURIComponent(key)}`
      );

      for (const item of data?.items || []) {
        if (!item.id) continue;
        const lsd = item.liveStreamingDetails;
        const bc = (item.snippet?.liveBroadcastContent || 'none').toLowerCase();
        const scheduledStartMs = lsd?.scheduledStartTime ? Date.parse(lsd.scheduledStartTime) : NaN;
        const isScheduledPast = !Number.isNaN(scheduledStartMs) && scheduledStartMs <= nowMs;

        // If actualEndTime exists, stream has ENDED - don't mark as live regardless of liveBroadcastContent
        const hasEnded = !!lsd?.actualEndTime;

        let liveStatus: 'live' | 'upcoming' | 'none' = 'none';
        if (!hasEnded && (bc === 'live' || (lsd?.actualStartTime && !lsd?.actualEndTime))) {
          liveStatus = 'live';
        } else if (!hasEnded && (bc === 'upcoming' || (lsd?.scheduledStartTime && !lsd?.actualStartTime && !lsd?.actualEndTime)) && !isScheduledPast) {
          // Only mark as upcoming if scheduled time is in the future
          // If scheduled time has passed and no actualStartTime, stream never went live -> treat as none
          liveStatus = 'upcoming';
        }

        const thumb =
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.maxres?.url ||
          `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`;

        hydratedById.set(item.id, {
          title: item.snippet?.title,
          description: (item.snippet?.description || '').replace(/\s+/g, ' ').trim().slice(0, 320),
          thumbnailUrl: thumb,
          liveStatus,
          scheduledStartAt: lsd?.scheduledStartTime || null,
          actualStartAt: lsd?.actualStartTime || null,
          actualEndAt: lsd?.actualEndTime || null,
          concurrentViewers:
            lsd?.concurrentViewers && !Number.isNaN(Number(lsd.concurrentViewers))
              ? Number(lsd.concurrentViewers)
              : null,
          duration: liveStatus === 'none' ? parseIsoDuration(item.contentDetails?.duration) : null,
          publishedAt: item.snippet?.publishedAt || undefined,
        });
      }
    }
  }

  let liveCount = 0;
  let upcomingCount = 0;

  const videos: HydratedSpotlightVideo[] = [];
  for (const c of candidates) {
    const h = hydratedById.get(c.videoId);

    // If API hydration shows stream has ended (actualEndTime exists), trust it - don't let probe override
    const hasEnded = !!h?.actualEndAt;

    // Determine live status: prefer API hydration, but trust probe's 'live' hint over API 'upcoming'
    let liveStatus: 'live' | 'upcoming' | 'none' = h?.liveStatus ?? (c.hintLiveStatus || 'none');
    // If API didn't give us a status but probe detected concurrent viewers, it's live
    if (!hasEnded && liveStatus === 'none' && c.hintConcurrentViewers && c.hintConcurrentViewers > 0) {
      liveStatus = 'live';
    }
    // If probe says live (with or without concurrent viewers), trust it over API 'upcoming'
    // The probe checks the actual live page which is more real-time than the API
    if (!hasEnded && c.hintLiveStatus === 'live' && liveStatus === 'upcoming') {
      liveStatus = 'live';
    }
    // If probe says live with concurrent viewers, trust it over any status
    if (!hasEnded && c.hintLiveStatus === 'live' && c.hintConcurrentViewers && c.hintConcurrentViewers > 0) {
      liveStatus = 'live';
    }

    const scheduledStartAt = h?.scheduledStartAt ?? null;
    const publishedAt = h?.publishedAt || c.publishedAt;

    // Drop scheduled upcoming streams whose start time has already passed (they never went live)
    if (liveStatus === 'upcoming' && isExpiredUpcomingStream(scheduledStartAt, nowMs, publishedAt)) {
      continue;
    }

    if (liveStatus === 'live') liveCount++;
    if (liveStatus === 'upcoming') upcomingCount++;

    videos.push({
      videoId: c.videoId,
      channelRowId: c.channelRowId,
      channelName: c.channelName,
      channelAvatar: c.channelAvatar,
      title: h?.title || c.title,
      description: h?.description ?? c.description,
      thumbnailUrl: h?.thumbnailUrl || c.thumbnailUrl,
      watchUrl: `https://www.youtube.com/watch?v=${c.videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${c.videoId}`,
      liveStatus,
      scheduledStartAt,
      actualStartAt: h?.actualStartAt ?? null,
      actualEndAt: h?.actualEndAt ?? null,
      // Prefer API concurrentViewers, fallback to probe hint
      concurrentViewers: h?.concurrentViewers ?? c.hintConcurrentViewers ?? null,
      duration: h?.duration ?? null,
      publishedAt,
    });
  }

  return {
    videos,
    channelAvatars,
    liveCount,
    upcomingCount,
    checkedChannelIds,
    discoveredChannelIds,
    atomFailures,
    apiFallbackUsed,
  };
}
