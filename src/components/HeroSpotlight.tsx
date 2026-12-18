import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  FileText,
  Newspaper,
  Play,
  PlayCircle,
} from 'lucide-react';
import type { ContentItem } from '../types';

interface HeroSpotlightProps {
  items: ContentItem[];
  onConsume: (item: ContentItem) => void;
}

const FORMAT_LABEL = {
  youtube: 'Watch Video',
  book: 'Read Book Excerpt',
  magazine: 'Read Feature',
  news: 'Read Story',
};

export function HeroSpotlight({ items, onConsume }: HeroSpotlightProps) {
  const [heroImgErr, setHeroImgErr] = useState(false);

  if (items.length === 0) return null;

  // Prefer a playable YouTube video with thumbnail as the lead spotlight, otherwise first item
  const lead =
    items.find((i) => i.contentType === 'youtube' && i.embedUrl && i.thumbnailUrl) ||
    items.find((i) => i.contentType === 'youtube') ||
    items[0];

  // Pick 3 varied secondary picks (start with a BenchCraft Original guide, then book/news/magazine)
  const rest = items.filter((i) => i.id !== lead.id);
  const picks: ContentItem[] = [];
  const firstOriginal = rest.find(
    (i) => i.externalId.startsWith('editorial-') || i.publisher.toLowerCase() === 'benchcraft editorial'
  );
  if (firstOriginal) picks.push(firstOriginal);
  const wantTypes: Array<ContentItem['contentType']> = ['book', 'news', 'magazine', 'youtube'];
  for (const t of wantTypes) {
    if (picks.length >= 3) break;
    const found = rest.find((i) => i.contentType === t && !picks.some((p) => p.id === i.id));
    if (found) picks.push(found);
  }
  for (const i of rest) {
    if (picks.length >= 3) break;
    if (!picks.some((p) => p.id === i.id)) picks.push(i);
  }

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Main Featured Hero Video / Story */}
      <div
        onClick={() => onConsume(lead)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onConsume(lead);
          }
        }}
        className="group relative lg:col-span-8 overflow-hidden rounded-3xl border border-[#DFD3C3] bg-[#1C1917] text-white shadow-md cursor-pointer min-h-[340px] sm:min-h-[400px] flex flex-col justify-end"
      >
        {lead.thumbnailUrl && !heroImgErr ? (
          <img
            src={lead.thumbnailUrl}
            alt={lead.title}
            onError={() => setHeroImgErr(true)}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="dark-blueprint absolute inset-0 bg-gradient-to-br from-[#231F1C] via-[#34261B] to-[#52341A]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#13100E] via-[#13100E]/65 to-black/15" />

        {lead.contentType === 'youtube' && (
          <div className="absolute right-6 top-6 flex h-14 w-14 items-center justify-center rounded-full bg-amber-500 text-stone-950 shadow-xl transition-transform group-hover:scale-110">
            <Play className="h-6 w-6 fill-current ml-0.5" />
          </div>
        )}

        <div className="relative z-10 p-6 sm:p-8 space-y-3 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-1 text-[11px] font-bold text-stone-950">
              {lead.contentType === 'youtube' ? (
                <PlayCircle className="h-3.5 w-3.5" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              Featured {lead.contentType === 'youtube' ? 'Build Video' : 'Story'}
            </span>
            {lead.topicName && (
              <span className="rounded-full bg-white/15 backdrop-blur-xs px-3 py-1 text-[11px] font-semibold text-stone-100">
                {lead.topicName}
              </span>
            )}
            <span className="text-stone-300 text-[11px]">
              {lead.author} • {lead.publisher}
            </span>
          </div>

          <h2 className="font-editorial text-2xl sm:text-3xl font-bold leading-tight text-white group-hover:text-amber-300 transition-colors">
            {lead.title}
          </h2>

          <p className="text-sm text-stone-200/90 line-clamp-2 leading-relaxed">
            {lead.summary}
          </p>

          <div className="pt-1 flex items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#1C1917] group-hover:bg-amber-400 transition-colors">
              {FORMAT_LABEL[lead.contentType]}
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
            {lead.duration && (
              <span className="font-mono-tech text-xs text-stone-300">{lead.duration}</span>
            )}
          </div>
        </div>
      </div>

      {/* Editor's Bench Picks Rail */}
      <div className="lg:col-span-4 flex flex-col justify-between rounded-3xl border border-[#E5DACB] bg-white p-5 shadow-2xs">
        <div>
          <div className="flex items-center justify-between border-b border-[#EFE6DA] pb-3">
            <span className="font-editorial text-base font-bold text-[#1C1917]">
              On the Bench Today
            </span>
            <span className="text-[11px] font-medium text-[#78716C]">
              Books • Magazines • News
            </span>
          </div>
          <div className="divide-y divide-[#F2EAE0]">
            {picks.map((item) => {
              const isOrig =
                item.externalId.startsWith('editorial-') ||
                item.publisher.toLowerCase() === 'benchcraft editorial';
              const href = `/${item.contentType === 'youtube' ? 'watch' : 'read'}/${item.id}`;
              return (
                <a
                  key={item.id}
                  href={href}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      onConsume(item);
                    }
                  }}
                  className="group flex w-full items-start gap-3 py-3.5 text-left transition-colors hover:bg-[#FCF9F4] rounded-xl px-1.5 -mx-1.5"
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F5EFE6] text-[#B45309]">
                    {item.contentType === 'book' && <BookOpen className="h-4 w-4" />}
                    {item.contentType === 'magazine' && <FileText className="h-4 w-4" />}
                    {item.contentType === 'news' && <Newspaper className="h-4 w-4" />}
                    {item.contentType === 'youtube' && <PlayCircle className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                      <span className="text-[#B45309]">{isOrig ? 'Original Guide' : item.contentType}</span>
                      {item.topicName && <span>• {item.topicName}</span>}
                    </div>
                    <h3 className="mt-0.5 font-editorial text-sm font-bold leading-snug text-[#1C1917] group-hover:text-[#B45309] line-clamp-2">
                      {item.title}
                    </h3>
                    <div className="mt-1 text-[11px] text-[#78716C] truncate">
                      {item.author} • {item.publisher}
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
        <div className="mt-2 rounded-xl bg-[#FAF6F0] px-3.5 py-2.5 text-[11px] text-[#57534E]">
          Click any video, book excerpt, magazine feature, or news story to watch or read directly inside BenchCraft.
        </div>
      </div>
    </section>
  );
}
