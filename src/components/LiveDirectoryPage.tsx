import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  CalendarClock,
  ExternalLink,
  Maximize2,
  Play,
  PlusCircle,
  Radio,
  RefreshCw,
  Search,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { getCreatorRouteSlug } from '../../server/services/youtubeSpotlightUtils';
import { buildYouTubeEmbedSrc, useYouTubeIframeBridge } from '../lib/youtubePlayer';
import type { SpotlightFeedResponse, SpotlightVideo, Topic } from '../types';
import { ComponentFaqPanel, HelpTip } from './HelpWidgets';

interface LiveDirectoryPageProps {
  data: SpotlightFeedResponse | null;
  topics: Topic[];
  loading?: boolean;
  refreshing?: boolean;
  onRefresh: () => void;
  onSelectCreator: (routeSlug: string) => void;
  onOpenLiveFeedPwa?: () => void;
  onOpenSuggestChannel?: () => void;
  onBack: () => void;
}

function formatScheduled(iso?: string | null): string {
  if (!iso) return 'Time TBA • Scheduled Live';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Time TBA • Scheduled Live';
  const diffMin = Math.round((ms - Date.now()) / 60_000);
  const localStr = new Date(ms).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  if (diffMin < -30) return `Scheduled for ${localStr}`;
  if (diffMin <= 0) return `Starting soon • ${localStr}`;
  if (diffMin < 60) return `Starts in ${diffMin}m • ${localStr}`;
  const hrs = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (hrs < 24) return `Starts in ${hrs}h ${remMin}m • ${localStr}`;
  const days = Math.floor(hrs / 24);
  return `In ${days}d • ${localStr}`;
}

export function LiveDirectoryPage({
  data,
  topics,
  loading = false,
  refreshing = false,
  onRefresh,
  onSelectCreator,
  onOpenLiveFeedPwa,
  onOpenSuggestChannel,
  onBack,
}: LiveDirectoryPageProps) {
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [activeVideo, setActiveVideo] = useState<SpotlightVideo | null>(null);
  const ytPlayer = useYouTubeIframeBridge(activeVideo?.videoId || null);

  useEffect(() => {
    document.title = 'Live Maker Streams & YouTube Creator Directory — BenchCraft';
  }, []);

  useEffect(() => {
    if (!activeVideo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveVideo(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeVideo]);

  const channels = data?.channels || [];
  const liveNow = data?.liveNow || [];
  const upcoming = data?.upcoming || [];

  const topicMap = useMemo(() => new Map(topics.map((t) => [t.slug, t])), [topics]);
  const channelById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  const filteredChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return channels.filter((ch) => {
      if (topicFilter !== 'all' && ch.topicSlug !== topicFilter) return false;
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        (ch.handle || '').toLowerCase().includes(q) ||
        (ch.topicSlug || '').toLowerCase().includes(q)
      );
    });
  }, [channels, topicFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to BenchCraft Feed
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenLiveFeedPwa && (
            <a
              href="/live-feed"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onOpenLiveFeedPwa();
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#292524] transition-colors shadow-xs cursor-pointer"
              title="Expand Live Feed on its own standalone installable PWA monitor page"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Expand Live Feed (App)
            </a>
          )}
          {onOpenSuggestChannel && (
            <button
              type="button"
              onClick={onOpenSuggestChannel}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-bold text-white hover:bg-[#92400E] transition-colors shadow-xs cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Suggest a Channel
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2 text-xs font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Check Live Streams Now
          </button>
        </div>
      </div>

      {/* Hero Section */}
      <section className="rounded-3xl border border-[#DFD3C3] bg-gradient-to-br from-[#1C1917] via-[#2A1E1B] to-[#1A1614] p-6 sm:p-8 text-white shadow-md space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                  liveNow.length > 0
                    ? 'bg-red-600 text-white'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                }`}
              >
                <Radio className={`h-3.5 w-3.5 ${liveNow.length > 0 ? 'animate-pulse' : ''}`} />
                {liveNow.length > 0
                  ? `${liveNow.length} Live Right Now`
                  : `Live Monitor Active (${channels.length} Creators)`}
              </span>
              {upcoming.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-stone-950">
                  <CalendarClock className="h-3.5 w-3.5" />
                  {upcoming.length} Scheduled Upcoming
                </span>
              )}
            </div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-white leading-tight">
              Live Makerspace Streams &amp; Creator Directory
            </h1>
            <p className="text-sm text-stone-300 leading-relaxed">
              Watch live woodworking, 3D printing, CNC, electronics, and workshop broadcasts from{' '}
              <strong>{channels.length}</strong> curated YouTube makers — or open any creator&apos;s Crafter Profile page for their workshop details, local info, builds, and claimable owner dashboard.
            </p>
          </div>
        </div>

        {/* Section 1: Actual Current Live Broadcasts Only */}
        {liveNow.length > 0 ? (
          <div className="space-y-3 pt-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-300">
              <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
              Currently Live ({liveNow.length})
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {liveNow.map((stream) => (
                <div
                  key={stream.videoId}
                  onClick={() => setActiveVideo(stream)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveVideo(stream);
                    }
                  }}
                  className="group overflow-hidden rounded-2xl border border-white/15 bg-white/5 hover:border-amber-400/70 hover:bg-white/10 transition-all cursor-pointer"
                >
                  <div className="relative aspect-video bg-black">
                    <img
                      src={stream.thumbnailUrl}
                      alt={stream.title}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute left-3 top-3 flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                        <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                        LIVE
                      </span>
                      {stream.concurrentViewers !== null && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                          <Users className="h-3 w-3 text-red-400" />
                          {stream.concurrentViewers.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white shadow-lg group-hover:scale-110 transition-transform">
                        <Play className="h-5 w-5 fill-current ml-0.5" />
                      </span>
                    </div>
                  </div>
                  <div className="p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                      <span className="truncate">{stream.channelName}</span>
                      {channelById.get(stream.channelRowId)?.verifiedOwner && (
                        <span title="Verified Maker" aria-label="Verified Maker" className="inline-flex shrink-0">
                          <BadgeCheck className="h-4 w-4 text-[#5865F2] fill-indigo-100 shrink-0" />
                        </span>
                      )}
                    </div>
                    <h2 className="font-editorial text-sm font-bold text-white line-clamp-2">
                      {stream.title}
                    </h2>
                    <div className="flex items-center justify-between text-[11px] text-stone-300 pt-0.5">
                      <span>Streaming live now</span>
                      <span className="font-bold text-amber-300">Watch Live →</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-xs text-stone-300">
            No tracked maker channels are broadcasting live right this minute.{' '}
            {upcoming.length > 0 ? (
              <>
                See <strong className="text-amber-300">{upcoming.length} scheduled upcoming</strong>{' '}
                livestreams directly below, or browse all{' '}
              </>
            ) : (
              'Browse all '
            )}
            <strong className="text-white">{channels.length}</strong> Creator Hubs below!
          </div>
        )}
      </section>

      {/* Section 2: Scheduled Upcoming Livestreams (Separate Section — Compact Cards Without Thumbnails) */}
      {upcoming.length > 0 && (
        <section
          aria-label="Scheduled Upcoming Maker Livestreams"
          className="rounded-3xl border border-amber-200/90 bg-gradient-to-br from-[#FFFBF3] via-white to-[#FAF4E8] p-5 sm:p-6 shadow-2xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300/80 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-950">
                <CalendarClock className="h-3.5 w-3.5 text-[#B45309]" />
                Scheduled Upcoming ({upcoming.length})
              </span>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                Upcoming Maker Livestreams
              </h2>
            </div>
            <span className="text-xs text-[#78716C]">
              Click any card to preview or open on YouTube to set a reminder
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((stream) => {
              const ch = channelById.get(stream.channelRowId);
              const routeSlug = ch ? getCreatorRouteSlug(ch) : null;
              return (
                <div
                  key={stream.videoId}
                  onClick={() => setActiveVideo(stream)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveVideo(stream);
                    }
                  }}
                  className="group flex flex-col justify-between gap-3 rounded-2xl border border-[#E6DCD0] bg-white p-4 hover:border-[#B45309] hover:shadow-sm transition-all cursor-pointer"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-950">
                        <CalendarClock className="h-3 w-3 text-[#B45309]" />
                        UPCOMING
                      </span>
                      <span className="text-[11px] font-semibold text-[#78716C] truncate">
                        {formatScheduled(stream.scheduledStartAt)}
                      </span>
                    </div>

                    <h3 className="font-editorial text-sm font-bold leading-snug text-[#1C1917] group-hover:text-[#B45309] line-clamp-2">
                      {stream.title}
                    </h3>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[#F3ECE2] pt-2.5 text-xs">
                    <div className="min-w-0">
                      {routeSlug ? (
                        <a
                          href={`/creator/${encodeURIComponent(routeSlug)}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                              e.preventDefault();
                              onSelectCreator(routeSlug);
                            }
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-[#44403C] hover:text-[#B45309] hover:underline min-w-0"
                        >
                          <span className="truncate">{stream.channelName}</span>
                          {ch?.verifiedOwner && (
                            <span title="Verified Maker" aria-label="Verified Maker" className="inline-flex shrink-0">
                              <BadgeCheck className="h-3.5 w-3.5 text-[#5865F2] fill-indigo-100 shrink-0" />
                            </span>
                          )}
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#44403C] min-w-0">
                          <span className="truncate">{stream.channelName}</span>
                          {ch?.verifiedOwner && (
                            <span title="Verified Maker" aria-label="Verified Maker" className="inline-flex shrink-0">
                              <BadgeCheck className="h-3.5 w-3.5 text-[#5865F2] fill-indigo-100 shrink-0" />
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-[11px]">
                      <a
                        href={stream.watchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E6DCD0] bg-[#FAF6F0] px-2 py-1 font-semibold text-[#57534E] hover:border-[#B45309] hover:text-[#B45309]"
                        title="Open scheduled stream on YouTube to set a reminder"
                      >
                        YouTube
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <span className="font-bold text-[#B45309]">Preview →</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Searchable 68+ Creator Hub Directory */}
      <section className="rounded-3xl border border-[#E6DCD0] bg-white p-5 sm:p-6 space-y-5 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
              <Tv className="h-3.5 w-3.5" />
              Makerspace Creator Directory
            </div>
            <h2 className="font-editorial text-xl font-bold text-[#1C1917] inline-flex items-center gap-1.5">
              All Tracked Maker Channels ({filteredChannels.length})
              <HelpTip
                title="Creator Directory & Verified Makers"
                text="Click any channel to open its full Crafter Profile. A blue checkmark means the creator verified ownership via Discord and actively manages their profile."
              />
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {onOpenSuggestChannel && (
              <button
                type="button"
                onClick={onOpenSuggestChannel}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-[#92400E] hover:bg-[#B45309] hover:text-white hover:border-[#B45309] transition-colors cursor-pointer"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Suggest a Channel
              </button>
            )}
            <div className="relative flex-1 sm:flex-none sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8277]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search 68+ creators by name or @handle..."
                className="w-full rounded-full border border-[#DFD3C3] bg-[#FAF6F0] py-2 pl-9 pr-8 text-xs focus:border-[#B45309] focus:bg-white focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8277] hover:text-[#1C1917] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Topic Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTopicFilter('all')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              topicFilter === 'all'
                ? 'bg-[#1C1917] text-amber-200'
                : 'border border-[#E6DCD0] bg-[#FAF6F0] text-[#57534E] hover:border-[#B45309]'
            }`}
          >
            All Topics ({channels.length})
          </button>
          {topics.map((t) => {
            const cnt = channels.filter((c) => c.topicSlug === t.slug).length;
            if (cnt === 0) return null;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTopicFilter(t.slug)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  topicFilter === t.slug
                    ? 'bg-[#1C1917] text-white'
                    : 'border border-[#E6DCD0] bg-white text-[#57534E] hover:border-[#B45309]'
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: t.accentColor }} />
                {t.name} ({cnt})
              </button>
            );
          })}
        </div>

        {loading && channels.length === 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-24 animate-pulse rounded-2xl bg-[#FAF6F0]" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredChannels.map((ch) => {
              const routeSlug = getCreatorRouteSlug(ch);
              const tMeta = ch.topicSlug ? topicMap.get(ch.topicSlug) : null;
              const isLive = (ch.liveCount || 0) > 0;
              const isUp = (ch.upcomingCount || 0) > 0;
              return (
                <a
                  key={ch.id}
                  href={`/creator/${encodeURIComponent(routeSlug)}`}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      onSelectCreator(routeSlug);
                    }
                  }}
                  className="group flex items-center gap-3.5 rounded-2xl border border-[#EAE0D3] bg-[#FFFDF9] p-4 hover:border-[#B45309] hover:shadow-sm transition-all"
                >
                  {ch.avatarUrl ? (
                    <img
                      src={ch.avatarUrl}
                      alt={ch.name}
                      loading="lazy"
                      className="h-12 w-12 rounded-xl object-cover border border-[#E6DCD0] shrink-0"
                    />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 font-editorial text-sm font-bold text-amber-900">
                      {ch.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-editorial text-sm font-bold text-[#1C1917] group-hover:text-[#B45309] truncate">
                        {ch.name}
                      </span>
                      {ch.verifiedOwner && (
                        <span
                          title="Verified Maker"
                          aria-label="Verified Maker"
                          className="inline-flex shrink-0"
                        >
                          <BadgeCheck className="h-4 w-4 text-[#5865F2] fill-indigo-100 shrink-0" />
                        </span>
                      )}
                      {isLive && (
                        <span className="h-2 w-2 rounded-full bg-red-600 animate-pulse shrink-0" title="Live Now" />
                      )}
                      {!isLive && isUp && (
                        <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" title="Scheduled Live" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#78716C]">
                      {ch.handle && <span className="font-mono-tech truncate">{ch.handle}</span>}
                      <span>• {ch.videoCount || 0} videos</span>
                    </div>
                    {tMeta && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F3ECE2] px-2 py-0.5 text-[10px] font-semibold text-[#57534E]">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: tMeta.accentColor }}
                        />
                        {tMeta.name}
                      </span>
                    )}
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-[#A8A29E] group-hover:text-[#B45309]" />
                </a>
              );
            })}
          </div>
        )}
      </section>

      {/* Embedded Plain-English Live Streams, PWA App & Suggest a Channel FAQs */}
      <ComponentFaqPanel
        guideSlug="live-directory-suggest"
        title="Live Streams, Standalone Live Feed App & Suggesting a Channel — FAQs"
      />

      {/* Inline Stream Modal */}
      {activeVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setActiveVideo(null)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden rounded-3xl border border-[#DFD3C3] bg-[#1C1917] text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {activeVideo.liveStatus === 'live' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[10px] font-bold uppercase text-white shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                    LIVE
                  </span>
                )}
                {activeVideo.liveStatus === 'upcoming' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-bold uppercase text-stone-950 shrink-0">
                    UPCOMING
                  </span>
                )}
                <div className="min-w-0">
                  <div className="font-editorial text-sm font-bold truncate">{activeVideo.title}</div>
                  <div className="text-[11px] text-stone-300">
                    {activeVideo.channelName}
                    {activeVideo.liveStatus === 'upcoming' ? ` • ${formatScheduled(activeVideo.scheduledStartAt)}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={activeVideo.watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) =>
                    ytPlayer.handleOpenOnYouTube(e, activeVideo.watchUrl, {
                      isLive: activeVideo.liveStatus === 'live',
                      isUpcoming: activeVideo.liveStatus === 'upcoming',
                    })
                  }
                  onAuxClick={(e) =>
                    ytPlayer.handleOpenOnYouTube(e, activeVideo.watchUrl, {
                      isLive: activeVideo.liveStatus === 'live',
                      isUpcoming: activeVideo.liveStatus === 'upcoming',
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-white/20"
                  title="Pause here and continue watching on YouTube"
                >
                  Open on YouTube <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setActiveVideo(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                ref={ytPlayer.iframeRef}
                key={activeVideo.videoId}
                src={buildYouTubeEmbedSrc(activeVideo.embedUrl, { autoplay: true })}
                onLoad={ytPlayer.onIframeLoad}
                title={activeVideo.title}
                referrerPolicy="strict-origin-when-cross-origin"
                className="block h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
