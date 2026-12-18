import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  Globe,
  Hammer,
  Image as ImageIcon,
  Link2,
  Loader2,
  LogIn,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Play,
  Plus,
  Radio,
  Send,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Tv,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { buildYouTubeEmbedSrc, useYouTubeIframeBridge } from '../lib/youtubePlayer';
import type {
  AdCampaign,
  CreatorFeaturedProject,
  CreatorHubResponse,
  CreatorPost,
  CreatorProfile,
  CreatorSocialLinks,
  SpotlightVideo,
} from '../types';
import { AdSlot } from './AdSlot';
import { ComponentFaqPanel, HelpTip } from './HelpWidgets';

interface CreatorHubPageProps {
  creatorSlug: string;
  onBackToLive: () => void;
  onSelectTopic: (slug: string) => void;
  onSelectCreator: (routeSlug: string) => void;
  onTrackedClick?: (campaign: AdCampaign) => void;
}

const COVER_THEMES: Array<{ id: string; label: string; css: string }> = [
  { id: 'workshop_amber', label: 'Warm Workshop Oak', css: 'from-[#1C1917] via-[#3A2718] to-[#78350F]' },
  { id: 'makerspace_slate', label: 'Makerspace Slate', css: 'from-[#0F172A] via-[#1E293B] to-[#334155]' },
  { id: 'digital_indigo', label: 'Digital Fab Indigo', css: 'from-[#1E1B4B] via-[#312E81] to-[#4C1D95]' },
  { id: 'emerald_studio', label: 'Studio Forest', css: 'from-[#064E3B] via-[#065F46] to-[#0F766E]' },
  { id: 'copper_forge', label: 'Copper & Forge', css: 'from-[#291512] via-[#7C2D12] to-[#B45309]' },
  { id: 'crimson_craft', label: 'Artisan Crimson', css: 'from-[#2B1018] via-[#881337] to-[#9F1239]' },
];

const POST_TYPE_META: Record<
  CreatorPost['postType'],
  { label: string; badgeClass: string }
> = {
  update: { label: 'Workshop Update', badgeClass: 'bg-stone-100 text-stone-800 border-stone-200' },
  project: { label: 'Finished Build', badgeClass: 'bg-amber-100 text-amber-950 border-amber-200' },
  event: { label: 'Craft Fair / Event', badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200' },
  for_sale: { label: 'Available / For Sale', badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
};

const SOCIAL_FIELDS: Array<{ key: keyof CreatorSocialLinks; label: string; placeholder: string }> = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/yourstudio' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@yourstudio' },
  { key: 'facebook', label: 'Facebook Page', placeholder: 'https://facebook.com/yourstudio' },
  { key: 'discord', label: 'Discord Community', placeholder: 'https://discord.gg/yourserver' },
  { key: 'patreon', label: 'Patreon / Support', placeholder: 'https://patreon.com/yourstudio' },
  { key: 'printables', label: 'Printables / MakerWorld', placeholder: 'https://printables.com/@yourstudio' },
  { key: 'github', label: 'GitHub', placeholder: 'https://github.com/yourstudio' },
  { key: 'x', label: 'X / Twitter', placeholder: 'https://x.com/yourstudio' },
];

function relativeDate(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (Number.isNaN(diffMs) || diffMs < 0) return 'New';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatLocation(profile: CreatorProfile): string {
  return [profile.locationCity, profile.locationState, profile.locationCountry]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(', ');
}

export function CreatorHubPage({
  creatorSlug,
  onBackToLive,
  onSelectTopic,
  onSelectCreator,
  onTrackedClick,
}: CreatorHubPageProps) {
  const [data, setData] = useState<CreatorHubResponse | null>(null);
  const [activeVideo, setActiveVideo] = useState<SpotlightVideo | null>(null);
  const [activeTab, setActiveTab] = useState<'timeline' | 'about' | 'projects' | 'videos'>('timeline');
  const ytPlayer = useYouTubeIframeBridge(
    activeVideo && (activeTab === 'timeline' || activeTab === 'videos')
      ? `${activeTab}:${activeVideo.videoId}`
      : null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Claim Ownership modal state
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [claimEmail, setClaimEmail] = useState('');
  const [claimProof, setClaimProof] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);

  // Edit Profile modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editTab, setEditTab] = useState<'basics' | 'local' | 'contact' | 'projects'>('basics');
  const [savingProfile, setSavingProfile] = useState(false);
  const [draftProfile, setDraftProfile] = useState<CreatorProfile | null>(null);
  const [specialtiesInput, setSpecialtiesInput] = useState('');
  const [gearInput, setGearInput] = useState('');

  // Wall Post composer state
  const [postType, setPostType] = useState<CreatorPost['postType']>('update');
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postImageUrl, setPostImageUrl] = useState('');
  const [postLinkUrl, setPostLinkUrl] = useState('');
  const [showPostExtras, setShowPostExtras] = useState(false);
  const [postingUpdate, setPostingUpdate] = useState(false);

  const loadHub = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getCreatorHub(creatorSlug);
      setData(res);
      setActiveVideo((prev) => {
        const all = [...res.liveNow, ...res.upcoming, ...res.videos];
        if (prev && all.some((v) => v.videoId === prev.videoId)) return prev;
        return res.liveNow[0] || res.upcoming[0] || res.videos[0] || null;
      });
      document.title = `${res.profile.shopName || res.creator.name} — Maker Profile, Builds & Contact | BenchCraft`;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Creator profile not found.');
    } finally {
      setLoading(false);
    }
  }, [creatorSlug]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setActiveTab('timeline');
    void loadHub();
  }, [loadHub]);

  // Escape closes modals
  useEffect(() => {
    if (!showClaimModal && !showEditModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowClaimModal(false);
        setShowEditModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showClaimModal, showEditModal]);

  const openProfileEditor = (initialTab: 'basics' | 'local' | 'contact' | 'projects' = 'basics') => {
    if (!data) return;
    setDraftProfile({
      ...data.profile,
      socialLinks: { ...data.profile.socialLinks },
      featuredProjects: data.profile.featuredProjects.map((p) => ({ ...p })),
    });
    setSpecialtiesInput(data.profile.craftSpecialties.join(', '));
    setGearInput(data.profile.gearTools.join(', '));
    setEditTab(initialTab);
    setShowEditModal(true);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!data || !draftProfile) return;
    setSavingProfile(true);
    setError(null);
    try {
      const specialties = specialtiesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const gearTools = gearInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await api.updateCreatorProfile(data.creator.routeSlug, {
        ...draftProfile,
        craftSpecialties: specialties,
        gearTools,
      });
      setData((prev) => (prev ? { ...prev, profile: res.profile } : prev));
      setShowEditModal(false);
      setNotice('Saved your Creator Profile! Changes are live immediately.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitClaim = async (e: FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setSubmittingClaim(true);
    setError(null);
    try {
      const res = await api.requestCreatorClaim(data.creator.routeSlug, {
        contactEmail: claimEmail.trim(),
        proofNote: claimProof.trim(),
      });
      setData((prev) => (prev ? { ...prev, myPendingClaim: res.claim } : prev));
      setShowClaimModal(false);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit ownership request');
    } finally {
      setSubmittingClaim(false);
    }
  };

  const handlePublishPost = async (e: FormEvent) => {
    e.preventDefault();
    if (!data || !postContent.trim()) return;
    setPostingUpdate(true);
    setError(null);
    try {
      const res = await api.createCreatorPost(data.creator.routeSlug, {
        postType,
        title: postTitle.trim(),
        content: postContent.trim(),
        imageUrl: postImageUrl.trim(),
        linkUrl: postLinkUrl.trim(),
      });
      setData((prev) => (prev ? { ...prev, posts: [res.post, ...prev.posts] } : prev));
      setPostTitle('');
      setPostContent('');
      setPostImageUrl('');
      setPostLinkUrl('');
      setShowPostExtras(false);
      setNotice('Published workshop update to your profile timeline!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish update');
    } finally {
      setPostingUpdate(false);
    }
  };

  const handleDeletePost = async (postId: number) => {
    if (!data) return;
    if (!window.confirm('Delete this profile update?')) return;
    try {
      await api.deleteCreatorPost(data.creator.routeSlug, postId);
      setData((prev) =>
        prev ? { ...prev, posts: prev.posts.filter((p) => p.id !== postId) } : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove post');
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-44 animate-pulse rounded-xl bg-[#EAE0D3]" />
        <div className="h-64 animate-pulse rounded-3xl border border-[#E6DCD0] bg-white" />
        <div className="h-80 animate-pulse rounded-3xl border border-[#E6DCD0] bg-white" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-10 text-center space-y-4">
        <h1 className="font-editorial text-2xl font-bold text-[#1C1917]">
          {error || 'Maker creator not found'}
        </h1>
        <p className="text-sm text-[#78716C]">
          Browse our full directory of tracked YouTube makerspace channels and livestreams.
        </p>
        <button
          type="button"
          onClick={onBackToLive}
          className="inline-flex items-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Browse All Maker Creators
        </button>
      </div>
    );
  }

  if (!data) return null;

  const {
    creator,
    topic,
    profile,
    posts,
    liveNow,
    upcoming,
    videos,
    relatedCreators,
    gearAds,
    currentMember,
    canEdit,
    isOwner,
    myPendingClaim,
    oauthConfigured,
  } = data;

  const allVideos = [...liveNow, ...upcoming, ...videos];
  const locationText = formatLocation(profile);
  const coverThemeCss =
    COVER_THEMES.find((t) => t.id === profile.coverTheme)?.css || COVER_THEMES[0].css;
  const socialEntries = SOCIAL_FIELDS.filter((sf) => Boolean(profile.socialLinks[sf.key]));
  const discordReturnHref = `/api/community/auth/discord/login?returnTo=${encodeURIComponent(
    `/creator/${creator.routeSlug}`
  )}`;

  const handleShare = () => {
    const shareUrl = `${window.location.origin}/creator/${encodeURIComponent(creator.routeSlug)}`;
    void navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToLive}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Live &amp; Creator Directory
          </button>
          {topic && (
            <button
              type="button"
              onClick={() => onSelectTopic(topic.slug)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD3C3] bg-[#FAF6F0] px-3 py-1.5 text-xs font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: topic.accentColor }} />
              {topic.name}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs font-semibold text-[#44403C] hover:border-[#B45309] cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Share2 className="h-3.5 w-3.5" />}
            {copied ? 'Profile Link Copied' : 'Share Profile'}
          </button>
          {!currentMember && !canEdit && (
            <a
              href={discordReturnHref}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-[#4752C4] hover:bg-[#5865F2] hover:text-white transition-colors"
            >
              <LogIn className="h-3.5 w-3.5" />
              Creator Sign In (Discord)
            </a>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {(notice || error) && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium ${
            error
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setError(null);
            }}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Facebook-Style Crafter Profile Card (Cover Photo + Avatar + Identity + Tabs) */}
      <section className="overflow-hidden rounded-3xl border border-[#DFD3C3] bg-white shadow-sm">
        {/* Cover Banner */}
        <div className={`relative h-40 sm:h-52 w-full bg-gradient-to-r ${coverThemeCss}`}>
          {profile.bannerUrl && (
            <img
              src={profile.bannerUrl}
              alt={`${creator.name} workshop cover`}
              className="h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />

          {/* Top-right Cover Status / Edit Action */}
          <div className="absolute right-4 top-4 flex flex-wrap items-center gap-2">
            {liveNow.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-md">
                <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                LIVE NOW
              </span>
            )}
            {liveNow.length === 0 && upcoming.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-stone-950 shadow-md">
                <CalendarClock className="h-3.5 w-3.5" />
                Stream Scheduled
              </span>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => openProfileEditor('basics')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-3.5 py-2 text-xs font-bold text-[#1C1917] shadow-md hover:bg-amber-400 transition-colors cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Profile
              </button>
            )}
          </div>
        </div>

        {/* Overlapping Avatar + Profile Title + Action Row */}
        <div className="px-5 sm:px-8 pb-5">
          <div className="relative -mt-12 sm:-mt-14 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4">
              {creator.avatarUrl ? (
                <img
                  src={creator.avatarUrl}
                  alt={creator.name}
                  className="h-24 w-24 sm:h-28 sm:w-28 rounded-3xl object-cover border-4 border-white shadow-lg bg-white shrink-0"
                />
              ) : (
                <div className="flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 items-center justify-center rounded-3xl bg-[#1C1917] border-4 border-white shadow-lg font-editorial text-3xl font-bold text-amber-300">
                  {creator.name.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#1C1917] leading-tight">
                    {creator.name}
                  </h1>
                  {profile.verifiedOwner ? (
                    <span
                      title={
                        (profile.owners && profile.owners.length > 0)
                          ? `Verified Creator Profile · Managed via Discord (${profile.owners.map((o) => o.discordHandle).join(', ')})`
                          : profile.ownerDiscordHandle
                            ? `Verified Creator Profile · Managed via Discord (${profile.ownerDiscordHandle})`
                            : 'Verified Creator Profile'
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-100 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-[#4752C4]"
                    >
                      <BadgeCheck className="h-3.5 w-3.5 text-[#5865F2]" />
                      Verified Maker
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 border border-stone-200 px-2.5 py-0.5 text-[10px] font-semibold text-stone-600">
                      <Tv className="h-3 w-3" />
                      Directory Profile
                    </span>
                  )}
                  <HelpTip
                    title="Claiming & Multiple Co-Owners"
                    text="Are you this channel's creator or co-host? Click 'Claim This Profile' (or 'Request Co-Owner Access') and sign in with Discord to customize your bio, local workshop info, shop links, and studio wall posts."
                  />
                </div>

                {profile.shopName && profile.shopName.toLowerCase() !== creator.name.toLowerCase() && (
                  <div className="text-xs font-bold text-[#92400E] flex items-center gap-1.5">
                    <Store className="h-3.5 w-3.5" />
                    {profile.shopName}
                  </div>
                )}

                {profile.tagline && (
                  <p className="text-sm text-[#44403C] max-w-2xl">{profile.tagline}</p>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#57534E]">
                  {creator.handle && (
                    <span className="font-mono-tech font-semibold text-[#B45309]">{creator.handle}</span>
                  )}
                  {locationText && (
                    <span className="inline-flex items-center gap-1 font-medium text-[#1C1917]">
                      <MapPin className="h-3.5 w-3.5 text-[#B45309]" />
                      {locationText}
                    </span>
                  )}
                  <span>{allVideos.length} videos</span>
                  {posts.length > 0 && <span>• {posts.length} studio posts</span>}
                </div>

                {/* Availability Badges */}
                {(profile.openForCommissions || profile.localPickupAvailable) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {profile.openForCommissions && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                        <Briefcase className="h-3 w-3" />
                        Open for Custom Commissions
                      </span>
                    )}
                    {profile.localPickupAvailable && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-950">
                        <MapPin className="h-3 w-3" />
                        Local Pickup / Studio Visits
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {profile.shopUrl && (
                <a
                  href={profile.shopUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-bold text-white hover:bg-[#92400E] transition-colors"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  Visit Shop
                </a>
              )}
              {profile.websiteUrl && (
                <a
                  href={profile.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2 text-xs font-bold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] transition-colors"
                >
                  <Globe className="h-3.5 w-3.5" />
                  Website
                </a>
              )}
              <a
                href={creator.channelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 transition-colors"
              >
                YouTube
                <ExternalLink className="h-3.5 w-3.5" />
              </a>

              {canEdit ? (
                <button
                  type="button"
                  onClick={() => openProfileEditor('basics')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Manage Profile
                </button>
              ) : myPendingClaim ? (
                <button
                  type="button"
                  onClick={() => setShowClaimModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                >
                  <Clock className="h-3.5 w-3.5 text-[#B45309]" />
                  Claim Pending ({myPendingClaim.verificationCode})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowClaimModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-[#4752C4] hover:bg-[#5865F2] hover:text-white transition-colors cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {profile.verifiedOwner ? 'Request Co-Owner Access' : 'Claim This Profile'}
                </button>
              )}
            </div>
          </div>

          {/* Owner Mode Banner */}
          {canEdit && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs text-indigo-950">
              <span className="inline-flex items-center gap-2">
                <BadgeCheck className="h-4 w-4 text-[#5865F2] shrink-0" />
                <span>
                  {isOwner
                    ? `You are a verified owner of this Maker Profile (Discord: ${currentMember?.displayHandle}${
                        profile.owners && profile.owners.length > 1
                          ? ` · ${profile.owners.length} verified owners: ${profile.owners.map((o) => o.discordHandle).join(', ')}`
                          : ''
                      }). Edit your bio, local info, links, projects, or post updates below anytime.`
                    : `Owner Studio view — you can edit this creator profile or publish updates on their behalf.${
                        profile.owners && profile.owners.length > 0
                          ? ` Linked Discord owner${profile.owners.length === 1 ? '' : 's'}: ${profile.owners.map((o) => o.discordHandle).join(', ')}.`
                          : ''
                      }`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => openProfileEditor('contact')}
                className="font-bold text-[#4752C4] hover:underline cursor-pointer"
              >
                Update Contact &amp; Links →
              </button>
            </div>
          )}

          {/* Profile Navigation Tabs */}
          <div className="mt-5 flex flex-wrap items-center gap-1.5 border-t border-[#EFE7DC] pt-3">
            {(
              [
                { id: 'timeline', label: 'Posts & Videos', count: posts.length + allVideos.length },
                { id: 'about', label: 'About, Local & Contact', count: null },
                { id: 'projects', label: 'Projects & Shop', count: profile.featuredProjects.length },
                { id: 'videos', label: 'All Videos', count: allVideos.length },
              ] as const
            ).map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1C1917] text-amber-200 shadow-2xs'
                      : 'text-[#57534E] hover:bg-[#FAF6F0] hover:text-[#1C1917]'
                  }`}
                >
                  {t.label}
                  {t.count !== null && t.count > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        active ? 'bg-white/15 text-amber-200' : 'bg-[#EFE7DC] text-[#57534E]'
                      }`}
                    >
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* TAB 1: TIMELINE & VIDEOS (Facebook-Style 2-Column Crafter Profile)  */}
      {/* =================================================================== */}
      {activeTab === 'timeline' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left Rail: Intro, Local Info, Contact, Socials & Shop Gear */}
          <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
            {/* Intro & Local Business Card */}
            <div className="rounded-3xl border border-[#E6DCD0] bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-base font-bold text-[#1C1917]">Intro &amp; Studio Info</h2>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openProfileEditor('basics')}
                    className="text-[11px] font-bold text-[#B45309] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                )}
              </div>

              {profile.bio ? (
                <p className="text-xs leading-relaxed text-[#44403C] whitespace-pre-wrap">{profile.bio}</p>
              ) : (
                <p className="text-xs text-[#78716C] italic">
                  {canEdit
                    ? 'Add your workshop story, what you build, and how folks can work with you.'
                    : `${creator.name} hasn't filled out their full studio bio yet. Are you the creator? Claim this profile to customize it!`}
                </p>
              )}

              <div className="space-y-2.5 border-t border-[#F1EAE0] pt-3 text-xs text-[#44403C]">
                {locationText && (
                  <div className="flex items-start gap-2.5">
                    <MapPin className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-[#1C1917]">Based in {locationText}</div>
                      {profile.localPickupAvailable && (
                        <div className="text-[11px] text-emerald-800">Local pickup / studio visits available</div>
                      )}
                    </div>
                  </div>
                )}

                {profile.businessHours && (
                  <div className="flex items-start gap-2.5">
                    <Clock className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
                    <div>{profile.businessHours}</div>
                  </div>
                )}

                {profile.contactEmail && (
                  <div className="flex items-center gap-2.5">
                    <Mail className="h-4 w-4 text-[#B45309] shrink-0" />
                    <a
                      href={`mailto:${profile.contactEmail}`}
                      className="font-semibold text-[#1C1917] hover:text-[#B45309] break-all"
                    >
                      {profile.contactEmail}
                    </a>
                  </div>
                )}

                {profile.contactPhone && (
                  <div className="flex items-center gap-2.5">
                    <Phone className="h-4 w-4 text-[#B45309] shrink-0" />
                    <a href={`tel:${profile.contactPhone}`} className="font-semibold text-[#1C1917] hover:text-[#B45309]">
                      {profile.contactPhone}
                    </a>
                  </div>
                )}

                {profile.websiteUrl && (
                  <div className="flex items-center gap-2.5">
                    <Globe className="h-4 w-4 text-[#B45309] shrink-0" />
                    <a
                      href={profile.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#4752C4] hover:underline truncate"
                    >
                      {profile.websiteUrl.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}
                    </a>
                  </div>
                )}

                {profile.shopUrl && (
                  <div className="flex items-center gap-2.5">
                    <ShoppingBag className="h-4 w-4 text-[#B45309] shrink-0" />
                    <a
                      href={profile.shopUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#B45309] hover:underline truncate"
                    >
                      Shop Online Store →
                    </a>
                  </div>
                )}
              </div>

              {/* Craft Specialties */}
              {profile.craftSpecialties.length > 0 && (
                <div className="space-y-2 border-t border-[#F1EAE0] pt-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
                    Craft Specialties
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.craftSpecialties.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[#E6DCD0] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-semibold text-[#44403C]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Social Links */}
              {socialEntries.length > 0 && (
                <div className="space-y-2 border-t border-[#F1EAE0] pt-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
                    Connect Elsewhere
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {socialEntries.map((sf) => (
                      <a
                        key={sf.key}
                        href={profile.socialLinks[sf.key]}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] transition-colors"
                      >
                        {sf.label}
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Favorite Shop Gear */}
              {profile.gearTools.length > 0 && (
                <div className="space-y-2 border-t border-[#F1EAE0] pt-3">
                  <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
                    <Wrench className="h-3 w-3 text-[#B45309]" />
                    In Their Workshop
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.gearTools.map((tool) => (
                      <span
                        key={tool}
                        className="rounded-lg bg-stone-100 px-2.5 py-1 text-[11px] font-medium text-[#292524]"
                      >
                        {tool}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Claim / Co-Owner Access CTA Box */}
              {!canEdit && (
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-indigo-950">
                    {profile.verifiedOwner
                      ? 'Co-run this channel or workshop?'
                      : 'Is this your channel or workshop?'}
                  </div>
                  <p className="text-[11px] text-indigo-900 leading-relaxed">
                    {profile.verifiedOwner
                      ? 'BenchCraft supports multiple verified owners per channel. Request co-owner access to link your Discord account alongside existing owners.'
                      : 'Request ownership to link your Discord account and add your local shop info, website, Etsy/store, contact details, featured projects, and workshop posts!'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowClaimModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#5865F2] px-3.5 py-2 text-[11px] font-bold text-white hover:bg-[#4752C4] cursor-pointer"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {myPendingClaim
                      ? 'View Pending Claim'
                      : profile.verifiedOwner
                        ? 'Request Co-Owner Access'
                        : 'Request Profile Ownership'}
                  </button>
                </div>
              )}
            </div>

            {/* Contextual Shop Gear Picks */}
            {gearAds.length > 0 && (
              <div className="space-y-3">
                <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
                  Recommended Workshop Gear
                </div>
                {gearAds.slice(0, 2).map((ad) => (
                  <AdSlot
                    key={ad.id}
                    campaign={ad}
                    variant="sidebar"
                    onTrackedClick={onTrackedClick}
                  />
                ))}
              </div>
            )}

            {/* Related Makers */}
            {relatedCreators.length > 0 && (
              <div className="rounded-3xl border border-[#E6DCD0] bg-white p-5 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
                  More Makers on BenchCraft
                </div>
                <div className="space-y-2">
                  {relatedCreators.map((rc) => (
                    <button
                      key={rc.id}
                      type="button"
                      onClick={() => onSelectCreator(rc.routeSlug)}
                      className="w-full flex items-center gap-2.5 rounded-xl border border-[#EFE7DC] bg-[#FAF6F0]/60 p-2 text-left hover:border-[#B45309] transition-colors cursor-pointer"
                    >
                      {rc.avatarUrl ? (
                        <img
                          src={rc.avatarUrl}
                          alt={rc.name}
                          className="h-8 w-8 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-[10px] font-bold text-[#92400E]">
                          {rc.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-[#1C1917] truncate flex items-center gap-1">
                          <span className="truncate">{rc.name}</span>
                          {rc.verifiedOwner && (
                            <BadgeCheck className="h-3.5 w-3.5 text-[#5865F2] shrink-0" />
                          )}
                        </div>
                        {rc.handle && (
                          <div className="text-[10px] text-[#78716C] truncate">{rc.handle}</div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Right Main Column: Profile Wall Composer + Updates + Featured Video + Latest Videos */}
          <div className="lg:col-span-8 space-y-6">
            {/* Owner Wall Post Composer (Facebook-style status/project box!) */}
            {canEdit && (
              <form
                onSubmit={handlePublishPost}
                className="rounded-3xl border border-[#DFD1BF] bg-white p-5 shadow-2xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1C1917]">
                    <Sparkles className="h-4 w-4 text-[#B45309]" />
                    Post to Your Maker Profile Wall
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'update', label: 'Update' },
                        { id: 'project', label: 'Finished Build' },
                        { id: 'for_sale', label: 'For Sale' },
                        { id: 'event', label: 'Craft Fair / Event' },
                      ] as const
                    ).map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => setPostType(pt.id)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          postType === pt.id
                            ? 'bg-[#1C1917] text-amber-200'
                            : 'bg-[#FAF6F0] text-[#57534E] hover:text-[#1C1917]'
                        }`}
                      >
                        {pt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  maxLength={120}
                  placeholder="Headline (optional — e.g., Walnut Coffee Table Fresh Off the Bench)"
                  className="w-full rounded-xl border border-[#E6DCD0] bg-[#FAF6F0]/50 px-3.5 py-2 text-xs font-semibold text-[#1C1917] placeholder:text-[#8C8277] focus:border-[#B45309] focus:outline-none"
                />

                <textarea
                  rows={3}
                  value={postContent}
                  onChange={(e) => setPostContent(e.target.value)}
                  maxLength={2000}
                  placeholder={`Share what you're building in the shop, an upcoming market booth, or a new piece available for sale...`}
                  className="w-full resize-none rounded-xl border border-[#E6DCD0] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#8C8277] focus:border-[#B45309] focus:outline-none"
                />

                {showPostExtras && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="url"
                      value={postImageUrl}
                      onChange={(e) => setPostImageUrl(e.target.value)}
                      placeholder="Photo URL (https://...)"
                      className="rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                    <input
                      type="url"
                      value={postLinkUrl}
                      onChange={(e) => setPostLinkUrl(e.target.value)}
                      placeholder="Shop / Project Link URL (https://...)"
                      className="rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPostExtras((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <Link2 className="h-3.5 w-3.5" />
                    {showPostExtras ? 'Hide Photo / Link' : 'Add Photo or Link'}
                  </button>
                  <button
                    type="submit"
                    disabled={postingUpdate || !postContent.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-40 cursor-pointer"
                  >
                    {postingUpdate ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Post Update
                  </button>
                </div>
              </form>
            )}

            {/* Studio Wall Updates Stream */}
            {posts.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-editorial text-lg font-bold text-[#1C1917]">
                  Workshop Updates &amp; Posts
                </h2>
                <div className="space-y-4">
                  {posts.map((post) => {
                    const meta = POST_TYPE_META[post.postType] || POST_TYPE_META.update;
                    return (
                      <article
                        key={post.id}
                        className="rounded-3xl border border-[#E6DCD0] bg-white p-5 shadow-2xs space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            {post.authorAvatar || creator.avatarUrl ? (
                              <img
                                src={post.authorAvatar || creator.avatarUrl || ''}
                                alt={post.authorName}
                                className="h-9 w-9 rounded-full object-cover border border-[#E6DCD0]"
                              />
                            ) : (
                              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1917] text-xs font-bold text-amber-300">
                                {post.authorName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-[#1C1917]">{creator.name}</span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#78716C]">{relativeDate(post.createdAt)}</div>
                            </div>
                          </div>

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => void handleDeletePost(post.id)}
                              className="rounded-lg p-1.5 text-[#78716C] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              title="Delete post"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {post.title && (
                          <h3 className="font-editorial text-base font-bold text-[#1C1917]">{post.title}</h3>
                        )}
                        <p className="text-sm leading-relaxed text-[#292524] whitespace-pre-wrap">
                          {post.content}
                        </p>

                        {post.imageUrl && (
                          <div className="overflow-hidden rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0]">
                            <img
                              src={post.imageUrl}
                              alt={post.title || 'Workshop update photo'}
                              loading="lazy"
                              className="max-h-96 w-full object-cover"
                            />
                          </div>
                        )}

                        {post.linkUrl && (
                          <a
                            href={post.linkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] px-3.5 py-2 text-xs font-bold text-[#B45309] hover:border-[#B45309]"
                          >
                            View Link
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Featured Inline Privacy-Enhanced YouTube Player */}
            {activeVideo ? (
              <div className="overflow-hidden rounded-3xl border border-[#DFD3C3] bg-white shadow-2xs">
                <div className="aspect-video w-full bg-black">
                  <iframe
                    ref={ytPlayer.iframeRef}
                    key={`timeline-${activeVideo.videoId}`}
                    src={buildYouTubeEmbedSrc(activeVideo.embedUrl)}
                    onLoad={ytPlayer.onIframeLoad}
                    title={activeVideo.title}
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="block h-full w-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
                <div className="p-5 sm:p-6 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {activeVideo.liveStatus === 'live' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                          <Radio className="h-3 w-3" />
                          Live Now
                          {activeVideo.concurrentViewers !== null && (
                            <span className="ml-1 inline-flex items-center gap-0.5">
                              <Users className="h-3 w-3" />
                              {activeVideo.concurrentViewers.toLocaleString()}
                            </span>
                          )}
                        </span>
                      ) : activeVideo.liveStatus === 'upcoming' ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                          Upcoming Stream
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#FAF6F0] border border-[#E6DCD0] px-2.5 py-0.5 text-[11px] font-semibold text-[#57534E]">
                          Released {relativeDate(activeVideo.publishedAt)}
                        </span>
                      )}
                      {activeVideo.duration && (
                        <span className="font-mono-tech text-[11px] text-[#78716C]">
                          {activeVideo.duration}
                        </span>
                      )}
                    </div>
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
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#B45309] hover:underline"
                      title="Pause here and continue watching on YouTube"
                    >
                      Open on YouTube <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  <h2 className="font-editorial text-xl font-bold text-[#1C1917] leading-snug">
                    {activeVideo.title}
                  </h2>
                  {activeVideo.description && (
                    <p className="text-xs leading-relaxed text-[#57534E] line-clamp-3">
                      {activeVideo.description}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed border-[#DFD3C3] bg-white p-10 text-center text-sm text-[#78716C]">
                No YouTube videos synced yet for {creator.name}. Visit their channel directly above.
              </div>
            )}

            {/* Latest Releases Grid */}
            {allVideos.length > 1 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-editorial text-lg font-bold text-[#1C1917]">
                    Latest Videos From {creator.name}
                  </h2>
                  {allVideos.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('videos')}
                      className="text-xs font-bold text-[#B45309] hover:underline cursor-pointer"
                    >
                      See all {allVideos.length} videos →
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {allVideos.slice(0, 6).map((vid) => {
                    const selected = activeVideo?.videoId === vid.videoId;
                    return (
                      <button
                        key={vid.videoId}
                        type="button"
                        onClick={() => {
                          setActiveVideo(vid);
                          window.scrollTo({ top: 280, behavior: 'smooth' });
                        }}
                        className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-[#B45309] bg-amber-50/40 ring-2 ring-[#B45309]/25'
                            : 'border-[#E6DCD0] bg-white hover:border-[#B45309]'
                        }`}
                      >
                        <div className="relative aspect-video w-full overflow-hidden bg-[#1C1917]">
                          <img
                            src={vid.thumbnailUrl}
                            alt={vid.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/30">
                            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/95 text-stone-950 shadow-md">
                              <Play className="h-4 w-4 fill-current ml-0.5" />
                            </span>
                          </div>
                          {vid.duration && (
                            <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-white">
                              {vid.duration}
                            </span>
                          )}
                        </div>
                        <div className="p-3.5 space-y-1">
                          <div className="font-editorial text-sm font-bold text-[#1C1917] group-hover:text-[#B45309] line-clamp-2">
                            {vid.title}
                          </div>
                          <div className="text-[11px] text-[#78716C]">
                            {vid.liveStatus === 'live'
                              ? 'Live Now'
                              : vid.liveStatus === 'upcoming'
                                ? 'Scheduled Stream'
                                : relativeDate(vid.publishedAt)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: ABOUT, LOCAL STUDIO & CONTACT                                */}
      {/* =================================================================== */}
      {activeTab === 'about' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-7 rounded-3xl border border-[#E6DCD0] bg-white p-6 sm:p-8 shadow-2xs space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                About {profile.shopName || creator.name}
              </h2>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openProfileEditor('basics')}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] px-3 py-1.5 text-xs font-bold text-[#1C1917] hover:border-[#B45309] cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit About
                </button>
              )}
            </div>

            {profile.bio ? (
              <p className="text-sm leading-relaxed text-[#292524] whitespace-pre-wrap">{profile.bio}</p>
            ) : (
              <p className="text-sm text-[#78716C]">
                No full workshop story added yet.
              </p>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2 border-t border-[#F1EAE0]">
              <div className="rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0]/60 p-4 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
                  Local Workshop Location
                </div>
                <div className="text-sm font-bold text-[#1C1917]">
                  {locationText || 'Location not listed yet'}
                </div>
                <div className="text-xs text-[#57534E]">
                  {profile.localPickupAvailable
                    ? 'Offers local pickup / studio appointments'
                    : 'Online / shipping inquiries welcome'}
                </div>
              </div>

              <div className="rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0]/60 p-4 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
                  Hours &amp; Commissions
                </div>
                <div className="text-sm font-bold text-[#1C1917]">
                  {profile.openForCommissions ? 'Open for Custom Commissions' : 'Standard Studio Schedule'}
                </div>
                <div className="text-xs text-[#57534E]">
                  {profile.businessHours || 'Reach out via email or website for current availability.'}
                </div>
              </div>
            </div>

            {profile.craftSpecialties.length > 0 && (
              <div className="space-y-2 border-t border-[#F1EAE0] pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
                  Craft Specialties &amp; Mediums
                </h3>
                <div className="flex flex-wrap gap-2">
                  {profile.craftSpecialties.map((s) => (
                    <span
                      key={s}
                      className="rounded-full bg-[#FAF6F0] border border-[#DFD3C3] px-3 py-1 text-xs font-semibold text-[#1C1917]"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {profile.gearTools.length > 0 && (
              <div className="space-y-2 border-t border-[#F1EAE0] pt-4">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#78716C]">
                  <Hammer className="h-3.5 w-3.5 text-[#B45309]" />
                  Workshop Machines &amp; Favorite Tools
                </h3>
                <div className="flex flex-wrap gap-2">
                  {profile.gearTools.map((g) => (
                    <span
                      key={g}
                      className="rounded-xl bg-stone-100 border border-stone-200 px-3 py-1.5 text-xs font-semibold text-[#292524]"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-3xl border border-[#E6DCD0] bg-white p-6 sm:p-8 shadow-2xs space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                Contact &amp; Official Links
              </h2>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openProfileEditor('contact')}
                  className="text-xs font-bold text-[#B45309] hover:underline cursor-pointer"
                >
                  Edit Links
                </button>
              )}
            </div>

            <div className="space-y-3 text-sm">
              {profile.contactEmail && (
                <a
                  href={`mailto:${profile.contactEmail}`}
                  className="flex items-center gap-3 rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0]/70 p-3.5 hover:border-[#B45309] transition-colors"
                >
                  <Mail className="h-5 w-5 text-[#B45309] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase text-[#78716C]">Email / Business Inquiries</div>
                    <div className="font-bold text-[#1C1917] break-all">{profile.contactEmail}</div>
                  </div>
                </a>
              )}
              {profile.contactPhone && (
                <a
                  href={`tel:${profile.contactPhone}`}
                  className="flex items-center gap-3 rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0]/70 p-3.5 hover:border-[#B45309] transition-colors"
                >
                  <Phone className="h-5 w-5 text-[#B45309] shrink-0" />
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#78716C]">Workshop Phone</div>
                    <div className="font-bold text-[#1C1917]">{profile.contactPhone}</div>
                  </div>
                </a>
              )}
              {profile.websiteUrl && (
                <a
                  href={profile.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0]/70 p-3.5 hover:border-[#B45309] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Globe className="h-5 w-5 text-[#B45309] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-[#78716C]">Official Website</div>
                      <div className="font-bold text-[#4752C4] truncate">{profile.websiteUrl}</div>
                    </div>
                  </div>
                  <ExternalLink className="h-4 w-4 text-[#78716C] shrink-0" />
                </a>
              )}
              {profile.shopUrl && (
                <a
                  href={profile.shopUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 hover:border-[#B45309] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ShoppingBag className="h-5 w-5 text-[#B45309] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-amber-900">Online Store / Etsy</div>
                      <div className="font-bold text-[#1C1917] truncate">{profile.shopUrl}</div>
                    </div>
                  </div>
                  <ExternalLink className="h-4 w-4 text-[#B45309] shrink-0" />
                </a>
              )}
              <a
                href={creator.channelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/50 p-3.5 hover:border-red-400 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Tv className="h-5 w-5 text-red-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase text-red-800">YouTube Channel</div>
                    <div className="font-bold text-[#1C1917] truncate">{creator.handle || creator.name}</div>
                  </div>
                </div>
                <ExternalLink className="h-4 w-4 text-red-600 shrink-0" />
              </a>
            </div>

            {socialEntries.length > 0 && (
              <div className="space-y-2 border-t border-[#F1EAE0] pt-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
                  Social Channels
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {socialEntries.map((sf) => (
                    <a
                      key={sf.key}
                      href={profile.socialLinks[sf.key]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs font-bold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309]"
                    >
                      <span>{sf.label}</span>
                      <ExternalLink className="h-3.5 w-3.5 opacity-60" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: FEATURED PROJECTS & SHOP SHOWCASE                            */}
      {/* =================================================================== */}
      {activeTab === 'projects' && (
        <section className="rounded-3xl border border-[#E6DCD0] bg-white p-6 sm:p-8 shadow-2xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                Featured Builds, Products &amp; Portfolio
              </h2>
              <p className="text-xs text-[#57534E]">
                Signature creations, plans, and shop highlights from {profile.shopName || creator.name}.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => openProfileEditor('projects')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Manage Projects
              </button>
            )}
          </div>

          {profile.featuredProjects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#DFD3C3] bg-[#FAF6F0]/60 p-10 text-center space-y-2">
              <Store className="h-8 w-8 text-[#B45309] mx-auto" />
              <div className="font-editorial text-base font-bold text-[#1C1917]">
                No featured projects added yet
              </div>
              <p className="text-xs text-[#78716C] max-w-md mx-auto">
                {canEdit
                  ? 'Add up to 8 signature creations, build plans, or Etsy/shop items to showcase your work here.'
                  : 'Once this maker claims their profile, they can showcase custom creations, plans, and shop links here.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {profile.featuredProjects.map((proj, idx) => (
                <div
                  key={idx}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E6DCD0] bg-[#FFFDF9]"
                >
                  {proj.imageUrl && (
                    <div className="aspect-video w-full overflow-hidden bg-stone-100">
                      <img
                        src={proj.imageUrl}
                        alt={proj.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-editorial text-base font-bold text-[#1C1917]">{proj.title}</h3>
                        {proj.priceOrStatus && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950 shrink-0">
                            {proj.priceOrStatus}
                          </span>
                        )}
                      </div>
                      {proj.description && (
                        <p className="text-xs text-[#57534E] leading-relaxed">{proj.description}</p>
                      )}
                    </div>
                    {proj.url && (
                      <a
                        href={proj.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#B45309] hover:underline"
                      >
                        View Project / Listing <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* =================================================================== */}
      {/* TAB 4: ALL VIDEOS                                                   */}
      {/* =================================================================== */}
      {activeTab === 'videos' && (
        <section className="space-y-5">
          {activeVideo && (
            <div className="overflow-hidden rounded-3xl border border-[#DFD3C3] bg-white shadow-2xs">
              <div className="aspect-video w-full bg-black">
                <iframe
                  ref={ytPlayer.iframeRef}
                  key={`videos-${activeVideo.videoId}`}
                  src={buildYouTubeEmbedSrc(activeVideo.embedUrl)}
                  onLoad={ytPlayer.onIframeLoad}
                  title={activeVideo.title}
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="block h-full w-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
              <div className="p-5 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial text-lg font-bold text-[#1C1917]">{activeVideo.title}</h2>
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
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#B45309] hover:underline"
                  title="Pause here and continue watching on YouTube"
                >
                  Open on YouTube <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {allVideos.map((vid) => {
              const selected = activeVideo?.videoId === vid.videoId;
              return (
                <button
                  key={vid.videoId}
                  type="button"
                  onClick={() => {
                    setActiveVideo(vid);
                    window.scrollTo({ top: 320, behavior: 'smooth' });
                  }}
                  className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-[#B45309] bg-amber-50/40 ring-2 ring-[#B45309]/25'
                      : 'border-[#E6DCD0] bg-white hover:border-[#B45309]'
                  }`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-[#1C1917]">
                    <img
                      src={vid.thumbnailUrl}
                      alt={vid.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/30">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/95 text-stone-950 shadow-md">
                        <Play className="h-4 w-4 fill-current ml-0.5" />
                      </span>
                    </div>
                    {vid.duration && (
                      <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-white">
                        {vid.duration}
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1">
                    <div className="font-editorial text-sm font-bold text-[#1C1917] group-hover:text-[#B45309] line-clamp-2">
                      {vid.title}
                    </div>
                    <div className="text-[11px] text-[#78716C]">{relativeDate(vid.publishedAt)}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Embedded Plain-English Creator Profiles, Discord Verification & Co-Owners FAQs */}
      <ComponentFaqPanel
        guideSlug="creator-profiles-claims"
        title="Crafter Profiles, Claiming Your Channel & Co-Owners — FAQs & Tips"
      />

      {/* =================================================================== */}
      {/* MODAL 1: CLAIM OWNERSHIP MODAL                                      */}
      {/* =================================================================== */}
      {showClaimModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setShowClaimModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-[#E6DCD0] bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#EFE7DC] bg-[#FBF8F3] px-6 py-4">
              <div>
                <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
                  {profile.verifiedOwner
                    ? `Request Co-Owner Access: ${creator.name}`
                    : `Claim Creator Profile: ${creator.name}`}
                </h3>
                <p className="text-xs text-[#57534E]">
                  {profile.verifiedOwner
                    ? 'Add your Discord account as a verified co-owner of this channel profile.'
                    : 'Link this channel to your Discord account for full profile management.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowClaimModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#DFD3C3] bg-white text-[#57534E] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!currentMember ? (
              <div className="p-6 space-y-4 text-xs">
                <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-[#EEF2FF] to-white p-5 space-y-3">
                  <div className="flex items-center gap-2 font-editorial text-base font-bold text-indigo-950">
                    <ShieldCheck className="h-5 w-5 text-[#5865F2]" />
                    Step 1: Sign in with Discord
                  </div>
                  <p className="text-[#44403C] leading-relaxed">
                    Sign in with your Discord account first so we can verify your identity and link your Discord account directly to <strong>{creator.name}</strong>. Once approved, you’ll have full control over your bio, local info, website/shop links, featured projects, and workshop timeline posts!
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={discordReturnHref}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#5865F2] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#4752C4] transition-colors"
                    >
                      <LogIn className="h-4 w-4" />
                      Continue with Discord
                    </a>
                    <button
                      type="button"
                      onClick={() => setShowClaimModal(false)}
                      className="rounded-xl border border-[#DFD3C3] bg-white px-4 py-2.5 text-xs font-semibold text-[#57534E] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  {!oauthConfigured && (
                    <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                      Note: Discord OAuth secrets must be configured in Cloudflare to enable sign-in.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitClaim} className="p-6 space-y-4 text-xs">
                <div className="flex items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                  {currentMember.avatarUrl ? (
                    <img
                      src={currentMember.avatarUrl}
                      alt={currentMember.displayHandle}
                      className="h-10 w-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#5865F2] text-xs font-bold text-white">
                      {currentMember.displayHandle.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="font-bold text-indigo-950">
                      Linking Discord Account: {currentMember.displayHandle}
                    </div>
                    <div className="text-[11px] text-indigo-800">
                      @{currentMember.discordUsername} · ID: {currentMember.discordUserId}
                    </div>
                  </div>
                </div>

                {myPendingClaim && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 space-y-1">
                    <div className="font-bold text-amber-950">
                      Pending Ownership Request Active
                    </div>
                    <div className="text-[11px] text-amber-900">
                      Verification Code:{' '}
                      <code className="rounded bg-white px-2 py-0.5 font-mono-tech font-bold text-[#1C1917] border border-amber-300">
                        {myPendingClaim.verificationCode}
                      </code>
                    </div>
                    <p className="text-[11px] text-amber-900">
                      Tip: Temporarily drop this code in your YouTube channel About description or message it in the BenchCraft Discord so the site owner can approve your link immediately.
                    </p>
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="font-bold text-[#1C1917]">Channel / Business Contact Email *</span>
                  <input
                    required
                    type="email"
                    value={claimEmail}
                    onChange={(e) => setClaimEmail(e.target.value)}
                    placeholder="you@yourworkshop.com"
                    className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-bold text-[#1C1917]">Verification Note / Proof of Ownership *</span>
                  <textarea
                    required
                    rows={3}
                    value={claimProof}
                    onChange={(e) => setClaimProof(e.target.value)}
                    placeholder="Tell us how to verify it's you (e.g., your official website, matching YouTube business email, or Discord message in #general)..."
                    className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                  />
                </label>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFE7DC]">
                  <button
                    type="button"
                    onClick={() => setShowClaimModal(false)}
                    className="rounded-xl border border-[#DFD3C3] px-4 py-2 text-xs font-semibold text-[#57534E] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingClaim}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#5865F2] px-4 py-2 text-xs font-bold text-white hover:bg-[#4752C4] disabled:opacity-50 cursor-pointer"
                  >
                    {submittingClaim && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {myPendingClaim ? 'Update Request' : 'Submit Ownership Request'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2: FULL CREATOR PROFILE EDITOR (FOR LINKED DISCORD OWNER)     */}
      {/* =================================================================== */}
      {showEditModal && draftProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setShowEditModal(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl border border-[#E6DCD0] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 border-b border-[#EFE7DC] bg-[#FBF8F3] px-6 py-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
                    Manage Creator Profile — {creator.name}
                  </h3>
                  <p className="text-xs text-[#57534E]">
                    Customize your studio identity, local workshop info, contact links, tools, and featured builds.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#DFD3C3] bg-white text-[#57534E] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'basics', label: '1. Basics & Cover' },
                    { id: 'local', label: '2. Local & Business' },
                    { id: 'contact', label: '3. Contact & Socials' },
                    { id: 'projects', label: '4. Gear & Projects' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setEditTab(t.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      editTab === t.id
                        ? 'bg-[#1C1917] text-amber-200'
                        : 'bg-white border border-[#DFD3C3] text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="p-6 space-y-4 text-xs">
              {editTab === 'basics' && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <span className="font-bold text-[#1C1917]">Cover Banner Theme</span>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {COVER_THEMES.map((th) => (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => setDraftProfile({ ...draftProfile, coverTheme: th.id })}
                          className={`rounded-xl border p-2 text-left cursor-pointer ${
                            draftProfile.coverTheme === th.id
                              ? 'border-[#B45309] ring-2 ring-[#B45309]/25'
                              : 'border-[#DFD3C3]'
                          }`}
                        >
                          <div className={`h-8 w-full rounded-lg bg-gradient-to-r ${th.css}`} />
                          <div className="mt-1 text-[11px] font-semibold text-[#1C1917]">{th.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#1C1917]">Custom Cover Photo URL (Optional)</span>
                    <input
                      type="url"
                      value={draftProfile.bannerUrl}
                      onChange={(e) => setDraftProfile({ ...draftProfile, bannerUrl: e.target.value })}
                      placeholder="https://... (overrides gradient theme)"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#1C1917]">Workshop / Business Name</span>
                    <input
                      type="text"
                      value={draftProfile.shopName}
                      onChange={(e) => setDraftProfile({ ...draftProfile, shopName: e.target.value })}
                      placeholder="e.g. Oak & Iron Furniture Co."
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#1C1917]">Headline / Tagline</span>
                    <input
                      type="text"
                      maxLength={140}
                      value={draftProfile.tagline}
                      onChange={(e) => setDraftProfile({ ...draftProfile, tagline: e.target.value })}
                      placeholder="e.g. Hand-cut joinery, CNC walnut trays & small-batch shop jigs"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#1C1917]">Full Bio / Workshop Story</span>
                    <textarea
                      rows={5}
                      maxLength={2400}
                      value={draftProfile.bio}
                      onChange={(e) => setDraftProfile({ ...draftProfile, bio: e.target.value })}
                      placeholder="Tell visitors about your craft background, what you make, custom order process, and what your channel covers..."
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#1C1917]">Craft Specialties (comma-separated)</span>
                    <input
                      type="text"
                      value={specialtiesInput}
                      onChange={(e) => setSpecialtiesInput(e.target.value)}
                      placeholder="Woodturning, Live-Edge Tables, 3D Printed Enclosures, Laser Engraving"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>
                </div>
              )}

              {editTab === 'local' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">City</span>
                    <input
                      type="text"
                      value={draftProfile.locationCity}
                      onChange={(e) => setDraftProfile({ ...draftProfile, locationCity: e.target.value })}
                      placeholder="e.g. Portland"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">State / Province</span>
                    <input
                      type="text"
                      value={draftProfile.locationState}
                      onChange={(e) => setDraftProfile({ ...draftProfile, locationState: e.target.value })}
                      placeholder="e.g. OR or ON"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">Country</span>
                    <input
                      type="text"
                      value={draftProfile.locationCountry}
                      onChange={(e) => setDraftProfile({ ...draftProfile, locationCountry: e.target.value })}
                      placeholder="e.g. United States or Canada"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1 sm:col-span-3">
                    <span className="font-bold text-[#1C1917]">Business Hours / Studio Visit Notes</span>
                    <input
                      type="text"
                      value={draftProfile.businessHours}
                      onChange={(e) => setDraftProfile({ ...draftProfile, businessHours: e.target.value })}
                      placeholder="e.g. Mon–Fri 9am–5pm · Saturday studio visits by appointment"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <div className="sm:col-span-3 space-y-2.5 pt-2">
                    <label className="flex items-center gap-2.5 rounded-2xl border border-[#E6DCD0] bg-[#FAF6F0]/60 p-3.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftProfile.openForCommissions}
                        onChange={(e) =>
                          setDraftProfile({ ...draftProfile, openForCommissions: e.target.checked })
                        }
                        className="h-4 w-4 accent-[#B45309]"
                      />
                      <div>
                        <div className="font-bold text-[#1C1917]">Open for Custom Commissions</div>
                        <div className="text-[11px] text-[#57534E]">
                          Shows a green “Open for Custom Commissions” badge on your profile header.
                        </div>
                      </div>
                    </label>

                    <label className="flex items-center gap-2.5 rounded-2xl border border-[#E6DCD0] bg-[#FAF6F0]/60 p-3.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftProfile.localPickupAvailable}
                        onChange={(e) =>
                          setDraftProfile({ ...draftProfile, localPickupAvailable: e.target.checked })
                        }
                        className="h-4 w-4 accent-[#B45309]"
                      />
                      <div>
                        <div className="font-bold text-[#1C1917]">Local Pickup / Studio Visits Available</div>
                        <div className="text-[11px] text-[#57534E]">
                          Lets local buyers know they can pick up orders or visit your studio.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {editTab === 'contact' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">Public Business Email</span>
                      <input
                        type="email"
                        value={draftProfile.contactEmail}
                        onChange={(e) => setDraftProfile({ ...draftProfile, contactEmail: e.target.value })}
                        placeholder="hello@yourworkshop.com"
                        className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">Public Shop Phone (Optional)</span>
                      <input
                        type="text"
                        value={draftProfile.contactPhone}
                        onChange={(e) => setDraftProfile({ ...draftProfile, contactPhone: e.target.value })}
                        placeholder="(555) 123-4567"
                        className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">Primary Website URL</span>
                      <input
                        type="url"
                        value={draftProfile.websiteUrl}
                        onChange={(e) => setDraftProfile({ ...draftProfile, websiteUrl: e.target.value })}
                        placeholder="https://yourworkshop.com"
                        className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">Online Store / Etsy / Shopify URL</span>
                      <input
                        type="url"
                        value={draftProfile.shopUrl}
                        onChange={(e) => setDraftProfile({ ...draftProfile, shopUrl: e.target.value })}
                        placeholder="https://etsy.com/shop/yourstudio"
                        className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="space-y-2 border-t border-[#EFE7DC] pt-3">
                    <div className="font-bold text-[#1C1917]">Social &amp; Maker Platform Links</div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {SOCIAL_FIELDS.map((sf) => (
                        <label key={sf.key} className="space-y-1">
                          <span className="font-semibold text-[#57534E]">{sf.label}</span>
                          <input
                            type="url"
                            value={draftProfile.socialLinks[sf.key] || ''}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                socialLinks: { ...draftProfile.socialLinks, [sf.key]: e.target.value },
                              })
                            }
                            placeholder={sf.placeholder}
                            className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {editTab === 'projects' && (
                <div className="space-y-4">
                  <label className="block space-y-1">
                    <span className="font-bold text-[#1C1917]">Favorite Shop Tools &amp; Machines (comma-separated)</span>
                    <input
                      type="text"
                      value={gearInput}
                      onChange={(e) => setGearInput(e.target.value)}
                      placeholder="QIDI Plus4, Creality K2 Plus, SawStop PCS, Shapeoko 5 Pro, Lie-Nielsen No. 4"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <div className="space-y-3 border-t border-[#EFE7DC] pt-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#1C1917]">
                        Featured Projects &amp; Shop Items ({draftProfile.featuredProjects.length}/8)
                      </span>
                      {draftProfile.featuredProjects.length < 8 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftProfile({
                              ...draftProfile,
                              featuredProjects: [
                                ...draftProfile.featuredProjects,
                                { title: '', description: '', imageUrl: '', url: '', priceOrStatus: '' },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-[#FAF6F0] border border-[#DFD3C3] px-3 py-1.5 text-[11px] font-bold text-[#B45309] hover:border-[#B45309] cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Featured Project
                        </button>
                      )}
                    </div>

                    {draftProfile.featuredProjects.map((proj: CreatorFeaturedProject, idx: number) => (
                      <div
                        key={idx}
                        className="rounded-2xl border border-[#E6DCD0] bg-[#FAF6F0]/50 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#78716C]">Project #{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftProfile({
                                ...draftProfile,
                                featuredProjects: draftProfile.featuredProjects.filter((_, i) => i !== idx),
                              })
                            }
                            className="text-red-700 hover:underline text-[11px] font-semibold cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <input
                            type="text"
                            value={proj.title}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                featuredProjects: draftProfile.featuredProjects.map((p, i) =>
                                  i === idx ? { ...p, title: e.target.value } : p
                                ),
                              })
                            }
                            placeholder="Project or Product Title"
                            className="sm:col-span-2 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs"
                          />
                          <input
                            type="text"
                            value={proj.priceOrStatus || ''}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                featuredProjects: draftProfile.featuredProjects.map((p, i) =>
                                  i === idx ? { ...p, priceOrStatus: e.target.value } : p
                                ),
                              })
                            }
                            placeholder="Price / Status (e.g. $185 or Custom)"
                            className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs"
                          />
                          <input
                            type="url"
                            value={proj.imageUrl || ''}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                featuredProjects: draftProfile.featuredProjects.map((p, i) =>
                                  i === idx ? { ...p, imageUrl: e.target.value } : p
                                ),
                              })
                            }
                            placeholder="Photo URL (https://...)"
                            className="sm:col-span-2 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs"
                          />
                          <input
                            type="url"
                            value={proj.url || ''}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                featuredProjects: draftProfile.featuredProjects.map((p, i) =>
                                  i === idx ? { ...p, url: e.target.value } : p
                                ),
                              })
                            }
                            placeholder="Product / Plan URL"
                            className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs"
                          />
                          <textarea
                            rows={2}
                            value={proj.description}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                featuredProjects: draftProfile.featuredProjects.map((p, i) =>
                                  i === idx ? { ...p, description: e.target.value } : p
                                ),
                              })
                            }
                            placeholder="Short description of materials, dimensions, or build notes..."
                            className="sm:col-span-3 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#EFE7DC]">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="rounded-xl border border-[#DFD3C3] px-4 py-2 text-xs font-semibold text-[#57534E] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-5 py-2 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-50 cursor-pointer"
                >
                  {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Creator Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
