import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  PlusCircle,
  Send,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Topic } from '../types';

interface SuggestChannelModalProps {
  topics: Topic[];
  defaultTopicSlug?: string | null;
  onClose: () => void;
  onOpenCreator?: (routeSlug: string) => void;
}

export function SuggestChannelModal({
  topics,
  defaultTopicSlug = null,
  onClose,
  onOpenCreator,
}: SuggestChannelModalProps) {
  const [channelInput, setChannelInput] = useState('');
  const [topicSlug, setTopicSlug] = useState(
    defaultTopicSlug && defaultTopicSlug !== 'all' ? defaultTopicSlug : ''
  );
  const [submittedBy, setSubmittedBy] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [isOwner, setIsOwner] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    alreadyTracked: boolean;
    message: string;
    existingChannel?: { id: number; name: string; handle: string; routeSlug: string };
  } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!channelInput.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.suggestSpotlightChannel({
        channelInput: channelInput.trim(),
        topicSlug: topicSlug || null,
        submittedBy: submittedBy.trim(),
        contactInfo: contactInfo.trim(),
        isOwner,
        reason: reason.trim(),
      });
      setResult({
        alreadyTracked: res.alreadyTracked,
        message: res.message,
        existingChannel: res.existingChannel,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit channel suggestion.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setChannelInput('');
    setReason('');
    setResult(null);
    setError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl border border-[#DFD3C3] bg-[#FBF8F3] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="bg-[#1C1917] px-5 py-4 text-white flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
              <Tv className="h-3.5 w-3.5" />
              BenchCraft Creator Directory
            </div>
            <h2 className="font-editorial text-xl font-bold text-white leading-tight">
              Suggest a Maker YouTube Channel
            </h2>
            <p className="text-xs text-stone-300">
              Recommend your favorite woodworking, 3D printing, laser, CNC, or craft creator — or submit your own channel to join our live spotlight &amp; directory.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-stone-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            aria-label="Close Suggest a Channel dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {result ? (
            <div className="space-y-4 py-2">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-emerald-950">
                  <div className="font-bold text-sm">
                    {result.alreadyTracked ? 'Good news — already tracked!' : 'Suggestion Submitted!'}
                  </div>
                  <p className="leading-relaxed">{result.message}</p>
                </div>
              </div>

              {result.alreadyTracked && result.existingChannel && onOpenCreator && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenCreator(result.existingChannel!.routeSlug);
                    onClose();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-4 py-2.5 text-xs font-bold text-amber-200 hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
                >
                  Open {result.existingChannel.name}&apos;s Creator Hub
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-4 py-2 text-xs font-bold text-[#44403C] hover:border-[#B45309] cursor-pointer"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  Suggest Another Channel
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-[#B45309] px-4 py-2 text-xs font-bold text-white hover:bg-[#92400E] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#1C1917] mb-1">
                  YouTube Channel URL, @handle, or Channel Name *
                </label>
                <input
                  type="text"
                  required
                  value={channelInput}
                  onChange={(e) => setChannelInput(e.target.value)}
                  placeholder="https://youtube.com/@WorkshopMaker or @MakerHandle"
                  className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-[#78716C]">
                  Tip: Pasting the YouTube channel URL or <code>@handle</code> lets us verify and add it fastest.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1C1917] mb-1">
                  Primary Craft / Topic Category
                </label>
                <select
                  value={topicSlug}
                  onChange={(e) => setTopicSlug(e.target.value)}
                  className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                >
                  <option value="">General Makerspace / Let BenchCraft Categorize</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.slug}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#1C1917] mb-1">
                    Your Name or Discord Handle
                  </label>
                  <input
                    type="text"
                    value={submittedBy}
                    onChange={(e) => setSubmittedBy(e.target.value)}
                    placeholder="e.g. Alex (@alexmakes)"
                    className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1C1917] mb-1">
                    Email or Contact (Optional)
                  </label>
                  <input
                    type="text"
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="Optional for follow-up / claim"
                    className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-[#78350F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isOwner}
                  onChange={(e) => setIsOwner(e.target.checked)}
                  className="mt-0.5 rounded accent-[#B45309]"
                />
                <span>
                  <strong>I am the creator / owner of this channel</strong> — once added, you can claim your Verified Maker profile with Discord to customize your bio, links, and workshop posts.
                </span>
              </label>

              <div>
                <label className="block text-xs font-bold text-[#1C1917] mb-1">
                  Why should this channel be on BenchCraft? (Optional)
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="What do they build, teach, or stream? (e.g. live scrollsaw builds, 3D print tutorials, laser jigs...)"
                  className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFE7DC]">
                <span className="inline-flex items-center gap-1 text-[11px] text-[#78716C]">
                  <Sparkles className="h-3.5 w-3.5 text-[#B45309]" />
                  Reviewed directly by BenchCraft admins
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2 text-xs font-semibold text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !channelInput.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    {submitting ? 'Submitting...' : 'Submit Channel'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
