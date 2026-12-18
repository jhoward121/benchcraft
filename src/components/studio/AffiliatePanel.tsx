import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  Sparkles,
  Tag,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AffiliateOffer, Topic } from '../../types';

interface AffiliatePanelProps {
  offers: AffiliateOffer[];
  topics: Topic[];
  onRefreshAll: () => Promise<void>;
}

export function AffiliatePanel({ offers, topics, onRefreshAll }: AffiliatePanelProps) {
  const [minting, setMinting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [scopeFilter, setScopeFilter] = useState<'all' | 'specific' | 'topic_general'>('all');

  // Form state
  const [title, setTitle] = useState('');
  const [merchant, setMerchant] = useState('NorthSky Supply');
  const [searchQuery, setSearchQuery] = useState('');
  const [priceLabel, setPriceLabel] = useState('$49.95');
  const [commissionRate, setCommissionRate] = useState('6');
  const [avgOrderValue, setAvgOrderValue] = useState('65');
  const [topicId, setTopicId] = useState<string>('');
  const [keywords, setKeywords] = useState('');
  const [matchScope, setMatchScope] = useState<'specific' | 'topic_general'>('specific');
  const [creating, setCreating] = useState(false);

  const filtered = offers.filter((o) =>
    scopeFilter === 'all' ? true : o.matchScope === scopeFilter
  );

  const handleAutoMint = async () => {
    setMinting(true);
    setMessage(null);
    try {
      const res = await api.autoMintAffiliates();
      setMessage(
        `Auto-Affiliate Factory finished: minted ${res.affiliatesMinted} new offers and refreshed ${res.matchesUpdated} contextual matches.`
      );
      await onRefreshAll();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Auto-mint failed');
    } finally {
      setMinting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      await api.createAffiliate({
        title: title.trim(),
        merchant,
        searchQuery: searchQuery.trim() || undefined,
        priceLabel,
        commissionRate: Number(commissionRate) / 100,
        avgOrderValue: Number(avgOrderValue),
        topicId: topicId ? Number(topicId) : null,
        keywords,
        matchScope,
      });
      setTitle('');
      setSearchQuery('');
      setKeywords('');
      setShowForm(false);
      setMessage('Custom tracked affiliate offer created and paired into contextual ad slots.');
      await onRefreshAll();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to create affiliate');
    } finally {
      setCreating(false);
    }
  };

  const copyGoLink = (slug: string) => {
    const full = `${window.location.origin}/go/${slug}`;
    void navigator.clipboard?.writeText(full);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(null), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E6DCD0] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
            Automated Affiliate Link Factory
          </h3>
          <p className="text-xs text-[#78716C]">
            Automatically detects tools, supplies & ISBN books inside curated content and mints cloaked <code className="font-mono-tech text-[#B45309]">/go/:slug</code> tracking URLs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAutoMint}
            disabled={minting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-60 transition-colors"
          >
            {minting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Auto-Mint Missing Affiliates
          </button>
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CBB8] bg-[#FAF6F0] px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#EFE6D8]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Manual Offer
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {message}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-amber-300/70 bg-[#FFFDF8] p-5 space-y-4"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-amber-900">
            Mint Custom Tracked Affiliate Offer
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Product or Book Title *"
              required
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <select
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            >
              <option value="NorthSky Supply">NorthSky Supply (Awin — Active)</option>
              <option value="Amazon">Amazon Associates (Active)</option>
              <option value="Bookshop.org">Bookshop.org (Pending)</option>
              <option value="Woodcraft">Woodcraft (Pending)</option>
              <option value="Rockler">Rockler (Pending)</option>
              <option value="MatterHackers">MatterHackers (Pending)</option>
              <option value="Impact Makers">xTool / Impact (Pending)</option>
            </select>
            <select
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            >
              <option value="">All Topics</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Direct NorthSky/Amazon product URL or search phrase (auto-wrapped in Awin/tag)"
              className="sm:col-span-3 rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="Target keywords (workbench, clamp, caliper, drill...)"
              className="sm:col-span-2 rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <select
              value={matchScope}
              onChange={(e) => setMatchScope(e.target.value as 'specific' | 'topic_general')}
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            >
              <option value="specific">Scope: Specific to Content</option>
              <option value="topic_general">Scope: Topic General</option>
            </select>
            <input
              type="text"
              value={priceLabel}
              onChange={(e) => setPriceLabel(e.target.value)}
              placeholder="Display Price ($64.99)"
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <input
              type="number"
              value={commissionRate}
              onChange={(e) => setCommissionRate(e.target.value)}
              placeholder="Commission %"
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
            <input
              type="number"
              value={avgOrderValue}
              onChange={(e) => setAvgOrderValue(e.target.value)}
              placeholder="Avg Order Value ($)"
              className="rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-[#D8CBB8] px-3 py-1.5 text-xs font-semibold text-[#57534E]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-[#1C1917] px-4 py-1.5 text-xs font-bold text-amber-50 hover:bg-[#B45309]"
            >
              {creating ? 'Creating...' : 'Create & Pair Affiliate'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Pills */}
      <div className="flex items-center gap-2">
        {(['all', 'specific', 'topic_general'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setScopeFilter(f)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              scopeFilter === f
                ? 'bg-[#1C1917] text-amber-200'
                : 'bg-white border border-[#E6DCD0] text-[#57534E] hover:border-[#B45309]'
            }`}
          >
            {f === 'all'
              ? `All Offers (${offers.length})`
              : f === 'specific'
                ? `Content-Specific (${offers.filter((o) => o.matchScope === 'specific').length})`
                : `Topic-General (${offers.filter((o) => o.matchScope === 'topic_general').length})`}
          </button>
        ))}
      </div>

      {/* Offers Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#E6DCD0] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#EFE6DA] bg-[#FAF6F0] text-[11px] uppercase tracking-wider text-[#78716C]">
            <tr>
              <th className="px-4 py-3 font-semibold">Offer & Scope</th>
              <th className="px-4 py-3 font-semibold">Merchant / Network</th>
              <th className="px-4 py-3 font-semibold">Cloaked Link</th>
              <th className="px-4 py-3 font-semibold text-right">Comm.</th>
              <th className="px-4 py-3 font-semibold text-right">Imps / Clicks</th>
              <th className="px-4 py-3 font-semibold text-right">Est. Rev</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3ECE2]">
            {filtered.map((offer) => (
              <tr key={offer.id} className="hover:bg-[#FCF9F4]">
                <td className="px-4 py-3.5 max-w-xs">
                  <div className="font-semibold text-[#1C1917] line-clamp-1">{offer.title}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        offer.matchScope === 'specific'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      <Tag className="h-2.5 w-2.5" />
                      {offer.matchScope === 'specific' ? 'Specific' : 'Topic General'}
                    </span>
                    {offer.autoGenerated && (
                      <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono-tech text-[10px] text-stone-600">
                        AUTO
                      </span>
                    )}
                    {offer.topicName && (
                      <span className="text-[11px] text-[#78716C]">{offer.topicName}</span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3.5">
                  <div className="font-semibold text-[#1C1917]">{offer.merchant}</div>
                  <div className="text-[11px] text-[#78716C]">{offer.network}</div>
                </td>
                <td className="px-4 py-3.5">
                  <div className="flex items-center gap-1.5">
                    <code className="rounded bg-[#F3ECE2] px-2 py-1 font-mono-tech text-[11px] text-[#78350F]">
                      /go/{offer.slug}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyGoLink(offer.slug)}
                      className="rounded p-1 text-[#78716C] hover:bg-[#EFE6DA] hover:text-[#1C1917]"
                      title="Copy redirect URL"
                    >
                      {copiedSlug === offer.slug ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <a
                      href={`/go/${encodeURIComponent(offer.slug)}?slot=studio_test`}
                      target="_blank"
                      rel="sponsored noopener noreferrer"
                      className="rounded p-1 text-[#78716C] hover:bg-[#EFE6DA] hover:text-[#B45309]"
                      title="Test live redirect & click tracker"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </td>
                <td className="px-4 py-3.5 text-right font-mono-tech">
                  <div className="font-semibold text-[#1C1917]">
                    {(offer.commissionRate * 100).toFixed(0)}%
                  </div>
                  <div className="text-[10px] text-[#78716C]">{offer.priceLabel}</div>
                </td>
                <td className="px-4 py-3.5 text-right font-mono-tech">
                  <div>{offer.impressions.toLocaleString()}</div>
                  <div className="text-[10px] text-emerald-700">{offer.clicks} clicks</div>
                </td>
                <td className="px-4 py-3.5 text-right font-mono-tech font-bold text-emerald-800">
                  ${offer.estimatedRevenue.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
