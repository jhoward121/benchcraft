import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BadgeCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Tv,
  Unlink,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { getCreatorRouteSlug } from '../../../server/services/youtubeSpotlightUtils';
import { api } from '../../lib/api';
import type {
  ChannelSuggestion,
  CommunityMemberProfile,
  CreatorClaimRequest,
  SpotlightChannel,
  SpotlightFeedResponse,
  Topic,
} from '../../types';

interface SpotlightChannelsPanelProps {
  topics: Topic[];
}

export function SpotlightChannelsPanel({ topics }: SpotlightChannelsPanelProps) {
  const [data, setData] = useState<SpotlightFeedResponse | null>(null);
  const [claims, setClaims] = useState<CreatorClaimRequest[]>([]);
  const [suggestions, setSuggestions] = useState<ChannelSuggestion[]>([]);
  const [suggestionEdits, setSuggestionEdits] = useState<Record<number, { input: string; topicSlug: string }>>({});
  const [reviewingSuggestionId, setReviewingSuggestionId] = useState<number | null>(null);
  const [discordUsers, setDiscordUsers] = useState<CommunityMemberProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [channelInput, setChannelInput] = useState('');
  const [topicSlug, setTopicSlug] = useState('');
  const [channelSearch, setChannelSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reviewingClaimId, setReviewingClaimId] = useState<number | null>(null);
  const [linkingChannelId, setLinkingChannelId] = useState<number | null>(null);
  const [selectedDiscordId, setSelectedDiscordId] = useState('');
  const [manualDiscordId, setManualDiscordId] = useState('');
  const [manualDiscordHandle, setManualDiscordHandle] = useState('');
  const [savingLink, setSavingLink] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [res, claimsRes, suggRes] = await Promise.all([
        api.getStudioSpotlight(),
        api.getStudioCreatorClaims().catch(() => ({ claims: [], discordUsers: [] })),
        api.getStudioChannelSuggestions().catch(() => ({ suggestions: [] })),
      ]);
      setData(res);
      setClaims(claimsRes.claims || []);
      setDiscordUsers(claimsRes.discordUsers || []);
      setSuggestions(suggRes.suggestions || []);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to load spotlight channels',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!channelInput.trim() || adding) return;
    setAdding(true);
    setFeedback(null);
    try {
      const res = await api.addStudioSpotlightChannel({
        input: channelInput.trim(),
        topicSlug: topicSlug || null,
      });
      setChannelInput('');
      setFeedback({
        kind: 'ok',
        text: `Added "${res.channel.name}" — fetched ${res.sync.videosUpdated} videos (${res.sync.liveCount} live, ${res.sync.upcomingCount} scheduled).`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not add YouTube channel',
      });
    } finally {
      setAdding(false);
    }
  };

  const handleSyncAll = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await api.syncStudioSpotlightNow();
      setData(res);
      setFeedback({
        kind: 'ok',
        text: `Checked ${res.channelsChecked} saved channels: ${res.liveCount} live now, ${res.upcomingCount} scheduled, ${res.videosUpdated} videos refreshed.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Sync failed',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleEnabled = async (ch: SpotlightChannel) => {
    setBusyId(ch.id);
    setFeedback(null);
    try {
      await api.updateStudioSpotlightChannel(ch.id, { enabled: !ch.enabled });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not update channel',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (ch: SpotlightChannel) => {
    setBusyId(ch.id);
    setFeedback(null);
    try {
      await api.deleteStudioSpotlightChannel(ch.id);
      setFeedback({ kind: 'ok', text: `Removed "${ch.name}" from Spotlight channels.` });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not remove channel',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewClaim = async (claim: CreatorClaimRequest, action: 'approve' | 'reject') => {
    setReviewingClaimId(claim.id);
    setFeedback(null);
    try {
      await api.reviewStudioCreatorClaim(claim.id, { action });
      setFeedback({
        kind: 'ok',
        text:
          action === 'approve'
            ? `Approved ownership of "${claim.channelName || `Channel #${claim.channelRowId}`}" and linked Discord account ${claim.discordDisplayHandle} (${claim.discordUserId}).`
            : `Rejected ownership claim from ${claim.discordDisplayHandle}.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not review ownership claim',
      });
    } finally {
      setReviewingClaimId(null);
    }
  };

  const openLinkEditor = (ch: SpotlightChannel) => {
    if (linkingChannelId === ch.id) {
      setLinkingChannelId(null);
      return;
    }
    setLinkingChannelId(ch.id);
    setSelectedDiscordId('');
    setManualDiscordId('');
    setManualDiscordHandle('');
  };

  const handleSaveOwnerLink = async (ch: SpotlightChannel) => {
    const resolvedId = (manualDiscordId.trim() || selectedDiscordId.trim()).trim();
    if (!resolvedId) {
      setFeedback({ kind: 'err', text: 'Select a signed-in Discord member or enter a Discord User ID.' });
      return;
    }
    const matchedUser = discordUsers.find((u) => u.discordUserId === resolvedId);
    const resolvedHandle =
      manualDiscordHandle.trim() ||
      matchedUser?.displayHandle ||
      matchedUser?.discordUsername ||
      '';

    setSavingLink(true);
    setFeedback(null);
    try {
      const res = await api.linkStudioCreatorOwner(ch.id, {
        action: 'add',
        discordUserId: resolvedId,
        discordHandle: resolvedHandle || undefined,
      });
      setSelectedDiscordId('');
      setManualDiscordId('');
      setManualDiscordHandle('');
      setFeedback({
        kind: 'ok',
        text: `Added Discord owner ${resolvedHandle || resolvedId} to "${ch.name}" (${res.owners.length} verified owner${res.owners.length === 1 ? '' : 's'} linked).`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not link Discord account',
      });
    } finally {
      setSavingLink(false);
    }
  };

  const handleRemoveSingleOwner = async (ch: SpotlightChannel, discordUserId: string, handleLabel: string) => {
    setSavingLink(true);
    setFeedback(null);
    try {
      const res = await api.linkStudioCreatorOwner(ch.id, {
        action: 'remove',
        discordUserId,
      });
      setFeedback({
        kind: 'ok',
        text: `Removed ${handleLabel} from "${ch.name}" (${res.owners.length} verified owner${res.owners.length === 1 ? '' : 's'} remaining).`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not remove Discord owner',
      });
    } finally {
      setSavingLink(false);
    }
  };

  const handleUnlinkAllOwners = async (ch: SpotlightChannel) => {
    setSavingLink(true);
    setFeedback(null);
    try {
      await api.linkStudioCreatorOwner(ch.id, { action: 'clear', discordUserId: null });
      setLinkingChannelId(null);
      setFeedback({
        kind: 'ok',
        text: `Unlinked all Discord owners from "${ch.name}".`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not unlink Discord owners',
      });
    } finally {
      setSavingLink(false);
    }
  };

  const channels = data?.channels || [];
  const liveNow = data?.liveNow || [];
  const upcoming = data?.upcoming || [];

  const handleReviewSuggestion = async (sugg: ChannelSuggestion, action: 'approve' | 'reject') => {
    setReviewingSuggestionId(sugg.id);
    setFeedback(null);
    try {
      const edit = suggestionEdits[sugg.id];
      const res = await api.reviewStudioChannelSuggestion(sugg.id, {
        action,
        channelInput: edit ? edit.input : sugg.channelInput,
        topicSlug: edit ? (edit.topicSlug || null) : sugg.topicSlug,
      });
      setFeedback({
        kind: 'ok',
        text:
          action === 'approve'
            ? `Approved & added "${res.channel?.name || sugg.channelInput}" to BenchCraft (${res.sync?.videosUpdated ?? 0} videos synced).`
            : `Dismissed suggestion "${sugg.channelInput}".`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not review channel suggestion',
      });
    } finally {
      setReviewingSuggestionId(null);
    }
  };

  const handleDeleteSuggestion = async (id: number) => {
    setReviewingSuggestionId(id);
    setFeedback(null);
    try {
      await api.deleteStudioChannelSuggestion(id);
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not delete suggestion',
      });
    } finally {
      setReviewingSuggestionId(null);
    }
  };

  const pendingClaims = useMemo(() => claims.filter((c) => c.status === 'pending'), [claims]);
  const reviewedClaims = useMemo(() => claims.filter((c) => c.status !== 'pending').slice(0, 8), [claims]);
  const pendingSuggestions = useMemo(() => suggestions.filter((s) => s.status === 'pending'), [suggestions]);
  const reviewedSuggestions = useMemo(() => suggestions.filter((s) => s.status !== 'pending').slice(0, 8), [suggestions]);
  const verifiedCount = useMemo(
    () =>
      channels.filter((c) => Boolean((c.owners && c.owners.length > 0) || (c.ownerDiscordUserId && c.verifiedOwner)))
        .length,
    [channels]
  );

  const filteredChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        (ch.handle || '').toLowerCase().includes(q) ||
        (ch.channelId || '').toLowerCase().includes(q) ||
        (ch.ownerDiscordHandle || '').toLowerCase().includes(q) ||
        (ch.ownerDiscordUserId || '').toLowerCase().includes(q) ||
        (ch.owners || []).some(
          (o) => o.discordHandle.toLowerCase().includes(q) || o.discordUserId.toLowerCase().includes(q)
        )
    );
  }, [channels, channelSearch]);

  if (loading && !data) {
    return (
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-10 text-center text-xs text-[#78716C]">
        <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-[#B45309]" />
        Loading Spotlight Channels, Creator Profiles &amp; Ownership Claims...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Add Channel Form */}
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#B45309]">
              <Tv className="h-4 w-4" />
              Creator Profiles, Spotlight &amp; Live Monitor
            </div>
            <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
              Saved YouTube Channels, Ownership Claims &amp; Discord Linking
            </h2>
            <p className="text-xs text-[#57534E] max-w-2xl">
              Every saved channel automatically gets a public Crafter Profile at <code className="font-mono-tech">/creator/@handle</code>. Approve incoming ownership requests below or directly link any channel to a creator&apos;s Discord account so they can manage their own profile, contact details, local studio info, projects, and wall posts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              <BadgeCheck className="h-3.5 w-3.5" />
              {verifiedCount} Verified Owners
            </span>

            {pendingSuggestions.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-300 bg-orange-100 px-3 py-1.5 text-xs font-bold text-orange-950">
                <Plus className="h-3.5 w-3.5" />
                {pendingSuggestions.length} Channel Suggestion{pendingSuggestions.length === 1 ? '' : 's'}
              </span>
            )}

            {pendingClaims.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-950">
                <ShieldCheck className="h-3.5 w-3.5" />
                {pendingClaims.length} Pending Claim{pendingClaims.length === 1 ? '' : 's'}
              </span>
            )}

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                data?.youtubeApiConfigured
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              {data?.youtubeApiConfigured ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              {data?.youtubeApiConfigured
                ? 'YouTube Data API v3 Active'
                : 'RSS Mode (Add YOUTUBE_API_KEY for Viewer Counts)'}
            </span>

            <button
              type="button"
              onClick={() => void handleSyncAll()}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sync Channels &amp; Live Feed
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
              feedback.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleAddChannel} className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <label className="md:col-span-6 space-y-1 text-xs">
            <span className="font-semibold text-[#44403C]">
              YouTube Channel URL, @Handle, Channel ID, or Video URL
            </span>
            <input
              type="text"
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
              placeholder="e.g. https://www.youtube.com/@BourbonMoth or @SteveRamsey or UC..."
              className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF6F0]/60 px-3.5 py-2.5 text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
            />
          </label>

          <label className="md:col-span-3 space-y-1 text-xs">
            <span className="font-semibold text-[#44403C]">Category Tag (Optional)</span>
            <select
              value={topicSlug}
              onChange={(e) => setTopicSlug(e.target.value)}
              className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2.5 text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
            >
              <option value="">General Makerspace</option>
              {topics.map((t) => (
                <option key={t.id} value={t.slug}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <div className="md:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={adding || !channelInput.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-40 cursor-pointer"
            >
              {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Add Channel
            </button>
          </div>
        </form>
      </div>

      {/* Community-Suggested Channels Inbox */}
      <div
        className={`rounded-3xl border p-6 shadow-2xs space-y-4 ${
          pendingSuggestions.length > 0
            ? 'border-orange-300 bg-gradient-to-br from-[#FFFDF7] to-[#FFF7ED]'
            : 'border-[#E6DCD0] bg-white'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
              <Plus className="h-3.5 w-3.5" />
              Community Channel Suggestions Inbox
            </div>
            <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
              Suggested Maker Channels ({pendingSuggestions.length} Pending)
            </h3>
          </div>
          <span className="text-[11px] text-[#78716C]">
            Approving resolves the YouTube channel, adds it to Spotlight &amp; Creator Directory, and syncs its videos automatically.
          </span>
        </div>

        {pendingSuggestions.length === 0 ? (
          <p className="text-xs text-[#78716C]">
            No pending channel suggestions right now. Visitors can click <strong>Suggest a Channel</strong> on the front page Channel Spotlight, on <code className="font-mono-tech">/live</code>, or at <code className="font-mono-tech">/suggest-channel</code>.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingSuggestions.map((sugg) => {
              const busy = reviewingSuggestionId === sugg.id;
              const editVal = suggestionEdits[sugg.id] || {
                input: sugg.channelInput,
                topicSlug: sugg.topicSlug || '',
              };
              return (
                <div
                  key={sugg.id}
                  className="rounded-2xl border border-orange-200 bg-white p-4 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#1C1917] break-all">
                          {sugg.channelInput}
                        </span>
                        {sugg.isOwner && (
                          <span className="rounded-full bg-indigo-100 text-indigo-800 px-2 py-0.5 text-[10px] font-bold">
                            Channel Owner
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#78716C]">
                        {sugg.submittedBy && <span>Suggested by: <strong className="text-[#44403C]">{sugg.submittedBy}</strong></span>}
                        {sugg.contactInfo && <span>Contact: <strong className="text-[#44403C]">{sugg.contactInfo}</strong></span>}
                        <span>Submitted: {sugg.createdAt}</span>
                      </div>
                    </div>
                  </div>

                  {sugg.reason && (
                    <p className="rounded-xl bg-[#FAF6F0] px-3 py-2 text-xs text-[#44403C]">
                      &ldquo;{sugg.reason}&rdquo;
                    </p>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-end">
                    <div className="sm:col-span-5">
                      <label className="block text-[10px] font-bold uppercase text-[#78716C] mb-1">
                        YouTube URL or @Handle to Resolve
                      </label>
                      <input
                        type="text"
                        value={editVal.input}
                        onChange={(e) =>
                          setSuggestionEdits((prev) => ({
                            ...prev,
                            [sugg.id]: { ...editVal, input: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF6F0]/60 px-3 py-1.5 text-xs text-[#1C1917]"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-bold uppercase text-[#78716C] mb-1">
                        Topic Category
                      </label>
                      <select
                        value={editVal.topicSlug}
                        onChange={(e) =>
                          setSuggestionEdits((prev) => ({
                            ...prev,
                            [sugg.id]: { ...editVal, topicSlug: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="">General Makerspace</option>
                        {topics.map((t) => (
                          <option key={t.id} value={t.slug}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-4 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewSuggestion(sugg, 'approve')}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        Approve &amp; Add
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewSuggestion(sugg, 'reject')}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {reviewedSuggestions.length > 0 && (
          <div className="border-t border-[#EFE7DC] pt-3 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
              Recently Reviewed Suggestions
            </div>
            <div className="space-y-1">
              {reviewedSuggestions.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-xs text-[#57534E]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        s.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {s.status}
                    </span>
                    <span className="font-semibold text-[#1C1917] truncate">{s.channelInput}</span>
                    {s.submittedBy && <span className="text-[11px] text-[#78716C]">by {s.submittedBy}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSuggestion(s.id)}
                    className="text-stone-400 hover:text-red-600 cursor-pointer"
                    title="Delete record"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Creator Ownership Claim Requests Inbox */}
      <div
        className={`rounded-3xl border p-6 shadow-2xs space-y-4 ${
          pendingClaims.length > 0
            ? 'border-amber-300 bg-gradient-to-br from-[#FFFDF7] to-[#FFF7ED]'
            : 'border-[#E6DCD0] bg-white'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Creator Ownership Claims Inbox
            </div>
            <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
              Profile Claim Requests ({pendingClaims.length} Pending)
            </h3>
          </div>
          <span className="text-[11px] text-[#78716C]">
            Approving a claim adds the requester&apos;s Discord account as a verified owner/co-owner without removing existing owners.
          </span>
        </div>

        {pendingClaims.length === 0 ? (
          <p className="text-xs text-[#78716C]">
            No pending ownership requests right now. Creators can click <strong>Claim This Profile</strong> on any <code className="font-mono-tech">/creator/@handle</code> page after signing in with Discord, or you can directly link a Discord account to any channel in the roster below.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingClaims.map((claim) => {
              const busy = reviewingClaimId === claim.id;
              return (
                <div
                  key={claim.id}
                  className="rounded-2xl border border-amber-200 bg-white p-4 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {claim.discordAvatarUrl ? (
                        <img
                          src={claim.discordAvatarUrl}
                          alt={claim.discordDisplayHandle}
                          className="h-10 w-10 rounded-full object-cover border border-[#E6DCD0] shrink-0"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-900 shrink-0">
                          {claim.discordDisplayHandle.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-[#1C1917]">
                            {claim.discordDisplayHandle}
                          </span>
                          <span className="font-mono-tech text-[11px] text-[#78716C]">
                            @{claim.discordUsername} • ID: {claim.discordUserId}
                          </span>
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                            Pending Review
                          </span>
                        </div>
                        <div className="text-xs text-[#44403C]">
                          Requesting ownership of{' '}
                          <strong className="text-[#1C1917]">
                            {claim.channelName || `Channel #${claim.channelRowId}`}
                          </strong>
                          {claim.channelHandle && (
                            <span className="ml-1 font-mono-tech text-[11px] text-[#78716C]">
                              ({claim.channelHandle})
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#57534E]">
                          {claim.contactEmail && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="h-3 w-3 text-[#B45309]" />
                              {claim.contactEmail}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-2 py-0.5 font-mono-tech text-[11px] font-bold text-[#1C1917]">
                            Code: {claim.verificationCode}
                          </span>
                          <span>Submitted {new Date(claim.createdAt).toLocaleString()}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewClaim(claim, 'approve')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        Approve &amp; Link Discord
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewClaim(claim, 'reject')}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>

                  {claim.proofNote && (
                    <div className="rounded-xl border border-[#EFE6DA] bg-[#FAF6F0]/70 px-3.5 py-2.5 text-xs text-[#44403C]">
                      <span className="font-bold text-[#1C1917]">Verification Note: </span>
                      {claim.proofNote}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {reviewedClaims.length > 0 && (
          <div className="pt-2 border-t border-[#EFE6DA] space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
              Recent Claim Decisions
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {reviewedClaims.map((claim) => (
                <div
                  key={claim.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE6DA] bg-[#FAF6F0]/50 px-3 py-2 text-[11px]"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-bold text-[#1C1917]">{claim.channelName || `#${claim.channelRowId}`}</span>
                    <span className="text-[#78716C]"> → {claim.discordDisplayHandle}</span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase shrink-0 ${
                      claim.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {claim.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Live & Upcoming Broadcast Status */}
      {(liveNow.length > 0 || upcoming.length > 0) && (
        <div className="rounded-3xl border border-red-200 bg-gradient-to-r from-[#FFF5F5] to-[#FFFBEB] p-5 space-y-3">
          <div className="flex items-center gap-2 font-editorial text-base font-bold text-[#1C1917]">
            <Radio className="h-4 w-4 text-red-600" />
            Active &amp; Scheduled Livestreams ({liveNow.length} Live • {upcoming.length} Scheduled)
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[...liveNow, ...upcoming].map((st) => (
              <a
                key={st.videoId}
                href={st.watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 rounded-2xl border border-[#E6DCD0] bg-white p-3 hover:border-[#B45309] transition-colors"
              >
                <img
                  src={st.thumbnailUrl}
                  alt={st.title}
                  className="h-14 w-24 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase">
                    {st.liveStatus === 'live' ? (
                      <span className="rounded-full bg-red-600 px-2 py-0.5 text-white">LIVE NOW</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">
                        <CalendarClock className="h-3 w-3" />
                        Scheduled
                      </span>
                    )}
                    <span className="text-[#57534E] truncate">{st.channelName}</span>
                    {st.concurrentViewers !== null && (
                      <span className="inline-flex items-center gap-0.5 text-red-700">
                        <Users className="h-3 w-3" />
                        {st.concurrentViewers.toLocaleString()}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-bold text-[#1C1917] line-clamp-1">{st.title}</div>
                  {st.scheduledStartAt && st.liveStatus === 'upcoming' && (
                    <div className="text-[11px] text-[#78716C]">
                      Starts: {new Date(st.scheduledStartAt).toLocaleString()}
                    </div>
                  )}
                </div>
                <ExternalLink className="h-3.5 w-3.5 text-[#78716C] shrink-0" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Saved Channels Roster */}
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
              Saved Creator Channels ({filteredChannels.length}
              {channelSearch.trim() ? ` of ${channels.length}` : ''})
            </h3>
            {data?.lastSyncedAt && (
              <span className="text-xs text-[#78716C]">
                Last checked: {new Date(data.lastSyncedAt).toLocaleString()}
              </span>
            )}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8277]" />
            <input
              type="text"
              value={channelSearch}
              onChange={(e) => setChannelSearch(e.target.value)}
              placeholder="Filter channels or linked Discord..."
              className="w-full rounded-full border border-[#DFD3C3] bg-[#FAF6F0] py-1.5 pl-8 pr-7 text-xs focus:border-[#B45309] focus:bg-white focus:outline-none"
            />
            {channelSearch && (
              <button
                type="button"
                onClick={() => setChannelSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C8277] hover:text-[#1C1917] cursor-pointer"
                aria-label="Clear filter"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {channels.length === 0 ? (
          <p className="text-xs text-[#78716C]">
            No channels saved yet. Paste a YouTube channel URL or `@handle` above to populate your homepage Spotlight and Live Feed.
          </p>
        ) : (
          <div className="divide-y divide-[#F2EAE0]">
            {filteredChannels.map((ch) => {
              const busy = busyId === ch.id;
              const isLinking = linkingChannelId === ch.id;
              const profilePath = `/creator/${encodeURIComponent(getCreatorRouteSlug(ch))}`;
              const channelOwners =
                ch.owners && ch.owners.length > 0
                  ? ch.owners
                  : ch.ownerDiscordUserId
                    ? [
                        {
                          discordUserId: ch.ownerDiscordUserId,
                          discordHandle: ch.ownerDiscordHandle || ch.ownerDiscordUserId,
                        },
                      ]
                    : [];
              const hasOwner = channelOwners.length > 0;

              return (
                <div key={ch.id} className="py-3.5 text-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {ch.avatarUrl ? (
                        <img
                          src={ch.avatarUrl}
                          alt={ch.name}
                          className="h-10 w-10 rounded-full object-cover border border-[#E6DCD0] shrink-0"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-[#92400E] shrink-0">
                          {ch.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={profilePath}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-[#1C1917] hover:text-[#B45309] inline-flex items-center gap-1"
                            title="Open Crafter Profile"
                          >
                            {ch.name}
                            <ExternalLink className="h-3 w-3 opacity-60" />
                          </a>
                          {ch.handle && <span className="text-[#78716C]">{ch.handle}</span>}
                          {channelOwners.map((owner) => (
                            <span
                              key={owner.discordUserId}
                              title={`Discord User ID: ${owner.discordUserId}`}
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800"
                            >
                              <UserCheck className="h-3 w-3" />
                              Discord: {owner.discordHandle || owner.discordUserId}
                            </span>
                          ))}
                          {(ch.liveCount || 0) > 0 && (
                            <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              LIVE
                            </span>
                          )}
                          {(ch.upcomingCount || 0) > 0 && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              SCHEDULED
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#78716C]">
                          <span className="font-mono-tech">{ch.channelId}</span>
                          <span>• {ch.videoCount ?? 0} tracked videos</span>
                          {ch.topicSlug && <span>• #{ch.topicSlug}</span>}
                          <a
                            href={ch.channelUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#B45309] hover:underline"
                          >
                            YouTube
                          </a>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openLinkEditor(ch)}
                        className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                          hasOwner
                            ? 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                            : 'border-[#DFD3C3] bg-[#FAF6F0] text-[#44403C] hover:border-[#B45309] hover:text-[#B45309]'
                        }`}
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        {hasOwner ? `Manage Owners (${channelOwners.length})` : 'Link Discord'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleEnabled(ch)}
                        className={`rounded-xl px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                          ch.enabled
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                            : 'bg-stone-100 text-stone-600 border border-stone-200 hover:bg-stone-200'
                        }`}
                      >
                        {ch.enabled ? 'Active on Frontpage' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(ch)}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>

                  {/* Inline Multi-Owner Discord Linker */}
                  {isLinking && (
                    <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-indigo-950">
                          Manage Verified Discord Owners for &ldquo;{ch.name}&rdquo; ({channelOwners.length})
                        </div>
                        <button
                          type="button"
                          onClick={() => setLinkingChannelId(null)}
                          className="text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                          aria-label="Close Discord linker"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="text-[11px] text-[#44403C]">
                        Channels support multiple verified owners (co-hosts, studio partners, or managers). Every linked Discord account gets full self-service access to edit <code className="font-mono-tech">{profilePath}</code> and publish updates.
                      </p>

                      {channelOwners.length > 0 && (
                        <div className="space-y-1.5 rounded-xl border border-indigo-200/80 bg-white p-3">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-900">
                            Current Linked Owners ({channelOwners.length})
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {channelOwners.map((owner) => (
                              <span
                                key={owner.discordUserId}
                                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 pl-2.5 pr-1.5 py-1 text-[11px] font-bold text-emerald-900"
                              >
                                <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                                <span>{owner.discordHandle}</span>
                                <span className="font-mono-tech text-[10px] font-normal text-emerald-700">
                                  ({owner.discordUserId})
                                </span>
                                <button
                                  type="button"
                                  disabled={savingLink}
                                  onClick={() =>
                                    void handleRemoveSingleOwner(ch, owner.discordUserId, owner.discordHandle)
                                  }
                                  className="ml-0.5 rounded-full p-0.5 text-emerald-800 hover:bg-red-100 hover:text-red-700 cursor-pointer"
                                  title={`Remove ${owner.discordHandle}`}
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <label className="space-y-1">
                          <span className="block text-[11px] font-semibold text-[#44403C]">
                            Add Signed-In Discord Member ({discordUsers.length})
                          </span>
                          <select
                            value={selectedDiscordId}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSelectedDiscordId(val);
                              const u = discordUsers.find((item) => item.discordUserId === val);
                              if (u) {
                                setManualDiscordId(u.discordUserId);
                                setManualDiscordHandle(u.displayHandle || u.discordUsername);
                              }
                            }}
                            className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs text-[#1C1917] focus:border-indigo-500 focus:outline-none"
                          >
                            <option value="">-- Select registered Discord user --</option>
                            {discordUsers.map((u) => (
                              <option key={u.discordUserId} value={u.discordUserId}>
                                {u.displayHandle} (@{u.discordUsername}) — {u.discordUserId}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="space-y-1">
                          <span className="block text-[11px] font-semibold text-[#44403C]">
                            Discord User ID (Direct Input)
                          </span>
                          <input
                            type="text"
                            value={manualDiscordId}
                            onChange={(e) => setManualDiscordId(e.target.value)}
                            placeholder="e.g. 123456789012345678"
                            className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 font-mono-tech text-xs text-[#1C1917] focus:border-indigo-500 focus:outline-none"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="block text-[11px] font-semibold text-[#44403C]">
                            Display Handle Label (Optional)
                          </span>
                          <input
                            type="text"
                            value={manualDiscordHandle}
                            onChange={(e) => setManualDiscordHandle(e.target.value)}
                            placeholder="e.g. @CoHostMaker"
                            className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs text-[#1C1917] focus:border-indigo-500 focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={savingLink || (!manualDiscordId.trim() && !selectedDiscordId.trim())}
                          onClick={() => void handleSaveOwnerLink(ch)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-50 cursor-pointer"
                        >
                          {savingLink ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          Add Discord Owner
                        </button>
                        {hasOwner && (
                          <button
                            type="button"
                            disabled={savingLink}
                            onClick={() => void handleUnlinkAllOwners(ch)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            Unlink All Owners
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
