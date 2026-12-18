import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Compass,
  DollarSign,
  Eye,
  FileText,
  Globe2,
  Layers,
  MapPin,
  Monitor,
  MousePointerClick,
  Newspaper,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Smartphone,
  Tablet,
  TrendingUp,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AnalyticsResponse } from '../../types';

interface AnalyticsPanelProps {
  analytics: AnalyticsResponse | null;
  onRefreshAll?: () => Promise<void>;
}

const AD_TYPE_LABELS: Record<string, { label: string; color: string }> = {
  affiliate: { label: 'Automated Affiliate Offers', color: '#B45309' },
  third_party_native: { label: 'Third-Party Native Ads', color: '#0F766E' },
  direct_sponsor: { label: 'Direct Makerspace Sponsors', color: '#1D4ED8' },
  third_party_display: { label: 'Third-Party Display (AdSense/Programmatic)', color: '#6D28D9' },
};

const PAGE_GROUP_LABELS: Record<string, { label: string; color: string }> = {
  home: { label: 'Homepage', color: '#B45309' },
  cad: { label: '3D CAD Studio', color: '#7C3AED' },
  cut: { label: 'Cut & Laser Studio', color: '#0F766E' },
  tools: { label: 'Maker Calculators', color: '#2563EB' },
  creator: { label: 'Creator Profiles', color: '#D97706' },
  live: { label: 'Live & Directory', color: '#DC2626' },
  events: { label: 'Vendor Events Calendar', color: '#059669' },
  community: { label: 'Community Rooms', color: '#4F46E5' },
  topic: { label: 'Topic Hubs', color: '#9333EA' },
  article: { label: 'Articles & Guides', color: '#EA580C' },
  video: { label: 'Curated Videos', color: '#E11D48' },
  docs: { label: 'User Guide & Docs', color: '#0284C7' },
  trust: { label: 'About / Policy Pages', color: '#57534E' },
  other: { label: 'Other Pages', color: '#78716C' },
};

const FORMAT_ICONS = {
  youtube: PlayCircle,
  news: Newspaper,
  book: BookOpen,
  magazine: FileText,
};

const WINDOWS: Array<{ id: number | 'all'; label: string }> = [
  { id: 1, label: '24h' },
  { id: 7, label: '7 Days' },
  { id: 30, label: '30 Days' },
  { id: 'all', label: 'All Time' },
];

export function AnalyticsPanel({ analytics, onRefreshAll }: AnalyticsPanelProps) {
  const [data, setData] = useState<AnalyticsResponse | null>(analytics);
  const [windowDays, setWindowDays] = useState<number | 'all'>(30);
  const [loadingWindow, setLoadingWindow] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (analytics && windowDays === 30) {
      setData(analytics);
    }
  }, [analytics, windowDays]);

  const fetchWindow = async (days: number | 'all') => {
    setWindowDays(days);
    setLoadingWindow(true);
    try {
      const next = await api.getAnalytics(days);
      setData(next);
    } catch {
      // keep existing data on transient error
    } finally {
      setLoadingWindow(false);
    }
  };

  const handleResetAnalytics = async () => {
    setResetting(true);
    setNotice(null);
    try {
      const res = await api.resetAnalytics();
      setConfirmReset(false);
      setNotice(res.message);
      const fresh = await api.getAnalytics(windowDays);
      setData(fresh);
      if (onRefreshAll) await onRefreshAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to reset analytics.');
    } finally {
      setResetting(false);
    }
  };

  if (!data) {
    return (
      <div className="rounded-2xl border border-[#E6DCD0] bg-white p-10 text-center text-sm text-[#78716C]">
        Loading live audience &amp; monetization telemetry...
      </div>
    );
  }

  const { summary, byTopic, byAdType, contentByType, audience } = data;
  const maxTopicRev = Math.max(1, ...byTopic.map((t) => t.revenue));
  const maxChannelRev = Math.max(1, ...byAdType.map((a) => a.revenue));
  const maxDailyPv = Math.max(1, ...(audience?.dailyTrend || []).map((d) => d.pageviews));
  const maxGroupPv = Math.max(1, ...(audience?.byPageGroup || []).map((g) => g.pageviews));
  const maxRefPv = Math.max(1, ...(audience?.topReferrers || []).map((r) => r.pageviews));

  return (
    <div className="space-y-6">
      {/* Audience Controls & Reset Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E6DCD0] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#B45309]" />
            <h2 className="font-editorial text-base font-bold text-[#1C1917]">
              Visitor &amp; Page Traffic Intelligence
            </h2>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-emerald-800 border border-emerald-200">
              Bot &amp; Admin Filtered • Zero PII
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#78716C]">
            Captures pageviews, unique daily visitors, sessions, referrers, UTMs, Cloudflare Edge locations &amp; devices across every public route.
            {audience?.lastResetAt && (
              <span className="ml-1.5 font-mono-tech text-[11px] text-[#57534E]">
                (Fresh since {new Date(audience.lastResetAt).toLocaleString()})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#E6DCD0] bg-[#FAF6F0] p-1">
            {WINDOWS.map((w) => (
              <button
                key={String(w.id)}
                type="button"
                onClick={() => void fetchWindow(w.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  windowDays === w.id
                    ? 'bg-[#1C1917] text-amber-300'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void fetchWindow(windowDays)}
            disabled={loadingWindow}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DCD0] bg-white px-3 py-1.5 text-xs font-semibold text-[#44403C] hover:bg-[#FAF6F0] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingWindow ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Analytics
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1">
              <span className="text-[11px] font-semibold text-rose-900">Clear all stats to 0?</span>
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleResetAnalytics()}
                className="rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
              >
                {resetting ? 'Clearing...' : 'Confirm Reset'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg px-2 py-1 text-[11px] font-medium text-[#57534E] hover:bg-white"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {notice}
        </div>
      )}

      {/* Audience KPI Strip */}
      {audience && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
                <span>Total Pageviews</span>
                <Eye className="h-4 w-4 text-[#B45309]" />
              </div>
              <div className="mt-2 font-mono-tech text-2xl font-bold text-[#1C1917]">
                {audience.totalPageviews.toLocaleString()}
              </div>
              <div className="mt-1.5 text-[11px] text-[#57534E]">
                Real human page loads ({windowDays === 'all' ? 'All Time' : `Last ${windowDays}d`})
              </div>
            </div>

            <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
                <span>Unique Visitors</span>
                <Users className="h-4 w-4 text-emerald-700" />
              </div>
              <div className="mt-2 font-mono-tech text-2xl font-bold text-[#1C1917]">
                {audience.uniqueVisitors.toLocaleString()}
              </div>
              <div className="mt-1.5 text-[11px] text-[#57534E]">
                Daily rotating privacy-safe visitor hashes
              </div>
            </div>

            <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
                <span>Sessions &amp; Depth</span>
                <Compass className="h-4 w-4 text-blue-700" />
              </div>
              <div className="mt-2 font-mono-tech text-2xl font-bold text-[#1C1917]">
                {audience.uniqueSessions.toLocaleString()}
              </div>
              <div className="mt-1.5 text-[11px] text-[#57534E]">
                Avg <span className="font-mono-tech font-semibold text-[#1C1917]">{audience.pagesPerSession.toFixed(2)}</span> pages per visit
              </div>
            </div>

            <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
                <span>Search &amp; Member Traffic</span>
                <Search className="h-4 w-4 text-purple-700" />
              </div>
              <div className="mt-2 font-mono-tech text-2xl font-bold text-[#1C1917]">
                {audience.searchReferrals.toLocaleString()}
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#57534E]">
                <span>Google/Bing referrals</span>
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-900 font-medium">
                  {audience.memberPageviews} Discord member hits
                </span>
              </div>
            </div>
          </div>

          {/* Daily Traffic Trend + Top Pages */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-2xl border border-[#E6DCD0] bg-white p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                    Top Visited Pages
                  </h3>
                  <p className="text-xs text-[#78716C]">
                    Exact pages people are opening across studios, calculators, creator hubs &amp; stories
                  </p>
                </div>
                <BarChart3 className="h-4 w-4 text-[#B45309]" />
              </div>

              {audience.topPages.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E6DCD0] bg-[#FAF6F0] p-6 text-center text-xs text-[#78716C]">
                  Fresh start — pageviews will appear here in real time as visitors arrive from Google, Bing, Discord, and direct links.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#EFE6DA] text-[11px] uppercase tracking-wider text-[#78716C]">
                        <th className="pb-2 font-semibold">Page Path</th>
                        <th className="pb-2 font-semibold">Section</th>
                        <th className="pb-2 text-right font-semibold">Views</th>
                        <th className="pb-2 text-right font-semibold">Unique</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F5EFE6]">
                      {audience.topPages.map((p) => {
                        const grp = PAGE_GROUP_LABELS[p.pageGroup] || PAGE_GROUP_LABELS.other;
                        return (
                          <tr key={p.path} className="hover:bg-[#FAF6F0]/60">
                            <td className="py-2 font-mono-tech font-medium text-[#1C1917] max-w-[260px] truncate" title={p.path}>
                              {p.path}
                            </td>
                            <td className="py-2">
                              <span
                                className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                style={{ backgroundColor: `${grp.color}15`, color: grp.color }}
                              >
                                {grp.label}
                              </span>
                            </td>
                            <td className="py-2 text-right font-mono-tech font-bold text-[#1C1917]">
                              {p.pageviews.toLocaleString()}
                            </td>
                            <td className="py-2 text-right font-mono-tech text-[#57534E]">
                              {p.uniqueVisitors.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Daily Sparkline */}
              {audience.dailyTrend.length > 0 && (
                <div className="mt-5 pt-4 border-t border-[#EFE6DA]">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#78716C]">
                    <span>Daily Pageviews Trend</span>
                    <span className="font-mono-tech">Last {audience.dailyTrend.length} active day(s)</span>
                  </div>
                  <div className="flex items-end gap-1.5 h-24">
                    {audience.dailyTrend.map((d) => {
                      const hPct = Math.max(8, Math.round((d.pageviews / maxDailyPv) * 100));
                      return (
                        <div key={d.day} className="group flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <div
                            title={`${d.day}: ${d.pageviews} views, ${d.uniqueVisitors} unique visitors`}
                            className="w-full rounded-t-md bg-amber-600/85 hover:bg-[#B45309] transition-colors"
                            style={{ height: `${hPct}%` }}
                          />
                          <span className="font-mono-tech text-[9px] text-[#78716C] truncate max-w-full">
                            {d.day.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Sections + Traffic Sources + Geography + Devices */}
            <div className="lg:col-span-5 space-y-6">
              {/* Site Section Breakdown */}
              <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
                <h3 className="font-editorial text-base font-bold text-[#1C1917] mb-1">
                  Traffic by BenchCraft Section
                </h3>
                <p className="text-xs text-[#78716C] mb-3.5">
                  Which tools, hubs, and content areas draw the biggest audience
                </p>
                {audience.byPageGroup.length === 0 ? (
                  <p className="text-xs text-[#78716C]">No visits recorded yet in this window.</p>
                ) : (
                  <div className="space-y-2.5">
                    {audience.byPageGroup.map((g) => {
                      const info = PAGE_GROUP_LABELS[g.pageGroup] || PAGE_GROUP_LABELS.other;
                      const pct = Math.max(6, Math.round((g.pageviews / maxGroupPv) * 100));
                      return (
                        <div key={g.pageGroup} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#292524]">{info.label}</span>
                            <span className="font-mono-tech text-[#1C1917] font-semibold">
                              {g.pageviews.toLocaleString()}{' '}
                              <span className="text-[10px] font-normal text-[#78716C]">
                                ({g.uniqueVisitors} uniq)
                              </span>
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3ECE2]">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${pct}%`, backgroundColor: info.color }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Traffic Sources / Referrers */}
              <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                      Referrers &amp; Traffic Sources
                    </h3>
                    <p className="text-xs text-[#78716C]">
                      Where visitors found BenchCraft (Google, Bing, YouTube, Discord, Direct)
                    </p>
                  </div>
                  <Globe2 className="h-4 w-4 text-blue-700" />
                </div>
                {audience.topReferrers.length === 0 ? (
                  <p className="text-xs text-[#78716C]">No referrer data yet.</p>
                ) : (
                  <div className="space-y-2">
                    {audience.topReferrers.map((r) => {
                      const pct = Math.max(6, Math.round((r.pageviews / maxRefPv) * 100));
                      return (
                        <div key={r.host} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono-tech font-medium text-[#1C1917]">{r.host}</span>
                            <span className="font-mono-tech text-[#57534E]">
                              {r.pageviews} views • {r.uniqueVisitors} uniq
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F3ECE2]">
                            <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {audience.topUtmCampaigns.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-[#EFE6DA]">
                    <div className="text-[11px] font-semibold text-[#78716C] mb-2">UTM Campaigns</div>
                    <div className="space-y-1.5">
                      {audience.topUtmCampaigns.map((u, idx) => (
                        <div key={`${u.source}-${u.campaign}-${idx}`} className="flex items-center justify-between text-xs">
                          <span className="font-mono-tech text-[#292524]">
                            {u.source || '(none)'} / {u.medium || '-'} / {u.campaign || '-'}
                          </span>
                          <span className="font-mono-tech font-semibold text-[#1C1917]">{u.pageviews}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Geography + Devices & Browsers + Live Visit Stream */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Visitor Locations */}
            <div className="lg:col-span-4 rounded-2xl border border-[#E6DCD0] bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                  Visitor Geography
                </h3>
                <MapPin className="h-4 w-4 text-emerald-700" />
              </div>
              {audience.topCountries.length === 0 ? (
                <p className="text-xs text-[#78716C]">No location data recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {audience.topCountries.map((c) => (
                      <span
                        key={c.country}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E6DCD0] bg-[#FAF6F0] px-2.5 py-1 text-xs font-semibold text-[#1C1917]"
                      >
                        {c.country}
                        <span className="font-mono-tech text-[11px] text-[#B45309]">{c.pageviews}</span>
                      </span>
                    ))}
                  </div>
                  {audience.topRegions.length > 0 && (
                    <div className="pt-2 border-t border-[#EFE6DA] space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#78716C]">Top Cities &amp; Regions</div>
                      {audience.topRegions.slice(0, 8).map((loc, idx) => (
                        <div key={`${loc.country}-${loc.region}-${loc.city}-${idx}`} className="flex items-center justify-between text-xs">
                          <span className="text-[#292524] truncate">
                            {[loc.city, loc.region, loc.country].filter(Boolean).join(', ')}
                          </span>
                          <span className="font-mono-tech font-semibold text-[#1C1917] ml-2">
                            {loc.pageviews}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Devices, Browsers & OS */}
            <div className="lg:col-span-4 rounded-2xl border border-[#E6DCD0] bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                  Devices, Browsers &amp; OS
                </h3>
                <Monitor className="h-4 w-4 text-purple-700" />
              </div>
              {audience.byDevice.length === 0 ? (
                <p className="text-xs text-[#78716C]">No device breakdown yet.</p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {['desktop', 'mobile', 'tablet'].map((dev) => {
                      const row = audience.byDevice.find((d) => d.deviceType === dev);
                      const Icon = dev === 'mobile' ? Smartphone : dev === 'tablet' ? Tablet : Monitor;
                      const pct =
                        audience.totalPageviews > 0
                          ? Math.round(((row?.pageviews || 0) / audience.totalPageviews) * 100)
                          : 0;
                      return (
                        <div key={dev} className="rounded-xl border border-[#EFE6DA] bg-[#FAF6F0] p-2.5 text-center">
                          <Icon className="mx-auto h-4 w-4 text-[#B45309]" />
                          <div className="mt-1 text-[11px] font-semibold capitalize text-[#44403C]">{dev}</div>
                          <div className="font-mono-tech text-sm font-bold text-[#1C1917]">{pct}%</div>
                          <div className="text-[10px] text-[#78716C]">{row?.pageviews || 0}</div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#EFE6DA] text-xs">
                    <div>
                      <div className="text-[11px] font-semibold text-[#78716C] mb-1">Browsers</div>
                      {audience.byBrowser.slice(0, 5).map((b) => (
                        <div key={b.browser} className="flex justify-between py-0.5">
                          <span className="text-[#292524]">{b.browser}</span>
                          <span className="font-mono-tech font-semibold">{b.pageviews}</span>
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-[#78716C] mb-1">OS</div>
                      {audience.byOs.slice(0, 5).map((o) => (
                        <div key={o.os} className="flex justify-between py-0.5">
                          <span className="text-[#292524]">{o.os}</span>
                          <span className="font-mono-tech font-semibold">{o.pageviews}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Live Recent Visits Stream */}
            <div className="lg:col-span-4 rounded-2xl border border-[#E6DCD0] bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                  Recent Visitor Activity
                </h3>
                <span className="font-mono-tech text-[10px] text-[#78716C]">Latest 25</span>
              </div>
              {audience.recentVisits.length === 0 ? (
                <p className="text-xs text-[#78716C]">Waiting for first live visitors...</p>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-[#F5EFE6] pr-1">
                  {audience.recentVisits.map((v) => (
                    <div key={v.id} className="py-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tech font-semibold text-[#1C1917] truncate" title={v.path}>
                          {v.path}
                        </span>
                        <span className="shrink-0 font-mono-tech text-[10px] text-[#78716C]">
                          {v.createdAt.slice(5, 16)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#57534E]">
                        <span>{[v.city, v.region, v.country].filter(Boolean).join(', ') || 'Unknown location'}</span>
                        <span>•</span>
                        <span>{v.referrerHost}</span>
                        <span>•</span>
                        <span>{v.browser}/{v.os}</span>
                        {v.isMember && (
                          <span className="rounded bg-indigo-50 px-1 text-indigo-800 font-semibold">Discord</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Monetization KPI Strip */}
      <div className="pt-2">
        <h2 className="font-editorial text-base font-bold text-[#1C1917] mb-3">
          Affiliate &amp; Monetization Telemetry
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
              <span>Est. Total Revenue</span>
              <DollarSign className="h-4 w-4 text-emerald-700" />
            </div>
            <div className="mt-2 font-mono-tech text-2xl font-bold text-[#1C1917]">
              ${summary.totalRevenue.toFixed(2)}
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#57534E]">
              <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-900 font-medium">
                Affiliate ${summary.affiliateRevenue.toFixed(2)}
              </span>
              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-900 font-medium">
                3P Ads ${summary.displayRevenue.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
              <span>Blended eRPM</span>
              <TrendingUp className="h-4 w-4 text-[#B45309]" />
            </div>
            <div className="mt-2 font-mono-tech text-2xl font-bold text-[#1C1917]">
              ${summary.erpm.toFixed(2)}
            </div>
            <div className="mt-1.5 text-[11px] text-[#57534E]">
              Revenue per 1,000 ad &amp; affiliate impressions
            </div>
          </div>

          <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
              <span>Tracked Impressions &amp; Clicks</span>
              <MousePointerClick className="h-4 w-4 text-blue-700" />
            </div>
            <div className="mt-2 font-mono-tech text-2xl font-bold text-[#1C1917]">
              {summary.totalImpressions.toLocaleString()}
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#57534E]">
              <span>{summary.totalClicks.toLocaleString()} outbound clicks</span>
              <span className="font-mono-tech font-semibold text-emerald-700">
                {summary.ctr.toFixed(2)}% CTR
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#78716C]">
              <span>Automated Coverage</span>
              <Layers className="h-4 w-4 text-purple-700" />
            </div>
            <div className="mt-2 font-mono-tech text-2xl font-bold text-[#1C1917]">
              {summary.totalMatches}
            </div>
            <div className="mt-1.5 text-[11px] text-[#57534E]">
              {summary.totalOffers} affiliate offers • {summary.activeCampaigns}/{summary.totalCampaigns} active campaigns
            </div>
          </div>
        </div>
      </div>

      {/* Monetization Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-[#E6DCD0] bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                Monetization Yield by Makerspace Topic
              </h3>
              <p className="text-xs text-[#78716C]">
                Combined affiliate commissions &amp; contextual third-party ad revenue per niche
              </p>
            </div>
            <BarChart3 className="h-5 w-5 text-[#B45309]" />
          </div>

          <div className="space-y-3.5">
            {byTopic.map((topic) => {
              const pct =
                topic.revenue > 0
                  ? Math.max(4, Math.round((topic.revenue / maxTopicRev) * 100))
                  : 0;
              return (
                <div key={topic.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: topic.accentColor }}
                      />
                      <span className="font-semibold text-[#1C1917]">{topic.name}</span>
                      <span className="text-[11px] text-[#78716C]">
                        ({topic.contentCount} items • {topic.offerCount} affiliates)
                      </span>
                    </div>
                    <div className="font-mono-tech text-xs font-semibold text-[#1C1917]">
                      ${topic.revenue.toFixed(2)}{' '}
                      <span className="text-[10px] font-normal text-[#78716C]">
                        (${topic.erpm.toFixed(1)} eRPM)
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F3ECE2]">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: topic.accentColor,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
            <h3 className="font-editorial text-base font-bold text-[#1C1917]">
              Revenue by Ad Format
            </h3>
            <p className="text-xs text-[#78716C] mb-4">
              Hybrid mix of auto-minted affiliates &amp; third-party ad networks
            </p>
            <div className="space-y-3">
              {byAdType.map((row) => {
                const info = AD_TYPE_LABELS[row.adType] || {
                  label: row.adType,
                  color: '#44403C',
                };
                const pct = row.revenue > 0 ? Math.max(8, Math.round((row.revenue / maxChannelRev) * 100)) : 0;
                return (
                  <div key={row.adType} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#292524]">{info.label}</span>
                      <span className="font-mono-tech font-semibold text-[#1C1917]">
                        ${row.revenue.toFixed(2)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3ECE2]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: info.color }}
                      />
                    </div>
                    <div className="text-[10px] text-[#78716C]">
                      {row.campaignCount} campaigns • {row.impressions.toLocaleString()} imps •{' '}
                      {row.clicks.toLocaleString()} clicks
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E6DCD0] bg-white p-5">
            <h3 className="font-editorial text-base font-bold text-[#1C1917] mb-3">
              Curated Inventory by Media Type
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              {contentByType.map((c) => {
                const Icon = FORMAT_ICONS[c.content_type] || Eye;
                return (
                  <div
                    key={c.content_type}
                    className="rounded-xl border border-[#EFE6DA] bg-[#FAF6F0] p-3"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold capitalize text-[#44403C]">
                      <Icon className="h-3.5 w-3.5 text-[#B45309]" />
                      {c.content_type}
                    </div>
                    <div className="mt-1 font-mono-tech text-lg font-bold text-[#1C1917]">
                      {c.cnt}
                    </div>
                    <div className="text-[10px] text-[#78716C]">
                      {Number(c.views || 0).toLocaleString()} curated reads/plays
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
