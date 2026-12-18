import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AutomationRun, Topic } from '../types';

interface AddTopicModalProps {
  topics: Topic[];
  initialTab?: 'add' | 'manage';
  onClose: () => void;
  onCreated: (topic: Topic, run: AutomationRun) => void;
  onDeleted: (deleted: { id: number; slug: string; name: string; deletedItemsCount: number }) => Promise<void> | void;
  onOpenStudio?: () => void;
}

const SUGGESTED_MAKERSPACE_TOPICS = [
  { name: 'Pottery & Ceramics', keywords: 'pottery wheel, kiln, stoneware clay, glaze, trimming tools', color: '#9A3412' },
  { name: 'Blacksmithing & Forging', keywords: 'propane forge, anvil, tongs, hammer, high carbon steel, knife making', color: '#B91C1C' },
  { name: 'Stained Glass Art', keywords: 'glass cutter, copper foil, soldering iron, flux, cathedral glass', color: '#0369A1' },
  { name: 'Miniature Painting & Scale Models', keywords: 'airbrush, acrylic paints, resin miniatures, primer, hobby knife', color: '#6D28D9' },
  { name: 'Drone Building & FPV', keywords: 'fpv frame, brushless motor, flight controller, lipo battery, soldering', color: '#0F766E' },
  { name: 'Jewelry & Silversmithing', keywords: 'jeweler saw, torch, sterling silver, bezel, rotary tool', color: '#A21CAF' },
];

export function AddTopicModal({
  topics,
  initialTab = 'add',
  onClose,
  onCreated,
  onDeleted,
  onOpenStudio,
}: AddTopicModalProps) {
  const [tab, setTab] = useState<'add' | 'manage'>(initialTab);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [keywords, setKeywords] = useState('');
  const [accentColor, setAccentColor] = useState('#B45309');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Manage / remove topic state
  const [adminAuth, setAdminAuth] = useState<{
    checked: boolean;
    authRequired: boolean;
    authenticated: boolean;
  }>({ checked: false, authRequired: false, authenticated: false });
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [manageError, setManageError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getAuthStatus()
      .then((res) => {
        if (!active) return;
        setAdminAuth({
          checked: true,
          authRequired: res.authRequired,
          authenticated: res.authenticated,
        });
      })
      .catch(() => {
        if (!active) return;
        setAdminAuth({ checked: true, authRequired: true, authenticated: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const canRemoveTopics = !adminAuth.authRequired || adminAuth.authenticated;

  const applySuggestion = (s: (typeof SUGGESTED_MAKERSPACE_TOPICS)[number]) => {
    setName(s.name);
    setKeywords(s.keywords);
    setAccentColor(s.color);
    setDescription(`Automated YouTube, news, books, magazine curation and contextual ads for ${s.name}.`);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter any makerspace topic name.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.createTopic({
        name: name.trim(),
        description: description.trim() || undefined,
        keywords: keywords.trim() || undefined,
        accentColor,
      });
      onCreated(res.topic, res.automationRun);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create topic');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async (topic: Topic) => {
    setDeletingId(topic.id);
    setManageError(null);
    try {
      const res = await api.deleteTopic(topic.id);
      setConfirmDeleteId(null);
      await onDeleted({
        id: res.deletedId,
        slug: res.deletedSlug,
        name: res.deletedName,
        deletedItemsCount: res.deletedItemsCount,
      });
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Could not remove topic');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden rounded-3xl border border-[#DFD3C3] bg-[#FBF8F3] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E7DDD0] bg-white px-6 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-[#B45309]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-editorial text-lg font-bold text-[#1C1917]">
                Makerspace Topics
              </h2>
              <p className="text-xs text-[#78716C]">
                Add new craft channels or remove existing topics from your site
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#57534E] hover:bg-[#F3ECE2] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Clean Tab Switcher: Add Topic vs Manage / Remove Topics */}
        <div className="flex items-center gap-2 border-b border-[#E7DDD0] bg-[#FAF6F0] px-6 py-2.5">
          <button
            type="button"
            onClick={() => setTab('add')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              tab === 'add'
                ? 'bg-[#1C1917] text-amber-300 shadow-2xs'
                : 'text-[#57534E] hover:bg-[#EFE7DC] hover:text-[#1C1917]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Topic
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('manage');
              setManageError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              tab === 'manage'
                ? 'bg-[#1C1917] text-amber-300 shadow-2xs'
                : 'text-[#57534E] hover:bg-[#EFE7DC] hover:text-[#1C1917]'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Manage / Remove ({topics.length})
          </button>
        </div>

        {tab === 'add' ? (
          <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] mb-2">
                Quick-Pick Ideas
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_MAKERSPACE_TOPICS.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => applySuggestion(s)}
                    className="rounded-full border border-[#DFD3C3] bg-white px-3 py-1 text-xs font-medium text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] transition-colors cursor-pointer"
                  >
                    + {s.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                  Topic Name *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Pottery & Ceramics, Blacksmithing, Stained Glass..."
                  className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                  Accent
                </label>
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="h-[42px] w-full cursor-pointer rounded-xl border border-[#D8CBB8] bg-white p-1"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                Focus Keywords (comma-separated)
              </label>
              <input
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="tools, materials, brands, techniques..."
                className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#B45309] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                Editorial Description (optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief focus for this makerspace hub..."
                className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#B45309] focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                What happens automatically when you click Launch:
              </div>
              <p className="text-emerald-900/80">
                1) Curates YouTube videos, Google News, Book Excerpts &amp; Magazine articles • 2) Extracts tools &amp; materials • 3) Mints tracked affiliate offers (<code className="font-mono-tech">/go/:slug</code>) • 4) Matches specific &amp; topic-general ads.
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-[#D8CBB8] bg-white px-4 py-2.5 text-xs font-semibold text-[#44403C] hover:bg-[#F3ECE2] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#B45309] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Running 5-Stage Automation...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    Launch &amp; Auto-Monetize Topic
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="overflow-y-auto p-6 space-y-4">
            {adminAuth.checked && !canRemoveTopics && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Owner sign-in required to remove topics</div>
                    <p className="text-amber-900/80 mt-0.5">
                      Removing a topic deletes its curated feed items. Sign in via Admin Studio to manage or remove active topics.
                    </p>
                  </div>
                </div>
                {onOpenStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenStudio();
                    }}
                    className="shrink-0 rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
                  >
                    Open Admin Studio →
                  </button>
                )}
              </div>
            )}

            {manageError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{manageError}</span>
              </div>
            )}

            <div className="divide-y divide-[#EFE6DA] rounded-2xl border border-[#E6DCD0] bg-white overflow-hidden">
              {topics.map((topic) => {
                const isConfirming = confirmDeleteId === topic.id;
                const isDeleting = deletingId === topic.id;
                const isLastTopic = topics.length <= 1;

                return (
                  <div
                    key={topic.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: topic.accentColor }}
                        />
                        <span className="text-sm font-bold text-[#1C1917] truncate">
                          {topic.name}
                        </span>
                        <span className="rounded-full bg-[#F3ECE2] px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-[#57534E]">
                          {topic.itemCount ?? 0} items
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#78716C] truncate">
                        /topic/{topic.slug}
                        {topic.keywords.length > 0 ? ` • ${topic.keywords.slice(0, 4).join(', ')}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleConfirmDelete(topic)}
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
                          disabled={!adminAuth.checked || !canRemoveTopics || isLastTopic}
                          onClick={() => {
                            setManageError(null);
                            setConfirmDeleteId(topic.id);
                          }}
                          title={
                            isLastTopic
                              ? 'At least one active topic is required'
                              : !canRemoveTopics
                                ? 'Sign in as Owner in Admin Studio to remove topics'
                                : `Remove ${topic.name}`
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-600 hover:text-white hover:border-red-600 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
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

            <div className="flex items-center justify-between pt-1">
              <p className="text-[11px] text-[#78716C]">
                Removing a topic clears its curated feed items while preserving affiliate analytics history.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#D8CBB8] bg-white px-4 py-2 text-xs font-semibold text-[#44403C] hover:bg-[#F3ECE2] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
