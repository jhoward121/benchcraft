import { useState, type MouseEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileText,
  Newspaper,
  PenTool,
  Play,
  PlayCircle,
  Quote,
} from 'lucide-react';
import type { AdCampaign, ContentItem } from '../types';
import { AdSlot } from './AdSlot';

interface ContentCardProps {
  item: ContentItem;
  showXray: boolean;
  onSelect: (item: ContentItem) => void;
  onTrackedClick?: (campaign: AdCampaign) => void;
}

const FORMAT_META = {
  youtube: {
    label: 'YouTube Video',
    cta: 'Watch Video',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    icon: PlayCircle,
  },
  news: {
    label: 'News',
    cta: 'Read Article',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: Newspaper,
  },
  book: {
    label: 'Book Excerpt',
    cta: 'Read Excerpt',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: BookOpen,
  },
  magazine: {
    label: 'Magazine',
    cta: 'Read Feature',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: FileText,
  },
  editorial: {
    label: 'Original Guide',
    cta: 'Read Guide',
    badgeClass: 'bg-amber-100 text-amber-950 border-amber-300',
    icon: PenTool,
  },
};

function relativeDate(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Today';
  const hrs = Math.floor(diffMs / 3600_000);
  if (hrs < 1) return 'Just now';
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function ContentCard({ item, showXray, onSelect, onTrackedClick }: ContentCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const isOriginal =
    item.externalId.startsWith('editorial-') ||
    item.publisher.toLowerCase() === 'benchcraft editorial';
  const meta = isOriginal ? FORMAT_META.editorial : FORMAT_META[item.contentType];
  const FormatIcon = meta.icon;
  const topMatch = item.matchedAds?.[0];
  const itemHref = `/${item.contentType === 'youtube' ? 'watch' : 'read'}/${item.id}`;
  const handleCardLink = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
      e.preventDefault();
      onSelect(item);
    }
  };

  return (
    <article className="group flex flex-col justify-between rounded-2xl border border-[#E6DCD0] bg-white p-4 shadow-[0_1px_2px_rgba(28,25,23,0.04)] transition-all hover:border-[#C8B296] hover:shadow-[0_10px_28px_rgba(28,25,23,0.08)]">
      <div>
        {/* Format & Topic Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
            >
              <FormatIcon className="h-3 w-3" />
              {meta.label}
            </span>
            {item.topicName && (
              <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-[#44403C] bg-[#F3ECE2]">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: item.topicAccent || '#B45309' }}
                />
                {item.topicName}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-[#78716C]">
            <Clock className="h-3 w-3" />
            {relativeDate(item.publishedAt)}
          </span>
        </div>

        {/* Visual Media Slot per Content Format */}
        {item.contentType === 'youtube' && (
          <button
            type="button"
            onClick={() => onSelect(item)}
            className="relative mt-3 block w-full overflow-hidden rounded-xl border border-[#E5DACB] aspect-video text-left dark-blueprint group/vid cursor-pointer"
          >
            {item.thumbnailUrl && !imgFailed ? (
              <img
                src={item.thumbnailUrl}
                alt={item.title}
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover transition-transform duration-300 group-hover/vid:scale-[1.03]"
              />
            ) : (
              <div className="flex h-full w-full flex-col justify-between p-4 bg-gradient-to-br from-[#231F1C] via-[#2F251E] to-[#432B18]">
                <span className="font-mono-tech text-[10px] uppercase tracking-wider text-amber-300/90">
                  {item.topicName || 'Makerspace'} • Video
                </span>
                <div className="text-xs font-medium text-stone-300 line-clamp-2 max-w-[85%]">
                  {item.author}
                </div>
              </div>
            )}
            <div className="absolute inset-0 flex items-center justify-center bg-black/20 transition-colors group-hover/vid:bg-black/35">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500 text-stone-950 shadow-lg transition-transform group-hover/vid:scale-110">
                <Play className="h-5 w-5 fill-current ml-0.5" />
              </div>
            </div>
            {item.duration && (
              <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/80 px-2 py-0.5 font-mono-tech text-[11px] font-medium text-white">
                {item.duration}
              </span>
            )}
          </button>
        )}

        {item.contentType === 'magazine' && item.thumbnailUrl && !imgFailed && (
          <a
            href={itemHref}
            onClick={handleCardLink}
            className="relative mt-3 block w-full overflow-hidden rounded-xl border border-[#E5DACB] aspect-[16/9] cursor-pointer"
          >
            <img
              src={item.thumbnailUrl}
              alt={item.title}
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </a>
        )}

        {item.contentType === 'book' && (
          <a
            href={itemHref}
            onClick={handleCardLink}
            className="mt-3 flex w-full items-start gap-3 rounded-xl border border-emerald-200/80 bg-[#F4F9F6] p-3.5 text-left transition-colors hover:bg-[#EAF4EE] cursor-pointer"
          >
            {item.thumbnailUrl && !imgFailed ? (
              <img
                src={item.thumbnailUrl}
                alt={item.title}
                onError={() => setImgFailed(true)}
                className="h-20 w-14 shrink-0 rounded object-cover shadow-xs"
              />
            ) : (
              <div className="flex h-20 w-14 shrink-0 flex-col items-center justify-center rounded bg-[#1F4B37] text-amber-300">
                <BookOpen className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-1.5">
                <Quote className="h-3.5 w-3.5 shrink-0 text-emerald-700 mt-0.5" />
                <p className="font-editorial text-xs italic leading-relaxed text-[#1F3A2E] line-clamp-3">
                  {item.excerpt || item.summary}
                </p>
              </div>
              {item.isbn && (
                <div className="mt-1.5 font-mono-tech text-[10px] text-emerald-800/75">
                  ISBN: {item.isbn}
                </div>
              )}
            </div>
          </a>
        )}

        {/* Headline & Summary */}
        <a
          href={itemHref}
          onClick={handleCardLink}
          className="mt-3 block w-full text-left cursor-pointer"
        >
          <h3 className="font-editorial text-[17px] font-bold leading-snug text-[#1C1917] group-hover:text-[#B45309] transition-colors line-clamp-2">
            {item.title}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#57534E] line-clamp-2">
            {item.summary}
          </p>
        </a>

        {/* Attribution & Direct Read/Watch CTA */}
        <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[#78716C]">
          <span className="truncate">
            By <strong className="font-semibold text-[#44403C]">{item.author}</strong> •{' '}
            {item.publisher}
          </span>
          <a
            href={itemHref}
            onClick={handleCardLink}
            className="shrink-0 inline-flex items-center gap-1 font-semibold text-[#B45309] hover:text-[#92400E] cursor-pointer"
          >
            {meta.cta}
            <ArrowRight className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Contextual Related Gear / Sponsor Bar */}
      {topMatch && (
        <AdSlot
          campaign={topMatch.campaign}
          matchInfo={topMatch}
          variant="compact_inline"
          contentItemId={item.id}
          showXray={showXray}
          onTrackedClick={onTrackedClick}
        />
      )}
    </article>
  );
}
