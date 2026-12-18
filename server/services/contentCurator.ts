import { XMLParser } from 'fast-xml-parser';
import { db, getSettings, mapTopicRow } from '../db.js';
import type { ContentType, Topic } from '../types.js';
import { extractKeywordsAndEntities, slugify } from './keywordExtractor.js';
import {
  CRAFT_RELEVANCE_VERSION,
  ELECTRONICS_MAKER_DESCRIPTION,
  ELECTRONICS_MAKER_KEYWORDS,
  buildSmartBookQuery,
  buildSmartNewsQuery,
  hasUnfilteredGeneralistFeed,
  isElectronicsTopic,
  isLegacyBrokenQuery,
  isOffTopicForBenchCraft,
  pickDefaultHighTrafficYouTubeChannels,
  pickDefaultMagazineFeeds,
} from './topicSmartUtils.js';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
});

interface RawCuratedItem {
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
}

function stripHtml(html: string): string {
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

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function safeIsoDate(input?: string | null): string {
  if (!input) return new Date().toISOString();
  const parsed = Date.parse(input);
  if (Number.isNaN(parsed)) return new Date().toISOString();
  return new Date(parsed).toISOString();
}

async function fetchTextWithTimeout(url: string, timeoutMs = 6500): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'BenchCraftBot/1.0 (+https://benchcraft.local/editorial-curator)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, */*',
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6500): Promise<T | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'BenchCraftBot/1.0 (+https://benchcraft.local/editorial-curator)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchYouTubeChannelRss(
  channelName: string,
  channelId: string,
  limit = 3,
  topic?: { slug?: string; name?: string } | null
): Promise<RawCuratedItem[]> {
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const xml = await fetchTextWithTimeout(url);
  if (!xml) return [];
  try {
    const parsed = xmlParser.parse(xml);
    const entries = asArray(parsed?.feed?.entry).slice(0, Math.max(limit * 3, 8));
    return entries
      .map((entry: Record<string, unknown>): RawCuratedItem | null => {
        const videoId = String(entry['yt:videoId'] || '').trim();
        const title = stripHtml(String(entry.title || ''));
        if (!videoId || !title) return null;
        const mediaGroup = (entry['media:group'] || {}) as Record<string, unknown>;
        const rawDesc = String(mediaGroup['media:description'] || '');
        const cleanDesc = stripHtml(rawDesc).slice(0, 320);
        const authorObj = (entry.author || {}) as Record<string, unknown>;
        const authorName = String(authorObj.name || channelName);
        if (
          isOffTopicForBenchCraft(
            { title, summary: cleanDesc, publisher: authorName, contentType: 'youtube' },
            topic
          )
        ) {
          return null;
        }
        return {
          externalId: `yt-${videoId}`,
          contentType: 'youtube',
          title,
          summary:
            cleanDesc ||
            `Workshop build walkthrough and tool breakdown from ${authorName}.`,
          excerpt: null,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          author: authorName,
          publisher: 'YouTube',
          publishedAt: safeIsoDate(String(entry.published || '')),
          isbn: null,
          duration: '14:20',
        };
      })
      .filter((x): x is RawCuratedItem => x !== null)
      .slice(0, limit);
  } catch {
    return [];
  }
}

async function fetchYouTubeApiSearch(
  query: string,
  apiKey: string,
  limit = 4
): Promise<RawCuratedItem[]> {
  if (!apiKey) return [];
  const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=relevance&maxResults=${limit}&q=${encodeURIComponent(
    query
  )}&key=${encodeURIComponent(apiKey)}`;
  const data = await fetchJsonWithTimeout<{
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        description?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
      };
    }>;
  }>(url);
  if (!data?.items) return [];
  return data.items
    .map((item): RawCuratedItem | null => {
      const videoId = item.id?.videoId;
      const title = stripHtml(item.snippet?.title || '');
      if (!videoId || !title) return null;
      return {
        externalId: `yt-${videoId}`,
        contentType: 'youtube',
        title,
        summary: stripHtml(item.snippet?.description || '').slice(0, 320),
        excerpt: null,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
        thumbnailUrl:
          item.snippet?.thumbnails?.high?.url ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        author: item.snippet?.channelTitle || 'YouTube Creator',
        publisher: 'YouTube',
        publishedAt: safeIsoDate(item.snippet?.publishedAt),
        isbn: null,
        duration: null,
      };
    })
    .filter((x): x is RawCuratedItem => x !== null);
}

async function fetchGoogleNewsRss(
  query: string,
  limit = 4,
  topic?: { slug?: string; name?: string } | null
): Promise<RawCuratedItem[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    query
  )}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await fetchTextWithTimeout(url);
  if (!xml) return [];
  try {
    const parsed = xmlParser.parse(xml);
    const items = asArray(parsed?.rss?.channel?.item).slice(0, Math.max(limit * 3, 12));
    return items
      .map((item: Record<string, unknown>): RawCuratedItem | null => {
        const title = stripHtml(String(item.title || ''));
        const link = String(item.link || '').trim();
        if (!title || !link) return null;
        const sourceField = item.source;
        const publisher =
          typeof sourceField === 'string'
            ? sourceField
            : typeof sourceField === 'object' && sourceField !== null
              ? String((sourceField as Record<string, unknown>)['#text'] || 'Maker News')
              : 'Maker News';
        const cleanTitle = title.replace(/\s*-\s*[^-]+$/, '').trim() || title;
        const desc = stripHtml(String(item.description || ''));
        if (
          isOffTopicForBenchCraft(
            { title: cleanTitle, summary: desc, publisher, contentType: 'news' },
            topic
          )
        ) {
          return null;
        }
        return {
          externalId: `news-${slugify(title).slice(0, 48)}`,
          contentType: 'news',
          title: cleanTitle,
          summary:
            desc && desc.length > 24
              ? desc.slice(0, 300)
              : `Latest makerspace industry coverage from ${publisher}.`,
          excerpt: null,
          url: link,
          embedUrl: null,
          thumbnailUrl: null,
          author: `${publisher} Desk`,
          publisher,
          publishedAt: safeIsoDate(String(item.pubDate || '')),
          isbn: null,
          duration: null,
        };
      })
      .filter((x): x is RawCuratedItem => x !== null)
      .slice(0, limit);
  } catch {
    return [];
  }
}

async function fetchMagazineFeed(
  magazineName: string,
  feedUrl: string,
  limit = 3,
  topic?: { slug?: string; name?: string } | null
): Promise<RawCuratedItem[]> {
  const xml = await fetchTextWithTimeout(feedUrl);
  if (!xml) return [];
  try {
    const parsed = xmlParser.parse(xml);
    const rssItems = asArray(parsed?.rss?.channel?.item);
    const atomEntries = asArray(parsed?.feed?.entry);
    const entries = (rssItems.length > 0 ? rssItems : atomEntries).slice(0, Math.max(limit * 4, 12));
    return entries
      .map((entry: Record<string, unknown>): RawCuratedItem | null => {
        const title = stripHtml(String(entry.title || ''));
        let link = '';
        if (typeof entry.link === 'string') {
          link = entry.link;
        } else if (Array.isArray(entry.link)) {
          const alt = entry.link.find(
            (l: Record<string, unknown>) => l['@_rel'] === 'alternate' || l['@_href']
          );
          link = alt ? String(alt['@_href'] || '') : '';
        } else if (typeof entry.link === 'object' && entry.link !== null) {
          link = String((entry.link as Record<string, unknown>)['@_href'] || '');
        }
        if (!title || !link) return null;

        const rawContent = String(
          entry['content:encoded'] || entry.description || entry.summary || ''
        );
        const clean = stripHtml(rawContent);
        if (
          isOffTopicForBenchCraft(
            { title, summary: clean.slice(0, 320), publisher: magazineName, contentType: 'magazine' },
            topic
          )
        ) {
          return null;
        }
        const thumbObj = entry['media:thumbnail'] || entry['media:content'] || entry.enclosure;
        let thumbUrl: string | null = null;
        if (typeof thumbObj === 'object' && thumbObj !== null) {
          const candidate = Array.isArray(thumbObj) ? thumbObj[0] : thumbObj;
          const rawThumb = String((candidate as Record<string, unknown>)['@_url'] || '');
          if (rawThumb && /^https?:\/\//i.test(rawThumb)) {
            thumbUrl = rawThumb;
          }
        }
        if (!thumbUrl) {
          const imgMatch = rawContent.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
          if (imgMatch?.[1]) thumbUrl = imgMatch[1];
        }
        const authorRaw = entry['dc:creator'] || entry.author || `${magazineName} Editors`;
        const author =
          typeof authorRaw === 'object' && authorRaw !== null
            ? String((authorRaw as Record<string, unknown>).name || `${magazineName} Editors`)
            : stripHtml(String(authorRaw));

        return {
          externalId: `mag-${slugify(magazineName)}-${slugify(title).slice(0, 42)}`,
          contentType: 'magazine',
          title,
          summary: clean.slice(0, 260) || `Feature article from ${magazineName}.`,
          excerpt: clean.length > 260 ? clean.slice(0, 560) : null,
          url: link,
          embedUrl: null,
          thumbnailUrl: thumbUrl,
          author,
          publisher: magazineName,
          publishedAt: safeIsoDate(String(entry.pubDate || entry.published || entry.updated || '')),
          isbn: null,
          duration: null,
        };
      })
      .filter((x): x is RawCuratedItem => x !== null)
      .slice(0, limit);
  } catch {
    return [];
  }
}

async function fetchBookExcerpts(query: string, limit = 3): Promise<RawCuratedItem[]> {
  // Primary: Google Books public Volumes API (zero-key, returns textSnippet excerpts + thumbnails + ISBN)
  const gUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
    query
  )}&maxResults=${limit}&printType=books&langRestrict=en`;
  const gData = await fetchJsonWithTimeout<{
    items?: Array<{
      id: string;
      volumeInfo?: {
        title?: string;
        subtitle?: string;
        authors?: string[];
        publisher?: string;
        publishedDate?: string;
        description?: string;
        previewLink?: string;
        infoLink?: string;
        imageLinks?: { thumbnail?: string; smallThumbnail?: string };
        industryIdentifiers?: Array<{ type: string; identifier: string }>;
      };
      searchInfo?: { textSnippet?: string };
    }>;
  }>(gUrl);

  if (gData?.items && gData.items.length > 0) {
    return gData.items
      .map((item): RawCuratedItem | null => {
        const info = item.volumeInfo;
        if (!info?.title) return null;
        const isbn13 =
          info.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier ||
          info.industryIdentifiers?.[0]?.identifier ||
          null;
        const thumb = (info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || null)
          ?.replace('http://', 'https://') || null;
        const desc = stripHtml(info.description || '');
        const snippet = stripHtml(item.searchInfo?.textSnippet || '');
        return {
          externalId: `book-gb-${item.id}`,
          contentType: 'book',
          title: info.subtitle ? `${info.title}: ${info.subtitle}` : info.title,
          summary:
            desc.slice(0, 260) ||
            `Workshop reference volume by ${(info.authors || ['Maker Author']).join(', ')}.`,
          excerpt:
            snippet ||
            (desc.length > 260
              ? desc.slice(0, 580)
              : `“${desc || 'Essential bench reference covering tools, techniques, jigs, and shop-tested workflows.'}”`),
          url: info.previewLink || info.infoLink || `https://books.google.com/books?id=${item.id}`,
          embedUrl: null,
          thumbnailUrl: thumb,
          author: (info.authors || ['Master Craftsperson']).join(', '),
          publisher: info.publisher || 'Maker Press',
          publishedAt: safeIsoDate(info.publishedDate),
          isbn: isbn13,
          duration: null,
        };
      })
      .filter((x): x is RawCuratedItem => x !== null);
  }

  // Secondary: Open Library Search API (zero-key)
  const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}`;
  const olData = await fetchJsonWithTimeout<{
    docs?: Array<{
      key?: string;
      title?: string;
      author_name?: string[];
      publisher?: string[];
      first_publish_year?: number;
      isbn?: string[];
      first_sentence?: string[];
      cover_i?: number;
    }>;
  }>(olUrl);
  if (!olData?.docs) return [];

  return olData.docs
    .map((doc): RawCuratedItem | null => {
      if (!doc.title || !doc.key) return null;
      const isbn = doc.isbn?.[0] || null;
      const cover = doc.cover_i
        ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
        : null;
      const firstSentence = doc.first_sentence?.[0] || '';
      return {
        externalId: `book-ol-${slugify(doc.key)}`,
        contentType: 'book',
        title: doc.title,
        summary: `Curated workshop book by ${(doc.author_name || ['Craft Author']).join(', ')} (${doc.first_publish_year || 'Classic Edition'}).`,
        excerpt:
          firstSentence ||
          `An illustrated handbook exploring practical techniques, material selection, and bench workflows for ${query}.`,
        url: `https://openlibrary.org${doc.key}`,
        embedUrl: null,
        thumbnailUrl: cover,
        author: (doc.author_name || ['Craft Author']).join(', '),
        publisher: doc.publisher?.[0] || 'Open Library Archive',
        publishedAt: doc.first_publish_year
          ? `${doc.first_publish_year}-06-15T12:00:00.000Z`
          : new Date().toISOString(),
        isbn,
        duration: null,
      };
    })
    .filter((x): x is RawCuratedItem => x !== null);
}

/**
 * Generates contextual starter curation items for brand-new custom topics
 * when live network fetch is unavailable or returns fewer than 4 items
 * (e.g. offline mode or strict corporate/sandbox firewall).
 */
function buildDynamicStarterItems(topic: Topic, existingTypes: Set<ContentType>): RawCuratedItem[] {
  const now = Date.now();
  const q = encodeURIComponent(topic.name);
  const kwList = topic.keywords.slice(0, 3).join(', ') || topic.name;
  const generated: RawCuratedItem[] = [];

  if (!existingTypes.has('youtube')) {
    generated.push({
      externalId: `yt-auto-${topic.slug}-primer`,
      contentType: 'youtube',
      title: `${topic.name} Shop Setup & Essential Tools Masterclass`,
      summary: `Complete video walkthrough covering core bench setup, tool selection, safety fundamentals, and first weekend build for ${topic.name} (${kwList}).`,
      excerpt: null,
      url: `https://www.youtube.com/results?search_query=${q}+workshop+guide`,
      embedUrl: null,
      thumbnailUrl: null,
      author: `${topic.name} Studio Lab`,
      publisher: 'YouTube Discovery',
      publishedAt: new Date(now - 3600_000 * 6).toISOString(),
      isbn: null,
      duration: '18:45',
    });
  }
  if (!existingTypes.has('news')) {
    generated.push({
      externalId: `news-auto-${topic.slug}-trends`,
      contentType: 'news',
      title: `2026 Makerspace Report: New Tools & Materials Reshaping ${topic.name}`,
      summary: `Independent workshops and community makerspaces are adopting faster workflows, sustainable materials, and precision jigs across ${topic.name}.`,
      excerpt: null,
      url: `https://news.google.com/search?q=${q}+makerspace`,
      embedUrl: null,
      thumbnailUrl: null,
      author: 'BenchCraft News Wire',
      publisher: 'Maker Industry Wire',
      publishedAt: new Date(now - 3600_000 * 14).toISOString(),
      isbn: null,
      duration: null,
    });
  }
  if (!existingTypes.has('book')) {
    const tag = (getSettings().amazonAffiliateTag || 'benchcraft20-20').trim();
    generated.push({
      externalId: `book-auto-${topic.slug}-handbook`,
      contentType: 'book',
      title: `The Complete ${topic.name} Bench Handbook`,
      summary: `A practical workshop reference covering foundational techniques, material profiles, finishing formulas, and shop-tested jigs for ${topic.name}.`,
      excerpt: `“Every enduring piece in ${topic.name.toLowerCase()} begins long before the first cut or pour—with accurate layout, well-tuned tools, and deep respect for the material's grain and structure.”`,
      url: `https://www.amazon.com/s?k=${q}+handbook+book&tag=${encodeURIComponent(tag)}`,
      embedUrl: null,
      thumbnailUrl: null,
      author: 'Guild Press Collective',
      publisher: 'Craftsman Reference Press',
      publishedAt: new Date(now - 86400_000 * 30).toISOString(),
      isbn: null,
      duration: null,
    });
  }
  if (!existingTypes.has('magazine')) {
    generated.push({
      externalId: `mag-auto-${topic.slug}-feature`,
      contentType: 'magazine',
      title: `Bench Notes: 7 Precision Jigs & Workflow Upgrades for ${topic.name}`,
      summary: `Step-by-step magazine feature highlighting repeatable fixtures, dust/fume management, and material-saving tricks from working ${topic.name.toLowerCase()} studios.`,
      excerpt: `In this issue's deep dive, three veteran makers share the simple shop-built jigs and calibrated accessories that cut setup time in half while dramatically improving repeatability across ${kwList}.`,
      url: `https://makezine.com/?s=${q}`,
      embedUrl: null,
      thumbnailUrl: null,
      author: 'Make & Craft Editorial Desk',
      publisher: 'Craft Quarterly',
      publishedAt: new Date(now - 86400_000 * 3).toISOString(),
      isbn: null,
      duration: null,
    });
  }

  return generated;
}

export async function curateTopicContent(topicId: number): Promise<{
  topicName: string;
  insertedCount: number;
  liveFetchedCount: number;
  notes: string[];
}> {
  const row = db.prepare('SELECT * FROM topics WHERE id = ?').get(topicId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    return { topicName: 'Unknown', insertedCount: 0, liveFetchedCount: 0, notes: [] };
  }
  const topic = mapTopicRow(row);
  const settings = getSettings();
  const notes: string[] = [];
  const rawItems: RawCuratedItem[] = [];

  // Auto-upgrade legacy broken compound queries, dead magazine feeds, and empty high-traffic YouTube channel lists
  let effectiveNewsQuery = topic.newsQuery;
  let effectiveBookQuery = topic.bookQuery;
  let effectiveMagFeeds = topic.magazineFeeds;
  let effectiveYtChannels = topic.youtubeChannels;
  let topicMetaChanged = false;

  if (
    isLegacyBrokenQuery(effectiveNewsQuery, topic.name) ||
    !effectiveNewsQuery.includes('-equity') ||
    !effectiveNewsQuery.includes('-mars')
  ) {
    effectiveNewsQuery = buildSmartNewsQuery(topic.name, topic.keywords);
    topicMetaChanged = true;
  }
  if (isLegacyBrokenQuery(effectiveBookQuery, topic.name)) {
    effectiveBookQuery = buildSmartBookQuery(topic.name, topic.keywords);
    topicMetaChanged = true;
  }
  const hasBrokenMagFeed = hasUnfilteredGeneralistFeed(effectiveMagFeeds);
  if (
    effectiveMagFeeds.length === 0 ||
    hasBrokenMagFeed ||
    (effectiveMagFeeds.length === 1 && effectiveMagFeeds[0].url === 'https://makezine.com/feed/')
  ) {
    const smarter = pickDefaultMagazineFeeds(topic.name, topic.keywords);
    if (smarter.length > 0) {
      effectiveMagFeeds = smarter;
      topicMetaChanged = true;
    }
  }
  const hasNonCraftElecChannel =
    isElectronicsTopic(`${topic.slug} ${topic.name}`) &&
    effectiveYtChannels.some((c) => c.channelId === 'UCJ0-OtVpF0wOKEqT2Z1HEtA');
  if (effectiveYtChannels.length === 0 || hasNonCraftElecChannel) {
    effectiveYtChannels = pickDefaultHighTrafficYouTubeChannels(topic.name, topic.keywords);
    topicMetaChanged = true;
  }
  if (topicMetaChanged) {
    db.prepare(
      `UPDATE topics
       SET news_query = ?, book_query = ?, magazine_feeds_json = ?, youtube_channels_json = ?
       WHERE id = ?`
    ).run(
      effectiveNewsQuery,
      effectiveBookQuery,
      JSON.stringify(effectiveMagFeeds),
      JSON.stringify(effectiveYtChannels),
      topic.id
    );
  }

  // 0. Bridge tagged Spotlight channel videos directly into this topic's feed (zero API quota!)
  try {
    const spotlightRows = db
      .prepare(
        `SELECT v.*
         FROM spotlight_videos v
         JOIN spotlight_channels c ON c.id = v.channel_row_id
         WHERE c.enabled = 1 AND c.topic_slug = ? AND v.live_status = 'none'
         ORDER BY v.published_at DESC
         LIMIT 6`
      )
      .all(topic.slug) as Array<Record<string, unknown>>;
    for (const sv of spotlightRows) {
      const vid = String(sv.video_id || '').trim();
      if (!vid) continue;
      rawItems.push({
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
    }
  } catch {
    // spotlight tables may not exist in minimal setups
  }

  if (settings.liveNetworkFetch) {
    const tasks: Array<Promise<RawCuratedItem[]>> = [];

    // 1. High-traffic YouTube Channel RSS feeds (zero API key!)
    for (const ch of effectiveYtChannels.slice(0, 3)) {
      tasks.push(fetchYouTubeChannelRss(ch.name, ch.channelId, 3, topic));
    }

    // Optional YouTube Data API v3 search ONLY if topic has no tagged spotlight videos or youtube channels
    if (settings.youtubeApiKey && rawItems.length === 0 && topic.youtubeChannels.length === 0) {
      const ytSearchTerm = (topic.keywords[0] || topic.name.replace(/[&,]/g, ' ')).trim();
      tasks.push(fetchYouTubeApiSearch(`${ytSearchTerm} workshop tutorial project`, settings.youtubeApiKey, 3));
    }

    // 2. Live Google News RSS
    if (effectiveNewsQuery) {
      tasks.push(fetchGoogleNewsRss(effectiveNewsQuery, 3, topic));
    }

    // 3. Live Book Excerpts (Google Books / Open Library)
    if (effectiveBookQuery) {
      tasks.push(fetchBookExcerpts(effectiveBookQuery, 2));
    }

    // 4. Live Magazine RSS feeds
    for (const mag of effectiveMagFeeds.slice(0, 2)) {
      tasks.push(fetchMagazineFeed(mag.name, mag.url, 2, topic));
    }

    const settled = await Promise.allSettled(tasks);
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value.length > 0) {
        rawItems.push(...r.value);
      }
    }
    notes.push(
      `Live ingestion for "${topic.name}": fetched ${rawItems.length} external items across YouTube/News/Books/Magazines.`
    );
  } else {
    notes.push(`Live network fetch disabled in settings; checking local catalog for "${topic.name}".`);
  }

  const liveFetchedCount = rawItems.length;

  // Check existing content types in DB for this topic
  const existingTypeRows = db
    .prepare('SELECT DISTINCT content_type FROM content_items WHERE topic_id = ?')
    .all(topic.id) as Array<{ content_type: ContentType }>;
  const coveredTypes = new Set<ContentType>(existingTypeRows.map((r) => r.content_type));
  for (const item of rawItems) coveredTypes.add(item.contentType);

  // If topic is brand new / missing formats (e.g., offline), ensure full multi-format coverage
  if (coveredTypes.size < 4) {
    const starters = buildDynamicStarterItems(topic, coveredTypes);
    rawItems.push(...starters);
    if (starters.length > 0) {
      notes.push(
        `Generated ${starters.length} multi-format starter curations for "${topic.name}" to guarantee YouTube/News/Book/Magazine coverage.`
      );
    }
  }

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO content_items (
      external_id, topic_id, content_type, title, summary, excerpt,
      url, embed_url, thumbnail_url, author, publisher, published_at,
      isbn, duration, keywords_json, detected_entities_json, affiliate_ready
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);

  let insertedCount = 0;
  for (const item of rawItems) {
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

    const result = insertStmt.run(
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
    );
    if (Number(result.changes) > 0) {
      insertedCount++;
    }
  }

  db.prepare(`UPDATE topics SET last_curated_at = datetime('now') WHERE id = ?`).run(topic.id);

  return {
    topicName: topic.name,
    insertedCount,
    liveFetchedCount,
    notes,
  };
}

/**
 * One-time automatic migration (craft_relevance_v1) that locks Electronics, Robotics & Code
 * and Digital Fabrication to craft/workshop-relevant sources and removes previously ingested
 * off-topic items (space/Mars missions, corporate M&A, cybersecurity, non-craft trivia, etc.).
 */
export function ensureCraftRelevanceMigration(): { removedCount: number; updatedTopics: number } {
  const marker = db
    .prepare(`SELECT value FROM settings WHERE key = 'craft_relevance_version'`)
    .get() as { value?: string } | undefined;
  if (marker?.value === CRAFT_RELEVANCE_VERSION) {
    return { removedCount: 0, updatedTopics: 0 };
  }

  let updatedTopics = 0;
  const topicRows = db.prepare('SELECT * FROM topics').all() as Array<Record<string, unknown>>;
  for (const row of topicRows) {
    const t = mapTopicRow(row);
    if (isElectronicsTopic(`${t.slug} ${t.name}`)) {
      db.prepare(
        `UPDATE topics
         SET description = ?, keywords_json = ?, magazine_feeds_json = ?, youtube_channels_json = ?, news_query = ?, book_query = ?
         WHERE id = ?`
      ).run(
        ELECTRONICS_MAKER_DESCRIPTION,
        JSON.stringify(ELECTRONICS_MAKER_KEYWORDS),
        JSON.stringify(pickDefaultMagazineFeeds(t.name, ELECTRONICS_MAKER_KEYWORDS)),
        JSON.stringify(pickDefaultHighTrafficYouTubeChannels(t.name, ELECTRONICS_MAKER_KEYWORDS)),
        buildSmartNewsQuery(t.name, ELECTRONICS_MAKER_KEYWORDS),
        buildSmartBookQuery(t.name, ELECTRONICS_MAKER_KEYWORDS),
        t.id
      );
      updatedTopics++;
    } else if (hasUnfilteredGeneralistFeed(t.magazineFeeds) || !t.newsQuery.includes('-mars')) {
      db.prepare(
        `UPDATE topics
         SET magazine_feeds_json = ?, news_query = ?
         WHERE id = ?`
      ).run(
        JSON.stringify(pickDefaultMagazineFeeds(t.name, t.keywords)),
        buildSmartNewsQuery(t.name, t.keywords),
        t.id
      );
      updatedTopics++;
    }
  }

  const allItems = db
    .prepare(
      `SELECT c.id, c.title, c.summary, c.publisher, c.content_type, t.slug AS topic_slug, t.name AS topic_name
       FROM content_items c
       JOIN topics t ON t.id = c.topic_id`
    )
    .all() as Array<Record<string, unknown>>;

  let removedCount = 0;
  const delStmt = db.prepare('DELETE FROM content_items WHERE id = ?');
  for (const item of allItems) {
    if (
      isOffTopicForBenchCraft(
        {
          title: String(item.title || ''),
          summary: String(item.summary || ''),
          publisher: String(item.publisher || ''),
          contentType: String(item.content_type || ''),
        },
        {
          slug: String(item.topic_slug || ''),
          name: String(item.topic_name || ''),
        }
      )
    ) {
      delStmt.run(Number(item.id));
      removedCount++;
    }
  }

  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('craft_relevance_version', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(CRAFT_RELEVANCE_VERSION);

  return { removedCount, updatedTopics };
}
