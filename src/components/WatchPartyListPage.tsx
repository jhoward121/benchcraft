import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Play,
  Plus,
  RefreshCw,
  Users,
  Video,
  Watch,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { WatchParty } from '../types';

function formatWatchPartyTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Time TBA';
  const now = Date.now();
  const diffMin = Math.round((ms - now) / 60_000);
  const localStr = new Date(ms).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  if (diffMin <= 0) return `Live now • ${localStr}`;
  if (diffMin < 60) return `Starts in ${diffMin}m • ${localStr}`;
  const hrs = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (hrs < 24) return `Starts in ${hrs}h ${remMin}m • ${localStr}`;
  const days = Math.floor(hrs / 24);
  return `In ${days}d • ${localStr}`;
}

function statusBadge(status: string): { label: string; color: 'bg-green-100 text-green-800' | 'bg-blue-100 text-blue-800' | 'bg-gray-100 text-gray-600' | 'bg-amber-100 text-amber-800' } {
  switch (status) {
    case 'live':
      return { label: 'Live Now', color: 'bg-green-100 text-green-800' };
    case 'scheduled':
      return { label: 'Scheduled', color: 'bg-blue-100 text-blue-800' };
    case 'ended':
      return { label: 'Ended', color: 'bg-gray-100 text-gray-600' };
    case 'cancelled':
      return { label: 'Cancelled', color: 'bg-amber-100 text-amber-800' };
    default:
      return { label: status, color: 'bg-gray-100 text-gray-600' };
  }
}

export function WatchPartyListPage() {
  const [parties, setParties] = useState<WatchParty[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Create form fields
  const [form, setForm] = useState({
    name: '',
    description: '',
    scheduledStartAt: '',
    scheduledEndAt: '',
    discordVoiceChannelId: '',
    discordVoiceChannelName: '',
  });

  const loadParties = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getWatchParties();
      setParties(res.watchParties);
    } catch {
      // keep page usable
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Watch Parties — BenchCraft';
    loadParties();
  }, [loadParties]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadParties();
  };

  const handleCreateOpen = () => {
    setCreateError('');
    // Default to 7 days from now, 2-hour duration
    const start = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    setForm({
      name: '',
      description: '',
      scheduledStartAt: start.toISOString(),
      scheduledEndAt: end.toISOString(),
      discordVoiceChannelId: '1587232576412713050',
      discordVoiceChannelName: '',
    });
    setCreateOpen(true);
  };

  const handleFormChange = (key: string, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError('');
    try {
      const res = await api.createWatchParty({
        name: form.name,
        description: form.description,
        scheduledStartAt: form.scheduledStartAt,
        scheduledEndAt: form.scheduledEndAt,
        discordVoiceChannelId: form.discordVoiceChannelId || undefined,
        discordVoiceChannelName: form.discordVoiceChannelName || undefined,
      });
      setCreateOpen(false);
      setForm({
        name: '',
        description: '',
        scheduledStartAt: '',
        scheduledEndAt: '',
        discordVoiceChannelId: '',
        discordVoiceChannelName: '',
      });
      await loadParties();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create watch party');
    } finally {
      setCreating(false);
    }
  };

  const liveParties = parties.filter((p) => p.status === 'live');
  const scheduledParties = parties.filter((p) => p.status === 'scheduled');
  const pastParties = parties.filter((p) => p.status === 'ended' || p.status === 'cancelled');

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Watch Parties</h1>
              <p className="text-slate-600 mt-1">
                Scheduled live events where the latest creator videos play in succession.
                Join the linked Discord voice channel to watch together.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleCreateOpen}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-bold text-slate-900 bg-[#B45309] border border-transparent rounded-md hover:bg-[#92400E] shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Create Watch Party</span>
              </button>
              <button
                onClick={handleRefresh}
                disabled={refreshing}
                className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className="w-4 h-4" />
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
        {/* Live Now section */}
        {liveParties.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Play className="w-5 h-5 text-green-600" />
                Live Now ({liveParties.length})
              </h2>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {liveParties.map((party) => (
                <WatchPartyCard key={party.slug} party={party} isLive />
              ))}
            </div>
          </section>
        )}

        {/* Scheduled section */}
        {scheduledParties.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-600" />
                Upcoming ({scheduledParties.length})
              </h2>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {scheduledParties.map((party) => (
                <WatchPartyCard key={party.slug} party={party} isLive={false} />
              ))}
            </div>
          </section>
        )}

        {/* Past section */}
        {pastParties.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Watch className="w-5 h-5 text-slate-500" />
                Past Parties ({pastParties.length})
              </h2>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {pastParties.map((party) => (
                <WatchPartyCard key={party.slug} party={party} isLive={false} />
              ))}
            </div>
          </section>
        )}

        {parties.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500">
            <Video className="w-12 h-12 mb-3 opacity-50" />
            <p className="text-sm">No watch parties scheduled yet.</p>
            <p className="text-xs text-slate-400 mt-1">
              Create one below to get started.
            </p>
          </div>
        )}
      </div>

      {/* Create Watch Party modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setCreateOpen(false)}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Plus className="w-5 h-5 text-[#B45309]" />
                Create Watch Party
              </h2>
              <button
                onClick={() => setCreateOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Watch Party Name
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => handleFormChange('name', e.target.value)}
                  placeholder="e.g. Weekend Creator Watch Party"
                  required
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-[#B45309] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  value={form.description}
                  onChange={(e) => handleFormChange('description', e.target.value)}
                  placeholder="What will you be watching together?"
                  rows={3}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-[#B45309] focus:outline-none"
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Starts At
                  </label>
                  <input
                    type="datetime-local"
                    value={form.scheduledStartAt}
                    onChange={(e) => handleFormChange('scheduledStartAt', e.target.value)}
                    required
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-[#B45309] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ends At
                  </label>
                  <input
                    type="datetime-local"
                    value={form.scheduledEndAt}
                    onChange={(e) => handleFormChange('scheduledEndAt', e.target.value)}
                    required
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-[#B45309] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Discord Voice Channel ID
                </label>
                <input
                  type="text"
                  value={form.discordVoiceChannelId}
                  onChange={(e) => handleFormChange('discordVoiceChannelId', e.target.value)}
                  placeholder="1587232576412713050"
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-[#B45309] focus:outline-none"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Users join this voice channel through their Discord client.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Discord Voice Channel Name
                </label>
                <input
                  type="text"
                  value={form.discordVoiceChannelName}
                  onChange={(e) => handleFormChange('discordVoiceChannelName', e.target.value)}
                  placeholder="e.g. Watch Party Voice"
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-[#B45309] focus:outline-none"
                />
              </div>

              {createError && (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
                  {createError}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="flex-1 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 px-3 py-2 text-sm font-bold text-white bg-[#B45309] rounded-md hover:bg-[#92400E] disabled:opacity-60 disabled:pointer-events-none"
                >
                  {creating ? 'Creating…' : 'Create Watch Party'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function WatchPartyCard({
  party,
  isLive = false,
}: {
  party: WatchParty;
  isLive?: boolean;
}) {
  const status = statusBadge(party.status);
  const hasDiscordVoice = Boolean(party.discordVoiceChannelId);
  const startStr = formatWatchPartyTime(party.scheduledStartAt);

  return (
    <article
      className="bg-white border border-slate-200 rounded-xl p-5 hover:shadow-md transition-shadow"
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${status.color[0]} ${status.color[1]}`}>
            {status.label}
          </span>
          {party.status === 'live' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-700 text-xs font-semibold">
              <Users className="w-3 h-3" /> Voice on Discord
            </span>
          )}
        </div>
        <a
          href={`/watch-party/${party.slug}`}
          className="text-slate-400 hover:text-slate-600"
        >
          <X className="w-4 h-4" />
        </a>
      </div>

      <h3 className="text-lg font-bold text-slate-900 mb-1">{party.name}</h3>
      {party.description && (
        <p className="text-sm text-slate-600 line-clamp-2 mb-3">{party.description}</p>
      )}

      <div className="space-y-2 mb-4">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Calendar className="w-4 h-4 text-slate-400" />
          <span>{startStr}</span>
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <span>{party.videoCount} videos in queue</span>
        </div>
        {hasDiscordVoice && (
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <span>Discord: #{party.discordVoiceChannelName || 'voice'}</span>
          </div>
        )}
      </div>

      <a
        href={`/watch-party/${party.slug}`}
        className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 w-full"
      >
        {party.status === 'live' ? 'Join Watch Party' : 'View Details'}
      </a>
    </article>
  );
}
