import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Play,
  RefreshCw,
  Send,
  Users,
  Video,
  Watch,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { WatchParty, WatchPartyChatMessage, WatchPartyVideo } from '../types';

declare global {
  interface Window {
    YT: {
      Player: new (
        element: string | HTMLElement,
        options: any
      ) => YTPlayer;
    };
    onYouTubeIframeAPIReady: () => void;
  }
}

// Shape of a YouTube IFrame Player instance (structural match for the API).
interface YTPlayer {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface WatchPartyPageProps {
  slug: string;
  onBack: () => void;
}

function remainingMs(iso: string): number {
  return Date.parse(iso) - Date.now();
}

/**
 * Parse a watch-party started-at timestamp into epoch ms.
 *
 * SQLite `datetime('now')` stores `YYYY-MM-DD HH:MM:SS` (space-separated, UTC).
 * `Date.parse()` treats that space-separated form as LOCAL time in some
 * browsers (Chrome/V8), which can put startedAt several hours in the future
 * and cause syncPlayback to seekTo(0) repeatedly. We parse it as UTC instead.
 * Newer rows use ISO 8601 (`strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`).
 */
function parseStartedAt(iso: string): number | null {
  const ms = Date.parse(iso);
  if (!Number.isNaN(ms)) return ms;

  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (m) {
    return Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6])
    );
  }
  return null;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
}

export function WatchPartyPage({ slug, onBack }: WatchPartyPageProps) {
  const [detail, setDetail] = useState<{
    watchParty: WatchParty;
    videos: WatchPartyVideo[];
    chat: WatchPartyChatMessage[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [chatInput, setChatInput] = useState('');
  const [posting, setPosting] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'info' | 'success' | 'error' } | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const syncIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastChatIdRef = useRef<number | null>(null);

  // YouTube IFrame Player API refs — keep every viewer on the same video at
  // the same playback position.
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const playerReadyRef = useRef(false);
  const ytApiReadyRef = useRef(false);
  const currentVideoIdRef = useRef<string | null>(null);
  const apiLoadingRef = useRef(false);

  const pushToast = useCallback((message: string, type: 'info' | 'success' | 'error' = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast((t) => (t && t.message === message ? null : t)), 5000);
  }, []);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getWatchParty(slug);
      setDetail(data);
      setError('');
      const lastMsg = data.chat[data.chat.length - 1];
      if (lastMsg) lastChatIdRef.current = lastMsg.id;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load watch party');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  const pollDetail = useCallback(async () => {
    try {
      const data = await api.getWatchParty(slug, detail?.watchParty.status === 'live');
      setDetail((prev) => {
        if (!prev) return data;
        const prevLast = prev.chat[prev.chat.length - 1]?.id;
        const nextLast = data.chat[data.chat.length - 1]?.id;
        if (
          prevLast === nextLast &&
          prev.watchParty.currentVideoIndex === data.watchParty.currentVideoIndex &&
          prev.watchParty.currentVideoStartedAt === data.watchParty.currentVideoStartedAt
        ) {
          return prev;
        }
        return data;
      });
    } catch {
      // Silently fail — polling is best-effort.
    }
  }, [slug, detail?.watchParty.status]);

  // --- YouTube IFrame API bootstrap -------------------------------------

  useEffect(() => {
    if (ytApiReadyRef.current || apiLoadingRef.current) return;
    apiLoadingRef.current = true;
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    const firstScript = document.getElementsByTagName('script')[0];
    firstScript?.parentNode?.insertBefore(tag, firstScript);
    window.onYouTubeIframeAPIReady = () => {
      ytApiReadyRef.current = true;
    };
  }, []);

  // --- Player lifecycle --------------------------------------------------

  // Create the YouTube player once the party is live, a video is queued,
  // and the IFrame API is ready.
  useEffect(() => {
    const watchParty = detail?.watchParty ?? null;
    const videos = detail?.videos ?? [];
    if (!watchParty || watchParty.status !== 'live') return;
    const currentVideo = videos[watchParty.currentVideoIndex] ?? null;
    if (!currentVideo) return;
    if (!window.YT || !window.YT.Player || !ytApiReadyRef.current) return;
    if (playerRef.current) return;
    if (!playerContainerRef.current) return;

    playerRef.current = new window.YT.Player(playerContainerRef.current, {
      height: '100%',
      width: '100%',
      videoId: currentVideo.videoId,
      playerVars: {
        autoplay: 1,
        modestbranding: 1,
        rel: 0,
        enablejsapi: 1,
      },
      events: {
        onReady: () => {
          playerReadyRef.current = true;
          syncPlayback();
        },
        onStateChange: (event: { data: number }) => {
          // 0 = ended. Let the host advance; keep the playhead synced anyway.
          if (event.data === 0) {
            void syncPlayback();
          }
        },
      },
    });
    currentVideoIdRef.current = currentVideo.videoId;
    // Re-create only when the live party or its current video changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    detail?.watchParty?.status,
    detail?.watchParty?.currentVideoIndex,
    detail?.videos,
    detail?.watchParty?.currentVideoStartedAt,
  ]);

  // Reload the player when the current video changes (host advanced).
  useEffect(() => {
    const watchParty = detail?.watchParty ?? null;
    const videos = detail?.videos ?? [];
    const player = playerRef.current;
    if (!watchParty || !player || !playerReadyRef.current) return;
    const currentVideo = videos[watchParty.currentVideoIndex] ?? null;
    if (!currentVideo) return;
    if (currentVideo.videoId === currentVideoIdRef.current) return;

    const startedAt = watchParty.currentVideoStartedAt
      ? parseStartedAt(watchParty.currentVideoStartedAt)
      : Date.now();
    const startSec = startedAt == null || Number.isNaN(startedAt)
      ? 0
      : Math.max(0, (Date.now() - startedAt) / 1000);
    player.loadVideoById(currentVideo.videoId, startSec);
    currentVideoIdRef.current = currentVideo.videoId;
  }, [detail?.watchParty?.currentVideoIndex, detail?.videos, detail?.watchParty?.currentVideoStartedAt]);

  /**
   * Seek the YouTube player to the server-synced playback position so every
   * viewer watches the same frame at the same time.
   */
  const syncPlayback = useCallback(() => {
    const player = playerRef.current;
    const watchParty = detail?.watchParty ?? null;
    if (!player || !playerReadyRef.current || !watchParty || !watchParty.currentVideoStartedAt) return;

    const startedAt = parseStartedAt(watchParty.currentVideoStartedAt);
    if (startedAt === null) return;

    // If startedAt is in the future (clock skew / stale row), don't rewind to 0.
    if (startedAt > Date.now()) return;

    const elapsedSec = Math.max(0, (Date.now() - startedAt) / 1000);
    try {
      const duration = player.getDuration();
      if (!Number.isNaN(duration) && elapsedSec >= duration) return; // video finished
      player.seekTo(elapsedSec, true);
      const state = player.getPlayerState();
      // 1 = playing, 2 = paused, -1 = unstarted, 0 = ended
      if (state === 2 || state === -1) player.playVideo();
    } catch {
      // Player not ready yet; next tick will retry.
    }
  }, [detail?.watchParty]);

  // Maintain sync: re-seek every few seconds to correct drift while live.
  useEffect(() => {
    const watchParty = detail?.watchParty ?? null;
    if (watchParty?.status !== 'live') {
      if (syncIntervalRef.current) {
        clearInterval(syncIntervalRef.current);
        syncIntervalRef.current = null;
      }
      return;
    }
    syncIntervalRef.current = setInterval(syncPlayback, 3000);
    return () => {
      if (syncIntervalRef.current) clearInterval(syncIntervalRef.current);
      syncIntervalRef.current = null;
    };
  }, [detail?.watchParty?.status, syncPlayback]);

  // --- Polling & timers --------------------------------------------------

  useEffect(() => {
    document.title = `Watch Party — BenchCraft`;
    loadDetail();

    tickRef.current = setInterval(() => setNow(Date.now()), 1000);

    if (detail?.watchParty.status === 'live') {
      pollRef.current = setInterval(pollDetail, 15_000);
    }

    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
      if (pollRef.current) clearInterval(pollRef.current);
      if (syncIntervalRef.current) clearInterval(syncIntervalRef.current);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
      playerReadyRef.current = false;
      currentVideoIdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDetail, pollDetail]);

  useEffect(() => {
    if (!detail) return;
    if (detail.watchParty.status !== 'live') {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
      return;
    }
    if (!pollRef.current) {
      pollRef.current = setInterval(pollDetail, 15_000);
    }
  }, [detail, pollDetail]);

  // --- Actions -----------------------------------------------------------

  const watchParty = detail?.watchParty ?? null;
  const videos = detail?.videos ?? [];
  const chat = detail?.chat ?? [];
  const isLive = watchParty?.status === 'live';
  const isScheduled = watchParty?.status === 'scheduled';
  const currentIndex = watchParty?.currentVideoIndex ?? 0;
  const currentVideo = isLive ? (videos[currentIndex] ?? null) : null;
  const msLeft = watchParty ? remainingMs(watchParty.scheduledStartAt) : 0;
  const hasStarted = msLeft <= 0;
  const queueRemaining = videos.slice(currentIndex + 1);

  const handleStart = async () => {
    if (!watchParty) return;
    try {
      const { watchParty: updated } = await api.startWatchParty(slug);
      setDetail((prev) => (prev ? { ...prev, watchParty: updated } : null));
      pushToast('Watch party started — queue seeded with the latest 100 creator videos.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to start watch party', 'error');
    }
  };

  const handleEnd = async () => {
    if (!watchParty) return;
    if (!window.confirm('End this watch party early?')) return;
    try {
      const { watchParty: updated } = await api.endWatchParty(slug);
      setDetail((prev) => (prev ? { ...prev, watchParty: updated } : null));
      pushToast('Watch party ended.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to end watch party', 'error');
    }
  };

  const handleNextVideo = async () => {
    if (!watchParty) return;
    try {
      const { nextVideo } = await api.advanceWatchPartyVideo(slug);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              watchParty: {
                ...prev.watchParty,
                currentVideoIndex: prev.watchParty.currentVideoIndex + 1,
              },
            }
          : null
      );
      if (nextVideo) pushToast(`Now playing: ${nextVideo.title}`, 'success');
      else pushToast('That was the last video in the queue.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not advance video', 'error');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || posting) return;
    setPosting(true);
    try {
      const { message } = await api.postWatchPartyChat(slug, { content: chatInput });
      setChatInput('');
      setDetail((prev) => (prev ? { ...prev, chat: [...prev.chat, message] } : null));
      if (message.id) lastChatIdRef.current = message.id;
      pushToast('Message sent', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to send message', 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleRefresh = () => {
    void loadDetail();
    pushToast('Refreshed', 'info');
  };

  const discordVoiceUrl = watchParty?.discordVoiceChannelId
    ? `https://discord.com/channels/@me/${watchParty.discordVoiceChannelId}`
    : null;

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <Video className="w-8 h-8 animate-spin" />
          <p className="text-sm">Loading watch party…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-6">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <X className="w-8 h-8 mx-auto text-slate-400 mb-3" />
          <h2 className="text-lg font-bold text-slate-900 mb-2">Watch party not found</h2>
          <p className="text-sm text-slate-600 mb-4">{error}</p>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Watch Parties
          </button>
        </div>
      </div>
    );
  }

  if (!watchParty) {
    return null;
  }

  const status = (() => {
    switch (watchParty.status) {
      case 'live':
        return { label: 'Live Now', color: 'bg-green-100 text-green-800 border border-green-200' };
      case 'scheduled':
        return { label: 'Scheduled', color: 'bg-blue-100 text-blue-800 border border-blue-200' };
      case 'ended':
        return { label: 'Ended', color: 'bg-gray-100 text-gray-600 border border-gray-200' };
      case 'cancelled':
        return { label: 'Cancelled', color: 'bg-amber-100 text-amber-800 border border-amber-200' };
      default:
        return { label: watchParty.status, color: 'bg-gray-100 text-gray-600' };
    }
  })();

  const showCountdown = isScheduled && !hasStarted;
  const discordText = watchParty.discordTextChannelName || watchParty.discordTextChannelId;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-700"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="text-sm font-medium hidden sm:inline">Watch Parties</span>
            </button>
            <h1 className="text-lg font-bold text-slate-900">{watchParty.name}</h1>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            {watchParty.description || 'A scheduled watch party — creator videos playing in succession.'}
          </p>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Status banner */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold ${status.color}`}>
            {status.label}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
            {isLive && discordVoiceUrl && (
              <button
                onClick={() => {
                  window.open(
                    discordVoiceUrl,
                    'discord-voice',
                    'width=560,height=700,left=100,top=100,noopener=yes,noreferrer=yes'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                <Users className="w-3 h-3" />
                <span className="hidden sm:inline">Voice on Discord</span>
              </button>
            )}
          </div>
        </div>

        {/* Scheduled countdown / controls */}
        {showCountdown && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
            <div className="flex items-center gap-3">
              <Clock className="w-5 h-5 text-blue-600" />
              <div>
                <div className="text-sm font-medium text-blue-900">Starts in</div>
                <div className="text-2xl font-bold text-blue-900 tabular-nums">{formatCountdown(msLeft)}</div>
              </div>
            </div>
          </div>
        )}

        {!isLive && !showCountdown && (
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center gap-3">
            <Watch className="w-5 h-5 text-slate-400" />
            <div className="text-sm text-slate-600">
              {watchParty.status === 'ended'
                ? 'This watch party has ended.'
                : `Scheduled to start ${new Date(watchParty.scheduledStartAt).toLocaleString()}`}
            </div>
          </div>
        )}

        {/* Player area — everyone watches the same video at the same time */}
        {isLive ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="aspect-video w-full rounded-lg bg-black overflow-hidden mb-3">
              {currentVideo ? (
                <div ref={playerContainerRef} className="w-full h-full" />
              ) : (
                <div className="flex h-full items-center justify-center text-slate-500">
                  No video currently queued.
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">{currentVideo?.title || 'Watch Party'}</h3>
                <p className="text-xs text-slate-500">{currentVideo?.channelName || ''}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-green-700 bg-green-50 px-2 py-0.5 rounded">
                  Synced live • Video {currentIndex + 1} of {videos.length}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                onClick={handleNextVideo}
                disabled={currentIndex >= videos.length - 1}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-50 disabled:pointer-events-none"
              >
                <Play className="w-3 h-3" />
                {currentIndex >= videos.length - 1 ? 'Queue Ended' : 'Next Video'}
              </button>
              {watchParty.status === 'live' && (
                <button
                  onClick={handleEnd}
                  className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                >
                  End Party
                </button>
              )}
            </div>

            {/* Upcoming queue */}
            {queueRemaining.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Up Next</span>
                  <span className="text-xs text-slate-400 ml-auto">{queueRemaining.length} videos queued</span>
                </div>
                <div className="grid gap-2">
                  {queueRemaining.slice(0, 6).map((v, i) => (
                    <div
                      key={v.id}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-100 bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer group"
                    >
                      <div className="w-6 h-6 flex-shrink-0 rounded bg-slate-200">
                        <span className="text-[10px] font-medium text-slate-600 leading-none flex items-center justify-center h-full w-full">
                          {currentIndex + 1 + i + 1}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-slate-900 truncate">{v.title}</div>
                        <div className="text-xs text-slate-500 truncate">{v.channelName}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        ) : null}

        {/* Admin start control (visible when scheduled but not yet live) */}
        {isScheduled && hasStarted && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">Party is ready to start</h3>
                <p className="text-sm text-amber-700">
                  The scheduled start time has passed. Start the party to begin playing the video queue.
                </p>
              </div>
              <button
                onClick={handleStart}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-bold text-amber-900 bg-amber-200 rounded-lg hover:bg-amber-300"
              >
                <Play className="w-4 h-4" /> Start Watch Party
              </button>
            </div>
          </div>
        )}

        {/* Chat */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-slate-500" />
              <span className="text-sm font-semibold text-slate-900">Live Chat</span>
              <span className="ml-auto text-xs font-medium text-slate-400">{chat.length} messages</span>
            </div>
            {discordText && (
              <span className="text-xs text-slate-500">
                Relayed to Discord: #{discordText}
              </span>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto p-4 space-y-3">
            {chat.length === 0 && (
              <div className="text-center text-sm text-slate-400 py-4">
                No messages yet. Say hello!
              </div>
            )}
            {chat.map((msg) => (
              <div key={msg.id} className="flex gap-3">
                <div className="w-6 h-6 rounded-full bg-slate-100 flex-shrink-0 flex items-center justify-center">
                  <span className="text-[10px] font-medium text-slate-600">
                    {msg.authorName.trim().charAt(0).toUpperCase()}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-xs font-bold text-slate-700">{msg.authorName}</span>
                    {msg.source === 'discord' && (
                      <span className="text-[10px] px-1.5 py-0 rounded bg-indigo-100 text-indigo-700 font-bold">
                        DISCORD
                      </span>
                    )}
                    {msg.source === 'system' && (
                      <span className="text-[10px] px-1.5 py-0 rounded bg-slate-100 text-slate-600 font-bold">
                        SYSTEM
                      </span>
                    )}
                    <span className="text-xs text-slate-400">
                      {new Date(msg.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-sm text-slate-900 leading-relaxed mt-0.5 whitespace-pre-wrap">{msg.content}</p>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSendChat}
            className="border-t border-slate-200 px-4 py-3 flex gap-2 bg-white"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Type a message…"
              disabled={posting}
              className="flex-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-[#B45309] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || posting}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-transparent bg-[#B45309] text-white text-xs font-bold hover:bg-[#92400E] disabled:opacity-60 disabled:pointer-events-none"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </section>
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl flex items-center gap-2.5"
          role="status"
          aria-live="polite"
          style={{
            backgroundColor: toast.type === 'error' ? '#7f1d1d' : toast.type === 'success' ? '#14532d' : '#1c1917',
            color: toast.type === 'error' ? '#fecaca' : toast.type === 'success' ? '#bbf7d0' : '#e7e5e4',
            borderColor: toast.type === 'error' ? '#991b1b' : toast.type === 'success' ? '#15803d' : '#3f3f3f',
          }}
        >
          {toast.type === 'success' ? (
            <Play className="w-4 h-4 text-emerald-400" />
          ) : toast.type === 'error' ? (
            <X className="w-4 h-4 text-rose-400" />
          ) : (
            <RefreshCw className="w-4 h-4 text-amber-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
