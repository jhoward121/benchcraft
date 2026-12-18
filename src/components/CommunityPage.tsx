import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  ExternalLink,
  Hash,
  ImagePlus,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Pencil,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { CommunityEventsSection } from './CommunityEventsSection';
import { ComponentFaqPanel, HelpTip } from './HelpWidgets';
import type {
  CommunityMemberProfile,
  CommunityMessage,
  CommunityRoom,
  DiscordBridgeConfig,
} from '../types';

interface CommunityPageProps {
  initialRoomSlug?: string;
  onSelectRoomSlug: (slug: string) => void;
  onSelectTopic: (slug: string) => void;
  onBack: () => void;
}

interface PendingImage {
  id: string;
  filename: string;
  dataUrl: string;
  sizeKb: number;
}

const MAX_IMAGES = 2;
const MAX_UPLOAD_BYTES = 700 * 1024;

function dataUrlByteSize(dataUrl: string): number {
  const idx = dataUrl.indexOf(',');
  if (idx === -1) return dataUrl.length;
  const b64 = dataUrl.slice(idx + 1);
  return Math.floor((b64.length * 3) / 4);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}

async function prepareChatImage(file: File): Promise<PendingImage> {
  if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
    throw new Error('Only JPEG, PNG, WebP, and GIF images are supported.');
  }

  // Keep animated GIFs intact as long as they fit inside the size cap
  if (file.type === 'image/gif') {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('GIFs must be under 700 KB. Try a smaller GIF or a JPEG/PNG photo.');
    }
    const dataUrl = await readFileAsDataUrl(file);
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename: file.name || 'animation.gif',
      dataUrl,
      sizeKb: Math.max(1, Math.round(dataUrlByteSize(dataUrl) / 1024)),
    };
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (dataUrlByteSize(rawDataUrl) <= 450 * 1024) {
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename: file.name || 'photo.jpg',
      dataUrl: rawDataUrl,
      sizeKb: Math.max(1, Math.round(dataUrlByteSize(rawDataUrl) / 1024)),
    };
  }

  // Resize & compress large phone/camera workshop photos cleanly via Canvas
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image'));
    el.src = rawDataUrl;
  });

  const maxDim = 1400;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > maxDim || h > maxDim) {
    const scale = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image compression unavailable in this browser.');
  ctx.drawImage(img, 0, 0, w, h);

  let compressed = '';
  for (const quality of [0.84, 0.72, 0.6, 0.48]) {
    compressed = canvas.toDataURL('image/jpeg', quality);
    if (dataUrlByteSize(compressed) <= MAX_UPLOAD_BYTES) break;
  }

  if (dataUrlByteSize(compressed) > MAX_UPLOAD_BYTES) {
    // Second pass at 1000px if image is unusually dense
    const scale2 = 1000 / Math.max(w, h);
    canvas.width = Math.max(1, Math.round(w * scale2));
    canvas.height = Math.max(1, Math.round(h * scale2));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    compressed = canvas.toDataURL('image/jpeg', 0.72);
  }

  if (dataUrlByteSize(compressed) > MAX_UPLOAD_BYTES) {
    throw new Error('Image is still over 700 KB after compression. Please pick a smaller image.');
  }

  const cleanBase = (file.name || 'workshop-photo').replace(/\.[^.]+$/, '');
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    filename: `${cleanBase}.jpg`,
    dataUrl: compressed,
    sizeKb: Math.max(1, Math.round(dataUrlByteSize(compressed) / 1024)),
  };
}

const CHAT_LINK_REGEX =
  /((?:https?:\/\/[^\s<]+)|(?:\bwww\.[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s<]*)?)|(?:\b(?:[a-z0-9-]+\.)+(?:com|org|net|io|co|cloud|dev|app|gg|be|ly|tv|me|shop|store|edu|gov|uk|ca|de|au|xyz|info|biz|site|link|page)(?:\/[^\s<]*)?))/gi;

function draftContainsLink(text: string): boolean {
  CHAT_LINK_REGEX.lastIndex = 0;
  return CHAT_LINK_REGEX.test(text);
}

function splitTrailingPunctuation(raw: string): { clean: string; trailing: string } {
  let clean = raw;
  let trailing = '';
  while (clean.length > 0) {
    const last = clean[clean.length - 1];
    if (/[.,!?;:]/.test(last)) {
      trailing = last + trailing;
      clean = clean.slice(0, -1);
    } else if (last === ')' && (clean.match(/\(/g) || []).length < (clean.match(/\)/g) || []).length) {
      trailing = last + trailing;
      clean = clean.slice(0, -1);
    } else {
      break;
    }
  }
  return { clean, trailing };
}

function renderMessageWithLinks(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIdx = 0;
  CHAT_LINK_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = CHAT_LINK_REGEX.exec(text)) !== null) {
    const start = match.index;
    const rawToken = match[0];

    // Skip email addresses like editor@benchcraft.cloud
    if (start > 0 && text[start - 1] === '@') {
      continue;
    }

    if (start > lastIdx) {
      nodes.push(<Fragment key={`t-${lastIdx}`}>{text.slice(lastIdx, start)}</Fragment>);
    }

    const { clean, trailing } = splitTrailingPunctuation(rawToken);
    const candidateHref = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    let safeHref: string | null = null;
    try {
      const parsed = new URL(candidateHref);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        safeHref = parsed.toString();
      }
    } catch {
      safeHref = null;
    }

    if (safeHref) {
      nodes.push(
        <a
          key={`a-${start}`}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer ugc nofollow"
          className="text-[#4752C4] underline decoration-[#5865F2]/45 underline-offset-2 hover:text-[#B45309] hover:decoration-[#B45309] break-all transition-colors"
        >
          {clean}
        </a>
      );
      if (trailing) {
        nodes.push(<Fragment key={`p-${start}`}>{trailing}</Fragment>);
      }
    } else {
      nodes.push(<Fragment key={`r-${start}`}>{rawToken}</Fragment>);
    }
    lastIdx = start + rawToken.length;
  }

  if (lastIdx < text.length) {
    nodes.push(<Fragment key={`e-${lastIdx}`}>{text.slice(lastIdx)}</Fragment>);
  }
  return nodes;
}

function isVideoGifAttachment(att: { url: string; contentType: string; filename: string }): boolean {
  return (
    att.contentType.toLowerCase().startsWith('video/') ||
    /\.(mp4|webm)(\?|$)/i.test(att.url) ||
    /\.(mp4|webm)$/i.test(att.filename)
  );
}

function isAnimatedGifAttachment(att: { url: string; contentType: string; filename: string }): boolean {
  return (
    isVideoGifAttachment(att) ||
    att.contentType.toLowerCase() === 'image/gif' ||
    /\.gif(\?|$)/i.test(att.url) ||
    /\.gif$/i.test(att.filename)
  );
}

function isStandaloneGifUrlMessage(text: string): boolean {
  const t = text.trim();
  return /^(?:https?:\/\/)?(?:(?:www|static\d*|media\d*|cdn\d*|i|c)\.)?(?:klipy\.com|tenor\.com|giphy\.com)\/\S+$/i.test(
    t
  ) || /^https?:\/\/\S+\.gif(?:\?\S*)?$/i.test(t);
}

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const AUTH_ERROR_TEXT: Record<string, string> = {
  oauth_not_configured:
    'Discord login is ready in BenchCraft — add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET to Cloudflare Secrets (.secrets) to activate one-click Discord sign-in.',
  access_denied: 'Discord login was canceled.',
  invalid_state: 'Discord login session expired. Please click Sign in with Discord again.',
  token_exchange_failed:
    'Discord OAuth verification failed. Confirm the Redirect URI https://benchcraft.cloud/api/community/auth/discord/callback is added in the Discord Developer Portal.',
};

export function CommunityPage({
  initialRoomSlug = 'general',
  onSelectRoomSlug,
  onSelectTopic,
  onBack,
}: CommunityPageProps) {
  const [rooms, setRooms] = useState<CommunityRoom[]>([]);
  const [bridge, setBridge] = useState<DiscordBridgeConfig | null>(null);
  const [member, setMember] = useState<CommunityMemberProfile | null>(null);
  const [activeTab, setActiveTab] = useState<'chat' | 'events'>(
    initialRoomSlug === 'events' ? 'events' : 'chat'
  );
  const [activeSlug, setActiveSlug] = useState(
    initialRoomSlug && initialRoomSlug !== 'events' ? initialRoomSlug : 'general'
  );
  const [activeRoom, setActiveRoom] = useState<CommunityRoom | null>(null);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [canModerate, setCanModerate] = useState(false);

  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingHandle, setSavingHandle] = useState(false);
  const [editingHandle, setEditingHandle] = useState(false);
  const [handleDraft, setHandleDraft] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [preparingImage, setPreparingImage] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<{
    url: string;
    filename: string;
    isVideo?: boolean;
  } | null>(null);

  const [guestName, setGuestName] = useState(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem('benchcraft_chat_handle') || '';
  });
  const [draft, setDraft] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const prevCountRef = useRef(0);

  // Close lightbox on Escape
  useEffect(() => {
    if (!lightboxImg) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImg(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxImg]);

  // Surface any OAuth redirect error cleanly and tidy URL
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error');
    if (authErr) {
      setErrorMsg(AUTH_ERROR_TEXT[authErr] || `Discord sign-in notice: ${authErr}`);
      params.delete('auth_error');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  useEffect(() => {
    if (initialRoomSlug === 'events') {
      setActiveTab('events');
    } else if (initialRoomSlug) {
      setActiveTab('chat');
      if (initialRoomSlug !== activeSlug) {
        setActiveSlug(initialRoomSlug);
      }
    }
  }, [initialRoomSlug, activeSlug]);

  useEffect(() => {
    if (activeTab === 'events') {
      document.title = 'US & Canada Maker Events Calendar (Booth Costs & Dates) — BenchCraft Community';
      return;
    }
    document.title = activeRoom
      ? `${activeRoom.name} — BenchCraft Community & Discord`
      : 'Community Lounge & Discord Bridge — BenchCraft';
  }, [activeRoom, activeTab]);

  const loadRooms = useCallback(async () => {
    try {
      const res = await api.getCommunityRooms();
      setRooms(res.rooms);
      setBridge(res.bridge);
      setMember(res.currentMember);
      if (res.currentMember) {
        setHandleDraft(res.currentMember.displayHandle);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load community rooms');
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  const loadMessages = useCallback(
    async (slug: string, opts: { silent?: boolean; forceSync?: boolean } = {}) => {
      if (!opts.silent) setLoadingMessages(true);
      if (opts.forceSync) setSyncing(true);
      try {
        const res = await api.getCommunityMessages(slug, opts.forceSync);
        setActiveRoom(res.room);
        setBridge(res.bridge);
        setMessages(res.messages);
        setCanModerate(res.canModerate);
        setMember(res.currentMember);
        if (res.currentMember && !editingHandle) {
          setHandleDraft(res.currentMember.displayHandle);
        }
        if (!opts.silent) setErrorMsg(null);
      } catch (err) {
        if (!opts.silent) {
          setErrorMsg(err instanceof Error ? err.message : 'Could not load room messages');
        }
      } finally {
        if (!opts.silent) setLoadingMessages(false);
        if (opts.forceSync) setSyncing(false);
      }
    },
    [editingHandle]
  );

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    if (activeTab !== 'chat') return;
    prevCountRef.current = 0;
    void loadMessages(activeSlug, { silent: false });
  }, [activeSlug, activeTab, loadMessages]);

  // Live 4.5-second polling while tab is visible for smooth bidirectional Discord sync
  useEffect(() => {
    if (activeTab !== 'chat') return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void loadMessages(activeSlug, { silent: true });
      }
    }, 4500);
    return () => window.clearInterval(timer);
  }, [activeSlug, activeTab, loadMessages]);

  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: prevCountRef.current === 0 ? 'auto' : 'smooth' });
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  const handleSelectRoom = (slug: string) => {
    setActiveTab('chat');
    setActiveSlug(slug);
    onSelectRoomSlug(slug);
  };

  const handleOpenEventsTab = () => {
    setActiveTab('events');
    onSelectRoomSlug('events');
  };

  const addImageFiles = async (files: FileList | File[]) => {
    if (!member) {
      setErrorMsg('Sign in with Discord to attach and share images in Community chat.');
      return;
    }
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;

    const slotsLeft = MAX_IMAGES - pendingImages.length;
    if (slotsLeft <= 0) {
      setErrorMsg(`You can attach up to ${MAX_IMAGES} images per message.`);
      return;
    }

    setPreparingImage(true);
    setErrorMsg(null);
    try {
      const prepared: PendingImage[] = [];
      for (const file of list.slice(0, slotsLeft)) {
        prepared.push(await prepareChatImage(file));
      }
      setPendingImages((prev) => [...prev, ...prepared].slice(0, MAX_IMAGES));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not attach image');
    } finally {
      setPreparingImage(false);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void addImageFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void addImageFiles(imageFiles);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      void addImageFiles(e.dataTransfer.files);
    }
  };

  const handleSaveHandle = async () => {
    const clean = handleDraft.trim();
    if (clean.length < 2 || savingHandle) return;
    setSavingHandle(true);
    setErrorMsg(null);
    try {
      const res = await api.updateCommunityProfile(clean);
      setMember(res.user);
      setHandleDraft(res.user.displayHandle);
      setEditingHandle(false);
      setStatusNote(
        res.discordNickSynced
          ? `Chat handle updated to "${res.user.displayHandle}" across BenchCraft and Discord!`
          : `Chat handle updated to "${res.user.displayHandle}" — your website & Discord chats now show this handle.`
      );
      void loadMessages(activeSlug, { silent: true });
      window.setTimeout(() => setStatusNote(null), 5000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update chat handle');
    } finally {
      setSavingHandle(false);
    }
  };

  const handleLogoutMember = async () => {
    await api.logoutCommunityMember().catch(() => {});
    setMember(null);
    setPendingImages([]);
    setEditingHandle(false);
    setStatusNote('Signed out of Discord on BenchCraft.');
    window.setTimeout(() => setStatusNote(null), 3500);
  };

  const handleSend = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if ((!text && pendingImages.length === 0) || sending || preparingImage) return;

    if (pendingImages.length > 0 && !member) {
      setErrorMsg('Sign in with Discord to share images in Community chat.');
      return;
    }
    if (!member && draftContainsLink(text)) {
      setErrorMsg('Sign in with Discord to share links in Community chat.');
      return;
    }

    const cleanHandle = member ? member.displayHandle : guestName.trim() || 'Maker';
    if (!member && typeof window !== 'undefined' && guestName.trim()) {
      window.localStorage.setItem('benchcraft_chat_handle', guestName.trim());
    }

    setSending(true);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const res = await api.postCommunityMessage(activeSlug, {
        authorName: cleanHandle,
        content: text,
        ...(pendingImages.length > 0
          ? {
              images: pendingImages.map((img) => ({
                filename: img.filename,
                dataUrl: img.dataUrl,
              })),
            }
          : {}),
      });
      setDraft('');
      setPendingImages([]);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      if (res.discordRelay.sent) {
        const viaNote =
          res.discordRelay.method === 'webhook'
            ? `as "${cleanHandle}"`
            : 'via bridge';
        setStatusNote(
          `Synced live to #${activeRoom?.discordChannelName || 'Discord'} ${viaNote}`
        );
      } else if (res.discordRelay.error) {
        setStatusNote(`Posted on BenchCraft (Discord relay note: ${res.discordRelay.error})`);
      }
      window.setTimeout(() => setStatusNote(null), 5000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleDelete = async (msg: CommunityMessage) => {
    try {
      await api.deleteCommunityMessage(msg.id, Boolean(msg.discordMessageId));
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete message');
    }
  };

  const discordLoginHref = `/api/community/auth/discord/login?room=${encodeURIComponent(
    activeTab === 'events' ? 'events' : activeSlug
  )}`;
  const ownerOnlyLocked = bridge?.postingPolicy === 'owner_only' && !canModerate;
  const discordLoginRequired =
    bridge?.postingPolicy === 'discord_oauth_only' && !member && !canModerate;
  const isRoomBridged = Boolean(
    activeRoom?.isConnected && bridge && bridge.syncMode !== 'disabled'
  );
  const canAttachImages = Boolean(member);

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb, Discord Sign-In & Server Status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Magazine
          </button>
          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#1C1917]">
              BenchCraft Community
            </h1>
            <p className="text-xs text-[#57534E]">
              Live maker rooms synced bidirectionally with the official{' '}
              <strong>{bridge?.serverName || 'BenchCraft.cloud'}</strong> Discord server.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
              bridge?.botConfigured && bridge.syncMode === 'bidirectional'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-indigo-200 bg-indigo-50 text-indigo-800'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {bridge?.botConfigured && bridge.syncMode === 'bidirectional'
              ? 'Bidirectional Discord Sync Active'
              : bridge?.syncMode === 'outbound_only'
                ? 'Discord Outbound Relay'
                : 'BenchCraft Live Rooms'}
          </span>

          {member ? (
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white pl-1.5 pr-3 py-1 text-xs shadow-2xs">
              {member.avatarUrl ? (
                <img
                  src={member.avatarUrl}
                  alt={member.displayHandle}
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#5865F2] text-[10px] font-bold text-white">
                  {member.displayHandle.slice(0, 2).toUpperCase()}
                </span>
              )}
              <span className="font-bold text-[#1C1917]">{member.displayHandle}</span>
              <button
                type="button"
                onClick={() => void handleLogoutMember()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#78716C] hover:text-red-700 cursor-pointer"
                title="Sign out of Discord"
              >
                <LogOut className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <a
              href={discordLoginHref}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#5865F2] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#4752C4] transition-colors shadow-xs"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in with Discord
            </a>
          )}

          {bridge?.inviteUrl && (
            <a
              href={bridge.inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#5865F2]/30 bg-white px-3.5 py-1.5 text-xs font-bold text-[#4752C4] hover:bg-indigo-50 transition-colors"
            >
              <Users className="h-3.5 w-3.5" />
              Join Server
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* Community Section Switcher: Workshop Chat & Discord vs US/Canada Maker Events Calendar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6DCD0] bg-white p-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleSelectRoom(activeSlug || 'general')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'chat'
                ? 'bg-[#1C1917] text-amber-200 shadow-xs'
                : 'text-[#57534E] hover:bg-[#FAF6F0] hover:text-[#1C1917]'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            Workshop Chat &amp; Discord Rooms
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                activeTab === 'chat' ? 'bg-white/15 text-amber-200' : 'bg-[#F1E8DC] text-[#57534E]'
              }`}
            >
              {rooms.length || 6}
            </span>
          </button>
          <button
            type="button"
            onClick={handleOpenEventsTab}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'events'
                ? 'bg-[#B45309] text-white shadow-xs'
                : 'text-[#57534E] hover:bg-[#FAF6F0] hover:text-[#B45309]'
            }`}
          >
            <Calendar className="h-4 w-4" />
            Maker Events Calendar (US &amp; Canada)
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                activeTab === 'events' ? 'bg-white/20 text-white' : 'bg-amber-100 text-[#92400E]'
              }`}
            >
              Sell In-Person
            </span>
          </button>
        </div>
        <span className="hidden md:inline-flex items-center gap-1.5 px-2 text-[11px] font-medium text-[#78716C]">
          <Store className="h-3.5 w-3.5 text-[#B45309]" />
          Aligned to all 5 BenchCraft craft categories + craft fair booth costs
        </span>
      </div>

      {activeTab === 'events' ? (
        <CommunityEventsSection
          member={member}
          oauthConfigured={Boolean(bridge?.oauthConfigured)}
          discordLoginHref="/api/community/auth/discord/login?room=events"
          onOpenChatRoom={handleSelectRoom}
        />
      ) : (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Sidebar: Profile Handle + Rooms */}
        <aside className="lg:col-span-4 xl:col-span-3 space-y-4">
          {/* Signed-in Discord Profile & Preferred Handle Sync Card */}
          <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-[#EEF2FF] to-white p-4 space-y-3">
            {member ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.displayHandle}
                        className="h-10 w-10 rounded-full object-cover border border-indigo-200 shrink-0"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#5865F2] text-xs font-bold text-white shrink-0">
                        {member.displayHandle.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#1C1917] truncate">
                        {member.displayHandle}
                      </div>
                      <div className="text-[11px] text-[#57534E] truncate">
                        Discord: @{member.discordUsername}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setHandleDraft(member.displayHandle);
                      setEditingHandle((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#4752C4] hover:bg-indigo-50 cursor-pointer shrink-0"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </button>
                </div>

                {editingHandle ? (
                  <div className="space-y-2 pt-1">
                    <label className="block text-[11px] font-semibold text-[#44403C]">
                      Preferred Chat Handle (Website ↔ Discord)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={handleDraft}
                        onChange={(e) => setHandleDraft(e.target.value)}
                        maxLength={32}
                        placeholder="Your workshop handle"
                        className="flex-1 min-w-0 rounded-xl border border-indigo-300 bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#5865F2] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingHandle || handleDraft.trim().length < 2}
                        onClick={() => void handleSaveHandle()}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#5865F2] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#4752C4] disabled:opacity-40 cursor-pointer"
                      >
                        {savingHandle ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        Save
                      </button>
                    </div>
                    <p className="text-[10px] leading-relaxed text-[#57534E]">
                      Messages &amp; photos you send here appear in Discord with this handle &amp; avatar, and your Discord messages show this handle here too.
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] leading-relaxed text-[#44403C]">
                    Signed in with Discord. Your handle <strong>{member.displayHandle}</strong>, avatar, and workshop photos sync both ways.
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-indigo-950 font-editorial font-bold text-sm">
                  <MessageSquare className="h-4 w-4 text-[#5865F2]" />
                  Sign in with Discord
                </div>
                <p className="text-xs leading-relaxed text-[#44403C]">
                  Connect your Discord account to pick your chat handle, show your Discord avatar, and unlock photo sharing to &amp; from Discord.
                </p>
                <a
                  href={discordLoginHref}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#5865F2] px-3 py-2 text-xs font-bold text-white hover:bg-[#4752C4] transition-colors shadow-xs"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Continue with Discord
                </a>
                {!bridge?.oauthConfigured && (
                  <div className="rounded-xl bg-white/90 border border-indigo-100 px-3 py-2 text-[11px] text-indigo-900">
                    Owner setup: add <code>DISCORD_CLIENT_ID</code> &amp;{' '}
                    <code>DISCORD_CLIENT_SECRET</code> in <code>.secrets</code>.
                  </div>
                )}
              </>
            )}
          </div>

          <div className="rounded-2xl border border-[#E6DCD0] bg-white p-4 space-y-2 shadow-2xs">
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
                Workshop Rooms
              </span>
              <span className="text-[11px] text-[#78716C]">{rooms.length} channels</span>
            </div>

            {loadingRooms ? (
              <div className="space-y-2">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-11 animate-pulse rounded-xl bg-[#F3ECE2]" />
                ))}
              </div>
            ) : (
              <nav aria-label="Community rooms" className="space-y-1">
                {rooms.map((room) => {
                  const selected = room.slug === activeSlug;
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => handleSelectRoom(room.slug)}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#1C1917] text-white shadow-xs'
                          : 'text-[#44403C] hover:bg-[#FAF6F0]'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: room.accentColor }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{room.name}</div>
                          {room.discordChannelName && (
                            <div
                              className={`text-[10px] truncate flex items-center gap-0.5 ${
                                selected ? 'text-indigo-300' : 'text-[#78716C]'
                              }`}
                            >
                              <Hash className="h-2.5 w-2.5" />
                              {room.discordChannelName}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {room.isConnected && (
                          <span
                            title="Connected to BenchCraft Discord"
                            className="h-2 w-2 rounded-full bg-emerald-400"
                          />
                        )}
                        {room.messageCount !== undefined && room.messageCount > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                              selected ? 'bg-white/15 text-amber-200' : 'bg-[#F1E8DC] text-[#57534E]'
                            }`}
                          >
                            {room.messageCount}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </nav>
            )}
          </div>

          {activeRoom?.topicSlug && (
            <button
              type="button"
              onClick={() => onSelectTopic(activeRoom.topicSlug!)}
              className="w-full rounded-2xl border border-[#E6DCD0] bg-white px-4 py-3 text-left text-xs font-semibold text-[#B45309] hover:border-[#B45309] transition-colors cursor-pointer"
            >
              Browse {activeRoom.name} guides &amp; videos →
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenEventsTab}
            className="w-full rounded-2xl border border-[#DFD1BF] bg-gradient-to-br from-[#FFFDF9] to-[#F7EEE1] p-4 text-left space-y-1 hover:border-[#B45309] transition-colors cursor-pointer"
          >
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
              <Calendar className="h-3.5 w-3.5" />
              US &amp; Canada Vendor Calendar
            </div>
            <div className="font-editorial text-sm font-bold text-[#1C1917]">
              Find Craft Fairs &amp; Booth Costs →
            </div>
            <p className="text-[11px] text-[#57534E]">
              Compare verified booth fees, jury costs &amp; new-maker grants across the US and Canada.
            </p>
          </button>
        </aside>

        {/* Main Chat Thread & Composer */}
        <section className="lg:col-span-8 xl:col-span-9 flex flex-col rounded-3xl border border-[#E6DCD0] bg-white shadow-xs overflow-hidden min-h-[580px] max-h-[78vh]">
          {/* Room Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE7DC] bg-[#FBF8F3] px-5 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-editorial text-lg font-bold text-[#1C1917]">
                  {activeRoom?.name || 'Community Room'}
                </h2>
                {isRoomBridged ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#5865F2]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#4752C4]">
                    <Hash className="h-3 w-3" />
                    {activeRoom?.discordChannelName || 'Discord Synced'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                    Website Room (Unlinked)
                  </span>
                )}
              </div>
              {activeRoom?.description && (
                <p className="mt-0.5 text-xs text-[#57534E]">{activeRoom.description}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => void loadMessages(activeSlug, { silent: true, forceSync: true })}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sync Now
            </button>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 bg-[#FFFDF9]">
            {loadingMessages ? (
              <div className="flex items-center justify-center py-16 text-xs text-[#78716C] gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-[#B45309]" />
                Loading workshop conversation...
              </div>
            ) : messages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#DFD3C3] bg-white p-10 text-center space-y-2">
                <MessageSquare className="h-7 w-7 text-[#B45309] mx-auto" />
                <div className="font-editorial text-base font-bold text-[#1C1917]">
                  Start the conversation in {activeRoom?.name}
                </div>
                <p className="text-xs text-[#78716C] max-w-md mx-auto">
                  Ask a shop question, drop a build photo, or say hello. Every message flows cleanly between BenchCraft and Discord under your chosen handle.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isDiscord = msg.source === 'discord';
                const isSystem = msg.source === 'system';
                return (
                  <div
                    key={msg.id}
                    className={`group flex items-start gap-3 rounded-2xl p-3 transition-colors ${
                      isSystem
                        ? 'bg-[#FAF6F0] border border-[#EAE0D2]'
                        : 'hover:bg-[#FAF6F0]/70'
                    }`}
                  >
                    {msg.authorAvatar ? (
                      <img
                        src={msg.authorAvatar}
                        alt={msg.authorName}
                        className="h-9 w-9 rounded-full object-cover shrink-0 border border-[#E6DCD0]"
                      />
                    ) : (
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          isDiscord
                            ? 'bg-[#5865F2] text-white'
                            : isSystem
                              ? 'bg-[#1C1917] text-amber-300'
                              : 'bg-amber-100 text-[#92400E]'
                        }`}
                      >
                        {msg.authorName.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#1C1917]">
                            {msg.authorName}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              isDiscord || msg.authorBadge === 'Discord Member'
                                ? 'bg-[#5865F2]/12 text-[#4752C4]'
                                : isSystem || msg.authorBadge === 'Staff'
                                  ? 'bg-[#1C1917] text-amber-300'
                                  : 'bg-amber-100 text-[#92400E]'
                            }`}
                          >
                            {msg.authorBadge}
                          </span>
                          <span className="text-[11px] text-[#8C8277]">
                            {formatMessageTime(msg.createdAt)}
                          </span>
                        </div>

                        {canModerate && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(msg)}
                            className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-50 transition-opacity cursor-pointer"
                            title="Delete message (also removes from Discord if bridged)"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        )}
                      </div>

                      {msg.content &&
                        msg.content.trim().length > 0 &&
                        !(
                          msg.attachments &&
                          msg.attachments.some((a) => a.isImage) &&
                          isStandaloneGifUrlMessage(msg.content)
                        ) && (
                          <p className="text-sm leading-relaxed text-[#292524] whitespace-pre-wrap break-words">
                            {renderMessageWithLinks(msg.content)}
                          </p>
                        )}

                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          {msg.attachments.map((att, idx) =>
                            att.isImage ? (
                              isVideoGifAttachment(att) ? (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() =>
                                    setLightboxImg({
                                      url: att.url,
                                      filename: att.filename,
                                      isVideo: true,
                                    })
                                  }
                                  className="group/img relative block overflow-hidden rounded-xl border border-[#E6DCD0] bg-black max-w-xs hover:border-[#B45309] transition-all cursor-zoom-in shadow-2xs"
                                  title={`View ${att.filename}`}
                                >
                                  <video
                                    src={att.url}
                                    autoPlay
                                    loop
                                    muted
                                    playsInline
                                    className="max-h-60 w-auto object-cover"
                                  />
                                  <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-white">
                                    GIF
                                  </span>
                                </button>
                              ) : (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() =>
                                    setLightboxImg({
                                      url: att.url,
                                      filename: att.filename,
                                      isVideo: false,
                                    })
                                  }
                                  className="group/img relative block overflow-hidden rounded-xl border border-[#E6DCD0] bg-white max-w-xs hover:border-[#B45309] transition-all cursor-zoom-in shadow-2xs"
                                  title={`View ${att.filename}`}
                                >
                                  <img
                                    src={att.url}
                                    alt={att.filename}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="max-h-60 w-auto object-cover transition-transform duration-200 group-hover/img:scale-[1.02]"
                                  />
                                  {isAnimatedGifAttachment(att) && (
                                    <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-white">
                                      GIF
                                    </span>
                                  )}
                                </button>
                              )
                            ) : (
                              <a
                                key={idx}
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DCD0] bg-white px-3 py-1.5 text-xs font-medium text-[#44403C] hover:border-[#B45309]"
                              >
                                {att.filename}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Error / Sync Feedback Banner */}
          {(errorMsg || statusNote) && (
            <div
              className={`border-t px-5 py-2 text-xs font-medium ${
                errorMsg
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {errorMsg || statusNote}
            </div>
          )}

          {/* Composer Footer */}
          <div
            className={`border-t border-[#EFE7DC] p-4 transition-colors ${
              dragOver && canAttachImages ? 'bg-indigo-50/90' : 'bg-[#FBF8F3]'
            }`}
            onDragOver={(e) => {
              if (canAttachImages) {
                e.preventDefault();
                setDragOver(true);
              }
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
          >
            {ownerOnlyLocked ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6DCD0] bg-white px-4 py-3 text-xs text-[#57534E]">
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#B45309]" />
                  Web posting is set to moderators-only. Join the official BenchCraft Discord server to reply live!
                </span>
                {bridge?.inviteUrl && (
                  <a
                    href={bridge.inviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#5865F2] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#4752C4]"
                  >
                    Join Discord <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ) : discordLoginRequired ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-white px-4 py-3.5 text-xs text-[#44403C]">
                <div className="space-y-0.5">
                  <div className="font-bold text-[#1C1917]">
                    Sign in with Discord to chat &amp; share photos in {activeRoom?.name || 'BenchCraft'}
                  </div>
                  <div className="text-[#57534E]">
                    Signing in lets you pick your chat handle, upload build photos, and show your real name &amp; avatar in both BenchCraft and Discord.
                  </div>
                </div>
                <a
                  href={discordLoginHref}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#5865F2] px-4 py-2 text-xs font-bold text-white hover:bg-[#4752C4] transition-colors shrink-0"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in with Discord
                </a>
              </div>
            ) : (
              <form onSubmit={handleSend} className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {member ? (
                    <div className="flex items-center gap-2 text-xs text-[#44403C]">
                      <span>
                        Chatting as <strong className="text-[#1C1917]">{member.displayHandle}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setHandleDraft(member.displayHandle);
                          setEditingHandle(true);
                        }}
                        className="text-[11px] font-semibold text-[#4752C4] hover:underline cursor-pointer"
                      >
                        Change handle
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        maxLength={32}
                        placeholder="Your maker handle (e.g. ShopDan)"
                        className="w-56 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] placeholder:text-[#8C8277] focus:border-[#B45309] focus:outline-none"
                      />
                      <a
                        href={discordLoginHref}
                        className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-[11px] font-semibold text-[#4752C4] hover:bg-indigo-100"
                      >
                        <Lock className="h-3 w-3" />
                        Sign in with Discord to share photos &amp; links
                      </a>
                    </div>
                  )}
                  <span className="text-[11px] text-[#78716C]">
                    {isRoomBridged
                      ? `Shows as "${member ? member.displayHandle : guestName.trim() || 'Maker'}" in #${activeRoom?.discordChannelName || 'Discord'}`
                      : 'Posts appear instantly on BenchCraft'}
                  </span>
                </div>

                {/* Pending Image Previews (Discord-authenticated members only) */}
                {pendingImages.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-indigo-200/80 bg-white p-2.5">
                    {pendingImages.map((img) => (
                      <div
                        key={img.id}
                        className="relative flex items-center gap-2 rounded-xl border border-[#E6DCD0] bg-[#FAF6F0] p-1.5 pr-7"
                      >
                        <img
                          src={img.dataUrl}
                          alt={img.filename}
                          className="h-12 w-12 rounded-lg object-cover border border-[#DFD3C3]"
                        />
                        <div className="text-[11px] leading-tight">
                          <div className="font-semibold text-[#1C1917] max-w-[140px] truncate">
                            {img.filename}
                          </div>
                          <div className="text-[#78716C]">{img.sizeKb} KB</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingImages((prev) => prev.filter((p) => p.id !== img.id))
                          }
                          className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1C1917] text-white hover:bg-red-600 cursor-pointer"
                          aria-label={`Remove ${img.filename}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-end gap-2">
                  {/* Photo Upload Button — strictly enabled ONLY for Discord-authenticated members */}
                  {canAttachImages && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        multiple
                        onChange={handleFileInputChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={preparingImage || pendingImages.length >= MAX_IMAGES}
                        onClick={() => fileInputRef.current?.click()}
                        title={
                          pendingImages.length >= MAX_IMAGES
                            ? `Maximum ${MAX_IMAGES} images per message`
                            : 'Attach workshop photo (JPEG, PNG, WebP, GIF — or paste/drop)'
                        }
                        className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#DFD3C3] bg-white text-[#4752C4] hover:border-[#5865F2] hover:bg-indigo-50 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                      >
                        {preparingImage ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ImagePlus className="h-4 w-4" />
                        )}
                      </button>
                    </>
                  )}

                  <textarea
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onPaste={handlePaste}
                    maxLength={1200}
                    placeholder={
                      canAttachImages
                        ? `Message ${activeRoom?.name || 'the workshop'}, paste a Klipy/Tenor GIF link, or drop a photo...`
                        : `Message ${activeRoom?.name || 'the workshop'}... (Sign in with Discord to share photos, GIFs, or links)`
                    }
                    className="flex-1 resize-none rounded-2xl border border-[#DFD3C3] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#8C8277] focus:border-[#B45309] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || preparingImage || (!draft.trim() && pendingImages.length === 0)}
                    className="inline-flex h-11 items-center gap-1.5 rounded-2xl bg-[#1C1917] px-4 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Send
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10px] text-[#8C8277] px-1">
                  <span className="inline-flex items-center gap-1">
                    {canAttachImages
                      ? `Up to ${MAX_IMAGES} photos, Klipy/Tenor/Giphy GIFs & clickable links (synced with Discord).`
                      : 'Sign in with Discord to unlock photos, GIFs & links. Mass pings (@everyone) are disabled.'}
                    <HelpTip
                      title="Two-Way Discord Chat Bridge"
                      text="Messages posted here appear live inside the matching BenchCraft Discord channel, and replies from Discord sync right back into this room."
                    />
                  </span>
                  <span>{draft.length}/1200</span>
                </div>
              </form>
            )}
          </div>
        </section>
      </div>
      )}

      {/* Embedded Plain-English Community Chat, Discord Sign-In & Craft Fair Events FAQs */}
      <ComponentFaqPanel
        guideSlug="community-chat-events"
        title="Community Chat, Discord Bridge & US/Canada Craft Vendor Events — FAQs"
      />

      {/* Full-Size Image Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => setLightboxImg(null)}
        >
          <div
            className="relative max-w-5xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#141210] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 text-xs text-stone-200">
              <span className="font-medium truncate">{lightboxImg.filename}</span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightboxImg.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-white/20"
                >
                  Open Original
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxImg(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                  aria-label="Close image preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-2 flex items-center justify-center overflow-auto bg-black">
              {lightboxImg.isVideo ? (
                <video
                  src={lightboxImg.url}
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls
                  className="max-h-[80vh] max-w-full object-contain rounded-lg"
                />
              ) : (
                <img
                  src={lightboxImg.url}
                  alt={lightboxImg.filename}
                  referrerPolicy="no-referrer"
                  className="max-h-[80vh] max-w-full object-contain rounded-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
