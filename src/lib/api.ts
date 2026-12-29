import type {
  AdCampaign,
  AffiliateOffer,
  AnalyticsResponse,
  AppSettings,
  AutomationRun,
  ChannelSuggestion,
  CommunityEvent,
  CommunityMemberProfile,
  CommunityMessage,
  CommunityRoom,
  ContentFeedResponse,
  ContentItem,
  CreatorChannelOwner,
  CreatorClaimRequest,
  CreatorHubResponse,
  CreatorPost,
  CreatorProfile,
  DiscordBridgeConfig,
  DiscordChannelOption,
  MakerEventCostLine,
  MakerEventType,
  SchedulerStatus,
  SiteStatusBanner,
  SpotlightChannel,
  SpotlightFeedResponse,
  Topic,
  WatchParty,
  WatchPartyChatMessage,
  WatchPartyDetail,
  WatchPartyVideo,
} from '../types';

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });
  // If Cloudflare Access (or an edge SSO proxy) intercepts an API call with a 302 login redirect,
  // trigger a full browser navigation to /studio so SSO sets the authorization cookie cleanly.
  if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/studio')) {
      window.location.assign('/studio');
    }
    throw new Error(
      'Cloudflare Access authentication required. Reload /studio directly in your browser to complete Zero Trust sign-in.'
    );
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export const api = {
  getTopics: () => apiFetch<{ topics: Topic[] }>('/api/topics'),

  createTopic: (payload: {
    name: string;
    description?: string;
    accentColor?: string;
    keywords?: string;
  }) =>
    apiFetch<{ topic: Topic; automationRun: AutomationRun }>('/api/topics', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTopic: (id: number, payload: Partial<Pick<Topic, 'autoCurate' | 'keywords' | 'newsQuery' | 'bookQuery'>>) =>
    apiFetch<{ topic: Topic }>(`/api/topics/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteTopic: (id: number) =>
    apiFetch<{
      ok: boolean;
      deletedId: number;
      deletedSlug: string;
      deletedName: string;
      deletedItemsCount: number;
    }>(`/api/topics/${id}`, {
      method: 'DELETE',
    }),

  getContent: (params?: { topic?: string; type?: string; q?: string; frontpage?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.topic && params.topic !== 'all') qs.set('topic', params.topic);
    if (params?.type && params.type !== 'all') qs.set('type', params.type);
    if (params?.q) qs.set('q', params.q);
    if (params?.frontpage) qs.set('frontpage', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<ContentFeedResponse>(`/api/content${suffix}`);
  },

  getContentDetail: (id: number) =>
    apiFetch<{
      item: ContentItem;
      related: ContentItem[];
      sidebarAds: AdCampaign[];
      compliance: { ftcDisclosureEnabled: boolean };
    }>(`/api/content/${id}`),

  getAffiliates: () => apiFetch<{ offers: AffiliateOffer[] }>('/api/affiliates'),

  autoMintAffiliates: () =>
    apiFetch<{ affiliatesMinted: number; matchesUpdated: number; notes: string[] }>(
      '/api/affiliates/auto-mint',
      { method: 'POST' }
    ),

  createAffiliate: (payload: {
    title: string;
    description?: string;
    merchant: string;
    searchQuery?: string;
    priceLabel?: string;
    commissionRate?: number;
    avgOrderValue?: number;
    topicId?: number | null;
    keywords?: string;
    matchScope?: 'specific' | 'topic_general';
  }) =>
    apiFetch<{ offer: AffiliateOffer }>('/api/affiliates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCampaigns: () => apiFetch<{ campaigns: AdCampaign[] }>('/api/campaigns'),

  createCampaign: (payload: {
    name: string;
    advertiser: string;
    adType: AdCampaign['adType'];
    network: string;
    slotType: AdCampaign['slotType'];
    headline: string;
    body: string;
    ctaText: string;
    badgeText: string;
    destinationUrl: string;
    topicId?: number | null;
    keywords?: string;
    matchScope: AdCampaign['matchScope'];
    pricingModel: AdCampaign['pricingModel'];
    rateUsd: number;
    dailyBudgetUsd: number;
  }) =>
    apiFetch<{ campaign: AdCampaign }>('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCampaign: (
    id: number,
    payload: { status?: AdCampaign['status']; weight?: number; dailyBudgetUsd?: number }
  ) =>
    apiFetch<{ campaign: AdCampaign }>(`/api/campaigns/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  optimizeAds: () =>
    apiFetch<{ optimizerActions: number; matchesUpdated: number; notes: string[] }>(
      '/api/ads/optimize',
      { method: 'POST' }
    ),

  trackAdEvent: (payload: {
    campaignId?: number;
    offerId?: number | null;
    contentItemId?: number | null;
    topicId?: number | null;
    eventType: 'impression' | 'click' | 'conversion';
    slotType?: string;
  }) =>
    apiFetch<{ ok: boolean; revenueDelta: number }>('/api/ads/track', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAutomationStatus: () =>
    apiFetch<{ scheduler: SchedulerStatus; runs: AutomationRun[] }>('/api/automation/status'),

  runAutomation: (topicId?: number) =>
    apiFetch<{ run: AutomationRun; scheduler: SchedulerStatus }>('/api/automation/run', {
      method: 'POST',
      body: JSON.stringify(topicId ? { topicId } : {}),
    }),

  getAnalytics: (days: number | 'all' = 30) =>
    apiFetch<AnalyticsResponse>(`/api/analytics?days=${encodeURIComponent(String(days))}`),

  resetAnalytics: () =>
    apiFetch<{ ok: boolean; resetAt: string; message: string }>('/api/analytics/reset', {
      method: 'POST',
    }),

  trackPageview: (payload: {
    path: string;
    referrer?: string;
    sessionId?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    viewport?: string;
    language?: string;
  }) => {
    try {
      void fetch('/api/analytics/pageview', {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    } catch {
      // ignore offline beacon failures
    }
  },

  getSettings: () => apiFetch<{ settings: AppSettings; scheduler: SchedulerStatus }>('/api/settings'),

  getSiteStatus: () => apiFetch<{ banner: SiteStatusBanner }>('/api/site-status'),

  getStudioSiteStatus: () => apiFetch<{ banner: SiteStatusBanner }>('/api/studio/site-status'),

  updateStudioSiteStatus: (payload: Partial<SiteStatusBanner>) =>
    apiFetch<{ ok: boolean; banner: SiteStatusBanner }>('/api/studio/site-status', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateSettings: (payload: Partial<AppSettings>) =>
    apiFetch<{ settings: AppSettings; refreshedLinks: number; scheduler: SchedulerStatus }>(
      '/api/settings',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  getAuthStatus: () =>
    apiFetch<{
      authRequired: boolean;
      authenticated: boolean;
      username: string | null;
      method: string;
    }>('/api/auth/status'),

  loginAdmin: (username: string, password: string) =>
    apiFetch<{ ok: boolean; authenticated: boolean; username: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  logoutAdmin: () =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  submitContact: (payload: {
    name: string;
    email: string;
    category: string;
    message: string;
  }) =>
    apiFetch<{ ok: boolean; message: string }>('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getComplianceReadiness: () =>
    apiFetch<{
      checks: Array<{
        id: string;
        label: string;
        status: 'pass' | 'warn';
        detail: string;
      }>;
    }>('/api/compliance/readiness'),

  // BenchCraft <-> Official Discord Server Community & OAuth2 APIs
  getCommunityAuthMe: () =>
    apiFetch<{
      authenticated: boolean;
      oauthConfigured: boolean;
      user: CommunityMemberProfile | null;
    }>('/api/community/auth/me'),

  updateCommunityProfile: (displayHandle: string) =>
    apiFetch<{ ok: boolean; user: CommunityMemberProfile; discordNickSynced: boolean }>(
      '/api/community/auth/profile',
      {
        method: 'PUT',
        body: JSON.stringify({ displayHandle }),
      }
    ),

  logoutCommunityMember: () =>
    apiFetch<{ ok: boolean }>('/api/community/auth/logout', { method: 'POST' }),

  getCommunityRooms: () =>
    apiFetch<{
      rooms: CommunityRoom[];
      bridge: DiscordBridgeConfig;
      currentMember: CommunityMemberProfile | null;
    }>('/api/community/rooms'),

  getCommunityMessages: (slug: string, forceSync = false) =>
    apiFetch<{
      room: CommunityRoom;
      bridge: DiscordBridgeConfig;
      messages: CommunityMessage[];
      canModerate: boolean;
      currentMember: CommunityMemberProfile | null;
      syncResult: { synced: boolean; inserted: number; error?: string };
    }>(`/api/community/rooms/${encodeURIComponent(slug)}/messages${forceSync ? '?sync=1' : ''}`),

  postCommunityMessage: (
    slug: string,
    payload: {
      authorName: string;
      content: string;
      images?: Array<{ filename: string; dataUrl: string }>;
    }
  ) =>
    apiFetch<{
      message: CommunityMessage;
      discordRelay: { sent: boolean; discordMessageId: string | null; method: string; error?: string };
    }>(`/api/community/rooms/${encodeURIComponent(slug)}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCommunityMessage: (id: number, alsoDiscord = false) =>
    apiFetch<{ ok: boolean; deletedId: number }>(
      `/api/community/messages/${id}${alsoDiscord ? '?discord=1' : ''}`,
      { method: 'DELETE' }
    ),

  getStudioDiscordOverview: () =>
    apiFetch<{
      bridge: DiscordBridgeConfig;
      rooms: CommunityRoom[];
      recentMessages: CommunityMessage[];
    }>('/api/studio/discord/overview'),

  saveStudioDiscordConfig: (
    payload: Partial<
      Pick<DiscordBridgeConfig, 'serverName' | 'guildId' | 'inviteUrl' | 'syncMode' | 'postingPolicy'>
    >
  ) =>
    apiFetch<{ bridge: DiscordBridgeConfig }>('/api/studio/discord/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  discoverStudioDiscordGuild: (guildId?: string) =>
    apiFetch<{
      ok: boolean;
      bridge: DiscordBridgeConfig;
      channels: DiscordChannelOption[];
    }>('/api/studio/discord/discover', {
      method: 'POST',
      body: JSON.stringify(guildId ? { guildId } : {}),
    }),

  updateStudioDiscordRoom: (
    id: number,
    payload: {
      name?: string;
      description?: string;
      discordChannelId?: string;
      discordChannelName?: string;
      discordWebhookUrl?: string;
      syncEnabled?: boolean;
    }
  ) =>
    apiFetch<{ room: CommunityRoom }>(`/api/studio/discord/rooms/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  autoCreateStudioDiscordWebhook: (id: number) =>
    apiFetch<{ ok: boolean; room: CommunityRoom }>(`/api/studio/discord/rooms/${id}/webhook`, {
      method: 'POST',
    }),

  testStudioDiscordRoom: (id: number) =>
    apiFetch<{
      ok: boolean;
      relay: { sent: boolean; discordMessageId: string | null; method: string };
    }>(`/api/studio/discord/rooms/${id}/test`, { method: 'POST' }),

  syncStudioDiscordNow: () =>
    apiFetch<{ ok: boolean; syncedRooms: number; newMessages: number; errors: string[] }>(
      '/api/studio/discord/sync',
      { method: 'POST' }
    ),

  alignStudioDiscordChannels: () =>
    apiFetch<{
      ok: boolean;
      dbSync: { updated: number; created: number; removed: number };
      discordRenamed: number;
      discordCreated: number;
      missingManageChannelsPermission: boolean;
      actions: string[];
      warnings: string[];
      rooms: CommunityRoom[];
    }>('/api/studio/discord/align-channels', { method: 'POST' }),

  // US & Canada Maker Vendor Events Calendar APIs
  getCommunityEvents: (params?: {
    country?: 'US' | 'CA' | '';
    category?: string;
    q?: string;
    month?: string;
    maxFee?: string;
    includePending?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.country) qs.set('country', params.country);
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.q) qs.set('q', params.q);
    if (params?.month) qs.set('month', params.month);
    if (params?.maxFee) qs.set('maxFee', params.maxFee);
    if (params?.includePending) qs.set('includePending', '1');
    const qstr = qs.toString();
    return apiFetch<{
      events: CommunityEvent[];
      summary: { totalApproved: number; usCount: number; caCount: number; pendingCount: number };
      canModerate: boolean;
      currentMember: CommunityMemberProfile | null;
    }>(`/api/community/events${qstr ? `?${qstr}` : ''}`);
  },

  submitCommunityEvent: (payload: {
    name: string;
    organizer?: string;
    description?: string;
    startDate: string;
    endDate?: string;
    dateConfirmed?: boolean;
    applicationDeadline?: string;
    venue?: string;
    city: string;
    stateProvince: string;
    country: 'US' | 'CA';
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
    websiteUrl: string;
    vendorApplyUrl?: string;
  }) =>
    apiFetch<{ event: CommunityEvent; message: string }>('/api/community/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCommunityEvent: (id: number) =>
    apiFetch<{ ok: boolean; deletedId: number }>(`/api/community/events/${id}`, {
      method: 'DELETE',
    }),

  updateStudioEvent: (id: number, payload: { status?: 'approved' | 'pending'; dateConfirmed?: boolean }) =>
    apiFetch<{ event: CommunityEvent }>(`/api/studio/events/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteStudioEvent: (id: number) =>
    apiFetch<{ ok: boolean; deletedId: number }>(`/api/studio/events/${id}`, { method: 'DELETE' }),

  // Saved Creator Channels, Homepage Spotlight & Live / Scheduled Feed APIs
  getSpotlight: (refresh = false) =>
    apiFetch<SpotlightFeedResponse>(`/api/spotlight${refresh ? '?refresh=1' : ''}`),

  getCreatorHub: (slug: string) =>
    apiFetch<CreatorHubResponse>(`/api/creators/${encodeURIComponent(slug)}`),

  requestCreatorClaim: (slug: string, payload: { contactEmail?: string; proofNote?: string }) =>
    apiFetch<{ claim: CreatorClaimRequest; message: string }>(
      `/api/creators/${encodeURIComponent(slug)}/claim`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  updateCreatorProfile: (slug: string, payload: Partial<CreatorProfile>) =>
    apiFetch<{ ok: boolean; profile: CreatorProfile }>(
      `/api/creators/${encodeURIComponent(slug)}/profile`,
      { method: 'PUT', body: JSON.stringify(payload) }
    ),

  createCreatorPost: (
    slug: string,
    payload: {
      postType?: 'update' | 'project' | 'event' | 'for_sale';
      title?: string;
      content: string;
      imageUrl?: string;
      linkUrl?: string;
    }
  ) =>
    apiFetch<{ post: CreatorPost }>(`/api/creators/${encodeURIComponent(slug)}/posts`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCreatorPost: (slug: string, postId: number) =>
    apiFetch<{ ok: boolean; deletedId: number }>(
      `/api/creators/${encodeURIComponent(slug)}/posts/${postId}`,
      { method: 'DELETE' }
    ),

  getStudioCreatorClaims: () =>
    apiFetch<{
      claims: CreatorClaimRequest[];
      discordUsers: CommunityMemberProfile[];
    }>('/api/studio/creator-claims'),

  reviewStudioCreatorClaim: (
    id: number,
    payload: { action: 'approve' | 'reject'; adminNote?: string }
  ) =>
    apiFetch<{ ok: boolean; claim: CreatorClaimRequest }>(
      `/api/studio/creator-claims/${id}/review`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  linkStudioCreatorOwner: (
    channelId: number,
    payload: {
      discordUserId: string | null;
      discordHandle?: string;
      action?: 'add' | 'remove' | 'clear';
    }
  ) =>
    apiFetch<{
      ok: boolean;
      channelRowId: number;
      owners: CreatorChannelOwner[];
      ownerDiscordUserId: string | null;
      ownerDiscordHandle: string | null;
      verifiedOwner: boolean;
    }>(`/api/studio/spotlight/channels/${channelId}/owner`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getToolGear: (toolSlug: string) =>
    apiFetch<{ campaigns: AdCampaign[] }>(`/api/tools/${encodeURIComponent(toolSlug)}/gear`),

  getStudioSpotlight: () => apiFetch<SpotlightFeedResponse>('/api/studio/spotlight'),

  addStudioSpotlightChannel: (payload: { input: string; topicSlug?: string | null }) =>
    apiFetch<{
      channel: SpotlightChannel;
      sync: {
        channelsChecked: number;
        videosUpdated: number;
        liveCount: number;
        upcomingCount: number;
      };
    }>('/api/studio/spotlight/channels', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStudioSpotlightChannel: (
    id: number,
    payload: { enabled?: boolean; name?: string; topicSlug?: string | null }
  ) =>
    apiFetch<{ channel: SpotlightChannel }>(`/api/studio/spotlight/channels/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteStudioSpotlightChannel: (id: number) =>
    apiFetch<{ ok: boolean; deletedId: number }>(`/api/studio/spotlight/channels/${id}`, {
      method: 'DELETE',
    }),

  syncStudioSpotlightNow: () =>
    apiFetch<
      SpotlightFeedResponse & {
        ok: boolean;
        channelsChecked: number;
        videosUpdated: number;
        liveCount: number;
        upcomingCount: number;
      }
    >('/api/studio/spotlight/sync', { method: 'POST' }),

  suggestSpotlightChannel: (payload: {
    channelInput: string;
    topicSlug?: string | null;
    submittedBy?: string;
    contactInfo?: string;
    isOwner?: boolean;
    reason?: string;
  }) =>
    apiFetch<{
      ok: boolean;
      alreadyTracked: boolean;
      message: string;
      suggestion?: ChannelSuggestion;
      existingChannel?: {
        id: number;
        name: string;
        handle: string;
        routeSlug: string;
      };
    }>('/api/spotlight/suggestions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getStudioChannelSuggestions: () =>
    apiFetch<{ suggestions: ChannelSuggestion[] }>('/api/studio/spotlight/suggestions'),

  reviewStudioChannelSuggestion: (
    id: number,
    payload: {
      action: 'approve' | 'reject';
      channelInput?: string;
      topicSlug?: string | null;
      adminNote?: string;
    }
  ) =>
    apiFetch<{
      ok: boolean;
      suggestion: ChannelSuggestion;
      channel?: SpotlightChannel;
      sync?: {
        channelsChecked: number;
        videosUpdated: number;
        liveCount: number;
        upcomingCount: number;
      };
    }>(`/api/studio/spotlight/suggestions/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteStudioChannelSuggestion: (id: number) =>
    apiFetch<{ ok: boolean; deletedId: number }>(`/api/studio/spotlight/suggestions/${id}`, {
      method: 'DELETE',
    }),

  // ========================================================================
  // Watch Party APIs
  // ========================================================================
  getWatchParties: () =>
    apiFetch<{ watchParties: WatchParty[] }>('/api/watch-parties'),

  getWatchParty: (slug: string, forceSync = false) =>
    apiFetch<WatchPartyDetail>(
      `/api/watch-parties/${encodeURIComponent(slug)}${forceSync ? '?sync=1' : ''}`
    ),

  getWatchPartyChat: (slug: string) =>
    apiFetch<{ messages: WatchPartyChatMessage[] }>(
      `/api/watch-parties/${encodeURIComponent(slug)}/chat`
    ),

  postWatchPartyChat: (
    slug: string,
    payload: { authorName?: string; content: string; authorDiscordId?: string }
  ) =>
    apiFetch<{ message: WatchPartyChatMessage }>(
      `/api/watch-parties/${encodeURIComponent(slug)}/chat`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  createWatchParty: (payload: {
    name: string;
    description?: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
    discordVoiceChannelId?: string;
    discordVoiceChannelName?: string;
    discordTextChannelId?: string;
    discordTextChannelName?: string;
    createdByDiscordId?: string;
  }) =>
    apiFetch<{ watchParty: WatchParty }>('/api/watch-parties', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  startWatchParty: (slug: string) =>
    apiFetch<{ watchParty: WatchParty }>(
      `/api/watch-parties/${encodeURIComponent(slug)}/start`,
      { method: 'POST' }
    ),

  endWatchParty: (slug: string) =>
    apiFetch<{ watchParty: WatchParty }>(
      `/api/watch-parties/${encodeURIComponent(slug)}/end`,
      { method: 'POST' }
    ),

  advanceWatchPartyVideo: (slug: string) =>
    apiFetch<{ currentVideo: WatchPartyVideo | null; nextVideo: WatchPartyVideo | null }>(
      `/api/watch-parties/${encodeURIComponent(slug)}/next-video`,
      { method: 'POST' }
    ),

  getStudioWatchParties: () =>
    apiFetch<{
      watchParties: Array<WatchParty & { queuedVideos: number }>;
      scheduler: { isRunning: boolean; nextCheckAt: string | null };
    }>('/api/studio/watch-parties'),
};
