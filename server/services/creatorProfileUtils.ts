/**
 * Shared Web-Standard Creator Profile ("Facebook Profile for Crafters"),
 * Ownership Claim, and Profile Timeline Post utilities.
 * Zero Node-only imports so both Express and Cloudflare Workers share identical logic.
 */

import type {
  CreatorChannelOwner,
  CreatorClaimRequest,
  CreatorFeaturedProject,
  CreatorPost,
  CreatorProfile,
  CreatorSocialLinks,
} from '../types.js';

export const CREATOR_PROFILES_SCHEMA_VERSION = 'creator_profiles_v1';

export const COVER_THEME_PRESETS: Array<{ id: string; label: string; css: string }> = [
  { id: 'workshop_amber', label: 'Warm Workshop Oak', css: 'from-[#1C1917] via-[#3A2718] to-[#78350F]' },
  { id: 'makerspace_slate', label: 'Makerspace Slate', css: 'from-[#0F172A] via-[#1E293B] to-[#334155]' },
  { id: 'digital_indigo', label: 'Digital Fab Indigo', css: 'from-[#1E1B4B] via-[#312E81] to-[#4C1D95]' },
  { id: 'emerald_studio', label: 'Studio Forest', css: 'from-[#064E3B] via-[#065F46] to-[#0F766E]' },
  { id: 'copper_forge', label: 'Copper & Forge', css: 'from-[#291512] via-[#7C2D12] to-[#B45309]' },
  { id: 'crimson_craft', label: 'Artisan Crimson', css: 'from-[#2B1018] via-[#881337] to-[#9F1239]' },
];

export function sanitizeHttpUrl(raw: unknown, maxLen = 300): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, maxLen);
  } catch {
    return '';
  }
}

export function sanitizeSafeReturnPath(raw: unknown, fallback = '/community'): string {
  const s = String(raw || '').trim();
  if (!s || !s.startsWith('/') || s.startsWith('//') || s.includes('\\') || /[\r\n]/.test(s)) {
    return fallback;
  }
  return s.slice(0, 200);
}

export function generateClaimVerificationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = 'BC-';
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

function safeJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function defaultCreatorProfile(channelRowId: number): CreatorProfile {
  return {
    channelRowId,
    ownerDiscordUserId: null,
    ownerDiscordHandle: null,
    verifiedOwner: false,
    owners: [],
    bannerUrl: '',
    coverTheme: 'workshop_amber',
    tagline: '',
    bio: '',
    locationCity: '',
    locationState: '',
    locationCountry: '',
    shopName: '',
    craftSpecialties: [],
    openForCommissions: false,
    localPickupAvailable: false,
    contactEmail: '',
    contactPhone: '',
    websiteUrl: '',
    shopUrl: '',
    socialLinks: {},
    businessHours: '',
    gearTools: [],
    featuredProjects: [],
    updatedAt: null,
  };
}

export function parseCreatorProfileRow(
  channelRowId: number,
  row: Record<string, unknown> | null | undefined,
  explicitOwners?: CreatorChannelOwner[]
): CreatorProfile {
  if (!row) {
    const base = defaultCreatorProfile(channelRowId);
    if (explicitOwners && explicitOwners.length > 0) {
      base.owners = explicitOwners;
      base.ownerDiscordUserId = explicitOwners[0].discordUserId;
      base.ownerDiscordHandle = explicitOwners[0].discordHandle;
      base.verifiedOwner = true;
    }
    return base;
  }
  const legacyId = row.owner_discord_user_id ? String(row.owner_discord_user_id) : null;
  const legacyHandle = row.owner_discord_handle ? String(row.owner_discord_handle) : null;
  const owners: CreatorChannelOwner[] =
    explicitOwners && explicitOwners.length > 0
      ? explicitOwners
      : legacyId
        ? [{ discordUserId: legacyId, discordHandle: legacyHandle || `Discord #${legacyId.slice(-4)}` }]
        : [];
  const primary = owners[0] || null;
  return {
    channelRowId,
    ownerDiscordUserId: primary ? primary.discordUserId : legacyId,
    ownerDiscordHandle: primary ? primary.discordHandle : legacyHandle,
    verifiedOwner: owners.length > 0 || Boolean(row.verified_owner),
    owners,
    bannerUrl: String(row.banner_url || ''),
    coverTheme: String(row.cover_theme || 'workshop_amber'),
    tagline: String(row.tagline || ''),
    bio: String(row.bio || ''),
    locationCity: String(row.location_city || ''),
    locationState: String(row.location_state || ''),
    locationCountry: String(row.location_country || ''),
    shopName: String(row.shop_name || ''),
    craftSpecialties: safeJson<string[]>(row.craft_specialties_json, []),
    openForCommissions: Boolean(row.open_for_commissions),
    localPickupAvailable: Boolean(row.local_pickup_available),
    contactEmail: String(row.contact_email || ''),
    contactPhone: String(row.contact_phone || ''),
    websiteUrl: String(row.website_url || ''),
    shopUrl: String(row.shop_url || ''),
    socialLinks: safeJson<CreatorSocialLinks>(row.social_links_json, {}),
    businessHours: String(row.business_hours || ''),
    gearTools: safeJson<string[]>(row.gear_tools_json, []),
    featuredProjects: safeJson<CreatorFeaturedProject[]>(row.featured_projects_json, []),
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

export function sanitizeCreatorProfileUpdate(input: Partial<CreatorProfile>): {
  bannerUrl: string;
  coverTheme: string;
  tagline: string;
  bio: string;
  locationCity: string;
  locationState: string;
  locationCountry: string;
  shopName: string;
  craftSpecialties: string[];
  openForCommissions: boolean;
  localPickupAvailable: boolean;
  contactEmail: string;
  contactPhone: string;
  websiteUrl: string;
  shopUrl: string;
  socialLinks: CreatorSocialLinks;
  businessHours: string;
  gearTools: string[];
  featuredProjects: CreatorFeaturedProject[];
} {
  const validThemes = new Set(COVER_THEME_PRESETS.map((t) => t.id));
  const coverTheme = validThemes.has(String(input.coverTheme || ''))
    ? String(input.coverTheme)
    : 'workshop_amber';

  const cleanTags = (arr: unknown, maxItems: number, maxLen: number): string[] => {
    if (!Array.isArray(arr)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of arr) {
      const val = String(raw || '').trim().slice(0, maxLen);
      if (!val || seen.has(val.toLowerCase())) continue;
      seen.add(val.toLowerCase());
      out.push(val);
      if (out.length >= maxItems) break;
    }
    return out;
  };

  const rawSocials = (input.socialLinks || {}) as Record<string, unknown>;
  const socialLinks: CreatorSocialLinks = {};
  const socialKeys: Array<keyof CreatorSocialLinks> = [
    'instagram',
    'tiktok',
    'facebook',
    'discord',
    'patreon',
    'printables',
    'github',
    'x',
  ];
  for (const key of socialKeys) {
    const cleaned = sanitizeHttpUrl(rawSocials[key], 260);
    if (cleaned) socialLinks[key] = cleaned;
  }

  const featuredProjects: CreatorFeaturedProject[] = [];
  if (Array.isArray(input.featuredProjects)) {
    for (const raw of input.featuredProjects.slice(0, 8)) {
      if (!raw || typeof raw !== 'object') continue;
      const title = String(raw.title || '').trim().slice(0, 100);
      if (!title) continue;
      featuredProjects.push({
        title,
        description: String(raw.description || '').trim().slice(0, 320),
        imageUrl: sanitizeHttpUrl(raw.imageUrl, 300) || undefined,
        url: sanitizeHttpUrl(raw.url, 300) || undefined,
        priceOrStatus: String(raw.priceOrStatus || '').trim().slice(0, 50) || undefined,
      });
    }
  }

  const emailRaw = String(input.contactEmail || '').trim().slice(0, 120);
  const contactEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) ? emailRaw : '';

  return {
    bannerUrl: sanitizeHttpUrl(input.bannerUrl, 360),
    coverTheme,
    tagline: String(input.tagline || '').trim().slice(0, 140),
    bio: String(input.bio || '').trim().slice(0, 2400),
    locationCity: String(input.locationCity || '').trim().slice(0, 80),
    locationState: String(input.locationState || '').trim().slice(0, 40),
    locationCountry: String(input.locationCountry || '').trim().slice(0, 60),
    shopName: String(input.shopName || '').trim().slice(0, 100),
    craftSpecialties: cleanTags(input.craftSpecialties, 12, 40),
    openForCommissions: Boolean(input.openForCommissions),
    localPickupAvailable: Boolean(input.localPickupAvailable),
    contactEmail,
    contactPhone: String(input.contactPhone || '').trim().slice(0, 40),
    websiteUrl: sanitizeHttpUrl(input.websiteUrl, 300),
    shopUrl: sanitizeHttpUrl(input.shopUrl, 300),
    socialLinks,
    businessHours: String(input.businessHours || '').trim().slice(0, 180),
    gearTools: cleanTags(input.gearTools, 16, 70),
    featuredProjects,
  };
}

export function parseCreatorPostRow(row: Record<string, unknown>): CreatorPost {
  const rawType = String(row.post_type || 'update');
  const postType: CreatorPost['postType'] =
    rawType === 'project' || rawType === 'event' || rawType === 'for_sale' ? rawType : 'update';
  return {
    id: Number(row.id),
    channelRowId: Number(row.channel_row_id),
    authorDiscordId: String(row.author_discord_id || ''),
    authorName: String(row.author_name || 'Maker'),
    authorAvatar: row.author_avatar ? String(row.author_avatar) : null,
    postType,
    title: String(row.title || ''),
    content: String(row.content || ''),
    imageUrl: row.image_url ? String(row.image_url) : null,
    linkUrl: row.link_url ? String(row.link_url) : null,
    createdAt: String(row.created_at || ''),
  };
}

export function parseCreatorClaimRow(row: Record<string, unknown>): CreatorClaimRequest {
  const rawStatus = String(row.status || 'pending');
  const status: CreatorClaimRequest['status'] =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
  return {
    id: Number(row.id),
    channelRowId: Number(row.channel_row_id),
    channelName: row.channel_name ? String(row.channel_name) : undefined,
    channelHandle: row.channel_handle ? String(row.channel_handle) : undefined,
    channelAvatar: row.channel_avatar ? String(row.channel_avatar) : null,
    discordUserId: String(row.discord_user_id || ''),
    discordUsername: String(row.discord_username || ''),
    discordDisplayHandle: String(row.discord_display_handle || ''),
    discordAvatarUrl: row.discord_avatar_url ? String(row.discord_avatar_url) : null,
    contactEmail: String(row.contact_email || ''),
    proofNote: String(row.proof_note || ''),
    verificationCode: String(row.verification_code || ''),
    status,
    adminNote: row.admin_note ? String(row.admin_note) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    createdAt: String(row.created_at || ''),
  };
}
