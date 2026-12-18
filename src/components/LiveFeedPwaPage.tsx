import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  BellOff,
  CalendarClock,
  Check,
  Clock,
  Coffee,
  Download,
  ExternalLink,
  Heart,
  Monitor,
  Play,
  PlusCircle,
  Radio,
  RefreshCw,
  Smartphone,
  Sun,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { getCreatorRouteSlug } from '../../server/services/youtubeSpotlightUtils';
import { buildYouTubeEmbedSrc, useYouTubeIframeBridge } from '../lib/youtubePlayer';
import type { SpotlightFeedResponse, SpotlightVideo, Topic } from '../types';
import { ComponentFaqPanel, HelpTip } from './HelpWidgets';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

interface LiveFeedPwaPageProps {
  data: SpotlightFeedResponse | null;
  topics: Topic[];
  loading?: boolean;
  refreshing?: boolean;
  onRefresh: (force?: boolean) => void | Promise<void>;
  onSelectCreator: (routeSlug: string) => void;
  onOpenLiveDirectory: () => void;
  onOpenHome: () => void;
  onOpenSuggestChannel?: () => void;
}

const REFRESH_OPTIONS: Array<{ label: string; minutes: number }> = [
  { label: '2m', minutes: 2 },
  { label: '3m', minutes: 3 },
  { label: '5m', minutes: 5 },
  { label: '10m', minutes: 10 },
  { label: 'Off', minutes: 0 },
];

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'Just now';
  const diffMs = Date.now() - Date.parse(iso);
  if (Number.isNaN(diffMs) || diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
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

function formatCountdown(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function playGentleLiveChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5 warm workshop chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 800);
  } catch {
    // Ignore autoplay audio restrictions
  }
}

export function LiveFeedPwaPage({
  data,
  topics,
  loading = false,
  refreshing = false,
  onRefresh,
  onSelectCreator,
  onOpenLiveDirectory,
  onOpenHome,
  onOpenSuggestChannel,
}: LiveFeedPwaPageProps) {
  const [topicFilter, setTopicFilter] = useState<string>(() => {
    try {
      return window.localStorage.getItem('bc_live_pwa_topic') || 'all';
    } catch {
      return 'all';
    }
  });
  const [autoRefreshMin, setAutoRefreshMin] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem('bc_live_pwa_interval');
      const parsed = raw !== null ? Number(raw) : 3;
      return [0, 2, 3, 5, 10].includes(parsed) ? parsed : 3;
    } catch {
      return 3;
    }
  });
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('bc_live_pwa_alerts') === '1';
    } catch {
      return false;
    }
  });
  const [keepAwake, setKeepAwake] = useState<boolean>(false);
  const [wakeLockSupported, setWakeLockSupported] = useState<boolean>(false);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [isStandalonePwa, setIsStandalonePwa] = useState<boolean>(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState<boolean>(false);
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [clockLabel, setClockLabel] = useState<string>(() =>
    new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  );
  const [secondsToRefresh, setSecondsToRefresh] = useState<number>(autoRefreshMin * 60);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number>(() => Date.now());
  const [activeVideo, setActiveVideo] = useState<SpotlightVideo | null>(null);
  const ytPlayer = useYouTubeIframeBridge(activeVideo?.videoId || null);

  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const seenLiveIdsRef = useRef<Set<string> | null>(null);

  // Set page title, PWA manifest link, theme-color, and register lightweight Service Worker
  useEffect(() => {
    document.title = 'BenchCraft Live Feed — Always-On Maker Streams Monitor';

    // Ensure dedicated PWA manifest link & theme-color exist even on client-side SPA navigation
    let manifestEl = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    let createdManifest = false;
    const prevManifestHref = manifestEl?.getAttribute('href') || null;
    if (!manifestEl) {
      manifestEl = document.createElement('link');
      manifestEl.rel = 'manifest';
      document.head.appendChild(manifestEl);
      createdManifest = true;
    }
    manifestEl.href = '/live-feed.webmanifest';

    let themeEl = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    let createdTheme = false;
    const prevThemeContent = themeEl?.getAttribute('content') || null;
    if (!themeEl) {
      themeEl = document.createElement('meta');
      themeEl.name = 'theme-color';
      document.head.appendChild(themeEl);
      createdTheme = true;
    }
    themeEl.content = '#1C1917';

    // Register network-first Live Feed service worker for PWA installability
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/live-feed-sw.js', { scope: '/' })
        .catch(() => {
          // Non-fatal if browser restricts SW (e.g. private browsing)
        });
    }

    // Detect standalone installed PWA mode
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
    setIsStandalonePwa(standalone);
    setWakeLockSupported(
      typeof navigator !== 'undefined' &&
        'wakeLock' in navigator &&
        typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock?.request ===
          'function'
    );

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      setIsStandalonePwa(true);
      setShowInstallGuide(false);
      setInstallNotice('BenchCraft Live Feed installed! You can now open it anytime as a standalone app.');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      if (createdManifest && manifestEl) {
        manifestEl.remove();
      } else if (manifestEl && prevManifestHref) {
        manifestEl.href = prevManifestHref;
      }
      if (createdTheme && themeEl) {
        themeEl.remove();
      } else if (themeEl && prevThemeContent) {
        themeEl.content = prevThemeContent;
      }
    };
  }, []);

  // Persist user monitor preferences
  useEffect(() => {
    try {
      window.localStorage.setItem('bc_live_pwa_topic', topicFilter);
    } catch {
      // ignore
    }
  }, [topicFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem('bc_live_pwa_interval', String(autoRefreshMin));
    } catch {
      // ignore
    }
    setSecondsToRefresh(autoRefreshMin * 60);
  }, [autoRefreshMin]);

  useEffect(() => {
    try {
      window.localStorage.setItem('bc_live_pwa_alerts', alertsEnabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, [alertsEnabled]);

  // Keep shop clock ticking cleanly
  useEffect(() => {
    const id = window.setInterval(() => {
      setClockLabel(
        new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      );
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-refresh polling countdown (gentle on Edge cache, pauses cleanly while tab is hidden)
  useEffect(() => {
    if (autoRefreshMin <= 0) return;
    setSecondsToRefresh(autoRefreshMin * 60);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setSecondsToRefresh((prev) => {
        if (prev <= 1) {
          void Promise.resolve(onRefresh(false)).finally(() => setLastUpdatedAt(Date.now()));
          return autoRefreshMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [autoRefreshMin, onRefresh]);

  // Refresh when returning to the tab after a long idle period
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && autoRefreshMin > 0) {
        const elapsedMs = Date.now() - lastUpdatedAt;
        if (elapsedMs >= autoRefreshMin * 60_000) {
          void Promise.resolve(onRefresh(false)).finally(() => setLastUpdatedAt(Date.now()));
          setSecondsToRefresh(autoRefreshMin * 60);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [autoRefreshMin, lastUpdatedAt, onRefresh]);

  // Screen Wake Lock API so workshop monitors/tablets stay awake on demand
  useEffect(() => {
    let active = true;
    const acquireLock = async () => {
      if (!keepAwake || !wakeLockSupported) return;
      try {
        const wl = await (
          navigator as unknown as {
            wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
          }
        ).wakeLock.request('screen');
        if (!active) {
          await wl.release().catch(() => {});
          return;
        }
        wakeLockRef.current = wl;
        setWakeLockActive(true);
      } catch {
        setWakeLockActive(false);
      }
    };

    const releaseLock = async () => {
      const current = wakeLockRef.current;
      wakeLockRef.current = null;
      setWakeLockActive(false);
      if (current && !current.released) {
        await current.release().catch(() => {});
      }
    };

    if (keepAwake) {
      void acquireLock();
    } else {
      void releaseLock();
    }

    const onVis = () => {
      if (document.visibilityState === 'visible' && keepAwake) {
        void acquireLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      void releaseLock();
    };
  }, [keepAwake, wakeLockSupported]);

  // Close player popout on Escape
  useEffect(() => {
    if (!activeVideo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveVideo(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeVideo]);

  const channels = data?.channels || [];
  const allLiveNow = data?.liveNow || [];
  const allUpcoming = data?.upcoming || [];

  const channelById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  // Notify when a brand-new creator goes live (only if user opted into Live Alerts)
  useEffect(() => {
    if (!data) return;
    const currentIds = new Set(allLiveNow.map((s) => s.videoId));
    if (seenLiveIdsRef.current === null) {
      seenLiveIdsRef.current = currentIds;
      return;
    }
    const newlyLive = allLiveNow.filter((s) => !seenLiveIdsRef.current!.has(s.videoId));
    seenLiveIdsRef.current = currentIds;

    if (alertsEnabled && newlyLive.length > 0) {
      playGentleLiveChime();
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const first = newlyLive[0];
        try {
          new Notification(`LIVE NOW: ${first.channelName}`, {
            body: first.title,
            icon: '/pwa-icon-192.png',
            tag: `benchcraft-live-${first.videoId}`,
          });
        } catch {
          // Ignore Notification constructor issues on mobile WebViews
        }
      }
    }
  }, [data, allLiveNow, alertsEnabled]);

  const topicStats = useMemo(() => {
    const counts = new Map<string, { channels: number; live: number; upcoming: number }>();
    for (const c of channels) {
      if (!c.topicSlug) continue;
      const cur = counts.get(c.topicSlug) || { channels: 0, live: 0, upcoming: 0 };
      cur.channels += 1;
      counts.set(c.topicSlug, cur);
    }
    for (const s of allLiveNow) {
      const slug = channelById.get(s.channelRowId)?.topicSlug;
      if (slug && counts.has(slug)) counts.get(slug)!.live += 1;
    }
    for (const s of allUpcoming) {
      const slug = channelById.get(s.channelRowId)?.topicSlug;
      if (slug && counts.has(slug)) counts.get(slug)!.upcoming += 1;
    }
    return counts;
  }, [channels, allLiveNow, allUpcoming, channelById]);

  const liveNow = useMemo(() => {
    if (topicFilter === 'all') return allLiveNow;
    return allLiveNow.filter((s) => channelById.get(s.channelRowId)?.topicSlug === topicFilter);
  }, [allLiveNow, topicFilter, channelById]);

  const upcoming = useMemo(() => {
    if (topicFilter === 'all') return allUpcoming;
    return allUpcoming.filter((s) => channelById.get(s.channelRowId)?.topicSlug === topicFilter);
  }, [allUpcoming, topicFilter, channelById]);

  const handleManualRefresh = useCallback(async () => {
    await Promise.resolve(onRefresh(true));
    setLastUpdatedAt(Date.now());
    if (autoRefreshMin > 0) setSecondsToRefresh(autoRefreshMin * 60);
  }, [onRefresh, autoRefreshMin]);

  const handleToggleAlerts = useCallback(async () => {
    if (alertsEnabled) {
      setAlertsEnabled(false);
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Still allow gentle chime alerts even if system notifications were dismissed
      }
    }
    setAlertsEnabled(true);
    playGentleLiveChime();
  }, [alertsEnabled]);

  const handleInstallClick = useCallback(async () => {
    if (installPrompt) {
      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setInstallPrompt(null);
          return;
        }
      } catch {
        // Fall through to quick install instructions modal
      }
    }
    setShowInstallGuide(true);
  }, [installPrompt]);

  const isIos =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/i.test(navigator.userAgent || '');

  return (
    <div className="min-h-screen flex flex-col bg-[#12100E] text-stone-100">
      {/* Compact Standalone Monitor Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#191614]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand + Live Status */}
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2B221D] to-[#1C1917] border border-amber-500/35 shadow-inner">
                <Radio
                  className={`h-4 w-4 ${liveNow.length > 0 ? 'text-red-500 animate-pulse' : 'text-amber-400'}`}
                />
                {liveNow.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-3 w-3">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-red-600" />
                  </span>
                )}
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-editorial text-base sm:text-lg font-bold leading-none text-white">
                    BenchCraft Live Feed
                  </h1>
                  {isStandalonePwa && (
                    <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      App Mode
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-400">
                  <span className="inline-flex items-center gap-1 font-mono-tech text-stone-300">
                    <Clock className="h-3 w-3 text-amber-400" />
                    {clockLabel}
                  </span>
                  <span>•</span>
                  <span>Monitoring {channels.length || 69} maker channels</span>
                  {data?.lastSyncedAt && (
                    <>
                      <span className="hidden sm:inline">•</span>
                      <span className="hidden sm:inline">
                        Synced {formatRelativeTime(data.lastSyncedAt)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                  liveNow.length > 0
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                }`}
              >
                {liveNow.length > 0 ? (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                    {liveNow.length} Live
                  </>
                ) : (
                  'Standby'
                )}
              </span>
              {upcoming.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <CalendarClock className="h-3 w-3" />
                  {upcoming.length} Scheduled
                </span>
              )}
            </div>
          </div>

          {/* Right Monitor & PWA Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Auto-Refresh Selector */}
            <div
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2 py-1 text-[11px]"
              title="Auto-refresh interval for keeping the live board up to date"
            >
              <span className="text-stone-400 font-semibold px-1 hidden md:inline">Auto:</span>
              {REFRESH_OPTIONS.map((opt) => (
                <button
                  key={opt.minutes}
                  type="button"
                  onClick={() => setAutoRefreshMin(opt.minutes)}
                  className={`rounded-lg px-2 py-1 font-semibold transition-colors cursor-pointer ${
                    autoRefreshMin === opt.minutes
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-stone-300 hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {autoRefreshMin > 0 && (
                <span className="hidden xl:inline pl-1.5 pr-1 font-mono-tech text-[10px] text-stone-400">
                  ({formatCountdown(secondsToRefresh)})
                </span>
              )}
              <HelpTip
                tone="dark"
                align="right"
                title="Auto-Refresh Monitor"
                text="Automatically checks for newly live creators while this screen is visible (pauses while hidden in the background). Use Keep Awake to prevent shop tablets from sleeping, and Alerts for a gentle live chime."
              />
            </div>

            {/* Refresh Now */}
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-stone-100 hover:bg-white/20 disabled:opacity-50 cursor-pointer"
              title="Check YouTube channels for new live streams right now"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            {/* Keep Screen Awake (Wake Lock) */}
            {wakeLockSupported && (
              <button
                type="button"
                onClick={() => setKeepAwake((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  keepAwake
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/10 bg-white/5 text-stone-300 hover:bg-white/15'
                }`}
                title="Prevent your monitor, laptop, or shop tablet from sleeping while this feed is open"
              >
                <Sun className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {keepAwake && wakeLockActive ? 'Awake On' : 'Keep Awake'}
                </span>
              </button>
            )}

            {/* Live Going-On-Air Alerts */}
            <button
              type="button"
              onClick={() => void handleToggleAlerts()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                alertsEnabled
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/10 bg-white/5 text-stone-300 hover:bg-white/15'
              }`}
              title="Chime & notify when a tracked maker channel goes live"
            >
              {alertsEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{alertsEnabled ? 'Alerts On' : 'Alerts'}</span>
            </button>

            {/* Install as Standalone App (PWA) */}
            {!isStandalonePwa && (
              <button
                type="button"
                onClick={() => void handleInstallClick()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400 transition-colors shadow-sm cursor-pointer"
                title="Install BenchCraft Live Feed as a standalone desktop or mobile app (PWA)"
              >
                <Download className="h-3.5 w-3.5" />
                Install App
              </button>
            )}

            {/* Support Us / Donate */}
            <a
              href="https://ko-fi.com/jdhtitan"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:border-amber-400 hover:bg-amber-500/25 hover:text-white transition-colors shadow-sm cursor-pointer"
              title="Support BenchCraft — all tools are free, donations keep the site running"
            >
              <Heart className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Support Us</span>
            </a>

            {/* Back to Full BenchCraft Site */}
            <a
              href="/"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onOpenHome();
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-stone-300 hover:border-white/25 hover:text-white cursor-pointer"
              title="Return to full BenchCraft publication"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden md:inline">BenchCraft</span>
            </a>
          </div>
        </div>

        {/* Topic Filter Strip */}
        {topics.length > 0 && (
          <div className="border-t border-white/5 bg-[#151210]">
            <div className="mx-auto flex max-w-[1600px] items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6">
              <button
                type="button"
                onClick={() => setTopicFilter('all')}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  topicFilter === 'all'
                    ? 'bg-amber-500 text-stone-950'
                    : 'border border-white/10 bg-white/5 text-stone-300 hover:border-amber-400/50 hover:text-white'
                }`}
              >
                All Topics ({channels.length})
              </button>
              {topics
                .filter((t) => (topicStats.get(t.slug)?.channels || 0) > 0)
                .map((t) => {
                  const st = topicStats.get(t.slug)!;
                  const active = topicFilter === t.slug;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTopicFilter(t.slug)}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-stone-950'
                          : 'border border-white/10 bg-white/5 text-stone-300 hover:border-amber-400/50 hover:text-white'
                      }`}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: t.accentColor }}
                      />
                      <span>{t.name}</span>
                      {st.live > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-red-600 px-1.5 py-0.2 text-[9px] font-bold text-white">
                          {st.live} LIVE
                        </span>
                      )}
                      {st.live === 0 && st.upcoming > 0 && (
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" title={`${st.upcoming} scheduled`} />
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        )}
      </header>

      {/* Main Always-On Live Monitor Body */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6 space-y-7">
        {installNotice && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-xs text-emerald-100">
            <span className="inline-flex items-center gap-2 font-medium">
              <Check className="h-4 w-4 text-emerald-400 shrink-0" />
              {installNotice}
            </span>
            <button
              type="button"
              onClick={() => setInstallNotice(null)}
              className="rounded-lg p-1 text-emerald-300 hover:bg-emerald-900 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-64 animate-pulse rounded-3xl border border-white/10 bg-white/5"
              />
            ))}
          </div>
        ) : (
          <>
            {/* ============================================================ */}
            {/* SECTION 1: ACTUAL CURRENT LIVE BROADCASTS                    */}
            {/* ============================================================ */}
            <section aria-label="Currently Live Makerspace Broadcasts" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                      liveNow.length > 0
                        ? 'bg-red-600 text-white'
                        : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        liveNow.length > 0 ? 'bg-white animate-pulse' : 'bg-emerald-400'
                      }`}
                    />
                    {liveNow.length > 0 ? `Live Now (${liveNow.length})` : 'Live Monitor Active'}
                  </span>
                  <h2 className="font-editorial text-xl sm:text-2xl font-bold text-white">
                    Live Makerspace Broadcasts
                  </h2>
                </div>
                <div className="flex items-center gap-2 text-xs text-stone-400">
                  {autoRefreshMin > 0 ? (
                    <span>
                      Auto-refresh every {autoRefreshMin}m • Next check in{' '}
                      <strong className="font-mono-tech text-stone-200">
                        {formatCountdown(secondsToRefresh)}
                      </strong>
                    </span>
                  ) : (
                    <span>Auto-refresh paused</span>
                  )}
                </div>
              </div>

              {liveNow.length > 0 ? (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {liveNow.map((stream) => {
                    const ch = channelById.get(stream.channelRowId);
                    const slug = ch ? getCreatorRouteSlug(ch) : null;
                    return (
                      <article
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
                        className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-red-500/30 bg-gradient-to-b from-[#231B18] to-[#1A1614] hover:border-amber-400/80 hover:shadow-xl transition-all cursor-pointer"
                      >
                        <div className="relative aspect-video overflow-hidden bg-black">
                          <img
                            src={stream.thumbnailUrl}
                            alt={stream.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25" />
                          <div className="absolute left-3.5 top-3.5 flex items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-md">
                              <span className="h-2 w-2 rounded-full bg-white animate-ping" />
                              LIVE
                            </span>
                            {stream.concurrentViewers !== null && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-black/80 px-2.5 py-1 text-[11px] font-semibold text-stone-100">
                                <Users className="h-3.5 w-3.5 text-red-400" />
                                {stream.concurrentViewers.toLocaleString()} watching
                              </span>
                            )}
                          </div>
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-xl transition-transform group-hover:scale-110">
                              <Play className="h-6 w-6 fill-current ml-0.5" />
                            </span>
                          </div>
                        </div>

                        <div className="p-4 sm:p-5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              {stream.channelAvatar ? (
                                <img
                                  src={stream.channelAvatar}
                                  alt={stream.channelName}
                                  className="h-7 w-7 rounded-full object-cover border border-white/20 shrink-0"
                                />
                              ) : (
                                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500/20 text-[10px] font-bold text-amber-300 shrink-0">
                                  {stream.channelName.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                              {slug ? (
                                <a
                                  href={`/creator/${encodeURIComponent(slug)}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                                      e.preventDefault();
                                      onSelectCreator(slug);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 font-semibold text-amber-200 hover:underline min-w-0"
                                >
                                  <span className="truncate">{stream.channelName}</span>
                                  {ch?.verifiedOwner && (
                                    <BadgeCheck
                                      className="h-4 w-4 text-[#5865F2] fill-indigo-100 shrink-0"
                                      aria-label="Verified Maker"
                                    />
                                  )}
                                </a>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-200 min-w-0">
                                  <span className="truncate">{stream.channelName}</span>
                                </span>
                              )}
                            </div>
                            <a
                              href={stream.watchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-semibold text-stone-300 hover:border-amber-400/50 hover:text-amber-200"
                              title="Open directly on YouTube"
                            >
                              YouTube
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>

                          <h3 className="font-editorial text-base sm:text-lg font-bold leading-snug text-white group-hover:text-amber-300 line-clamp-2">
                            {stream.title}
                          </h3>

                          <div className="flex items-center justify-between pt-1 text-xs text-stone-400">
                            <span>Streaming live now</span>
                            <span className="font-bold text-amber-300">Watch Live →</span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-3xl border border-white/10 bg-[#1B1816] px-6 py-10 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                    <Radio className="h-6 w-6" />
                  </div>
                  <h3 className="font-editorial text-lg font-bold text-white">
                    {topicFilter === 'all'
                      ? 'All Quiet in the Shops Right Now'
                      : 'No Live Broadcasts in This Topic Right Now'}
                  </h3>
                  <p className="mx-auto max-w-xl text-xs sm:text-sm text-stone-400">
                    Leave this window open or install it as an app — BenchCraft automatically monitors{' '}
                    <strong className="text-stone-200">{channels.length}</strong> tracked maker channels and
                    surfaces live broadcasts as soon as a creator goes on air.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => void handleManualRefresh()}
                      disabled={refreshing}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                      Check Live Feed Now
                    </button>
                    {topicFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setTopicFilter('all')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-stone-200 hover:bg-white/10 cursor-pointer"
                      >
                        Show All Topics
                      </button>
                    )}
                    {onOpenSuggestChannel && (
                      <button
                        type="button"
                        onClick={onOpenSuggestChannel}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-white/10 cursor-pointer"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Suggest a Channel
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* ============================================================ */}
            {/* SECTION 2: SCHEDULED UPCOMING LIVESTREAMS (NO THUMBNAILS)    */}
            {/* ============================================================ */}
            <section
              aria-label="Scheduled Upcoming Maker Livestreams"
              className="rounded-3xl border border-amber-500/20 bg-[#181512] p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    <CalendarClock className="h-3.5 w-3.5" />
                    Scheduled Upcoming ({upcoming.length})
                  </span>
                  <h2 className="font-editorial text-xl font-bold text-white">
                    Upcoming Maker Livestreams
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href="/live"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        onOpenLiveDirectory();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-stone-300 hover:border-amber-400/50 hover:text-amber-200 cursor-pointer"
                  >
                    <Tv className="h-3.5 w-3.5" />
                    Creator Directory ({channels.length})
                  </a>
                </div>
              </div>

              {upcoming.length > 0 ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {upcoming.map((stream) => {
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
                        className="group flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-[#211D1A] p-4 hover:border-amber-400/60 hover:bg-[#27221E] transition-all cursor-pointer"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/35 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                              <CalendarClock className="h-3 w-3" />
                              UPCOMING
                            </span>
                            <span className="text-[11px] font-semibold text-stone-300 truncate">
                              {formatScheduledLabel(stream.scheduledStartAt)}
                            </span>
                          </div>

                          <h3 className="font-editorial text-sm sm:text-base font-bold leading-snug text-white group-hover:text-amber-300 line-clamp-2">
                            {stream.title}
                          </h3>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs">
                          <div className="min-w-0">
                            {slug ? (
                              <a
                                href={`/creator/${encodeURIComponent(slug)}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                                    e.preventDefault();
                                    onSelectCreator(slug);
                                  }
                                }}
                                className="inline-flex items-center gap-1 font-semibold text-stone-200 hover:text-amber-300 hover:underline min-w-0"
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
                              <span className="inline-flex items-center gap-1 font-semibold text-stone-200 min-w-0">
                                <span className="truncate">{stream.channelName}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0 text-[11px]">
                            <a
                              href={stream.watchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 font-semibold text-stone-300 hover:border-amber-400/60 hover:text-amber-200"
                              title="Open scheduled stream on YouTube to set a reminder"
                            >
                              YouTube
                              <ExternalLink className="h-3 w-3" />
                            </a>
                            <span className="font-bold text-amber-300">Preview →</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-6 text-center text-xs text-stone-400">
                  No scheduled upcoming streams detected for this filter right now. Check back soon or refresh above.
                </div>
              )}
            </section>

            {/* Compact Collapsible Live Feed & PWA Install FAQs */}
            <ComponentFaqPanel
              guideSlug="live-directory-suggest"
              title="Live Feed Monitor & Installing as an App (PWA) — FAQs & Tips"
              theme="dark"
            />
          </>
        )}
      </main>

      {/* Subtle Monitor Footer */}
      <footer className="border-t border-white/10 bg-[#151210] px-4 py-3 sm:px-6 text-[11px] text-stone-400">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
          <span>
            BenchCraft Live Feed • Standalone Workshop Monitor ({channels.length || 69} curated maker channels)
          </span>
          <div className="flex items-center gap-3">
            {onOpenSuggestChannel && (
              <button
                type="button"
                onClick={onOpenSuggestChannel}
                className="font-semibold text-amber-300 hover:underline cursor-pointer"
              >
                Suggest a Channel
              </button>
            )}
            <a
              href="/live"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onOpenLiveDirectory();
                }
              }}
              className="hover:text-white cursor-pointer"
            >
              Creator Directory
            </a>
            <a
              href="/"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onOpenHome();
                }
              }}
              className="hover:text-white cursor-pointer"
            >
              Main BenchCraft Site
            </a>
          </div>
        </div>
      </footer>

      {/* IN-PAGE PLAYER POPOUT MODAL (with Pause & Resume on YouTube) */}
      {activeVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => setActiveVideo(null)}
        >
          <div
            className="w-full max-w-5xl overflow-hidden rounded-3xl border border-white/15 bg-[#1C1917] text-white shadow-2xl"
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
                        : ''}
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

      {/* PWA INSTALL GUIDE MODAL (Fallback when browser requires menu/Share action) */}
      {showInstallGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setShowInstallGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-white/15 bg-[#1C1917] p-6 text-stone-100 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-icon-192.png"
                  alt="BenchCraft Live Feed App Icon"
                  className="h-12 w-12 rounded-2xl border border-amber-500/30"
                />
                <div>
                  <h2 className="font-editorial text-lg font-bold text-white">
                    Install BenchCraft Live Feed
                  </h2>
                  <p className="text-xs text-stone-400">
                    Pin as an always-on workshop monitor app (PWA)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-stone-300 hover:bg-white/20 cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-stone-300">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-amber-300">
                  <Monitor className="h-3.5 w-3.5" />
                  Windows / macOS (Chrome, Edge, Brave)
                </div>
                <p className="leading-relaxed">
                  Click the <strong>Install app</strong> icon on the right side of your browser address bar,
                  or open the browser menu (<strong>⋮</strong>) → <strong>Cast, save, and share</strong> →{' '}
                  <strong>Install BenchCraft Live Feed</strong>.
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-amber-300">
                  <Smartphone className="h-3.5 w-3.5" />
                  {isIos ? 'iPhone / iPad (Safari)' : 'Phone / Tablet (iOS Safari & Android Chrome)'}
                </div>
                <p className="leading-relaxed">
                  <strong>iPhone / iPad:</strong> Tap the <strong>Share</strong> icon →{' '}
                  <strong>Add to Home Screen</strong>.
                  <br />
                  <strong>Android:</strong> Tap the browser menu (<strong>⋮</strong>) →{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
