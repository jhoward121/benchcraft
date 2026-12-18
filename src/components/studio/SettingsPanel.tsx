import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  Save,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AppSettings, SiteStatusBanner } from '../../types';

interface SettingsPanelProps {
  settings: AppSettings | null;
  onRefreshAll: () => Promise<void>;
  onSiteStatusChange?: (banner: SiteStatusBanner) => void;
}

const EMPTY_BANNER: SiteStatusBanner = {
  enabled: false,
  severity: 'warning',
  title: '',
  message: '',
  affectedArea: '',
  updatedAt: null,
};

export function SettingsPanel({ settings, onRefreshAll, onSiteStatusChange }: SettingsPanelProps) {
  const [form, setForm] = useState<AppSettings | null>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<
    Array<{ id: string; label: string; status: 'pass' | 'warn'; detail: string }>
  >([]);
  const [banner, setBanner] = useState<SiteStatusBanner>(EMPTY_BANNER);
  const [savingBanner, setSavingBanner] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    void api
      .getStudioSiteStatus()
      .then((res) => setBanner(res.banner))
      .catch(() => {});
  }, []);

  const saveBannerState = async (nextBanner: SiteStatusBanner, customMsg?: string) => {
    setSavingBanner(true);
    setBannerNotice(null);
    try {
      const res = await api.updateStudioSiteStatus(nextBanner);
      setBanner(res.banner);
      if (onSiteStatusChange) onSiteStatusChange(res.banner);
      setBannerNotice(
        customMsg ||
          (res.banner.enabled
            ? 'Site issue notice is now LIVE at the top of benchcraft.cloud.'
            : 'Site issue notice is hidden — all visitors see the clean default top bar.')
      );
    } catch (err) {
      setBannerNotice(err instanceof Error ? err.message : 'Failed to update site issue banner.');
    } finally {
      setSavingBanner(false);
    }
  };

  const loadReadiness = () => {
    void api
      .getComplianceReadiness()
      .then((res) => setReadiness(res.checks))
      .catch(() => {});
  };

  useEffect(() => {
    loadReadiness();
  }, [settings]);

  if (!form) {
    return (
      <div className="rounded-2xl border border-[#E6DCD0] bg-white p-8 text-center text-xs text-[#78716C]">
        Loading settings...
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    try {
      const res = await api.updateSettings(form);
      setSavedNotice(
        `Settings saved! Dynamically rebuilt ${res.refreshedLinks} tracked affiliate URLs and restarted the automation scheduler.`
      );
      await onRefreshAll();
      loadReadiness();
    } catch (err) {
      setSavedNotice(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hidden Top Site Issue & Maintenance Banner Controller */}
      <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-[#B45309]" />
              <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                Top-of-Site Issue &amp; Maintenance Banner
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono-tech text-[10px] font-bold uppercase tracking-wider border ${
                  banner.enabled && banner.message.trim()
                    ? 'border-amber-400 bg-amber-100 text-amber-950'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {banner.enabled && banner.message.trim() ? 'LIVE ON SITE' : 'HIDDEN (ALL NORMAL)'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#78716C]">
              Normally completely hidden (0px). Turn this ON only when you are actively addressing a site functionality issue so visitors know you&apos;re on it.
            </p>
          </div>
          {banner.enabled && (
            <button
              type="button"
              disabled={savingBanner}
              onClick={() =>
                void saveBannerState(
                  { ...banner, enabled: false },
                  'Issue marked resolved — top banner is now hidden across benchcraft.cloud.'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Issue Resolved — Hide Banner
            </button>
          )}
        </div>

        {bannerNotice && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950">
            {bannerNotice}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
              Notice Type
            </label>
            <select
              value={banner.severity}
              onChange={(e) =>
                setBanner({
                  ...banner,
                  severity: e.target.value as SiteStatusBanner['severity'],
                })
              }
              className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs font-medium text-[#1C1917]"
            >
              <option value="warning">Working on Issue (Amber)</option>
              <option value="maintenance">Service Disruption / Maintenance (Red)</option>
              <option value="info">Site Update / Notice (Blue)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
              Affected Area (Optional Badge)
            </label>
            <input
              type="text"
              maxLength={60}
              placeholder="e.g., Creator Sync, Community Chat, 3D CAD"
              value={banner.affectedArea}
              onChange={(e) => setBanner({ ...banner, affectedArea: e.target.value })}
              className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
              Short Headline
            </label>
            <input
              type="text"
              maxLength={120}
              placeholder="e.g., Working on Channel Sync"
              value={banner.title}
              onChange={(e) => setBanner({ ...banner, title: e.target.value })}
              className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
            Status Message Shown to Visitors
          </label>
          <textarea
            rows={2}
            maxLength={420}
            placeholder="e.g., We are actively updating YouTube live stream syncing. All calculators, 3D CAD, Cut Studio, and articles continue working normally."
            value={banner.message}
            onChange={(e) => setBanner({ ...banner, message: e.target.value })}
            className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
          />
        </div>

        {/* Live Preview when message has text */}
        {banner.message.trim() && (
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
              Live Visitor Preview
            </div>
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                banner.severity === 'maintenance'
                  ? 'bg-rose-950 text-rose-50 border border-rose-400/40'
                  : banner.severity === 'info'
                    ? 'bg-slate-900 text-sky-50 border border-sky-400/40'
                    : 'bg-[#2A1D0D] text-amber-50 border border-amber-400/40'
              }`}
            >
              {banner.severity === 'maintenance' ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-300" />
              ) : banner.severity === 'info' ? (
                <Info className="h-3.5 w-3.5 shrink-0 text-sky-300" />
              ) : (
                <Wrench className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                {banner.affectedArea.trim() && (
                  <span className="rounded-full bg-white/15 px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase">
                    {banner.affectedArea.trim()}
                  </span>
                )}
                {banner.title.trim() && <strong>{banner.title.trim()}:</strong>}
                <span>{banner.message.trim()}</span>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1C1917] cursor-pointer">
            <input
              type="checkbox"
              checked={banner.enabled}
              onChange={(e) => setBanner({ ...banner, enabled: e.target.checked })}
              className="h-4 w-4 rounded border-[#D8CBB8] text-[#B45309] focus:ring-[#B45309]"
            />
            Display this notice at the top of benchcraft.cloud
          </label>

          <button
            type="button"
            disabled={savingBanner || (banner.enabled && !banner.message.trim())}
            onClick={() => void saveBannerState(banner)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#292524] disabled:opacity-45 cursor-pointer"
          >
            {savingBanner ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {banner.enabled ? 'Publish Issue Banner' : 'Save Hidden Draft'}
          </button>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
      {savedNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          <span>{savedNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Affiliate Network Credentials */}
        <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5 space-y-4">
          <div>
            <h3 className="font-editorial text-base font-bold text-[#1C1917]">
              Affiliate Network IDs &amp; Tags
            </h3>
            <p className="text-xs text-[#78716C]">
              Active approved programs automatically handle 100% of site links. Leave pending programs blank until approved; saving rewrites all affiliate URLs immediately.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
              Active Approved Affiliate Programs
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  Amazon Associates Tag
                </label>
                <input
                  type="text"
                  placeholder="benchcraft20-20"
                  value={form.amazonAffiliateTag}
                  onChange={(e) => setForm({ ...form, amazonAffiliateTag: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 font-mono-tech text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  Awin Publisher ID (NorthSky)
                </label>
                <input
                  type="text"
                  placeholder="3178841"
                  value={form.awinAffiliateId}
                  onChange={(e) => setForm({ ...form, awinAffiliateId: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 font-mono-tech text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  NorthSky Awin MID
                </label>
                <input
                  type="text"
                  placeholder="119387"
                  value={form.northskyAwinMid}
                  onChange={(e) => setForm({ ...form, northskyAwinMid: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 font-mono-tech text-xs"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
              Pending / Optional Programs (Leave Blank Until Approved)
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  Bookshop.org Affiliate ID
                </label>
                <input
                  type="text"
                  placeholder="Optional — routes to Amazon while blank"
                  value={form.bookshopAffiliateId}
                  onChange={(e) => setForm({ ...form, bookshopAffiliateId: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  Woodcraft / CJ Affiliate ID
                </label>
                <input
                  type="text"
                  placeholder="Optional — routes to NorthSky while blank"
                  value={form.woodcraftAffiliateId}
                  onChange={(e) => setForm({ ...form, woodcraftAffiliateId: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  Rockler / Impact ID
                </label>
                <input
                  type="text"
                  placeholder="Optional — routes to NorthSky while blank"
                  value={form.rocklerAffiliateId}
                  onChange={(e) => setForm({ ...form, rocklerAffiliateId: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  MatterHackers Affiliate ID
                </label>
                <input
                  type="text"
                  placeholder="Optional — routes to Amazon while blank"
                  value={form.matterhackersAffiliateId}
                  onChange={(e) => setForm({ ...form, matterhackersAffiliateId: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  Impact Partner ID (xTool/Direct)
                </label>
                <input
                  type="text"
                  placeholder="Optional — routes to Amazon while blank"
                  value={form.impactPartnerId}
                  onChange={(e) => setForm({ ...form, impactPartnerId: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Third-Party Ad Networks & YouTube API */}
        <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5 space-y-4">
          <div>
            <h3 className="font-editorial text-base font-bold text-[#1C1917]">
              Third-Party Ad Networks & Content APIs
            </h3>
            <p className="text-xs text-[#78716C]">
              Connect Google AdSense / programmatic slots and optional YouTube Data API v3.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                Monetization Serving Mix
              </label>
              <select
                value={form.thirdPartyMode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    thirdPartyMode: e.target.value as AppSettings['thirdPartyMode'],
                  })
                }
                className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="affiliate_only">Affiliate-Only Mode (NorthSky Supply + Amazon — Recommended)</option>
                <option value="hybrid">Hybrid: Affiliates + Third-Party Display/Native</option>
                <option value="adsense_priority">Third-Party Display &amp; Sponsor Priority</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  Google AdSense Publisher ID
                </label>
                <input
                  type="text"
                  placeholder="ca-pub-xxxxxxxxxxxxxxxx"
                  value={form.adsenseClientId}
                  onChange={(e) => setForm({ ...form, adsenseClientId: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  YouTube Data API v3 Key (Optional)
                </label>
                <input
                  type="password"
                  placeholder="Uses zero-key RSS feeds by default"
                  value={form.youtubeApiKey}
                  onChange={(e) => setForm({ ...form, youtubeApiKey: e.target.value })}
                  className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Automation Controls */}
        <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5 space-y-4">
          <h3 className="font-editorial text-base font-bold text-[#1C1917]">
            Autonomous Engine Controls
          </h3>
          <div className="space-y-3 text-xs">
            <label className="flex items-center justify-between gap-4 rounded-xl bg-[#FAF6F0] px-3.5 py-2.5">
              <span>
                <strong className="block text-[#1C1917]">Background Automation Scheduler</strong>
                <span className="text-[#78716C]">Automatically curates, mints affiliates & optimizes ads</span>
              </span>
              <input
                type="checkbox"
                checked={form.automationEnabled}
                onChange={(e) => setForm({ ...form, automationEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#B45309]"
              />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-xl bg-[#FAF6F0] px-3.5 py-2.5">
              <span>
                <strong className="block text-[#1C1917]">Live Public Feed Ingestion</strong>
                <span className="text-[#78716C]">Fetch YouTube RSS, Google News, Open Library/Books & Maker RSS</span>
              </span>
              <input
                type="checkbox"
                checked={form.liveNetworkFetch}
                onChange={(e) => setForm({ ...form, liveNetworkFetch: e.target.checked })}
                className="h-4 w-4 accent-[#B45309]"
              />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-xl bg-[#FAF6F0] px-3.5 py-2.5">
              <span>
                <strong className="block text-[#1C1917]">Automatic Affiliate Minting</strong>
                <span className="text-[#78716C]">Auto-generate /go/:slug offers from detected tools & ISBNs</span>
              </span>
              <input
                type="checkbox"
                checked={form.autoAffiliateCreation}
                onChange={(e) => setForm({ ...form, autoAffiliateCreation: e.target.checked })}
                className="h-4 w-4 accent-[#B45309]"
              />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-xl bg-[#FAF6F0] px-3.5 py-2.5">
              <span>
                <strong className="block text-[#1C1917]">Multi-Armed Bandit Ad Optimizer</strong>
                <span className="text-[#78716C]">Rebalance creative weights and auto-pause low-CTR ads</span>
              </span>
              <input
                type="checkbox"
                checked={form.autoAdOptimization}
                onChange={(e) => setForm({ ...form, autoAdOptimization: e.target.checked })}
                className="h-4 w-4 accent-[#B45309]"
              />
            </label>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  Run Interval (Minutes)
                </label>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={form.automationIntervalMinutes}
                  onChange={(e) =>
                    setForm({ ...form, automationIntervalMinutes: Number(e.target.value) || 30 })
                  }
                  className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                  In-Feed Ad Every N Cards
                </label>
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={form.inFeedAdFrequency}
                  onChange={(e) =>
                    setForm({ ...form, inFeedAdFrequency: Number(e.target.value) || 4 })
                  }
                  className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Compliance Guardrails */}
        <div className="rounded-2xl border border-emerald-200 bg-[#F4FAF6] p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-900">
            <ShieldCheck className="h-5 w-5" />
            <h3 className="font-editorial text-base font-bold">
              Built-In Monetization & Creator Compliance
            </h3>
          </div>
          <ul className="space-y-2 text-xs text-emerald-950/85">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
              <span>
                <strong>YouTube ToS Safe:</strong> Official privacy-enhanced YouTube iframe embeds; contextual ads render strictly alongside or beneath the player, never overlaid on video frames.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
              <span>
                <strong>FTC & SEO Affiliate Hygiene:</strong> Automatic FTC disclosure notices plus{' '}
                <code className="font-mono-tech">rel=&quot;sponsored noopener noreferrer&quot;</code> on all affiliate & sponsor links.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
              <span>
                <strong>Editorial Fair Use & Attribution:</strong> Curates official RSS summaries, public book preview excerpts, and always links back to the original creator or publisher.
              </span>
            </li>
          </ul>
          <label className="mt-2 flex items-center justify-between rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-emerald-950">Display FTC Affiliate Disclosure Banner</span>
            <input
              type="checkbox"
              checked={form.ftcDisclosureEnabled}
              onChange={(e) => setForm({ ...form, ftcDisclosureEnabled: e.target.checked })}
              className="h-4 w-4 accent-emerald-700"
            />
          </label>
        </div>
        {/* Live Pre-Approval Readiness Checklist */}
        <div className="lg:col-span-2 rounded-2xl border border-[#DFD3C3] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-700" />
              <div>
                <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                  AdSense &amp; Amazon Associates Pre-Approval Readiness
                </h3>
                <p className="text-xs text-[#78716C]">
                  Live audit of trust pages, Amazon Section 4 price rules, machine endpoints, and studio auth.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tech">
              <a
                href="/ads.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFD3C3] bg-[#FAF6F0] px-2.5 py-1 text-[#44403C] hover:border-[#B45309]"
              >
                /ads.txt <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="/robots.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFD3C3] bg-[#FAF6F0] px-2.5 py-1 text-[#44403C] hover:border-[#B45309]"
              >
                /robots.txt <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFD3C3] bg-[#FAF6F0] px-2.5 py-1 text-[#44403C] hover:border-[#B45309]"
              >
                /sitemap.xml <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {readiness.map((chk) => (
              <div
                key={chk.id}
                className={`rounded-xl border p-3 text-xs flex items-start gap-2.5 ${
                  chk.status === 'pass'
                    ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                    : 'border-amber-200 bg-amber-50/70 text-amber-950'
                }`}
              >
                {chk.status === 'pass' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                )}
                <div>
                  <div className="font-semibold">{chk.label}</div>
                  <div className="mt-0.5 text-[11px] opacity-85">{chk.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-[#B45309] px-6 py-3 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-60 shadow-sm transition-colors"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Settings & Rebuild All Affiliate Links
        </button>
      </div>
    </form>
    </div>
  );
}
