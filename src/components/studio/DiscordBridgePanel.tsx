import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Hash,
  Link2,
  Loader2,
  MessageSquare,
  Radio,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { api } from '../../lib/api';
import type {
  CommunityMessage,
  CommunityRoom,
  DiscordBridgeConfig,
  DiscordChannelOption,
} from '../../types';

interface RoomDraft {
  discordChannelId: string;
  discordChannelName: string;
  discordWebhookUrl: string;
  syncEnabled: boolean;
}

export function DiscordBridgePanel() {
  const [bridge, setBridge] = useState<DiscordBridgeConfig | null>(null);
  const [rooms, setRooms] = useState<CommunityRoom[]>([]);
  const [recentMessages, setRecentMessages] = useState<CommunityMessage[]>([]);
  const [discoveredChannels, setDiscoveredChannels] = useState<DiscordChannelOption[]>([]);
  const [roomDrafts, setRoomDrafts] = useState<Record<number, RoomDraft>>({});

  const [serverName, setServerName] = useState('BenchCraft Makerspace');
  const [guildId, setGuildId] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');
  const [syncMode, setSyncMode] = useState<DiscordBridgeConfig['syncMode']>('bidirectional');
  const [postingPolicy, setPostingPolicy] =
    useState<DiscordBridgeConfig['postingPolicy']>('public_nickname');

  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [aligningChannels, setAligningChannels] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string[] | null>(null);
  const [busyRoomId, setBusyRoomId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getStudioDiscordOverview();
      setBridge(res.bridge);
      setRooms(res.rooms);
      setRecentMessages(res.recentMessages);
      setServerName(res.bridge.serverName);
      setGuildId(res.bridge.guildId);
      setInviteUrl(res.bridge.inviteUrl);
      setSyncMode(res.bridge.syncMode);
      setPostingPolicy(res.bridge.postingPolicy);

      const drafts: Record<number, RoomDraft> = {};
      for (const r of res.rooms) {
        drafts[r.id] = {
          discordChannelId: r.discordChannelId || '',
          discordChannelName: r.discordChannelName || '',
          discordWebhookUrl: r.discordWebhookUrl || '',
          syncEnabled: r.syncEnabled,
        };
      }
      setRoomDrafts(drafts);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to load Discord Bridge settings',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    setFeedback(null);
    try {
      const res = await api.saveStudioDiscordConfig({
        serverName,
        guildId,
        inviteUrl,
        syncMode,
        postingPolicy,
      });
      setBridge(res.bridge);
      setFeedback({ kind: 'ok', text: 'Saved BenchCraft Discord server configuration.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save configuration',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDiscover = async () => {
    setDiscovering(true);
    setFeedback(null);
    try {
      const res = await api.discoverStudioDiscordGuild(guildId);
      setBridge(res.bridge);
      setServerName(res.bridge.serverName);
      setDiscoveredChannels(res.channels);
      setFeedback({
        kind: 'ok',
        text: `Connected to "${res.bridge.serverName}" as @${res.bridge.botUsername} — found ${res.channels.length} text channels.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Discord channel discovery failed',
      });
    } finally {
      setDiscovering(false);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setFeedback(null);
    try {
      const res = await api.syncStudioDiscordNow();
      setFeedback({
        kind: res.errors.length > 0 ? 'err' : 'ok',
        text:
          res.errors.length > 0
            ? `Synced ${res.syncedRooms} rooms (+${res.newMessages} messages). Notes: ${res.errors.join(' | ')}`
            : `Synced ${res.syncedRooms} linked Discord channels — pulled ${res.newMessages} new messages.`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Sync failed',
      });
    } finally {
      setSyncingAll(false);
    }
  };

  const handleAlignToCategories = async () => {
    setAligningChannels(true);
    setFeedback(null);
    setPermissionNotice(null);
    try {
      const res = await api.alignStudioDiscordChannels();
      setRooms(res.rooms);
      const summaryParts = [
        `Aligned BenchCraft rooms to categories (${res.dbSync.updated} updated, ${res.dbSync.created} created, ${res.dbSync.removed} retired).`,
      ];
      if (res.discordRenamed > 0 || res.discordCreated > 0) {
        summaryParts.push(
          `Discord server updated: ${res.discordRenamed} renamed, ${res.discordCreated} created.`
        );
      }
      if (res.missingManageChannelsPermission) {
        setPermissionNotice(res.warnings);
        setFeedback({
          kind: 'err',
          text: `${summaryParts.join(' ')} Discord returned 403 Missing Permissions — grant "Manage Channels" to your Benchcraft Bridge bot role in Discord (or rename the 5 channels below) and click again.`,
        });
      } else {
        setFeedback({
          kind: res.warnings.length > 0 ? 'err' : 'ok',
          text:
            res.warnings.length > 0
              ? `${summaryParts.join(' ')} Notes: ${res.warnings.join(' | ')}`
              : summaryParts.join(' '),
        });
      }
      await loadOverview();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Room & Discord channel alignment failed',
      });
    } finally {
      setAligningChannels(false);
    }
  };

  const updateDraft = (roomId: number, patch: Partial<RoomDraft>) => {
    setRoomDrafts((prev) => ({
      ...prev,
      [roomId]: {
        ...(prev[roomId] || {
          discordChannelId: '',
          discordChannelName: '',
          discordWebhookUrl: '',
          syncEnabled: true,
        }),
        ...patch,
      },
    }));
  };

  const handleSaveRoom = async (roomId: number) => {
    const d = roomDrafts[roomId];
    if (!d) return;
    setBusyRoomId(roomId);
    setFeedback(null);
    try {
      const res = await api.updateStudioDiscordRoom(roomId, d);
      setRooms((prev) => prev.map((r) => (r.id === roomId ? res.room : r)));
      setFeedback({ kind: 'ok', text: `Saved Discord mapping for ${res.room.name}.` });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to update room' });
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleAutoWebhook = async (roomId: number) => {
    const d = roomDrafts[roomId];
    if (!d?.discordChannelId) {
      setFeedback({ kind: 'err', text: 'Select or enter a Discord Channel ID for this room first, then save.' });
      return;
    }
    setBusyRoomId(roomId);
    setFeedback(null);
    try {
      // Save the selected channel ID first, then auto-create the webhook via Discord Bot API
      await api.updateStudioDiscordRoom(roomId, d);
      const res = await api.autoCreateStudioDiscordWebhook(roomId);
      setRooms((prev) => prev.map((r) => (r.id === roomId ? res.room : r)));
      updateDraft(roomId, { discordWebhookUrl: res.room.discordWebhookUrl || '' });
      setFeedback({
        kind: 'ok',
        text: `Auto-configured BenchCraft Bridge webhook for ${res.room.name}!`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not auto-create webhook',
      });
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleTestRoom = async (roomId: number) => {
    setBusyRoomId(roomId);
    setFeedback(null);
    try {
      const d = roomDrafts[roomId];
      if (d) await api.updateStudioDiscordRoom(roomId, d);
      const res = await api.testStudioDiscordRoom(roomId);
      setFeedback({
        kind: 'ok',
        text: `Test message sent to Discord via ${res.relay.method} (Discord ID: ${res.relay.discordMessageId || 'sent'}).`,
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Test send failed' });
    } finally {
      setBusyRoomId(null);
    }
  };

  const handleDeleteMsg = async (msg: CommunityMessage, alsoDiscord: boolean) => {
    try {
      await api.deleteCommunityMessage(msg.id, alsoDiscord);
      setRecentMessages((prev) => prev.filter((m) => m.id !== msg.id));
      setFeedback({
        kind: 'ok',
        text: alsoDiscord ? 'Deleted message from BenchCraft and Discord.' : 'Deleted message from BenchCraft.',
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Delete failed' });
    }
  };

  if (loading) {
    return (
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-10 text-center text-xs text-[#78716C]">
        <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-[#B45309]" />
        Loading BenchCraft Discord Bridge...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#5865F2]">
              <MessageSquare className="h-4 w-4" />
              Official BenchCraft.cloud Discord Bridge
            </div>
            <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
              Bidirectional Website ↔ Discord Server Sync
            </h2>
            <p className="text-xs text-[#57534E] max-w-2xl">
              Connect your official BenchCraft Discord server once, map rooms to Discord channels, and every conversation flows both ways automatically with loop prevention and attachment previews.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                bridge?.botConfigured
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              {bridge?.botConfigured ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              {bridge?.botConfigured
                ? `Bot Token Active${bridge.botUsername ? ` (@${bridge.botUsername})` : ''}`
                : 'DISCORD_BOT_TOKEN Missing'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                bridge?.oauthConfigured
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              {bridge?.oauthConfigured ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              {bridge?.oauthConfigured
                ? 'Discord OAuth Login Active'
                : 'Discord OAuth Secrets Missing'}
            </span>

            <button
              type="button"
              onClick={() => void handleAlignToCategories()}
              disabled={aligningChannels}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-900 hover:bg-[#5865F2] hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
              title="Align BenchCraft community rooms and linked Discord channels to match your active categories"
            >
              <Sparkles className={`h-3.5 w-3.5 ${aligningChannels ? 'animate-spin' : ''}`} />
              {aligningChannels ? 'Aligning...' : 'Re-align Rooms & Discord to Categories'}
            </button>

            <button
              type="button"
              onClick={() => void handleSyncAll()}
              disabled={syncingAll || !bridge?.botConfigured}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
              Sync All Channels Now
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-medium space-y-2 ${
              feedback.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <div>{feedback.text}</div>
            {permissionNotice && permissionNotice.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-950 space-y-1">
                <div className="font-bold">How to let Benchcraft Bridge rename Discord channels automatically:</div>
                <div>
                  1. Open Discord → <strong>Server Settings → Roles → Benchcraft Bridge</strong> → turn ON{' '}
                  <strong>Manage Channels</strong> and save.
                </div>
                <div>
                  2. Click <strong>Re-align Rooms &amp; Discord to Categories</strong> above again (all existing channel IDs &amp; webhooks stay connected automatically!).
                </div>
              </div>
            )}
          </div>
        )}

        {/* Server Settings Form */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 pt-2">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-[#44403C]">Discord Server Name</span>
            <input
              type="text"
              value={serverName}
              onChange={(e) => setServerName(e.target.value)}
              placeholder="BenchCraft Makerspace"
              className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF6F0]/50 px-3 py-2 text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-[#44403C]">Discord Server (Guild) ID</span>
            <input
              type="text"
              value={guildId}
              onChange={(e) => setGuildId(e.target.value)}
              placeholder="Right-click server icon -> Copy Server ID"
              className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF6F0]/50 px-3 py-2 font-mono-tech text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-[#44403C]">Permanent Invite URL</span>
            <input
              type="url"
              value={inviteUrl}
              onChange={(e) => setInviteUrl(e.target.value)}
              placeholder="https://discord.gg/your-benchcraft-invite"
              className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF6F0]/50 px-3 py-2 text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-[#44403C]">Bridge Direction</span>
            <select
              value={syncMode}
              onChange={(e) => setSyncMode(e.target.value as DiscordBridgeConfig['syncMode'])}
              className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
            >
              <option value="bidirectional">Bidirectional (Website ↔ Discord)</option>
              <option value="outbound_only">Outbound Only (Website → Discord)</option>
              <option value="disabled">Disabled (Website Chat Only)</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-[#44403C]">Website Posting Policy</span>
            <select
              value={postingPolicy}
              onChange={(e) =>
                setPostingPolicy(e.target.value as DiscordBridgeConfig['postingPolicy'])
              }
              className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
            >
              <option value="discord_oauth_only">Sign in with Discord Required (Recommended)</option>
              <option value="public_nickname">Discord Login + Guest Handles Allowed</option>
              <option value="owner_only">Moderators Only (Read-Only on Web)</option>
            </select>
          </label>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => void handleSaveConfig()}
              disabled={savingConfig}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#B45309] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-50 cursor-pointer"
            >
              {savingConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Settings
            </button>
            <button
              type="button"
              onClick={() => void handleDiscover()}
              disabled={discovering || !bridge?.botConfigured}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#5865F2] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#4752C4] disabled:opacity-40 cursor-pointer"
            >
              {discovering ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Discover Channels
            </button>
          </div>
        </div>
      </div>

      {/* Room-to-Channel Mapping Table */}
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
              Room ↔ Discord Channel Mappings
            </h3>
            <p className="text-xs text-[#57534E]">
              Map each BenchCraft Community room to a text channel in your BenchCraft Discord server. Use <strong>Auto-Webhook</strong> so website messages appear with each maker&apos;s handle.
            </p>
          </div>
          {discoveredChannels.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800">
              <Radio className="h-3.5 w-3.5" />
              {discoveredChannels.length} Discord channels loaded
            </span>
          )}
        </div>

        <div className="space-y-3">
          {rooms.map((room) => {
            const draft = roomDrafts[room.id] || {
              discordChannelId: room.discordChannelId,
              discordChannelName: room.discordChannelName,
              discordWebhookUrl: room.discordWebhookUrl || '',
              syncEnabled: room.syncEnabled,
            };
            const busy = busyRoomId === room.id;

            return (
              <div
                key={room.id}
                className="rounded-2xl border border-[#ECE2D5] bg-[#FCF9F4] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: room.accentColor }}
                    />
                    <span className="font-editorial text-sm font-bold text-[#1C1917]">
                      {room.name}
                    </span>
                    <span className="font-mono-tech text-[11px] text-[#78716C]">
                      /community/{room.slug}
                    </span>
                    {room.isConnected && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        Bridged
                      </span>
                    )}
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#44403C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.syncEnabled}
                      onChange={(e) => updateDraft(room.id, { syncEnabled: e.target.checked })}
                      className="rounded accent-[#B45309]"
                    />
                    Sync Enabled
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                  {discoveredChannels.length > 0 ? (
                    <label className="md:col-span-4 space-y-1 text-[11px]">
                      <span className="font-semibold text-[#57534E]">Discord Text Channel</span>
                      <select
                        value={draft.discordChannelId}
                        onChange={(e) => {
                          const ch = discoveredChannels.find((c) => c.id === e.target.value);
                          updateDraft(room.id, {
                            discordChannelId: e.target.value,
                            discordChannelName: ch ? ch.name : draft.discordChannelName,
                          });
                        }}
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-2 text-xs text-[#1C1917]"
                      >
                        <option value="">— Not linked —</option>
                        {discoveredChannels.map((c) => (
                          <option key={c.id} value={c.id}>
                            #{c.name} ({c.id})
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <>
                      <label className="md:col-span-3 space-y-1 text-[11px]">
                        <span className="font-semibold text-[#57534E]">Discord Channel ID</span>
                        <input
                          type="text"
                          value={draft.discordChannelId}
                          onChange={(e) =>
                            updateDraft(room.id, { discordChannelId: e.target.value })
                          }
                          placeholder="e.g. 123456789012345678"
                          className="w-full rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-2 font-mono-tech text-xs text-[#1C1917]"
                        />
                      </label>
                      <label className="md:col-span-2 space-y-1 text-[11px]">
                        <span className="font-semibold text-[#57534E]">Channel Label</span>
                        <div className="relative">
                          <Hash className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#8C8277]" />
                          <input
                            type="text"
                            value={draft.discordChannelName}
                            onChange={(e) =>
                              updateDraft(room.id, { discordChannelName: e.target.value })
                            }
                            placeholder={room.slug}
                            className="w-full rounded-xl border border-[#DFD3C3] bg-white pl-7 pr-2.5 py-2 text-xs text-[#1C1917]"
                          />
                        </div>
                      </label>
                    </>
                  )}

                  <label
                    className={`${
                      discoveredChannels.length > 0 ? 'md:col-span-4' : 'md:col-span-4'
                    } space-y-1 text-[11px]`}
                  >
                    <span className="font-semibold text-[#57534E]">
                      Channel Webhook URL (Optional — preferred for clean usernames)
                    </span>
                    <input
                      type="password"
                      value={draft.discordWebhookUrl}
                      onChange={(e) =>
                        updateDraft(room.id, { discordWebhookUrl: e.target.value })
                      }
                      placeholder="https://discord.com/api/webhooks/..."
                      className="w-full rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-2 font-mono-tech text-xs text-[#1C1917]"
                    />
                  </label>

                  <div className="md:col-span-3 flex flex-wrap items-end gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveRoom(room.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1C1917] px-3 py-2 text-[11px] font-bold text-amber-300 hover:bg-[#B45309] hover:text-white disabled:opacity-40 cursor-pointer"
                    >
                      <Save className="h-3 w-3" />
                      Save
                    </button>
                    <button
                      type="button"
                      disabled={busy || !bridge?.botConfigured || !draft.discordChannelId}
                      onClick={() => void handleAutoWebhook(room.id)}
                      title="Automatically create a BenchCraft Bridge webhook in this Discord channel"
                      className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100 disabled:opacity-40 cursor-pointer"
                    >
                      <Wand2 className="h-3 w-3" />
                      Auto-Webhook
                    </button>
                    <button
                      type="button"
                      disabled={busy || (!draft.discordWebhookUrl && !draft.discordChannelId)}
                      onClick={() => void handleTestRoom(room.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-2 text-[11px] font-semibold text-[#44403C] hover:border-[#B45309] disabled:opacity-40 cursor-pointer"
                    >
                      <Send className="h-3 w-3" />
                      Test
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5-Minute Official Discord Bot Setup Guide */}
      <div className="rounded-3xl border border-indigo-200 bg-[#F8F9FF] p-6 space-y-3">
        <div className="flex items-center gap-2 font-editorial text-base font-bold text-indigo-950">
          <Link2 className="h-4 w-4 text-[#5865F2]" />
          Quick Setup: Official BenchCraft.cloud Discord Server &amp; Bot
        </div>
        <ol className="list-decimal pl-5 space-y-1.5 text-xs leading-relaxed text-[#292524]">
          <li>
            Create your official <strong>BenchCraft</strong> Discord server with text channels (e.g. <code>#general</code>, <code>#woodworking</code>, <code>#3d-printing</code>, <code>#cnc-laser</code>) and create a permanent invite link (never expires).
          </li>
          <li>
            In Discord Settings → <strong>Advanced</strong>, enable <strong>Developer Mode</strong>, then right-click your server icon → <strong>Copy Server ID</strong> and paste it above.
          </li>
          <li>
            Open <strong>discord.com/developers/applications</strong> → <strong>New Application</strong> (<code>BenchCraft Bridge</code>) → <strong>Bot</strong> → click <strong>Reset Token</strong> to copy your bot token, and toggle <strong>Message Content Intent ON</strong> (required so BenchCraft can read Discord message text).
          </li>
          <li>
            Under <strong>OAuth2 → Redirects</strong>, add the exact callback URL{' '}
            <code>https://benchcraft.cloud/api/community/auth/discord/callback</code> and copy your <strong>Client ID</strong> and <strong>Client Secret</strong> (click Reset Secret if hidden).
          </li>
          <li>
            Under <strong>OAuth2 → URL Generator</strong>, check <code>bot</code> with permissions: <strong>View Channels</strong>, <strong>Send Messages</strong>, <strong>Read Message History</strong>, <strong>Manage Messages</strong>, <strong>Manage Webhooks</strong> (so website chats show each user&apos;s handle &amp; avatar instead of the bot name!), and optional <strong>Manage Nicknames</strong>. Open the generated URL to invite the bot to your BenchCraft server.
          </li>
          <li>
            Add <code>DISCORD_BOT_TOKEN=...</code>, <code>DISCORD_CLIENT_ID=...</code>, and <code>DISCORD_CLIENT_SECRET=...</code> to your local <code>.secrets</code> file and run <code>npx cf deploy --prebuilt --secrets-file .secrets</code>. Then click <strong>Discover Channels</strong> and <strong>Auto-Webhook</strong> above.
          </li>
        </ol>
      </div>

      {/* Recent Messages Moderation Queue */}
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 shadow-2xs space-y-3">
        <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
          Recent Community Messages (Moderation)
        </h3>
        {recentMessages.length === 0 ? (
          <p className="text-xs text-[#78716C]">No messages yet.</p>
        ) : (
          <div className="divide-y divide-[#F2EAE0]">
            {recentMessages.map((m) => (
              <div key={m.id} className="flex items-start justify-between gap-3 py-3 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#1C1917]">{m.authorName}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        m.source === 'discord'
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {m.source}
                    </span>
                    {m.roomSlug && (
                      <span className="font-mono-tech text-[10px] text-[#78716C]">
                        #{m.roomSlug}
                      </span>
                    )}
                    <span className="text-[10px] text-[#8C8277]">
                      {new Date(m.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-[#44403C] break-words">{m.content}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleDeleteMsg(m, false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                  {m.discordMessageId && bridge?.botConfigured && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteMsg(m, true)}
                      className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                    >
                      + Discord
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
