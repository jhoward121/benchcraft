import { useState } from 'react';
import {
  Loader2,
  Megaphone,
  Pause,
  Play,
  Plus,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AdCampaign, Topic } from '../../types';

interface AdManagerPanelProps {
  campaigns: AdCampaign[];
  topics: Topic[];
  onRefreshAll: () => Promise<void>;
}

export function AdManagerPanel({ campaigns, topics, onRefreshAll }: AdManagerPanelProps) {
  const [optimizing, setOptimizing] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'third_party' | 'affiliate'>('all');
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [advertiser, setAdvertiser] = useState('');
  const [adType, setAdType] = useState<AdCampaign['adType']>('third_party_native');
  const [network, setNetwork] = useState('Google AdSense / Direct');
  const [slotType, setSlotType] = useState<AdCampaign['slotType']>('in_feed');
  const [headline, setHeadline] = useState('');
  const [body, setBody] = useState('');
  const [ctaText, setCtaText] = useState('Shop Sponsor');
  const [destinationUrl, setDestinationUrl] = useState('https://northskysupply.com');
  const [topicId, setTopicId] = useState('');
  const [keywords, setKeywords] = useState('');
  const [pricingModel, setPricingModel] = useState<'cpm' | 'cpc' | 'cpa'>('cpc');
  const [rateUsd, setRateUsd] = useState('1.10');
  const [saving, setSaving] = useState(false);

  const visible = campaigns.filter((c) => {
    if (filter === 'affiliate') return c.adType === 'affiliate';
    if (filter === 'third_party') return c.adType !== 'affiliate';
    return true;
  });

  const handleOptimize = async () => {
    setOptimizing(true);
    setBanner(null);
    try {
      const res = await api.optimizeAds();
      setBanner(res.notes.join(' • '));
      await onRefreshAll();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Optimization failed');
    } finally {
      setOptimizing(false);
    }
  };

  const toggleStatus = async (camp: AdCampaign) => {
    const next = camp.status === 'paused' ? 'active' : 'paused';
    await api.updateCampaign(camp.id, { status: next });
    await onRefreshAll();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!headline.trim() || !destinationUrl.trim()) return;
    setSaving(true);
    try {
      await api.createCampaign({
        name: name.trim() || headline.trim(),
        advertiser: advertiser.trim() || 'Maker Partner',
        adType,
        network,
        slotType,
        headline: headline.trim(),
        body: body.trim(),
        ctaText: ctaText.trim() || 'Learn More',
        badgeText: adType === 'direct_sponsor' ? 'Sponsored' : 'Ad • Third-Party',
        destinationUrl: destinationUrl.trim(),
        topicId: topicId ? Number(topicId) : null,
        keywords,
        matchScope: topicId ? 'topic_general' : 'network_wide',
        pricingModel,
        rateUsd: Number(rateUsd || 1),
        dailyBudgetUsd: 250,
      });
      setName('');
      setHeadline('');
      setBody('');
      setShowCreate(false);
      setBanner('Campaign created and automatically paired into matching makerspace ad slots.');
      await onRefreshAll();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Could not create campaign');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E6DCD0] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
            Automated Ad Manager & Multi-Armed Bandit Optimizer
          </h3>
          <p className="text-xs text-[#78716C]">
            Manages third-party display networks (AdSense/Programmatic), native sponsors, and affiliate placements — dynamically tuning serving weights by live eRPM & CTR.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOptimize}
            disabled={optimizing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white disabled:opacity-60 transition-colors"
          >
            {optimizing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sliders className="h-3.5 w-3.5" />
            )}
            Run Bandit Yield Optimizer
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CBB8] bg-[#FAF6F0] px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#EFE6D8]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Third-Party / Sponsor Ad
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-medium text-indigo-950 flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-indigo-700" />
          <span>{banner}</span>
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-3"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-indigo-900">
            Create Third-Party or Direct Sponsor Ad Campaign
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Campaign Name"
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={advertiser}
              onChange={(e) => setAdvertiser(e.target.value)}
              placeholder="Advertiser / Brand"
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <select
              value={adType}
              onChange={(e) => setAdType(e.target.value as AdCampaign['adType'])}
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            >
              <option value="third_party_display">Third-Party Display</option>
              <option value="third_party_native">Third-Party Native</option>
              <option value="direct_sponsor">Direct Makerspace Sponsor</option>
            </select>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Ad Headline *"
              required
              className="sm:col-span-2 rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <select
              value={slotType}
              onChange={(e) => setSlotType(e.target.value as AdCampaign['slotType'])}
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            >
              <option value="leaderboard">Slot: Top Leaderboard</option>
              <option value="in_feed">Slot: Native In-Feed</option>
              <option value="sidebar">Slot: Sidebar</option>
              <option value="under_video">Slot: Under Video</option>
            </select>
            <input
              type="text"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Ad body copy..."
              className="sm:col-span-2 rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={ctaText}
              onChange={(e) => setCtaText(e.target.value)}
              placeholder="CTA Button Text"
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <input
              type="url"
              value={destinationUrl}
              onChange={(e) => setDestinationUrl(e.target.value)}
              placeholder="Destination URL *"
              required
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <select
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            >
              <option value="">Network-Wide (All Topics)</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  Topic: {t.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="Contextual keywords (comma-separated)"
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={network}
              onChange={(e) => setNetwork(e.target.value)}
              placeholder="Ad Network (AdSense, Carbon...)"
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <select
              value={pricingModel}
              onChange={(e) => setPricingModel(e.target.value as 'cpm' | 'cpc' | 'cpa')}
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            >
              <option value="cpm">CPM ($ per 1k imps)</option>
              <option value="cpc">CPC ($ per click)</option>
              <option value="cpa">CPA ($ per conversion)</option>
            </select>
            <input
              type="number"
              step="0.05"
              value={rateUsd}
              onChange={(e) => setRateUsd(e.target.value)}
              placeholder="Rate USD"
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-[#D8CBB8] bg-white px-3 py-1.5 text-xs font-semibold text-[#57534E]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-800"
            >
              {saving ? 'Saving...' : 'Launch Ad Campaign'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'third_party', 'affiliate'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              filter === f
                ? 'bg-[#1C1917] text-amber-200'
                : 'bg-white border border-[#E6DCD0] text-[#57534E] hover:border-[#B45309]'
            }`}
          >
            {f === 'all'
              ? `All Campaigns (${campaigns.length})`
              : f === 'third_party'
                ? `Third-Party & Sponsors (${campaigns.filter((c) => c.adType !== 'affiliate').length})`
                : `Auto Affiliate Campaigns (${campaigns.filter((c) => c.adType === 'affiliate').length})`}
          </button>
        ))}
      </div>

      {/* Campaigns Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#E6DCD0] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#EFE6DA] bg-[#FAF6F0] text-[11px] uppercase tracking-wider text-[#78716C]">
            <tr>
              <th className="px-4 py-3 font-semibold">Campaign & Type</th>
              <th className="px-4 py-3 font-semibold">Slot & Targeting</th>
              <th className="px-4 py-3 font-semibold text-right">Bandit Weight</th>
              <th className="px-4 py-3 font-semibold text-right">CTR / eRPM</th>
              <th className="px-4 py-3 font-semibold text-right">Est. Revenue</th>
              <th className="px-4 py-3 font-semibold text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3ECE2]">
            {visible.map((camp) => {
              const ctr = camp.impressions > 0 ? (camp.clicks / camp.impressions) * 100 : 0;
              const erpm =
                camp.impressions > 0 ? (camp.estimatedRevenue / camp.impressions) * 1000 : 0;
              return (
                <tr key={camp.id} className="hover:bg-[#FCF9F4]">
                  <td className="px-4 py-3.5 max-w-xs">
                    <div className="font-semibold text-[#1C1917] line-clamp-1">{camp.headline}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                          camp.adType === 'affiliate'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-indigo-100 text-indigo-900'
                        }`}
                      >
                        <Megaphone className="h-2.5 w-2.5" />
                        {camp.adType.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[#78716C]">{camp.advertiser}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-mono-tech text-[11px] font-semibold text-[#44403C]">
                      {camp.slotType}
                    </div>
                    <div className="text-[11px] text-[#78716C]">
                      {camp.topicName || 'All Makerspace Topics'} • {camp.matchScope.replace('_', ' ')}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono-tech">
                    <span
                      className={`inline-block rounded-md px-2 py-0.5 font-bold ${
                        camp.weight >= 1.25
                          ? 'bg-emerald-100 text-emerald-900'
                          : camp.weight <= 0.8
                            ? 'bg-red-50 text-red-700'
                            : 'bg-[#F3ECE2] text-[#44403C]'
                      }`}
                    >
                      {camp.weight.toFixed(2)}x
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono-tech">
                    <div className="font-semibold text-[#1C1917]">{ctr.toFixed(1)}% CTR</div>
                    <div className="text-[10px] text-[#78716C]">${erpm.toFixed(2)} eRPM</div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono-tech">
                    <div className="font-bold text-emerald-800">
                      ${camp.estimatedRevenue.toFixed(2)}
                    </div>
                    <div className="text-[10px] text-[#78716C]">
                      {camp.impressions.toLocaleString()} imps • {camp.clicks} clicks
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => void toggleStatus(camp)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        camp.status === 'paused'
                          ? 'bg-stone-100 text-stone-600 hover:bg-emerald-100 hover:text-emerald-900'
                          : 'bg-emerald-100 text-emerald-900 hover:bg-stone-200'
                      }`}
                    >
                      {camp.status === 'paused' ? (
                        <>
                          <Play className="h-3 w-3" /> Paused
                        </>
                      ) : (
                        <>
                          <Pause className="h-3 w-3" /> {camp.status === 'optimizing' ? 'Exploring' : 'Active'}
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
