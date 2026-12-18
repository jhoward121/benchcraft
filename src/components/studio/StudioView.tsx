import { useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  HelpCircle,
  Link2,
  Megaphone,
  MessageSquare,
  Settings,
  Tv,
  Wrench,
} from 'lucide-react';
import type {
  AdCampaign,
  AffiliateOffer,
  AnalyticsResponse,
  AppSettings,
  AutomationRun,
  SchedulerStatus,
  SiteStatusBanner,
  Topic,
} from '../../types';
import { AnalyticsPanel } from './AnalyticsPanel';
import { PipelinePanel } from './PipelinePanel';
import { AffiliatePanel } from './AffiliatePanel';
import { AdManagerPanel } from './AdManagerPanel';
import { SettingsPanel } from './SettingsPanel';
import { DiscordBridgePanel } from './DiscordBridgePanel';
import { SpotlightChannelsPanel } from './SpotlightChannelsPanel';
import { ComponentFaqPanel, HelpTip } from '../HelpWidgets';

interface StudioViewProps {
  topics: Topic[];
  analytics: AnalyticsResponse | null;
  scheduler: SchedulerStatus | null;
  runs: AutomationRun[];
  offers: AffiliateOffer[];
  campaigns: AdCampaign[];
  settings: AppSettings | null;
  siteStatusBanner?: SiteStatusBanner | null;
  onSiteStatusChange?: (banner: SiteStatusBanner) => void;
  onRefreshAll: () => Promise<void>;
  onOpenAddTopic: () => void;
}

type StudioTab =
  | 'analytics'
  | 'pipeline'
  | 'spotlight'
  | 'affiliates'
  | 'ads'
  | 'discord'
  | 'settings';

const TABS: Array<{ id: StudioTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'analytics', label: 'Revenue & Analytics', icon: BarChart3 },
  { id: 'pipeline', label: 'Automation Pipeline', icon: Activity },
  { id: 'spotlight', label: 'Spotlight & Live', icon: Tv },
  { id: 'affiliates', label: 'Affiliate Factory', icon: Link2 },
  { id: 'ads', label: 'Ad Manager & Networks', icon: Megaphone },
  { id: 'discord', label: 'Discord Bridge', icon: MessageSquare },
  { id: 'settings', label: 'IDs, Networks & Compliance', icon: Settings },
];

export function StudioView({
  topics,
  analytics,
  scheduler,
  runs,
  offers,
  campaigns,
  settings,
  siteStatusBanner,
  onSiteStatusChange,
  onRefreshAll,
  onOpenAddTopic,
}: StudioViewProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('analytics');
  const [faqOpen, setFaqOpen] = useState(false);
  const faqRef = useRef<HTMLDivElement | null>(null);
  const isStatusLive = Boolean(siteStatusBanner?.enabled && siteStatusBanner.message.trim());

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-wider text-[#B45309]">
              Monetization Operations Center
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                isStatusLive
                  ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
                  : 'border-[#E6DCD0] bg-white text-[#57534E] hover:border-[#B45309] hover:text-[#1C1917]'
              }`}
              title="Manage the hidden top-of-site issue & maintenance notice banner"
            >
              <Wrench className="h-3 w-3" />
              {isStatusLive ? 'Site Notice: LIVE' : 'Site Issue Notice: Hidden'}
            </button>
            <HelpTip
              title="Hidden Site Issue Banner"
              text="Stays 100% invisible (0px) on benchcraft.cloud until you turn it on in Settings while fixing an issue. Visitors see it immediately at the top of the page, and it vanishes as soon as you toggle it off."
            />
            <button
              type="button"
              onClick={() => {
                setFaqOpen(true);
                window.setTimeout(
                  () => faqRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                  60
                );
              }}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-[#92400E] hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
            >
              <HelpCircle className="h-3 w-3" />
              Owner FAQs &amp; Tips
            </button>
          </div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#1C1917]">
            Automation & Ad Yield Studio
          </h1>
        </div>
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#E6DCD0] bg-white p-1.5 shadow-2xs">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#1C1917] text-amber-300 shadow-xs'
                    : 'text-[#57534E] hover:bg-[#F3ECE2] hover:text-[#1C1917]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'analytics' && (
        <AnalyticsPanel analytics={analytics} onRefreshAll={onRefreshAll} />
      )}
      {activeTab === 'pipeline' && (
        <PipelinePanel
          scheduler={scheduler}
          runs={runs}
          topics={topics}
          onRefreshAll={onRefreshAll}
          onOpenAddTopic={onOpenAddTopic}
        />
      )}
      {activeTab === 'spotlight' && <SpotlightChannelsPanel topics={topics} />}
      {activeTab === 'affiliates' && (
        <AffiliatePanel offers={offers} topics={topics} onRefreshAll={onRefreshAll} />
      )}
      {activeTab === 'ads' && (
        <AdManagerPanel campaigns={campaigns} topics={topics} onRefreshAll={onRefreshAll} />
      )}
      {activeTab === 'discord' && <DiscordBridgePanel />}
      {activeTab === 'settings' && (
        <SettingsPanel
          settings={settings}
          onRefreshAll={onRefreshAll}
          onSiteStatusChange={onSiteStatusChange}
        />
      )}

      {/* Embedded Plain-English Site Owner Handbook & FAQs */}
      <div ref={faqRef} className="scroll-mt-24 pt-2">
        <ComponentFaqPanel
          guideSlug="admin-studio-guide"
          title="Admin Studio — Owner FAQs, Daily Routine & Quick Tips"
          open={faqOpen}
          onOpenChange={setFaqOpen}
        />
      </div>
    </div>
  );
}
