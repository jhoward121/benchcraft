import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Calculator,
  Coffee,
  Compass,
  Eye,
  FileText,
  Hammer,
  Heart,
  Info,
  Loader2,
  LogOut,
  MessageSquare,
  Newspaper,
  PlayCircle,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { api } from './lib/api';
import type {
  AnalyticsResponse,
  AppSettings,
  AutomationRun,
  ContentFeedResponse,
  ContentItem,
  ContentType,
  SchedulerStatus,
  SiteStatusBanner,
  SpotlightFeedResponse,
  Topic,
} from './types';
import { ContentCard } from './components/ContentCard';
import { HeroSpotlight } from './components/HeroSpotlight';
import { ChannelSpotlightSection } from './components/ChannelSpotlightSection';
import { ConsumePage } from './components/ConsumePage';
import { CommunityPage } from './components/CommunityPage';
import { WatchPartyListPage } from './components/WatchPartyListPage';
import { WatchPartyPage } from './components/WatchPartyPage';
import { ToolsPage, getWorkshopToolHref, type WorkshopToolId } from './components/ToolsPage';
import { LiveDirectoryPage } from './components/LiveDirectoryPage';
import { LiveFeedPwaPage } from './components/LiveFeedPwaPage';
import { CreatorHubPage } from './components/CreatorHubPage';
import { LegalPage, type LegalPageSlug } from './components/LegalPage';
import { AddTopicModal } from './components/AddTopicModal';
import { SuggestChannelModal } from './components/SuggestChannelModal';
import { ComponentFaqPanel } from './components/HelpWidgets';
import { StudioView } from './components/studio/StudioView';
import { StudioAuthGate } from './components/studio/StudioAuthGate';
import { TOOL_BY_SLUG, type ToolSlug } from '../server/data/toolsCatalog';

type FormatFilter = 'all' | 'editorial' | 'current_news' | ContentType;

const FRONTPAGE_FILTERS: Array<{ id: FormatFilter; label: string; icon: typeof Compass }> = [
  { id: 'all', label: 'Latest Mix', icon: Compass },
  { id: 'youtube', label: 'High-Traffic Videos', icon: PlayCircle },
  { id: 'current_news', label: 'Current News & Press', icon: Newspaper },
  { id: 'editorial', label: 'Original Guides', icon: Sparkles },
];

const FORMAT_FILTERS: Array<{ id: FormatFilter; label: string; icon: typeof Compass }> = [
  { id: 'all', label: 'All Stories', icon: Compass },
  { id: 'editorial', label: 'Original Guides', icon: Sparkles },
  { id: 'youtube', label: 'Watch Videos', icon: PlayCircle },
  { id: 'book', label: 'Book Excerpts', icon: BookOpen },
  { id: 'magazine', label: 'Magazines', icon: FileText },
  { id: 'news', label: 'Maker News', icon: Newspaper },
];

const LEGAL_SLUGS = new Set<LegalPageSlug>([
  'about',
  'contact',
  'privacy-policy',
  'affiliate-disclosure',
  'terms',
]);

type AppRoute =
  | { page: 'home'; topicSlug: string }
  | { page: 'consume'; itemId: number; kind: 'watch' | 'read' }
  | { page: 'community'; roomSlug: string }
  | { page: 'tools'; activeTool: WorkshopToolId | null }
  | { page: 'live' }
  | { page: 'live_feed' }
  | { page: 'watchParties' }
  | { page: 'watchParty'; slug: string }
  | { page: 'creator'; creatorSlug: string }
  | { page: 'legal'; slug: LegalPageSlug }
  | { page: 'studio' };

function parseLocationRoute(): AppRoute {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/studio') {
    return { page: 'studio' };
  }
  if (pathname === '/tools') {
    return { page: 'tools', activeTool: null };
  }
  // Legacy /docs, /help, /guide routes redirect seamlessly to the relevant component's built-in FAQs & Tips
  if (pathname === '/docs' || pathname === '/help' || pathname === '/guide') {
    return { page: 'tools', activeTool: null };
  }
  const docMatch = pathname.match(/^\/(?:docs|help|guide)\/([^/]+)$/);
  if (docMatch) {
    const slug = decodeURIComponent(docMatch[1]);
    if (slug === 'cad-studio') return { page: 'tools', activeTool: 'cad' };
    if (slug === 'cut-laser-studio') return { page: 'tools', activeTool: 'sheet2d' };
    if (slug === 'maker-calculators') return { page: 'tools', activeTool: null };
    if (slug === 'live-directory-suggest') return { page: 'live_feed' };
    if (slug === 'creator-profiles-claims') return { page: 'live' };
    if (slug === 'community-chat-events') return { page: 'community', roomSlug: 'general' };
    if (slug === 'admin-studio-guide') return { page: 'studio' };
    return { page: 'home', topicSlug: 'all' };
  }
  if (pathname === '/cad' || pathname === '/studio-3d' || pathname === '/tools/cad') {
    return { page: 'tools', activeTool: 'cad' };
  }
  if (pathname === '/opengrid') {
    return { page: 'tools', activeTool: 'opengrid' };
  }
  if (
    pathname === '/cut' ||
    pathname === '/cut-studio' ||
    pathname === '/cutlist' ||
    pathname === '/tools/sheet-optimizer'
  ) {
    return { page: 'tools', activeTool: 'sheet2d' };
  }
  if (pathname === '/tools/linear-lumber') {
    return { page: 'tools', activeTool: 'linear1d' };
  }
  if (pathname === '/tools/offcuts') {
    return { page: 'tools', activeTool: 'inventory' };
  }
  if (pathname === '/tools/boxes-py') {
    return { page: 'tools', activeTool: 'boxespy' };
  }
  if (pathname === '/tools/atomm-laser') {
    return { page: 'tools', activeTool: 'atomm' };
  }
  const toolMatch = pathname.match(/^\/tools\/([^/]+)$/);
  if (toolMatch) {
    const slug = decodeURIComponent(toolMatch[1]);
    return {
      page: 'tools',
      activeTool: TOOL_BY_SLUG.has(slug) ? (slug as ToolSlug) : null,
    };
  }
  if (pathname === '/live-feed' || pathname === '/live/feed') {
    return { page: 'live_feed' };
  }
  if (pathname === '/live' || pathname === '/creators' || pathname === '/suggest-channel') {
    return { page: 'live' };
  }
  if (pathname === '/watch-parties') {
    return { page: 'watchParties' };
  }
  const watchPartyMatch = pathname.match(/^\/watch-party\/([^/]+)$/);
  if (watchPartyMatch) {
    return { page: 'watchParty', slug: decodeURIComponent(watchPartyMatch[1]) };
  }
  const creatorMatch = pathname.match(/^\/creator\/([^/]+)$/);
  if (creatorMatch) {
    return { page: 'creator', creatorSlug: decodeURIComponent(creatorMatch[1]) };
  }
  if (pathname === '/community') {
    return { page: 'community', roomSlug: 'general' };
  }
  const commMatch = pathname.match(/^\/community\/([^/]+)$/);
  if (commMatch) {
    return { page: 'community', roomSlug: decodeURIComponent(commMatch[1]) };
  }
  const cleanSlug = pathname.slice(1) as LegalPageSlug;
  if (LEGAL_SLUGS.has(cleanSlug)) {
    return { page: 'legal', slug: cleanSlug };
  }
  const watchMatch = pathname.match(/^\/watch\/(\d+)$/);
  if (watchMatch) {
    return { page: 'consume', itemId: Number(watchMatch[1]), kind: 'watch' };
  }
  const readMatch = pathname.match(/^\/read\/(\d+)$/);
  if (readMatch) {
    return { page: 'consume', itemId: Number(readMatch[1]), kind: 'read' };
  }
  const topicMatch = pathname.match(/^\/topic\/([^/]+)$/);
  if (topicMatch) {
    return { page: 'home', topicSlug: decodeURIComponent(topicMatch[1]) };
  }
  return { page: 'home', topicSlug: 'all' };
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseLocationRoute());
  const [topics, setTopics] = useState<Topic[]>([]);
  const [selectedFormat, setSelectedFormat] = useState<FormatFilter>('all');
  const [frontpageVisibleCount, setFrontpageVisibleCount] = useState(8);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Owner-only X-Ray inspection mode (off by default for clean consumer UX)
  const [showXray, setShowXray] = useState(false);

  const [feed, setFeed] = useState<ContentFeedResponse | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [spotlight, setSpotlight] = useState<SpotlightFeedResponse | null>(null);
  const [loadingSpotlight, setLoadingSpotlight] = useState(true);
  const [refreshingSpotlight, setRefreshingSpotlight] = useState(false);
  const [activePreviewItem, setActivePreviewItem] = useState<ContentItem | null>(null);
  const [topicModalMode, setTopicModalMode] = useState<'add' | 'manage' | null>(null);
  const [suggestChannelOpen, setSuggestChannelOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.replace(/\/+$/, '');
    const sp = new URLSearchParams(window.location.search);
    return p === '/suggest-channel' || sp.get('suggest') === '1';
  });

  // Back-Office Studio state & auth
  const [authState, setAuthState] = useState<{
    checked: boolean;
    authRequired: boolean;
    authenticated: boolean;
    username: string | null;
  }>({ checked: false, authRequired: false, authenticated: true, username: null });
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [scheduler, setScheduler] = useState<SchedulerStatus | null>(null);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  const [runningPipeline, setRunningPipeline] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [siteStatusBanner, setSiteStatusBanner] = useState<SiteStatusBanner | null>(null);
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem('bc_dismissed_status_banner') || '';
    } catch {
      return '';
    }
  });

  const navigate = useCallback((path: string, nextRoute: AppRoute) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(nextRoute);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseLocationRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const pushToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 240);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const selectedTopicSlug = route.page === 'home' ? route.topicSlug : 'all';
  const isFrontPage = route.page === 'home' && selectedTopicSlug === 'all';

  useEffect(() => {
    setSelectedFormat('all');
    setFrontpageVisibleCount(8);
  }, [selectedTopicSlug]);

  const loadTopics = useCallback(async () => {
    try {
      const res = await api.getTopics();
      setTopics(res.topics);
    } catch {
      // handled gracefully
    }
  }, []);

  const loadSpotlight = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshingSpotlight(true);
    try {
      const data = await api.getSpotlight(forceRefresh);
      setSpotlight(data);
    } catch {
      // keep feed usable even if spotlight lookup fails
    } finally {
      setLoadingSpotlight(false);
      if (forceRefresh) setRefreshingSpotlight(false);
    }
  }, []);

  const loadFeed = useCallback(async () => {
    setLoadingFeed(true);
    try {
      const data = await api.getContent({
        topic: selectedTopicSlug,
        type: selectedFormat,
        q: debouncedQuery || undefined,
        frontpage: isFrontPage,
      });
      setFeed(data);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load content feed');
    } finally {
      setLoadingFeed(false);
    }
  }, [selectedTopicSlug, selectedFormat, debouncedQuery, isFrontPage, pushToast]);

  const loadStudioData = useCallback(async () => {
    try {
      const auth = await api.getAuthStatus();
      setAuthState({
        checked: true,
        authRequired: auth.authRequired,
        authenticated: auth.authenticated,
        username: auth.username,
      });
      if (auth.authRequired && !auth.authenticated) {
        return;
      }
      const [topicsRes, analyticsRes, autoRes, setRes] = await Promise.all([
        api.getTopics(),
        api.getAnalytics(),
        api.getAutomationStatus(),
        api.getSettings(),
      ]);
      setTopics(topicsRes.topics);
      setAnalytics(analyticsRes);
      setScheduler(autoRes.scheduler);
      setRuns(autoRes.runs);
      setSettings(setRes.settings);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not reach BenchCraft API');
    }
  }, [pushToast]);

  const refreshEverything = useCallback(async () => {
    await Promise.all([loadFeed(), loadStudioData()]);
  }, [loadFeed, loadStudioData]);

  const loadSiteStatus = useCallback(async () => {
    try {
      const res = await api.getSiteStatus();
      setSiteStatusBanner(res.banner);
    } catch {
      // keep hidden if unreachable
    }
  }, []);

  useEffect(() => {
    void loadTopics();
    void loadSpotlight(false);
    void loadSiteStatus();
  }, [loadTopics, loadSpotlight, loadSiteStatus]);

  // Periodically check saved channels for newly started/scheduled livestreams while tab is visible
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden && (route.page === 'home' || route.page === 'live' || route.page === 'live_feed')) {
        void loadSpotlight(false);
      }
    }, 3 * 60_000);
    return () => window.clearInterval(timer);
  }, [route.page, loadSpotlight]);

  useEffect(() => {
    if (route.page === 'home') {
      void loadFeed();
      void loadSpotlight(false);
    } else if (route.page === 'live' || route.page === 'live_feed') {
      void loadSpotlight(false);
    } else if (route.page === 'studio') {
      void loadStudioData();
    }
  }, [route, loadFeed, loadSpotlight, loadStudioData]);

  // Auto-refresh content feed on front page (every 5 minutes) while tab is visible
  useEffect(() => {
    if (!isFrontPage) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void loadFeed();
      }
    }, 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [isFrontPage, loadFeed]);

  // Auto-refresh spotlight when data is empty (first load or after sync failure)
  // This ensures live feeds populate without requiring manual "Check Now"
  useEffect(() => {
    if (route.page === 'home' || route.page === 'live' || route.page === 'live_feed') {
      const hasChannels = (spotlight?.channels?.length ?? 0) > 0;
      const hasVideos = (spotlight?.liveNow?.length ?? 0) > 0 || (spotlight?.upcoming?.length ?? 0) > 0 || (spotlight?.latestVideos?.length ?? 0) > 0;
      if (!hasChannels || !hasVideos) {
        void loadSpotlight(true); // force refresh to sync from YouTube
      }
    }
  }, [route.page, spotlight, loadSpotlight]);

  // Privacy-first pageview telemetry across every public route (auto-excludes /studio & admin sessions server-side)
  useEffect(() => {
    if (route.page === 'studio') return;
    const currentPath = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    if (currentPath === '/studio' || currentPath.startsWith('/studio/')) return;

    let sessionId = '';
    try {
      sessionId = window.sessionStorage.getItem('bc_visit_sid') || '';
      if (!sessionId) {
        const rnd = new Uint8Array(8);
        window.crypto.getRandomValues(rnd);
        sessionId = Array.from(rnd, (b) => b.toString(16).padStart(2, '0')).join('');
        window.sessionStorage.setItem('bc_visit_sid', sessionId);
      }
    } catch {
      sessionId = '';
    }

    const sp = new URLSearchParams(window.location.search);
    api.trackPageview({
      path: currentPath,
      referrer: document.referrer || '',
      sessionId,
      utmSource: sp.get('utm_source') || '',
      utmMedium: sp.get('utm_medium') || '',
      utmCampaign: sp.get('utm_campaign') || '',
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      language: navigator.language || '',
    });
  }, [route]);

  // If startup live curation is finishing in the background right after first boot, smoothly refresh once
  useEffect(() => {
    const timer = setTimeout(() => {
      if (route.page === 'home') {
        void loadTopics();
        void loadFeed();
      }
    }, 5000);
    return () => clearTimeout(timer);
    // run once after mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeTopic = useMemo(
    () => topics.find((t) => t.slug === selectedTopicSlug) || null,
    [topics, selectedTopicSlug]
  );

  useEffect(() => {
    if (route.page === 'home') {
      document.title = activeTopic
        ? `${activeTopic.name} — BenchCraft Makerspace Magazine`
        : 'BenchCraft — Woodworking, 3D Printing, Craft & Makerspace Magazine';
    } else if (route.page === 'studio') {
      document.title = 'BenchCraft Owner Studio';
    }
  }, [route.page, activeTopic]);

  const openTopic = (slug: string) => {
    if (slug === 'all') {
      navigate('/', { page: 'home', topicSlug: 'all' });
    } else {
      navigate(`/topic/${encodeURIComponent(slug)}`, { page: 'home', topicSlug: slug });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openContent = (item: ContentItem) => {
    setActivePreviewItem(item);
    const kind = item.contentType === 'youtube' ? 'watch' : 'read';
    navigate(`/${kind}/${item.id}`, { page: 'consume', itemId: item.id, kind });
  };

  const openStudio = () => {
    // Full navigation ensures edge auth gates (such as Cloudflare Zero Trust Access on /studio)
    // run cleanly and set the Access cookie before /studio API calls fire.
    if (window.location.pathname !== '/studio') {
      window.location.assign('/studio');
      return;
    }
    setRoute({ page: 'studio' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openLegal = (slug: LegalPageSlug) => {
    navigate(`/${slug}`, { page: 'legal', slug });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCommunity = (roomSlug = 'general') => {
    const path = roomSlug === 'general' ? '/community' : `/community/${encodeURIComponent(roomSlug)}`;
    navigate(path, { page: 'community', roomSlug });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openTools = (tool: WorkshopToolId | null = null) => {
    const path = tool ? getWorkshopToolHref(tool) : '/tools';
    const wasOnTools = route.page === 'tools';
    navigate(path, { page: 'tools', activeTool: tool });
    if (!wasOnTools || tool === null) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openCadStudio = () => {
    openTools('cad');
  };

  const openCutStudio = (tab: 'sheet2d' | 'linear1d' | 'inventory' | 'boxespy' | 'atomm' = 'sheet2d') => {
    openTools(tab);
  };

  const openLiveDirectory = () => {
    navigate('/live', { page: 'live' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openWatchParties = () => {
    navigate('/watch-parties', { page: 'watchParties' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openWatchParty = (slug: string) => {
    navigate(`/watch-party/${encodeURIComponent(slug)}`, {
      page: 'watchParty',
      slug,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openLiveFeedPwa = () => {
    // Direct navigation ensures mobile Safari & Chromium receive the /live-feed PWA manifest
    // and apple-mobile-web-app tags in the initial HTML document for immediate installation.
    if (window.location.pathname !== '/live-feed') {
      window.location.assign('/live-feed');
      return;
    }
    setRoute({ page: 'live_feed' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCreator = (creatorSlug: string) => {
    navigate(`/creator/${encodeURIComponent(creatorSlug)}`, { page: 'creator', creatorSlug });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    await api.logoutAdmin().catch(() => {});
    setAuthState((prev) => ({ ...prev, authenticated: false, username: null }));
  };

  const handleRunAutomationFromStudio = async () => {
    setRunningPipeline(true);
    try {
      const res = await api.runAutomation();
      pushToast(
        `Automation Cycle #${res.run.id} done: +${res.run.itemsCurated} curated, +${res.run.affiliatesMinted} affiliates minted, ${res.run.matchesUpdated} ad matches.`
      );
      await refreshEverything();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Automation cycle failed');
    } finally {
      setRunningPipeline(false);
    }
  };

  const handleTopicCreated = async (topic: Topic, run: AutomationRun) => {
    setTopicModalMode(null);
    pushToast(
      `Welcome to ${topic.name}! Curated ${run.itemsCurated} fresh videos, books & articles.`
    );
    if (route.page === 'studio') {
      await refreshEverything();
      return;
    }
    await loadTopics();
    openTopic(topic.slug);
  };

  const handleTopicDeleted = async (deleted: {
    id: number;
    slug: string;
    name: string;
    deletedItemsCount: number;
  }) => {
    pushToast(
      `Removed "${deleted.name}" (${deleted.deletedItemsCount} curated items cleared).`
    );
    await loadTopics();
    if (route.page === 'studio') {
      await loadStudioData();
    } else if (route.page === 'home' && route.topicSlug === deleted.slug) {
      openTopic('all');
    } else if (route.page === 'home') {
      await loadFeed();
    }
  };

  
  // Keep the giant HeroSpotlight on Category pages (/topic/:slug), and keep the Front Page uncluttered
  const showHero =
    route.page === 'home' &&
    !isFrontPage &&
    selectedFormat === 'all' &&
    !debouncedQuery &&
    (feed?.items.length || 0) >= 3;

  // Exclude the lead spotlight item from duplicating immediately as card #1
  const gridItems = useMemo(() => {
    if (!feed?.items) return [];
    if (!showHero) return feed.items;
    const lead =
      feed.items.find((i) => i.contentType === 'youtube' && i.embedUrl && i.thumbnailUrl) ||
      feed.items.find((i) => i.contentType === 'youtube') ||
      feed.items[0];
    return feed.items.filter((i) => i.id !== lead?.id);
  }, [feed, showHero]);

  const displayedGridItems = useMemo(
    () => (isFrontPage && !debouncedQuery ? gridItems.slice(0, frontpageVisibleCount) : gridItems),
    [isFrontPage, debouncedQuery, gridItems, frontpageVisibleCount]
  );

  const trendingKeywords = useMemo(() => {
    const freq = new Map<string, number>();
    for (const item of feed?.items || []) {
      for (const kw of item.keywords.slice(0, 4)) {
        freq.set(kw, (freq.get(kw) || 0) + 1);
      }
    }
    return [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([k]) => k);
  }, [feed]);

  const inFeedFreq = feed?.slots.inFeedFrequency || 4;

  // =========================================================================
  // STANDALONE INSTALLABLE LIVE FEED MONITOR PWA (/live-feed)
  // =========================================================================
  if (route.page === 'live_feed') {
    return (
      <>
        <LiveFeedPwaPage
          data={spotlight}
          topics={topics}
          loading={loadingSpotlight}
          refreshing={refreshingSpotlight}
          onRefresh={(force = false) => loadSpotlight(force)}
          onSelectCreator={openCreator}
          onOpenLiveDirectory={openLiveDirectory}
          onOpenHome={() => openTopic('all')}
          onOpenSuggestChannel={() => setSuggestChannelOpen(true)}
        />
        {suggestChannelOpen && (
          <SuggestChannelModal
            topics={topics}
            defaultTopicSlug={null}
            onClose={() => setSuggestChannelOpen(false)}
            onOpenCreator={(slug) => {
              setSuggestChannelOpen(false);
              openCreator(slug);
            }}
          />
        )}
      </>
    );
  }

  // =========================================================================
  // OWNER BACK-OFFICE STUDIO SHELL (/studio)
  // =========================================================================
  if (route.page === 'studio') {
    if (authState.checked && authState.authRequired && !authState.authenticated) {
      return (
        <StudioAuthGate
          onAuthenticated={(username) => {
            setAuthState({
              checked: true,
              authRequired: true,
              authenticated: true,
              username,
            });
            void loadStudioData();
          }}
          onReturnPublic={() => {
            setSelectedFormat('all');
            openTopic('all');
          }}
        />
      );
    }

    return (
      <div className="min-h-screen flex flex-col bg-[#F5F1EB] text-[#1C1917]">
        {authState.checked && !authState.authRequired && (
          <div className="border-b border-amber-300 bg-amber-50 text-amber-950 text-xs">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2 sm:px-6">
              <span className="inline-flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                Local Dev Mode: Set <code className="font-mono-tech font-bold">ADMIN_PASSWORD</code> in <code className="font-mono-tech">.env</code> (or enable Cloudflare Access) to lock <code className="font-mono-tech">/studio</code> before public launch.
              </span>
            </div>
          </div>
        )}
        <header className="sticky top-0 z-30 border-b border-stone-800 bg-[#1C1917] text-stone-100">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-stone-950">
                <Sliders className="h-5 w-5" />
              </div>
              <div>
                <div className="font-editorial text-lg font-bold leading-none text-white">
                  BenchCraft Owner Studio
                </div>
                <div className="text-[11px] text-stone-400 mt-0.5">
                  Back-Office Curation, Affiliate Factory &amp; Ad Yield Automation
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowXray(false);
                  setSelectedFormat('all');
                  openTopic('all');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-600 bg-stone-800 px-3.5 py-2 text-xs font-semibold text-stone-100 hover:bg-stone-700 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                View Public Consumer Site
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowXray(true);
                  setSelectedFormat('all');
                  openTopic('all');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                Preview Site with Ad X-Ray
              </button>
              <button
                type="button"
                onClick={handleRunAutomationFromStudio}
                disabled={runningPipeline}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {runningPipeline ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Run Full Automation Cycle
              </button>
              {authState.authRequired && (
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-600 px-3 py-2 text-xs font-semibold text-stone-300 hover:bg-stone-800 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          <StudioView
            topics={topics}
            analytics={analytics}
            scheduler={scheduler}
            runs={runs}
            offers={[]}
            campaigns={[]}
            settings={settings}
            siteStatusBanner={siteStatusBanner}
            onSiteStatusChange={(next) => setSiteStatusBanner(next)}
            onRefreshAll={refreshEverything}
            onOpenAddTopic={() => setTopicModalMode('add')}
          />
        </main>

        {topicModalMode && (
          <AddTopicModal
            topics={topics}
            initialTab={topicModalMode}
            onClose={() => setTopicModalMode(null)}
            onCreated={handleTopicCreated}
            onDeleted={handleTopicDeleted}
          />
        )}

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 max-w-md rounded-2xl border border-amber-400/40 bg-[#1C1917] px-4 py-3 text-xs font-medium text-amber-100 shadow-2xl flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{toast}</span>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // PUBLIC CONSUMER-FACING MAKERSPACE FRONTEND (/, /topic/:slug, /watch/:id, /read/:id)
  // =========================================================================
  return (
    <div className="min-h-screen flex flex-col bg-[#F8F5F0] text-[#1C1917]">
      {/* Owner X-Ray Banner (ONLY visible if owner explicitly launched Preview with Ad X-Ray) */}
      {showXray && (
        <div className="border-b border-emerald-800 bg-emerald-950 text-emerald-100 text-xs">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
            <span className="inline-flex items-center gap-2 font-medium">
              <Eye className="h-4 w-4 text-emerald-400" />
              Owner Ad Match X-Ray Mode Active — displaying relevance scores, /go/:slug routes &amp; bandit weights
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openStudio}
                className="rounded-lg bg-emerald-800 px-3 py-1 text-[11px] font-semibold hover:bg-emerald-700"
              >
                Back to Owner Studio
              </button>
              <button
                type="button"
                onClick={() => setShowXray(false)}
                className="rounded-lg border border-emerald-600 px-2.5 py-1 text-[11px] font-semibold hover:bg-emerald-900"
              >
                Exit X-Ray
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden Top Site Issue / Maintenance Slot — ONLY renders when owner publishes an active issue notice */}
      {siteStatusBanner &&
        siteStatusBanner.enabled &&
        siteStatusBanner.message.trim().length > 0 &&
        dismissedBannerKey !== (siteStatusBanner.updatedAt || siteStatusBanner.message) && (
          <div
            role="status"
            aria-live="polite"
            className={`print:hidden border-b text-xs ${
              siteStatusBanner.severity === 'maintenance'
                ? 'border-rose-300/60 bg-rose-950 text-rose-50'
                : siteStatusBanner.severity === 'info'
                  ? 'border-sky-300/50 bg-slate-900 text-sky-50'
                  : 'border-amber-400/50 bg-[#2A1D0D] text-amber-50'
            }`}
          >
            <div className="mx-auto flex max-w-7xl items-start sm:items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <span className="mt-0.5 sm:mt-0 inline-flex shrink-0 items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full animate-pulse ${
                      siteStatusBanner.severity === 'maintenance'
                        ? 'bg-rose-400'
                        : siteStatusBanner.severity === 'info'
                          ? 'bg-sky-400'
                          : 'bg-amber-400'
                    }`}
                  />
                  {siteStatusBanner.severity === 'maintenance' ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-300" />
                  ) : siteStatusBanner.severity === 'info' ? (
                    <Info className="h-3.5 w-3.5 text-sky-300" />
                  ) : (
                    <Wrench className="h-3.5 w-3.5 text-amber-300" />
                  )}
                </span>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-snug">
                  {siteStatusBanner.affectedArea && (
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase tracking-wider ${
                        siteStatusBanner.severity === 'maintenance'
                          ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                          : siteStatusBanner.severity === 'info'
                            ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                            : 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                      }`}
                    >
                      {siteStatusBanner.affectedArea}
                    </span>
                  )}
                  {siteStatusBanner.title && (
                    <strong className="font-semibold">{siteStatusBanner.title}:</strong>
                  )}
                  <span className="opacity-95">{siteStatusBanner.message}</span>
                  {siteStatusBanner.updatedAt && (
                    <span className="font-mono-tech text-[10px] opacity-65">
                      • Updated {new Date(siteStatusBanner.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss status notice"
                onClick={() => {
                  const key = siteStatusBanner.updatedAt || siteStatusBanner.message;
                  setDismissedBannerKey(key);
                  try {
                    window.sessionStorage.setItem('bc_dismissed_status_banner', key);
                  } catch {
                    // ignore storage errors
                  }
                }}
                className="shrink-0 rounded-lg p-1 opacity-75 hover:opacity-100 hover:bg-white/10 transition-colors cursor-pointer"
                title="Dismiss notice for this session"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

      {/* Clean Public Consumer Header */}
      <header className="sticky top-0 z-30 border-b border-[#E5DACB] bg-[#FBF8F3]/95 backdrop-blur-md print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          {/* Editorial Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setSelectedFormat('all');
              setSearchQuery('');
              openTopic('all');
            }}
            className="flex items-center gap-2.5 text-left group cursor-pointer"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1C1917] text-amber-400 shadow-xs group-hover:bg-[#B45309] group-hover:text-white transition-colors">
              <Hammer className="h-5 w-5" />
            </div>
            <div>
              <div className="font-editorial text-xl font-bold leading-none tracking-tight text-[#1C1917]">
                BenchCraft
              </div>
              <div className="text-[11px] font-medium text-[#78716C] mt-0.5">
                Woodworking • 3D Printing • Craft • Maker Culture
              </div>
            </div>
          </button>

          {/* Consumer Search Input */}
          <div className="relative order-3 w-full md:order-2 md:max-w-md md:flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (route.page !== 'home') {
                  openTopic('all');
                }
              }}
              placeholder="Search videos, book excerpts, magazines, tools..."
              className="w-full rounded-full border border-[#DFD3C3] bg-white py-2 pl-10 pr-4 text-xs text-[#1C1917] placeholder:text-[#8C8277] focus:border-[#B45309] focus:outline-none shadow-2xs"
            />
          </div>

          {/* Right Consumer Action: Unified Tools + Live & Creators + Community + Add Topic + Admin Studio */}
          <div className="order-2 md:order-3 flex items-center gap-1.5 sm:gap-2">
            <a
              href="/tools"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  openTools(null);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-colors shadow-2xs cursor-pointer ${
                route.page === 'tools'
                  ? 'border-[#B45309] bg-[#B45309] text-white'
                  : 'border-amber-200 bg-amber-50/90 text-[#92400E] hover:border-[#B45309] hover:bg-[#B45309] hover:text-white'
              }`}
              title="All Free BenchCraft Workshop Tools — Calculators, 3D CAD, Cut & Cost Planning, and Laser Tools"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tools</span>
            </a>
            <a
              href="/live"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  openLiveDirectory();
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold transition-colors shadow-2xs cursor-pointer ${
                spotlight && spotlight.liveNow.length > 0
                  ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
                  : route.page === 'live' || route.page === 'creator'
                    ? 'border-[#1C1917] bg-[#1C1917] text-amber-200'
                    : 'border-[#DFD3C3] bg-white text-[#44403C] hover:border-[#1C1917] hover:text-[#1C1917]'
              }`}
              title="Live Maker Streams & 68+ YouTube Creator Hubs"
            >
              <Radio
                className={`h-3.5 w-3.5 ${
                  spotlight && spotlight.liveNow.length > 0 ? 'animate-pulse text-white' : 'text-emerald-600'
                }`}
              />
              <span className="hidden sm:inline">
                {spotlight && spotlight.liveNow.length > 0
                  ? `Live (${spotlight.liveNow.length})`
                  : spotlight && spotlight.upcoming.length > 0
                    ? `Upcoming (${spotlight.upcoming.length})`
                    : 'Live & Creators'}
              </span>
            </a>
            <a
              href="/community"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  openCommunity('general');
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-colors shadow-2xs cursor-pointer ${
                route.page === 'community'
                  ? 'border-[#5865F2] bg-[#5865F2] text-white'
                  : 'border-indigo-200 bg-indigo-50/90 text-[#4752C4] hover:border-[#5865F2] hover:bg-[#5865F2] hover:text-white'
              }`}
              title="Live BenchCraft Community Rooms & Discord Bridge"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Community</span>
            </a>
            <button
              type="button"
              onClick={() => setTopicModalMode('add')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#B45309] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#92400E] transition-colors shadow-xs cursor-pointer"
              title="Add or manage makerspace topics"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Add Topic</span>
            </button>
            {/* Support Us / Donate */}
            <a
              href="https://ko-fi.com/jdhtitan"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs font-bold text-[#92400E] hover:border-[#B45309] hover:bg-[#B45309] hover:text-white transition-colors shadow-2xs cursor-pointer"
              title="Support BenchCraft — all tools are free, donations keep the site running"
            >
              <Heart className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Support Us</span>
            </a>
            <button
              type="button"
              onClick={openStudio}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD3C3] bg-white px-3 py-2 text-xs font-semibold text-[#57534E] hover:border-[#1C1917] hover:text-[#1C1917] transition-colors cursor-pointer"
              title="Manage automation, affiliates, and ad campaigns"
            >
              <Sliders className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Admin Studio</span>
            </button>
          </div>
        </div>

        {/* Clean Consumer Topic Bar */}
        <div className="border-t border-[#EFE7DC] bg-white/80">
          <div className="mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6">
            <button
              type="button"
              onClick={() => openTopic('all')}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                route.page === 'home' && selectedTopicSlug === 'all'
                  ? 'bg-[#1C1917] text-amber-200'
                  : 'text-[#57534E] hover:bg-[#F3ECE2] hover:text-[#1C1917]'
              }`}
            >
              For You
            </button>
            {topics.map((topic) => {
              const active = route.page === 'home' && selectedTopicSlug === topic.slug;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => openTopic(topic.slug)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1C1917] text-white'
                      : 'text-[#57534E] hover:bg-[#F3ECE2] hover:text-[#1C1917]'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: topic.accentColor }}
                  />
                  {topic.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setTopicModalMode('manage')}
              className="ml-auto shrink-0 inline-flex items-center gap-1 rounded-full border border-dashed border-[#D8CBB8] px-3 py-1.5 text-[11px] font-semibold text-[#78716C] hover:border-[#B45309] hover:text-[#B45309] transition-colors cursor-pointer"
              title="Manage or remove makerspace topics"
            >
              <Sliders className="h-3 w-3" />
              Manage Topics
            </button>
          </div>
        </div>
      </header>

      {/* Main Public Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        {route.page === 'tools' ? (
          <ToolsPage
            activeTool={route.activeTool}
            onSelectTool={openTools}
            onBack={() => openTopic('all')}
          />
        ) : route.page === 'live' ? (
          <LiveDirectoryPage
            data={spotlight}
            topics={topics}
            loading={loadingSpotlight}
            refreshing={refreshingSpotlight}
            onRefresh={() => void loadSpotlight(true)}
            onSelectCreator={openCreator}
            onOpenLiveFeedPwa={openLiveFeedPwa}
            onOpenSuggestChannel={() => setSuggestChannelOpen(true)}
            onBack={() => openTopic('all')}
          />
        ) : route.page === 'creator' ? (
          <CreatorHubPage
            creatorSlug={route.creatorSlug}
            onBackToLive={openLiveDirectory}
            onSelectTopic={(slug) => openTopic(slug)}
            onSelectCreator={openCreator}
          />
        ) : route.page === 'community' ? (
          <CommunityPage
            initialRoomSlug={route.roomSlug}
            onSelectRoomSlug={(slug) => openCommunity(slug)}
            onSelectTopic={(slug) => openTopic(slug)}
            onBack={() => openTopic('all')}
          />
        ) : route.page === 'watchParties' ? (
          <WatchPartyListPage />
        ) : route.page === 'watchParty' ? (
          <WatchPartyPage
            slug={route.slug}
            onBack={() => openTopic('all')}
          />
        ) : route.page === 'legal' ? (
          <LegalPage
            slug={route.slug}
            onBack={() => openTopic('all')}
            onNavigateLegal={openLegal}
          />
        ) : route.page === 'consume' ? (
          <ConsumePage
            itemId={route.itemId}
            initialItem={activePreviewItem?.id === route.itemId ? activePreviewItem : null}
            showXray={showXray}
            onBack={() => openTopic('all')}
            onSelectTopic={(slug) => openTopic(slug)}
            onConsumeItem={openContent}
            onNavigateLegal={openLegal}
          />
        ) : (
          <>
            {/* Topic Title Banner when viewing a specific topic */}
            {activeTopic && (
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E6DCD0] pb-4">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#B45309]">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: activeTopic.accentColor }}
                    />
                    Makerspace Channel
                  </div>
                  <h1 className="mt-1 font-editorial text-3xl font-bold text-[#1C1917]">
                    {activeTopic.name}
                  </h1>
                  <p className="mt-1 text-sm text-[#57534E] max-w-2xl">
                    {activeTopic.description}
                  </p>
                </div>
              </div>
            )}

            {/* Frontpage & Topic-Scoped Live Feed + Saved Channels Spotlight */}
            {!debouncedQuery && selectedFormat === 'all' && (
              <div id="benchcraft-live-spotlight">
                <ChannelSpotlightSection
                  data={spotlight}
                  topics={topics}
                  activeTopicSlug={activeTopic ? activeTopic.slug : 'all'}
                  initialVisibleCount={isFrontPage ? 4 : 8}
                  loading={loadingSpotlight}
                  refreshing={refreshingSpotlight}
                  onRefresh={() => void loadSpotlight(true)}
                  onOpenStudio={openStudio}
                  onOpenCreator={openCreator}
                  onOpenLiveDirectory={openLiveDirectory}
                  onOpenLiveFeedPwa={openLiveFeedPwa}
                  onOpenSuggestChannel={() => setSuggestChannelOpen(true)}
                />
              </div>
            )}

            {/* Cinematic Featured Hero Video + Editor's Bench Picks (Category pages) */}
            {showHero && feed && (
              <HeroSpotlight items={feed.items} onConsume={openContent} />
            )}

            
            {/* Front Page Section Header vs. Category Format Filter Bar */}
            {isFrontPage ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#E6DCD0] pb-3.5">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
                    High-Traffic Maker Wire
                  </div>
                  <h1 className="font-editorial text-xl sm:text-2xl font-bold text-[#1C1917]">
                    Current Maker News &amp; High-Traffic Videos
                  </h1>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    Fresh news, top craft press, and videos from leading makerspace sources — separate from your Spotlight channels above.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {FRONTPAGE_FILTERS.map((f) => {
                    const Icon = f.icon;
                    const active = selectedFormat === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setSelectedFormat(f.id);
                          setFrontpageVisibleCount(8);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1C1917] text-amber-200 shadow-2xs'
                            : 'border border-[#E5DACB] bg-white text-[#57534E] hover:border-[#B45309] hover:text-[#1C1917]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {FORMAT_FILTERS.map((f) => {
                    const Icon = f.icon;
                    const active = selectedFormat === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFormat(f.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1C1917] text-amber-200 shadow-2xs'
                            : 'border border-[#E5DACB] bg-white text-[#57534E] hover:border-[#B45309] hover:text-[#1C1917]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {f.label}
                      </button>
                    );
                  })}
                </div>
                {debouncedQuery && (
                  <div className="flex items-center gap-2 text-xs text-[#57534E]">
                    <span>
                      Showing results for <strong className="text-[#1C1917]">“{debouncedQuery}”</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="font-semibold text-[#B45309] hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            )}
            {isFrontPage && debouncedQuery && (
              <div className="flex items-center gap-2 text-xs text-[#57534E]">
                <span>
                  Showing results for <strong className="text-[#1C1917]">“{debouncedQuery}”</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="font-semibold text-[#B45309] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Consumer Feed Grid + Contextual Workshop Gear & Sponsors Sidebar */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              <div className="lg:col-span-8">
                {loadingFeed ? (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        className="h-72 animate-pulse rounded-2xl border border-[#E6DCD0] bg-white/70"
                      />
                    ))}
                  </div>
                ) : gridItems.length === 0 ? (
                  <div className="rounded-2xl border border-[#E6DCD0] bg-white p-12 text-center space-y-3">
                    <p className="font-editorial text-lg font-bold text-[#1C1917]">
                      No stories found for this filter
                    </p>
                    <p className="text-xs text-[#78716C]">
                      Try another makerspace format or clear your search term.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFormat('all');
                        setSearchQuery('');
                      }}
                      className="rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-semibold text-amber-300"
                    >
                      Show All Stories
                    </button>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {displayedGridItems.map((item) => (
                      <ContentCard
                        key={item.id}
                        item={item}
                        showXray={showXray}
                        onSelect={openContent}
                      />
                    ))}
                    </div>
                    {isFrontPage && !debouncedQuery && gridItems.length > displayedGridItems.length && (
                      <div className="flex justify-center pt-1">
                        <button
                          type="button"
                          onClick={() => setFrontpageVisibleCount((n) => n + 8)}
                          className="inline-flex items-center gap-2 rounded-full border border-[#DFD3C3] bg-white px-5 py-2.5 text-xs font-bold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] shadow-2xs transition-colors cursor-pointer"
                        >
                          Load More News &amp; Videos ({gridItems.length - displayedGridItems.length} more)
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Clean Consumer Right Rail: Topics & Quick Access */}
              <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-32">

                {!isFrontPage && trendingKeywords.length > 0 && (
                  <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] mb-3">
                      Explore Popular Techniques &amp; Tools
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {trendingKeywords.map((kw) => (
                        <button
                          key={kw}
                          type="button"
                          onClick={() => setSearchQuery(kw)}
                          className="rounded-full border border-[#E6DCD0] bg-[#FAF6F0] px-3 py-1 text-xs font-medium text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] transition-colors cursor-pointer"
                        >
                          {kw}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-[#DFD1BF] bg-gradient-to-br from-[#FFFDF9] to-[#F7EEE1] p-5 space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                    <Calculator className="h-3.5 w-3.5" />
                    Free Workshop Tools
                  </div>
                  <div className="font-editorial text-sm font-bold text-[#1C1917]">
                    All 4 Maker Tool Categories
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 text-xs">
                    {[
                      { tool: null as WorkshopToolId | null, href: '/tools', label: 'Calculators (Board Foot, Resin, Filament) →' },
                      { tool: 'cad' as WorkshopToolId, href: '/cad', label: '3D CAD Studio (Gridfinity, STL/3MF) →' },
                      { tool: 'sheet2d' as WorkshopToolId, href: '/cut', label: 'Cut & Cost Planning (2D/1D/Offcuts) →' },
                      { tool: 'boxespy' as WorkshopToolId, href: '/tools/boxes-py', label: 'Laser Tools (Boxes.py & Atomm Lab) →' },
                    ].map((t) => (
                      <a
                        key={t.href}
                        href={t.href}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                            e.preventDefault();
                            openTools(t.tool);
                          }
                        }}
                        className="rounded-xl border border-[#E6DCD0] bg-white px-3 py-2 font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] transition-colors"
                      >
                        {t.label}
                      </a>
                    ))}
                  </div>
                </div>

                {!isFrontPage && (
                  <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5 space-y-2.5">
                    <div className="font-editorial text-sm font-bold text-[#1C1917]">
                      Missing your craft?
                    </div>
                    <p className="text-xs text-[#57534E] leading-relaxed">
                      Request any makerspace hobby — pottery, blacksmithing, stained glass, leatherwork, robotics — and BenchCraft immediately builds a live video, book &amp; article hub for it.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTopicModalMode('add')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Create a Topic Channel
                    </button>
                  </div>
                )}
              </aside>
            </div>

            {/* Embedded Plain-English Homepage Quick Guide & FAQs */}
            <ComponentFaqPanel
              guideSlug="getting-started"
              title="Getting Around BenchCraft — Quick Guide & FAQs"
            />
          </>
        )}
      </main>

      {/* Clean Public Footer with Required Amazon Verbatim Disclosure & Trust Pages */}
      <footer className="mt-12 border-t border-[#E5DACB] bg-white/95 py-7 text-xs text-[#78716C] print:hidden">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5 max-w-2xl">
              <div className="font-semibold text-[#1C1917]">
                BenchCraft — The Ad-Supported Makerspace Media Network
              </div>
              {feed?.compliance.ftcDisclosureEnabled !== false && (
                <div className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[#57534E]">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>As an Amazon Associate I earn from qualifying purchases.</strong>{' '}
                    BenchCraft also participates in affiliate programs with NorthSky Supply &amp; Qidi Tech (via Awin) and Creality US (via CJ Affiliate). Purchases made through our links may earn us a commission at no extra cost to you.
                  </span>
                </div>
              )}
            </div>

            <nav aria-label="Footer legal and site links" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-semibold text-[#57534E]">
              <a
                href="/tools"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openTools(null);
                  }
                }}
                className="text-[#B45309] font-bold hover:underline"
              >
                All Workshop Tools
              </a>
              <a
                href="/cad"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openCadStudio();
                  }
                }}
                className="text-[#0F766E] hover:text-[#B45309]"
              >
                3D CAD
              </a>
              <a
                href="/cut"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openCutStudio('sheet2d');
                  }
                }}
                className="text-[#9A3412] hover:text-[#B45309]"
              >
                Cut &amp; Cost Planning
              </a>
              <a
                href="/tools/boxes-py"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openCutStudio('boxespy');
                  }
                }}
                className="text-[#7E22CE] hover:text-[#B45309]"
              >
                Laser Tools
              </a>
              <a
                href="/live-feed"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openLiveFeedPwa();
                  }
                }}
                className="hover:text-[#B45309]"
              >
                Live Feed App
              </a>
              <a
                href="/live"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openLiveDirectory();
                  }
                }}
                className="hover:text-[#B45309]"
              >
                Live &amp; Creators
              </a>
              <a
                href="/live?suggest=1"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    setSuggestChannelOpen(true);
                  }
                }}
                className="text-[#B45309] font-bold hover:underline"
              >
                Suggest a Channel
              </a>
              <a
                href="/community"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openCommunity('general');
                  }
                }}
                className="text-[#4752C4] hover:text-[#B45309]"
              >
                Community &amp; Discord
              </a>
              <a
                href="/community/events"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openCommunity('events');
                  }
                }}
                className="text-[#B45309] hover:underline"
              >
                Events Calendar
              </a>
              <a
                href="/about"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openLegal('about');
                  }
                }}
                className="hover:text-[#B45309]"
              >
                About
              </a>
              <a
                href="/contact"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openLegal('contact');
                  }
                }}
                className="hover:text-[#B45309]"
              >
                Contact
              </a>
              <a
                href="/privacy-policy"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openLegal('privacy-policy');
                  }
                }}
                className="hover:text-[#B45309]"
              >
                Privacy Policy
              </a>
              <a
                href="/affiliate-disclosure"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openLegal('affiliate-disclosure');
                  }
                }}
                className="hover:text-[#B45309]"
              >
                Affiliate Disclosure
              </a>
              <a
                href="/terms"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openLegal('terms');
                  }
                }}
                className="hover:text-[#B45309]"
              >
                Terms
              </a>
              <a href="/rss.xml" target="_blank" rel="noopener noreferrer" className="hover:text-[#B45309]">
                RSS Feed
              </a>
              <a href="/sitemap.xml" target="_blank" rel="noopener noreferrer" className="hover:text-[#B45309]">
                Sitemap
              </a>
              <a
                href="/studio"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    openStudio();
                  }
                }}
                className="text-[#1C1917] underline hover:text-[#B45309]"
              >
                Admin Studio →
              </a>
            </nav>
          </div>
        </div>
      </footer>

      {topicModalMode && (
        <AddTopicModal
          topics={topics}
          initialTab={topicModalMode}
          onClose={() => setTopicModalMode(null)}
          onCreated={handleTopicCreated}
          onDeleted={handleTopicDeleted}
          onOpenStudio={openStudio}
        />
      )}

      {suggestChannelOpen && (
        <SuggestChannelModal
          topics={topics}
          defaultTopicSlug={route.page === 'home' ? route.topicSlug : null}
          onClose={() => setSuggestChannelOpen(false)}
          onOpenCreator={openCreator}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md rounded-2xl border border-amber-400/40 bg-[#1C1917] px-4 py-3 text-xs font-medium text-amber-100 shadow-2xl flex items-center gap-2.5">
          <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
