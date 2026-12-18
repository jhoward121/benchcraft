import { Fragment, useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Clock,
  ExternalLink,
  FileText,
  Newspaper,
  PenTool,
  Play,
  PlayCircle,
  Quote,
  ShoppingBag,
} from 'lucide-react';
import { api } from '../lib/api';
import { buildYouTubeEmbedSrc, useYouTubeIframeBridge } from '../lib/youtubePlayer';
import type { AdCampaign, ContentItem } from '../types';
import type { LegalPageSlug } from './LegalPage';
import { AdSlot } from './AdSlot';

interface ConsumePageProps {
  itemId: number;
  initialItem?: ContentItem | null;
  showXray?: boolean;
  onBack: () => void;
  onSelectTopic: (slug: string) => void;
  onConsumeItem: (item: ContentItem) => void;
  onNavigateLegal?: (slug: LegalPageSlug) => void;
  onTrackedClick?: (campaign: AdCampaign) => void;
}

function isBenchCraftOriginal(item: ContentItem): boolean {
  return (
    item.externalId.startsWith('editorial-') ||
    item.publisher.toLowerCase() === 'benchcraft editorial'
  );
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#1C1917]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function renderEditorialBlocks(body: string): ReactNode[] {
  const rawBlocks = body.trim().split(/\n\s*\n/);
  return rawBlocks.map((block, idx) => {
    const trimmed = block.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith('## ')) {
      return (
        <h2
          key={idx}
          className="font-editorial text-xl sm:text-2xl font-bold text-[#1C1917] pt-4 pb-1 leading-snug"
        >
          {trimmed.slice(3).trim()}
        </h2>
      );
    }

    const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.every((l) => l.startsWith('- '))) {
      return (
        <ul
          key={idx}
          className="list-disc pl-6 space-y-2.5 text-[15px] sm:text-base leading-relaxed text-[#292524]"
        >
          {lines.map((line, li) => (
            <li key={li}>{renderInlineMarkdown(line.slice(2).trim())}</li>
          ))}
        </ul>
      );
    }

    if (lines.every((l) => /^\d+\.\s+/.test(l))) {
      return (
        <ol
          key={idx}
          className="list-decimal pl-6 space-y-2.5 text-[15px] sm:text-base leading-relaxed text-[#292524]"
        >
          {lines.map((line, li) => (
            <li key={li}>{renderInlineMarkdown(line.replace(/^\d+\.\s+/, '').trim())}</li>
          ))}
        </ol>
      );
    }

    return (
      <p key={idx} className="text-[15px] sm:text-base leading-[1.8] text-[#292524]">
        {renderInlineMarkdown(trimmed)}
      </p>
    );
  });
}

export function ConsumePage({
  itemId,
  initialItem,
  showXray = false,
  onBack,
  onSelectTopic,
  onConsumeItem,
  onNavigateLegal,
  onTrackedClick,
}: ConsumePageProps) {
  const [item, setItem] = useState<ContentItem | null>(initialItem || null);
  const [related, setRelated] = useState<ContentItem[]>([]);
  const [sidebarAds, setSidebarAds] = useState<AdCampaign[]>([]);
  const [ftcEnabled, setFtcEnabled] = useState(true);
  const [loading, setLoading] = useState(!initialItem);
  const [error, setError] = useState<string | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);
  const ytPlayer = useYouTubeIframeBridge(
    item?.contentType === 'youtube' && item.embedUrl ? `watch:${item.id}` : null
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setCoverFailed(false);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    api
      .getContentDetail(itemId)
      .then((res) => {
        if (!active) return;
        setItem(res.item);
        setRelated(res.related);
        setSidebarAds(res.sidebarAds);
        setFtcEnabled(res.compliance.ftcDisclosureEnabled);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load this story');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [itemId]);

  useEffect(() => {
    if (item?.title) {
      document.title = `${item.title} — BenchCraft`;
    }
  }, [item?.title]);

  if (loading && !item) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-40 animate-pulse rounded-lg bg-[#E9E0D3]" />
        <div className="h-96 animate-pulse rounded-3xl bg-white border border-[#E6DCD0]" />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-10 text-center space-y-4">
        <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
          {error || 'Content not found'}
        </h2>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-semibold text-amber-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Return to Makerspace Feed
        </button>
      </div>
    );
  }

  const matchedAds = item.matchedAds || [];
  const specificGear = matchedAds.filter((m) => m.matchType === 'specific');
  const generalMatches = matchedAds.filter((m) => m.matchType !== 'specific');
  const displaySidebarAds =
    generalMatches.length > 0
      ? generalMatches.map((m) => ({ campaign: m.campaign, match: m }))
      : sidebarAds.map((c) => ({ campaign: c, match: undefined }));

  const isVideo = item.contentType === 'youtube';
  const isBook = item.contentType === 'book';
  const isOriginal = isBenchCraftOriginal(item);
  const readMinutes = isOriginal && item.excerpt
    ? Math.max(2, Math.round(item.excerpt.trim().split(/\s+/).length / 210))
    : null;

  return (
    <div className="space-y-6">
      {/* Breadcrumb Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3 py-1.5 font-semibold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Feed
          </button>
          {item.topicName && item.topicSlug && (
            <button
              type="button"
              onClick={() => onSelectTopic(item.topicSlug!)}
              className="rounded-full bg-[#F1E8DC] px-3 py-1 font-semibold text-[#44403C] hover:bg-[#E7D8C5] transition-colors"
            >
              {item.topicName}
            </button>
          )}
        </div>
        <span className="text-[#78716C] inline-flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          Published{' '}
          {new Date(item.publishedAt).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}
        </span>
      </div>

      {/* Main 2-Column Consumer Layout */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Primary Watch / Read Column */}
        <article className="lg:col-span-8 space-y-6">
          {/* VIDEO PLAYER EXPERIENCE */}
          {isVideo ? (
            <div className="space-y-4">
              {item.embedUrl ? (
                <div className="relative overflow-hidden rounded-3xl border border-[#DFD3C3] bg-black aspect-video shadow-lg">
                  <iframe
                    ref={ytPlayer.iframeRef}
                    key={item.id}
                    src={buildYouTubeEmbedSrc(item.embedUrl)}
                    onLoad={ytPlayer.onIframeLoad}
                    title={item.title}
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="block h-full w-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <div className="relative overflow-hidden rounded-3xl border border-[#DFD3C3] dark-blueprint aspect-video flex flex-col items-center justify-center p-8 text-center text-stone-100 shadow-lg">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-500 text-stone-950 shadow-xl mb-4">
                    <Play className="h-7 w-7 fill-current ml-0.5" />
                  </div>
                  <h3 className="font-editorial text-xl font-bold max-w-xl">{item.title}</h3>
                  <p className="mt-2 text-xs text-stone-300 max-w-md">
                    Watch this makerspace tutorial directly on YouTube while keeping your BenchCraft tool list open below.
                  </p>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400 transition-colors"
                  >
                    Watch on YouTube <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}

              {/* Video Metadata & Description */}
              <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 font-semibold text-red-700">
                        <PlayCircle className="h-3.5 w-3.5" />
                        YouTube Build
                      </span>
                      <span className="font-semibold text-[#1C1917]">{item.author}</span>
                      <span className="text-[#78716C]">• {item.viewCount.toLocaleString()} BenchCraft views</span>
                    </div>
                    <h1 className="font-editorial text-2xl sm:text-3xl font-bold leading-snug text-[#1C1917]">
                      {item.title}
                    </h1>
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => ytPlayer.handleOpenOnYouTube(e, item.url)}
                    onAuxClick={(e) => ytPlayer.handleOpenOnYouTube(e, item.url)}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-[#D8CBB8] bg-[#FAF6F0] px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#EFE6D8]"
                    title="Pause here and continue watching on YouTube"
                  >
                    Open on YouTube <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
                <p className="text-sm leading-relaxed text-[#44403C]">{item.summary}</p>
              </div>
            </div>
          ) : (
            /* BOOK EXCERPT / MAGAZINE / NEWS READING EXPERIENCE */
            <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 sm:p-9 space-y-6 shadow-2xs">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-semibold ${
                      isBook
                        ? 'bg-emerald-50 text-emerald-800'
                        : isOriginal
                          ? 'bg-amber-100 text-amber-950 border border-amber-300/70'
                          : item.contentType === 'magazine'
                            ? 'bg-amber-50 text-amber-900'
                            : 'bg-blue-50 text-blue-800'
                    }`}
                  >
                    {isBook && <BookOpen className="h-3.5 w-3.5" />}
                    {isOriginal && <PenTool className="h-3.5 w-3.5" />}
                    {!isOriginal && item.contentType === 'magazine' && (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    {item.contentType === 'news' && <Newspaper className="h-3.5 w-3.5" />}
                    {isBook
                      ? 'Book Excerpt'
                      : isOriginal
                        ? 'BenchCraft Original'
                        : item.contentType === 'magazine'
                          ? 'Magazine Feature'
                          : 'Maker News'}
                  </span>
                  <span className="font-semibold text-[#44403C]">{item.publisher}</span>
                  <span className="text-[#78716C]">• By {item.author}</span>
                  {readMinutes && (
                    <span className="text-[#78716C]">• {readMinutes} min read</span>
                  )}
                </div>

                <h1 className="font-editorial text-2xl sm:text-4xl font-bold leading-tight text-[#1C1917]">
                  {item.title}
                </h1>
              </div>

              {/* Cover / Hero Image */}
              {isBook ? (
                <div className="flex flex-col sm:flex-row gap-6 rounded-2xl border border-emerald-200/80 bg-[#F4FAF6] p-6">
                  {item.thumbnailUrl && !coverFailed ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      onError={() => setCoverFailed(true)}
                      className="h-48 w-32 shrink-0 rounded-lg object-cover shadow-md border border-emerald-900/10"
                    />
                  ) : (
                    <div className="flex h-48 w-32 shrink-0 flex-col justify-between rounded-lg bg-gradient-to-br from-[#1B4332] to-[#2D6A4F] p-3.5 text-emerald-50 shadow-md">
                      <BookOpen className="h-5 w-5 text-amber-300" />
                      <div className="font-editorial text-xs font-bold leading-snug line-clamp-4">
                        {item.title}
                      </div>
                      <div className="text-[10px] opacity-80 truncate">{item.author}</div>
                    </div>
                  )}
                  <div className="space-y-3 flex-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                      <Quote className="h-4 w-4" />
                      Selected Excerpt
                    </div>
                    <blockquote className="font-editorial text-lg italic leading-relaxed text-[#183326]">
                      {item.excerpt || item.summary}
                    </blockquote>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-emerald-900/75 pt-1">
                      <span>Author: <strong>{item.author}</strong></span>
                      <span>Publisher: <strong>{item.publisher}</strong></span>
                      {item.isbn && <span className="font-mono-tech">ISBN: {item.isbn}</span>}
                    </div>
                  </div>
                </div>
              ) : isOriginal ? (
                <>
                  {item.thumbnailUrl && !coverFailed && (
                    <div className="overflow-hidden rounded-2xl border border-[#EFE6DA] max-h-80">
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        onError={() => setCoverFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}
                  <p className="text-base sm:text-lg font-medium leading-relaxed text-[#44403C] border-l-4 border-[#B45309] bg-[#FAF6F0] rounded-r-2xl px-5 py-3.5">
                    {item.summary}
                  </p>
                  <div className="space-y-4 max-w-[68ch]">
                    {item.excerpt ? renderEditorialBlocks(item.excerpt) : null}
                  </div>
                </>
              ) : (
                <>
                  {item.thumbnailUrl && !coverFailed && (
                    <div className="overflow-hidden rounded-2xl border border-[#EFE6DA] max-h-80">
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        onError={() => setCoverFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}
                  <div className="space-y-4 text-base leading-relaxed text-[#292524] max-w-[68ch]">
                    <p>{item.summary}</p>
                    {item.excerpt && (
                      <div className="rounded-2xl border-l-4 border-[#B45309] bg-[#FAF6F0] px-5 py-4 text-sm leading-relaxed text-[#44403C]">
                        {item.excerpt}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Read Original Source / Editorial Footer Bar */}
              {isOriginal ? (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE6DA] pt-5 text-xs text-[#57534E]">
                  <div>
                    Written by <strong className="text-[#1C1917]">{item.author}</strong> for{' '}
                    <strong className="text-[#1C1917]">BenchCraft Editorial</strong>. Always wear appropriate eye, ear, and respiratory protection in the shop.
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <a
                      href="/about"
                      onClick={(e) => {
                        if (onNavigateLegal && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                          e.preventDefault();
                          onNavigateLegal('about');
                        }
                      }}
                      className="font-semibold text-[#B45309] hover:underline"
                    >
                      Editorial Standards
                    </a>
                    <span className="text-[#D6C7B5]">•</span>
                    <a
                      href="/contact"
                      onClick={(e) => {
                        if (onNavigateLegal && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                          e.preventDefault();
                          onNavigateLegal('contact');
                        }
                      }}
                      className="font-semibold text-[#B45309] hover:underline"
                    >
                      Send a Shop Correction
                    </a>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE6DA] pt-5">
                  <div className="text-xs text-[#78716C]">
                    Originally published by <strong className="text-[#1C1917]">{item.publisher}</strong>
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-xs font-bold text-amber-200 hover:bg-[#B45309] hover:text-white transition-colors"
                  >
                    {isBook ? 'Preview Full Book' : `Continue Reading on ${item.publisher}`}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </div>
          )}

          {/* CONSUMER-FRIENDLY "SHOP THE TOOLS / BOOK" CONTEXTUAL AFFILIATE STRIP */}
          {specificGear.length > 0 && (
            <section className="rounded-3xl border border-[#E6DACB] bg-[#FFFDF9] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-[#B45309]">
                    <ShoppingBag className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="font-editorial text-lg font-bold text-[#1C1917]">
                      {isBook
                        ? 'Get the Book & Companion Gear'
                        : 'Tools & Supplies Featured in This Story'}
                    </h2>
                    {ftcEnabled && (
                      <p className="text-[11px] text-[#78716C]">
                        Reader-supported links — BenchCraft may earn an affiliate commission at no extra cost to you.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {specificGear.map((match) => (
                  <AdSlot
                    key={match.matchId}
                    campaign={match.campaign}
                    matchInfo={match}
                    variant={isVideo ? 'under_video' : 'sidebar'}
                    contentItemId={item.id}
                    showXray={showXray}
                    onTrackedClick={onTrackedClick}
                  />
                ))}
              </div>
            </section>
          )}
        </article>

        {/* Right Rail: Up Next Queue + Contextual Sponsor Ads */}
        <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
          {/* Up Next / Related Content */}
          {related.length > 0 && (
            <div className="rounded-3xl border border-[#E6DCD0] bg-white p-5 space-y-3">
              <h3 className="font-editorial text-base font-bold text-[#1C1917]">
                {isVideo ? 'Up Next to Watch & Read' : `More in ${item.topicName || 'Makerspace'}`}
              </h3>
              <div className="divide-y divide-[#F2EAE0]">
                {related.slice(0, 5).map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onConsumeItem(rel)}
                    className="group flex w-full items-start gap-3 py-3 text-left hover:bg-[#FCF9F4] rounded-xl px-1.5 -mx-1.5 transition-colors"
                  >
                    <div className="mt-0.5 flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#231F1C] text-amber-300 relative">
                      {rel.thumbnailUrl ? (
                        <img
                          src={rel.thumbnailUrl}
                          alt={rel.title}
                          className="h-full w-full object-cover"
                        />
                      ) : rel.contentType === 'youtube' ? (
                        <Play className="h-4 w-4 fill-current" />
                      ) : rel.contentType === 'book' ? (
                        <BookOpen className="h-4 w-4" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#B45309]">
                        {rel.contentType} • {rel.topicName}
                      </div>
                      <div className="mt-0.5 text-xs font-bold text-[#1C1917] group-hover:text-[#B45309] line-clamp-2 leading-snug">
                        {rel.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#78716C] truncate">
                        {rel.author}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Contextual Sponsor / Third-Party Ad Units */}
          {displaySidebarAds.length > 0 && (
            <div className="space-y-3">
              <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                Sponsored • Workshop Partners
              </div>
              {displaySidebarAds.slice(0, 2).map(({ campaign, match }) => (
                <AdSlot
                  key={campaign.id}
                  campaign={campaign}
                  matchInfo={match}
                  variant="sidebar"
                  contentItemId={item.id}
                  showXray={showXray}
                  onTrackedClick={onTrackedClick}
                />
              ))}
            </div>
          )}

          {/* Explore Keywords */}
          {item.keywords.length > 0 && (
            <div className="rounded-2xl border border-[#E6DCD0] bg-white p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] mb-2">
                Related Workshop Topics
              </div>
              <div className="flex flex-wrap gap-1.5">
                {item.keywords.slice(0, 8).map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] border border-[#E6DCD0] px-2.5 py-1 text-[11px] font-medium text-[#57534E]"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
