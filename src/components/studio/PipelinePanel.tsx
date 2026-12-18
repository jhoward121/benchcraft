import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Layers,
  Link2,
  Loader2,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AutomationRun, SchedulerStatus, Topic } from '../../types';

interface PipelinePanelProps {
  scheduler: SchedulerStatus | null;
  runs: AutomationRun[];
  topics: Topic[];
  onRefreshAll: () => Promise<void>;
  onOpenAddTopic?: () => void;
}

const STAGES = [
  {
    num: '01',
    title: 'Multi-Format Curation',
    desc: 'YouTube RSS/API, Google News RSS, Open Library / Google Books & Maker Magazine feeds',
    icon: Radar,
  },
  {
    num: '02',
    title: 'Entity Extraction',
    desc: 'Detects tools, materials, brands, filaments, wood species, and ISBN metadata',
    icon: Cpu,
  },
  {
    num: '03',
    title: 'Affiliate Factory',
    desc: 'Auto-mints merchant affiliate links & tracked /go/:slug redirects for specific gear & books',
    icon: Link2,
  },
  {
    num: '04',
    title: 'Contextual Matcher',
    desc: 'Scores specific-to-content affiliates & topic-general third-party ads per piece',
    icon: Sparkles,
  },
  {
    num: '05',
    title: 'Yield Optimizer',
    desc: 'Multi-armed bandit shifts impression weights toward top eRPM/CTR creatives',
    icon: Sliders,
  },
];

export function PipelinePanel({
  scheduler,
  runs,
  topics,
  onRefreshAll,
  onOpenAddTopic,
}: PipelinePanelProps) {
  const [running, setRunning] = useState(false);
  const [selectedTopicId, setSelectedTopicId] = useState<string>('all');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const handleToggleAutoCurate = async (topic: Topic) => {
    setTogglingId(topic.id);
    setTopicError(null);
    try {
      await api.updateTopic(topic.id, { autoCurate: !topic.autoCurate });
      setStatusBanner(
        `${topic.name}: auto-curation ${!topic.autoCurate ? 'enabled' : 'paused'}.`
      );
      await onRefreshAll();
    } catch (err) {
      setTopicError(err instanceof Error ? err.message : 'Failed to update topic');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteTopic = async (topic: Topic) => {
    setDeletingId(topic.id);
    setTopicError(null);
    try {
      const res = await api.deleteTopic(topic.id);
      setConfirmDeleteId(null);
      if (selectedTopicId === String(topic.id)) {
        setSelectedTopicId('all');
      }
      setStatusBanner(
        `Removed topic "${res.deletedName}" (${res.deletedItemsCount} curated items cleared).`
      );
      await onRefreshAll();
    } catch (err) {
      setTopicError(err instanceof Error ? err.message : 'Failed to remove topic');
    } finally {
      setDeletingId(null);
    }
  };

  const triggerRun = async () => {
    setRunning(true);
    setStatusBanner(null);
    try {
      const topicId = selectedTopicId === 'all' ? undefined : Number(selectedTopicId);
      const res = await api.runAutomation(topicId);
      setStatusBanner(
        `Automation Cycle #${res.run.id} completed: curated ${res.run.itemsCurated} new items, minted ${res.run.affiliatesMinted} affiliates, updated ${res.run.matchesUpdated} contextual ad matches, and applied ${res.run.optimizerActions} yield optimizations.`
      );
      await onRefreshAll();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Automation run failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Control Card */}
      <div className="rounded-2xl border border-[#DFD3C3] dark-blueprint p-6 text-stone-100 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              {scheduler?.automationEnabled
                ? `Autonomous Scheduler Active • Every ${scheduler.intervalMinutes} min`
                : 'Autonomous Scheduler Paused'}
            </div>
            <h3 className="font-editorial text-xl font-bold text-white">
              End-to-End Content & Monetization Pipeline
            </h3>
            <p className="text-xs text-stone-300 max-w-2xl">
              Runs hands-free on schedule or immediately whenever you launch a new makerspace topic. Curates multi-format content, mints affiliate offers, pairs ads, and rebalances campaign weights automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedTopicId}
              onChange={(e) => setSelectedTopicId(e.target.value)}
              className="rounded-xl border border-stone-600 bg-stone-900/90 px-3 py-2.5 text-xs font-medium text-stone-100 focus:border-amber-400 focus:outline-none"
            >
              <option value="all">All Active Topics ({topics.length})</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  Topic: {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={triggerRun}
              disabled={running}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-60 transition-colors shadow-sm"
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Running Pipeline...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  Run Automation Cycle Now
                </>
              )}
            </button>
          </div>
        </div>

        {/* 5-Stage Visual Pipeline */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {STAGES.map((stage) => {
            const Icon = stage.icon;
            return (
              <div
                key={stage.num}
                className="rounded-xl border border-stone-700/80 bg-stone-900/80 p-3.5"
              >
                <div className="flex items-center justify-between text-amber-400">
                  <Icon className="h-4 w-4" />
                  <span className="font-mono-tech text-[11px] font-semibold opacity-80">
                    STAGE {stage.num}
                  </span>
                </div>
                <div className="mt-2 text-xs font-bold text-white">{stage.title}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-stone-400">{stage.desc}</p>
              </div>
            );
          })}
        </div>
      </div>

      {statusBanner && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* Active Makerspace Topics Manager (Add, Toggle Auto-Curate, Remove) */}
      <div className="rounded-2xl border border-[#E6DCD0] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE6DA] px-5 py-4">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#B45309]" />
            <div>
              <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                Active Makerspace Topics ({topics.length})
              </h3>
              <p className="text-[11px] text-[#78716C]">
                Pause auto-curation or permanently remove topics from the public navigation bar and feed.
              </p>
            </div>
          </div>
          {onOpenAddTopic && (
            <button
              type="button"
              onClick={onOpenAddTopic}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#92400E] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Topic
            </button>
          )}
        </div>

        {topicError && (
          <div className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{topicError}</span>
          </div>
        )}

        <div className="divide-y divide-[#F0E8DC]">
          {topics.map((topic) => {
            const isConfirming = confirmDeleteId === topic.id;
            const isDeleting = deletingId === topic.id;
            const isToggling = togglingId === topic.id;
            const isLastTopic = topics.length <= 1;

            return (
              <div
                key={topic.id}
                className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: topic.accentColor }}
                    />
                    <span className="text-sm font-bold text-[#1C1917]">{topic.name}</span>
                    <span className="font-mono-tech text-[11px] text-[#78716C]">
                      /topic/{topic.slug}
                    </span>
                    <span className="rounded-full bg-[#F3ECE2] px-2.5 py-0.5 font-mono-tech text-[10px] font-semibold text-[#57534E]">
                      {topic.itemCount ?? 0} items
                    </span>
                  </div>
                  {topic.keywords.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {topic.keywords.slice(0, 6).map((kw) => (
                        <span
                          key={kw}
                          className="rounded-full border border-[#EFE6DA] bg-[#FAF6F0] px-2 py-0.5 text-[10px] text-[#57534E]"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isToggling || isDeleting}
                    onClick={() => void handleToggleAutoCurate(topic)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      topic.autoCurate
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-[#DFD3C3] bg-[#FAF6F0] text-[#78716C] hover:bg-[#F3ECE2]'
                    }`}
                  >
                    {isToggling
                      ? 'Saving...'
                      : topic.autoCurate
                        ? 'Auto-Curate: On'
                        : 'Auto-Curate: Paused'}
                  </button>

                  {isConfirming ? (
                    <>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDeleteTopic(topic)}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Confirm Remove
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-[#D8CBB8] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#57534E] hover:bg-[#F3ECE2] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isLastTopic || isDeleting}
                      onClick={() => {
                        setTopicError(null);
                        setConfirmDeleteId(topic.id);
                      }}
                      title={
                        isLastTopic
                          ? 'Cannot remove the last remaining topic'
                          : `Remove ${topic.name}`
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-600 hover:text-white hover:border-red-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Execution History Audit Log */}
      <div className="rounded-2xl border border-[#E6DCD0] bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EFE6DA] px-5 py-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#B45309]" />
            <h3 className="font-editorial text-base font-bold text-[#1C1917]">
              Autonomous Pipeline Execution Log
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshAll()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#DFD3C3] px-2.5 py-1.5 text-xs font-semibold text-[#44403C] hover:bg-[#F3ECE2]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <div className="divide-y divide-[#F0E8DC]">
          {runs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#78716C]">
              No automation runs recorded yet.
            </div>
          ) : (
            runs.map((run) => (
              <div key={run.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-tech font-bold text-[#1C1917]">
                      Run #{run.id}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        run.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-900'
                          : run.status === 'running'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-red-100 text-red-900'
                      }`}
                    >
                      {run.status}
                    </span>
                    <span className="rounded-full bg-[#F3ECE2] px-2.5 py-0.5 text-[11px] font-medium text-[#57534E]">
                      Trigger: {run.triggerType.replace('_', ' ')}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono-tech text-[11px] text-[#78716C]">
                    <Clock className="h-3 w-3" />
                    {new Date(run.startedAt + (run.startedAt.endsWith('Z') ? '' : 'Z')).toLocaleString()}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  <div className="rounded-lg bg-[#FAF6F0] px-3 py-2">
                    <div className="text-[10px] text-[#78716C]">Topics</div>
                    <div className="font-mono-tech text-sm font-bold text-[#1C1917]">
                      {run.topicsProcessed}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#FAF6F0] px-3 py-2">
                    <div className="text-[10px] text-[#78716C]">New Content</div>
                    <div className="font-mono-tech text-sm font-bold text-[#1C1917]">
                      +{run.itemsCurated}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#FAF6F0] px-3 py-2">
                    <div className="text-[10px] text-[#78716C]">Affiliates Minted</div>
                    <div className="font-mono-tech text-sm font-bold text-amber-800">
                      +{run.affiliatesMinted}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#FAF6F0] px-3 py-2">
                    <div className="text-[10px] text-[#78716C]">Ad Matches</div>
                    <div className="font-mono-tech text-sm font-bold text-emerald-800">
                      {run.matchesUpdated}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#FAF6F0] px-3 py-2">
                    <div className="text-[10px] text-[#78716C]">Optimizer Actions</div>
                    <div className="font-mono-tech text-sm font-bold text-indigo-800">
                      {run.optimizerActions}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#1E1B18] p-3 font-mono-tech text-[11px] text-stone-300 space-y-1 max-h-40 overflow-y-auto">
                  {run.summaryLog.map((line, idx) => (
                    <div key={idx} className="leading-relaxed">
                      <span className="text-amber-400 mr-1.5">›</span>
                      {line}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
