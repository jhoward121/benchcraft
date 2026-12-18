import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CalendarClock,
  ChevronDown,
  ExternalLink,
  Maximize2,
  Play,
  PlusCircle,
  Radio,
  RefreshCw,
  Search,
  Sliders,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { getCreatorRouteSlug } from '../../server/services/youtubeSpotlightUtils';
import { buildYouTubeEmbedSrc, useYouTubeIframeBridge } from '../lib/youtubePlayer';
import type { SpotlightFeedResponse, SpotlightVideo, Topic } from '../types';
import { HelpTip } from './HelpWidgets';

interface ChannelSpotlightSectionProps {
  data: SpotlightFeedResponse | null;
  topics?: Topic[];
  activeTopicSlug?: string | null;
  initialVisibleCount?: number;
  loading?: boolean;
  refreshing?: boolean;
  onRefresh: () => void;
  onOpenStudio: () => void;
  onOpenCreator?: (routeSlug: string) => void;
  onOpenLiveDirectory?: () => void;
  onOpenLiveFeedPwa?: () => void;
  onOpenSuggestChannel?: () => void;
}

function relativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (Number.isNaN(diffMs) || diffMs < 0) return 'New';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatScheduledLabel(iso?: string | null): string {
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

export function ChannelSpotlightSection({
  data,
  topics = [],
  activeTopicSlug = null,
  initialVisibleCount = 8,
  loading = false,
  refreshing = false,
  onRefresh,
  onOpenStudio,
  onOpenCreator,
  onOpenLiveDirectory,
  onOpenLiveFeedPwa,
  onOpenSuggestChannel,
}: ChannelSpotlightSectionProps) {
  const [selectedTopicFilter, setSelectedTopicFilter] = useState<string>('all');
  const [selectedChannelId, setSelectedChannelId] = useState<number | 'all'>('all');
  const [channelSearch, setChannelSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(initialVisibleCount);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const [activeVideo, setActiveVideo] = useState<SpotlightVideo | null>(null);
  const ytPlayer = useYouTubeIframeBridge(activeVideo?.videoId || null);

  const lockedToTopic = Boolean(activeTopicSlug && activeTopicSlug !== 'all');
  const effectiveTopicFilter = lockedToTopic ? String(activeTopicSlug) : selectedTopicFilter;

  useEffect(() => {
    setSelectedChannelId('all');
    setChannelSearch('');
    setVisibleLimit(initialVisibleCount);
  }, [effectiveTopicFilter, initialVisibleCount]);

  // Allow closing inline player modal with Escape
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
  const latestVideos = data?.latestVideos || [];
  const channelById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  const topicFilteredChannels = useMemo(() => {
    if (effectiveTopicFilter === 'all') return channels;
    return channels.filter((c) => c.topicSlug === effectiveTopicFilter);
  }, [channels, effectiveTopicFilter]);

  const displayedChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    if (!q) return topicFilteredChannels;
    return topicFilteredChannels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.handle || '').toLowerCase().includes(q)
    );
  }, [topicFilteredChannels, channelSearch]);

  const allowedChannelIds = useMemo(
    () => new Set(topicFilteredChannels.map((c) => c.id)),
    [topicFilteredChannels]
  );

  const topicChannelCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of channels) {
      if (c.topicSlug) counts.set(c.topicSlug, (counts.get(c.topicSlug) || 0) + 1);
    }
    return counts;
  }, [channels]);

  const matchingReleases = useMemo(() => {
    if (selectedChannelId !== 'all') {
      return latestVideos.filter((v) => v.channelRowId === selectedChannelId);
    }
    if (effectiveTopicFilter !== 'all') {
      return latestVideos.filter((v) => allowedChannelIds.has(v.channelRowId));
    }
    return latestVideos;
  }, [latestVideos, selectedChannelId, effectiveTopicFilter, allowedChannelIds]);

  const visibleReleases = useMemo(
    () => matchingReleases.slice(0, visibleLimit),
    [matchingReleases, visibleLimit]
  );

  if (loading && !data) {
    return (
      <section className="space-y-4">
        <div className="h-14 animate-pulse rounded-2xl border border-[#E6DCD0] bg-white" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-56 animate-pulse rounded-2xl border border-[#E6DCD0] bg-white" />
          ))}
        </div>
      </section>
    );
  }

  if (!data || channels.length === 0) return null;
  if (lockedToTopic && topicFilteredChannels.length === 0) return null;

  const visibleUpcoming = showAllUpcoming ? upcoming : upcoming.slice(0, 6);

  return (
    <section aria-label="Live Feed and Saved Channel Spotlight" className="space-y-5">
      {/* 1A. ACTUAL CURRENT LIVE BROADCASTS (Live Now Only) */}
      {liveNow.length > 0 ? (
        <div className="rounded-3xl border border-red-900/20 bg-gradient-to-br from-[#1C1917] via-[#271C19] to-[#1A1614] p-5 text-white shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-xs">
                <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                Live Now ({liveNow.length})
              </span>
              <h2 className="font-editorial text-lg sm:text-xl font-bold text-white inline-flex items-center gap-1.5">
                Live Makerspace Broadcasts
                <HelpTip
                  tone="dark"
                  title="Actual Live Broadcasts"
                  text="Only makers actively streaming right now appear here. Click 'Expand / App' to open the standalone always-on Live Feed monitor you can install as an app."
                />
              </h2>
            </div>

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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400 transition-colors cursor-pointer"
                  title="Expand Live Feed on its own standalone installable PWA page"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Expand / App
                </a>
              )}
              {onOpenLiveDirectory && (
                <a
                  href="/live"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      onOpenLiveDirectory();
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-white/15 cursor-pointer"
                >
                  Live Directory →
                </a>
              )}
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-stone-100 hover:bg-white/20 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Check Live Feed
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {liveNow.slice(0, 6).map((stream) => {
              const ch = channelById.get(stream.channelRowId);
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
                  className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-white/15 bg-white/5 hover:border-amber-400/70 hover:bg-white/10 transition-all cursor-pointer"
                >
                  <div className="relative aspect-video overflow-hidden bg-black">
                    <img
                      src={stream.thumbnailUrl}
                      alt={stream.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25" />
                    <div className="absolute left-3 top-3 flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                        LIVE
                      </span>
                      {stream.concurrentViewers !== null && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-stone-100">
                          <Users className="h-3 w-3 text-red-400" />
                          {stream.concurrentViewers.toLocaleString()} watching
                        </span>
                      )}
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition-transform group-hover:scale-110">
                        <Play className="h-5 w-5 fill-current ml-0.5" />
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5 space-y-2">
                    <div className="flex items-center gap-2 text-xs">
                      {stream.channelAvatar ? (
                        <img
                          src={stream.channelAvatar}
                          alt={stream.channelName}
                          className="h-6 w-6 rounded-full object-cover border border-white/20"
                        />
                      ) : (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-500/20 text-[10px] font-bold text-amber-300">
                          {stream.channelName.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-200 min-w-0">
                        <span className="truncate">{stream.channelName}</span>
                        {ch?.verifiedOwner && (
                          <BadgeCheck
                            className="h-3.5 w-3.5 text-[#5865F2] fill-indigo-100 shrink-0"
                            aria-label="Verified Maker"
                          />
                        )}
                      </span>
                    </div>
                    <h3 className="font-editorial text-sm font-bold leading-snug text-white group-hover:text-amber-300 line-clamp-2">
                      {stream.title}
                    </h3>
                    <div className="flex items-center justify-between text-[11px] text-stone-300 pt-0.5">
                      <span>Streaming live now</span>
                      <span className="font-bold text-amber-300">Watch Live →</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Compact Live Feed Status Bar when no channels are actively live right now */
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5DACB] bg-white px-4 py-3 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              <Radio className="h-3.5 w-3.5 text-emerald-600" />
              Live Feed Active
            </span>
            <span className="text-[#44403C]">
              Monitoring <strong>{channels.length}</strong> saved maker channels — none broadcasting live right now.
            </span>
            {data.lastSyncedAt && (
              <span className="text-[11px] text-[#8C8277]">
                Checked {relativeTime(data.lastSyncedAt)}
              </span>
            )}
          </div>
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-[#292524] transition-colors cursor-pointer"
                title="Open Live Feed on its own installable standalone PWA page"
              >
                <Maximize2 className="h-3 w-3" />
                Expand Live Feed
              </a>
            )}
            {onOpenSuggestChannel && (
              <button
                type="button"
                onClick={onOpenSuggestChannel}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#92400E] transition-colors shadow-2xs cursor-pointer"
                title="Suggest a YouTube maker channel to add to BenchCraft"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Suggest a Channel
              </button>
            )}
            {onOpenLiveDirectory && (
              <a
                href="/live"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    onOpenLiveDirectory();
                  }
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-[11px] font-bold text-[#B45309] hover:border-[#B45309] cursor-pointer"
              >
                All {channels.length} Creators →
              </a>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] px-3 py-1.5 text-[11px] font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              Check Now
            </button>
          </div>
        </div>
      )}

      {/* 1B. SCHEDULED UPCOMING LIVESTREAMS (Separate Section, Thumbnail-Free Compact Schedule Cards) */}
      {upcoming.length > 0 && (
        <div className="rounded-3xl border border-amber-200/90 bg-gradient-to-br from-[#FFFBF3] via-white to-[#FAF4E8] p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300/80 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-950">
                <CalendarClock className="h-3.5 w-3.5 text-[#B45309]" />
                Scheduled Upcoming ({upcoming.length})
              </span>
              <h2 className="font-editorial text-lg sm:text-xl font-bold text-[#1C1917] inline-flex items-center gap-1.5">
                Upcoming Maker Livestreams
                <HelpTip
                  title="Scheduled Upcoming Streams"
                  text="Future livestreams scheduled by tracked creators. Click any card to preview the waiting room, or click YouTube to set a reminder."
                />
              </h2>
            </div>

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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-[#292524] transition-colors cursor-pointer"
                  title="Open Live Feed on its own standalone installable PWA page"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Expand / App
                </a>
              )}
              {upcoming.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllUpcoming((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
                >
                  {showAllUpcoming ? 'Show Fewer' : `Show All (${upcoming.length})`}
                </button>
              )}
              {onOpenLiveDirectory && (
                <a
                  href="/live"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      onOpenLiveDirectory();
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-1.5 text-xs font-bold text-[#92400E] hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
                >
                  Full Schedule →
                </a>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleUpcoming.map((stream) => {
              const ch = channelById.get(stream.channelRowId);
              const slug = ch ? getCreatorRouteSlug(ch) : null;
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
                        {formatScheduledLabel(stream.scheduledStartAt)}
                      </span>
                    </div>

                    <h3 className="font-editorial text-sm font-bold leading-snug text-[#1C1917] group-hover:text-[#B45309] line-clamp-2">
                      {stream.title}
                    </h3>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[#F3ECE2] pt-2.5 text-xs">
                    <div className="min-w-0">
                      {slug && onOpenCreator ? (
                        <a
                          href={`/creator/${encodeURIComponent(slug)}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                              e.preventDefault();
                              onOpenCreator(slug);
                            }
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-[#44403C] hover:text-[#B45309] hover:underline min-w-0"
                        >
                          <span className="truncate">{stream.channelName}</span>
                          {ch?.verifiedOwner && (
                            <BadgeCheck
                              className="h-3.5 w-3.5 text-[#5865F2] fill-indigo-100 shrink-0"
                              aria-label="Verified Maker"
                            />
                          )}
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#44403C] min-w-0">
                          <span className="truncate">{stream.channelName}</span>
                          {ch?.verifiedOwner && (
                            <BadgeCheck
                              className="h-3.5 w-3.5 text-[#5865F2] fill-indigo-100 shrink-0"
                              aria-label="Verified Maker"
                            />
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
        </div>
      )}

      {/* 2. SAVED CREATOR CHANNELS SPOTLIGHT (New Releases) */}
      <div className="rounded-3xl border border-[#E5DACB] bg-white p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
              <Tv className="h-3.5 w-3.5" />
              Channel Spotlight
            </div>
            <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#1C1917] inline-flex items-center gap-1.5">
              New Releases From Saved Channels
              <HelpTip
                title="Channel Spotlight"
                text="Newest uploads from BenchCraft's curated maker channels. Click any video to watch in-page (clicking 'Open on YouTube' pauses here and resumes right where you left off!). Blue checkmarks mark Verified Makers."
              />
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenSuggestChannel && (
              <button
                type="button"
                onClick={onOpenSuggestChannel}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#92400E] transition-colors shadow-2xs cursor-pointer"
                title="Suggest a YouTube maker channel to add to BenchCraft"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Suggest a Channel
              </button>
            )}
            {onOpenLiveDirectory && (
              <a
                href="/live"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    onOpenLiveDirectory();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
              >
                Creator Directory ({channels.length}) →
              </a>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] px-3 py-1.5 text-xs font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onOpenStudio}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#1C1917] hover:text-[#1C1917] cursor-pointer"
              title="Add or manage spotlight YouTube channels in Admin Studio"
            >
              <Sliders className="h-3.5 w-3.5" />
              Manage Channels
            </button>
          </div>
        </div>

        {/* Topic Filter Pills + Channel Search (scales cleanly to 68+ channels) */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          {!lockedToTopic && topics.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedTopicFilter('all')}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  effectiveTopicFilter === 'all'
                    ? 'bg-[#B45309] text-white'
                    : 'border border-[#E6DCD0] bg-[#FAF6F0] text-[#57534E] hover:border-[#B45309]'
                }`}
              >
                All Topics ({channels.length})
              </button>
              {topics
                .filter((t) => (topicChannelCounts.get(t.slug) || 0) > 0)
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTopicFilter(t.slug)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      effectiveTopicFilter === t.slug
                        ? 'bg-[#1C1917] text-white'
                        : 'border border-[#E6DCD0] bg-white text-[#57534E] hover:border-[#B45309]'
                    }`}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: t.accentColor }}
                    />
                    <span>{t.name}</span>
                    <span className="opacity-70">({topicChannelCounts.get(t.slug)})</span>
                  </button>
                ))}
            </div>
          ) : (
            <div className="text-xs font-medium text-[#78716C]">
              Showing <strong>{topicFilteredChannels.length}</strong> saved creator channel
              {topicFilteredChannels.length === 1 ? '' : 's'}
            </div>
          )}

          {topicFilteredChannels.length > 6 && (
            <div className="relative w-full sm:w-56 shrink-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8277]" />
              <input
                type="text"
                value={channelSearch}
                onChange={(e) => setChannelSearch(e.target.value)}
                placeholder={`Filter ${topicFilteredChannels.length} channels...`}
                className="w-full rounded-full border border-[#DFD3C3] bg-[#FAF6F0] py-1.5 pl-8 pr-7 text-xs text-[#1C1917] placeholder:text-[#8C8277] focus:border-[#B45309] focus:bg-white focus:outline-none"
              />
              {channelSearch && (
                <button
                  type="button"
                  onClick={() => setChannelSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C8277] hover:text-[#1C1917] cursor-pointer"
                  aria-label="Clear channel search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Saved Creator Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              setSelectedChannelId('all');
              setVisibleLimit(initialVisibleCount);
            }}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              selectedChannelId === 'all'
                ? 'bg-[#1C1917] text-amber-200'
                : 'border border-[#E6DCD0] bg-[#FAF6F0] text-[#57534E] hover:border-[#B45309] hover:text-[#1C1917]'
            }`}
          >
            All Creators ({displayedChannels.length})
          </button>
          {displayedChannels.map((ch) => {
            const active = selectedChannelId === ch.id;
            const isChLive = (ch.liveCount || 0) > 0;
            const isChUpcoming = (ch.upcomingCount || 0) > 0;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setSelectedChannelId(ch.id);
                  setVisibleLimit(initialVisibleCount);
                }}
                className={`shrink-0 inline-flex items-center gap-2 rounded-full pl-1.5 pr-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1C1917] text-white'
                    : 'border border-[#E6DCD0] bg-white text-[#44403C] hover:border-[#B45309]'
                }`}
              >
                {ch.avatarUrl ? (
                  <img
                    src={ch.avatarUrl}
                    alt={ch.name}
                    loading="lazy"
                    className="h-5 w-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-100 text-[9px] font-bold text-amber-900">
                    {ch.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span>{ch.name}</span>
                {ch.verifiedOwner && (
                  <span title="Verified Maker" aria-label="Verified Maker" className="inline-flex shrink-0">
                    <BadgeCheck className="h-3.5 w-3.5 text-[#5865F2] fill-indigo-100 shrink-0" />
                  </span>
                )}
                {isChLive && (
                  <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" title="Live Now" />
                )}
                {!isChLive && isChUpcoming && (
                  <span className="h-2 w-2 rounded-full bg-amber-400" title="Scheduled Live" />
                )}
              </button>
            );
          })}
        </div>

        {/* Newest Videos Grid */}
        {visibleReleases.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DFD3C3] bg-[#FCF9F4] p-8 text-center text-xs text-[#78716C]">
            No recent videos cached for this channel yet. Click <strong>Refresh</strong> to fetch the latest uploads.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {visibleReleases.map((vid) => (
              <article
                key={vid.videoId}
                onClick={() => setActiveVideo(vid)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveVideo(vid);
                  }
                }}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#EAE0D3] bg-[#FFFDF9] hover:border-[#B45309] hover:shadow-md transition-all cursor-pointer"
              >
                <div className="relative aspect-video overflow-hidden bg-[#1C1917]">
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/30 transition-colors">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/95 text-stone-950 shadow-md transition-transform group-hover:scale-110">
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    </span>
                  </div>
                  {vid.duration && (
                    <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-white">
                      {vid.duration}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-3.5 space-y-2">
                  <h3 className="font-editorial text-sm font-bold leading-snug text-[#1C1917] group-hover:text-[#B45309] line-clamp-2">
                    {vid.title}
                  </h3>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#78716C]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {vid.channelAvatar ? (
                        <img
                          src={vid.channelAvatar}
                          alt={vid.channelName}
                          className="h-4 w-4 rounded-full object-cover shrink-0"
                        />
                      ) : null}
                      {(() => {
                        const ch = channelById.get(vid.channelRowId);
                        const slug = ch ? getCreatorRouteSlug(ch) : null;
                        if (slug && onOpenCreator) {
                          return (
                            <a
                              href={`/creator/${encodeURIComponent(slug)}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                                  e.preventDefault();
                                  onOpenCreator(slug);
                                }
                              }}
                              className="inline-flex items-center gap-1 font-semibold text-[#44403C] hover:text-[#B45309] hover:underline min-w-0"
                            >
                              <span className="truncate">{vid.channelName}</span>
                              {ch?.verifiedOwner && (
                                <BadgeCheck
                                  className="h-3.5 w-3.5 text-[#5865F2] fill-indigo-100 shrink-0"
                                  aria-label="Verified Maker"
                                />
                              )}
                            </a>
                          );
                        }
                        return (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#44403C] min-w-0">
                            <span className="truncate">{vid.channelName}</span>
                            {ch?.verifiedOwner && (
                              <BadgeCheck
                                className="h-3.5 w-3.5 text-[#5865F2] fill-indigo-100 shrink-0"
                                aria-label="Verified Maker"
                              />
                            )}
                          </span>
                        );
                      })()}
                    </div>
                    <span className="shrink-0">{relativeTime(vid.publishedAt)}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {matchingReleases.length > visibleReleases.length && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + 8)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD3C3] bg-[#FAF6F0] px-4 py-2 text-xs font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] transition-colors cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              Show More Releases ({matchingReleases.length - visibleReleases.length} more)
            </button>
          </div>
        )}
      </div>

      {/* 3. IN-PAGE LIVE / SPOTLIGHT PLAYER MODAL */}
      {activeVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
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
                  <div className="font-editorial text-sm sm:text-base font-bold text-white truncate">
                    {activeVideo.title}
                  </div>
                  <div className="text-[11px] text-stone-300">
                    {activeVideo.channelName}
                    {activeVideo.liveStatus === 'live' && activeVideo.concurrentViewers !== null
                      ? ` • ${activeVideo.concurrentViewers.toLocaleString()} watching live`
                      : activeVideo.liveStatus === 'upcoming'
                        ? ` • ${formatScheduledLabel(activeVideo.scheduledStartAt)}`
                        : ` • Released ${relativeTime(activeVideo.publishedAt)}`}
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
                  Open on YouTube
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setActiveVideo(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-stone-200 hover:bg-white/20 cursor-pointer"
                  aria-label="Close player"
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

            {activeVideo.description && (
              <div className="px-5 py-3.5 text-xs leading-relaxed text-stone-300 bg-[#141210] border-t border-white/10 line-clamp-3">
                {activeVideo.description}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
