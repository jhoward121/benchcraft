import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Lightbulb,
  Sparkles,
} from 'lucide-react';
import { DOC_GUIDE_BY_SLUG, type DocGuideSlug } from '../../server/data/docsCatalog';

export interface HelpTipProps {
  text: string;
  title?: string;
  align?: 'left' | 'center' | 'right';
  tone?: 'light' | 'dark';
  className?: string;
}

/**
 * Lightweight, accessible inline tooltip ("?" button).
 * Works on desktop hover/focus AND mobile click/tap without triggering parent card clicks.
 */
export function HelpTip({
  text,
  title,
  align = 'center',
  tone = 'light',
  className = '',
}: HelpTipProps) {
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const tipId = useId();
  const visible = pinnedOpen || hovered;

  useEffect(() => {
    if (!pinnedOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPinnedOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPinnedOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [pinnedOpen]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      ref={rootRef}
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-label={title ? `Help: ${title}` : 'Show plain-English tip'}
        aria-expanded={visible}
        aria-describedby={visible ? tipId : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPinnedOpen((v) => !v);
        }}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        className={`inline-flex h-4 w-4 items-center justify-center rounded-full transition-colors cursor-pointer ${
          tone === 'dark'
            ? 'text-stone-400 hover:text-amber-300 focus:text-amber-300'
            : 'text-[#8C8277] hover:text-[#B45309] focus:text-[#B45309]'
        }`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {visible && (
        <span
          id={tipId}
          role="tooltip"
          className={`absolute bottom-full mb-2 ${alignClass} z-50 w-64 sm:w-72 rounded-2xl border border-amber-400/35 bg-[#1C1917] p-3 text-left text-[11px] font-normal leading-relaxed text-stone-200 shadow-2xl pointer-events-auto`}
        >
          {title && (
            <span className="block font-bold text-amber-300 mb-1 text-[11px] leading-snug">
              {title}
            </span>
          )}
          <span className="block">{text}</span>
        </span>
      )}
    </span>
  );
}

export interface ComponentFaqPanelProps {
  guideSlug: DocGuideSlug;
  sectionIds?: string[];
  title?: string;
  subtitle?: string;
  extraFaqs?: Array<{ q: string; a: string }>;
  theme?: 'light' | 'dark';
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  id?: string;
}

/**
 * Collapsible, plain-English FAQ, Quick Tips & Glossary panel embedded directly inside
 * each BenchCraft component so makers get instant answers without leaving what they're doing.
 */
export function ComponentFaqPanel({
  guideSlug,
  sectionIds,
  title,
  subtitle,
  extraFaqs,
  theme = 'light',
  defaultOpen = false,
  open,
  onOpenChange,
  id,
}: ComponentFaqPanelProps) {
  const guide = DOC_GUIDE_BY_SLUG.get(guideSlug);
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [expandedFaqIdx, setExpandedFaqIdx] = useState<number | null>(0);
  const [showGlossary, setShowGlossary] = useState(false);

  const isOpen = open !== undefined ? open : internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    if (open === undefined) setInternalOpen(next);
  };

  const filteredSections = useMemo(() => {
    if (!guide) return [];
    if (!sectionIds || sectionIds.length === 0) return guide.sections;
    const allow = new Set(sectionIds);
    return guide.sections.filter((s) => allow.has(s.id));
  }, [guide, sectionIds]);

  // Combine explicit FAQs + plain-English "How do I..." items distilled from the component's sections
  const faqItems = useMemo(() => {
    if (!guide) return [];
    const list: Array<{ q: string; a: string; bullets?: Array<{ label: string; detail: string }>; steps?: Array<{ title: string; body: string; tip?: string }> }> = [];

    if (extraFaqs && extraFaqs.length > 0) {
      for (const f of extraFaqs) {
        list.push({ q: f.q, a: f.a });
      }
    }
    for (const f of guide.faqs) {
      if (!list.some((existing) => existing.q === f.q)) {
        list.push({ q: f.q, a: f.a });
      }
    }
    for (const sec of filteredSections) {
      list.push({
        q: sec.heading.replace(/^\d+\.\s*/, ''),
        a: sec.intro,
        bullets: sec.bullets,
        steps: sec.steps,
      });
    }
    return list;
  }, [guide, extraFaqs, filteredSections]);

  const callouts = useMemo(
    () =>
      filteredSections
        .map((s) => s.callout)
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [filteredSections]
  );

  if (!guide) return null;

  const isDark = theme === 'dark';
  const headingText = title || `${guide.shortTitle} — FAQs & Quick Tips`;
  const subText = subtitle || guide.quickSummary;
  const glossary = guide.glossary || [];

  return (
    <section
      id={id}
      aria-label={headingText}
      className={`rounded-3xl border transition-all print:hidden ${
        isDark
          ? 'border-white/10 bg-[#1A1715] text-stone-100'
          : 'border-[#E6DCD0] bg-white text-[#1C1917] shadow-2xs'
      }`}
    >
      {/* Collapsible Header Bar */}
      <button
        type="button"
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
        className={`flex w-full items-center justify-between gap-3 px-5 py-4 text-left cursor-pointer rounded-3xl transition-colors ${
          isDark ? 'hover:bg-white/[0.04]' : 'hover:bg-[#FCF9F4]'
        }`}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <span
            className={`mt-0.5 sm:mt-0 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-[#B45309]'
            }`}
          >
            <HelpCircle className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className={`font-editorial text-base sm:text-lg font-bold leading-snug ${
                  isDark ? 'text-white' : 'text-[#1C1917]'
                }`}
              >
                {headingText}
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  isDark
                    ? 'bg-white/10 text-amber-300'
                    : 'bg-[#F3ECE2] text-[#78716C]'
                }`}
              >
                {faqItems.length} FAQs &amp; Tips
              </span>
            </div>
            <p
              className={`text-xs mt-0.5 line-clamp-1 ${
                isDark ? 'text-stone-400' : 'text-[#78716C]'
              }`}
            >
              {subText}
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold ${
            isDark
              ? 'border border-white/15 bg-white/10 text-amber-200'
              : 'border border-[#DFD3C3] bg-[#FAF6F0] text-[#44403C]'
          }`}
        >
          {isOpen ? (
            <>
              Hide <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              Open FAQs <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </span>
      </button>

      {/* Expanded Plain-English Help Content */}
      {isOpen && (
        <div
          className={`border-t px-5 py-5 space-y-5 ${
            isDark ? 'border-white/10' : 'border-[#EFE6DA]'
          }`}
        >
          {/* 1. Plain-English Quick Start */}
          <div
            className={`rounded-2xl border p-4 space-y-2.5 ${
              isDark
                ? 'border-amber-400/25 bg-amber-500/10'
                : 'border-amber-200/90 bg-amber-50/60'
            }`}
          >
            <div
              className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${
                isDark ? 'text-amber-300' : 'text-[#92400E]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Quick Start: {guide.tryFirstRecipe.title}
            </div>
            <ol className="space-y-1.5">
              {guide.tryFirstRecipe.steps.map((step, i) => (
                <li
                  key={i}
                  className={`flex items-start gap-2 text-xs leading-relaxed ${
                    isDark ? 'text-stone-200' : 'text-[#44403C]'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      isDark ? 'bg-amber-500 text-stone-950' : 'bg-[#1C1917] text-amber-300'
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* 2. Important Callouts (e.g., Laser Safety Warning or Auto-Save Tip) */}
          {callouts.map((c, idx) => (
            <div
              key={idx}
              className={`rounded-2xl border p-4 flex items-start gap-3 text-xs leading-relaxed ${
                c.kind === 'warning'
                  ? isDark
                    ? 'border-rose-500/40 bg-rose-950/50 text-rose-100'
                    : 'border-rose-300 bg-rose-50 text-rose-950'
                  : isDark
                    ? 'border-emerald-500/30 bg-emerald-950/40 text-emerald-100'
                    : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              }`}
            >
              {c.kind === 'warning' ? (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500" />
              ) : (
                <Lightbulb className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
              )}
              <div>
                <div className="font-bold mb-0.5">{c.title}</div>
                <div>{c.text}</div>
              </div>
            </div>
          ))}

          {/* 3. Interactive FAQ & Plain-English Tips Accordion */}
          <div className="space-y-2">
            {faqItems.map((item, idx) => {
              const expanded = expandedFaqIdx === idx;
              return (
                <div
                  key={idx}
                  className={`rounded-2xl border overflow-hidden transition-colors ${
                    isDark
                      ? expanded
                        ? 'border-amber-400/40 bg-white/[0.06]'
                        : 'border-white/10 bg-white/[0.03]'
                      : expanded
                        ? 'border-amber-300 bg-[#FFFDF9]'
                        : 'border-[#EFE6DA] bg-[#FAF6F0]/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedFaqIdx(expanded ? null : idx)}
                    aria-expanded={expanded}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
                  >
                    <span
                      className={`text-xs sm:text-sm font-bold leading-snug ${
                        isDark ? 'text-white' : 'text-[#1C1917]'
                      }`}
                    >
                      {item.q}
                    </span>
                    {expanded ? (
                      <ChevronUp
                        className={`h-4 w-4 shrink-0 ${
                          isDark ? 'text-amber-300' : 'text-[#B45309]'
                        }`}
                      />
                    ) : (
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 ${
                          isDark ? 'text-stone-400' : 'text-[#78716C]'
                        }`}
                      />
                    )}
                  </button>

                  {expanded && (
                    <div
                      className={`border-t px-4 py-3.5 space-y-3 text-xs leading-relaxed ${
                        isDark
                          ? 'border-white/10 text-stone-300'
                          : 'border-[#EFE6DA] text-[#44403C]'
                      }`}
                    >
                      <p>{item.a}</p>

                      {item.bullets && item.bullets.length > 0 && (
                        <ul className="space-y-2">
                          {item.bullets.map((b, bi) => (
                            <li key={bi} className="flex items-start gap-2">
                              <CheckCircle2
                                className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${
                                  isDark ? 'text-amber-400' : 'text-[#B45309]'
                                }`}
                              />
                              <span>
                                <strong className={isDark ? 'text-white' : 'text-[#1C1917]'}>
                                  {b.label}:
                                </strong>{' '}
                                {b.detail}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {item.steps && item.steps.length > 0 && (
                        <div className="space-y-2.5">
                          {item.steps.map((st, si) => (
                            <div
                              key={si}
                              className={`rounded-xl border p-3 space-y-1 ${
                                isDark
                                  ? 'border-white/10 bg-black/25'
                                  : 'border-[#EFE6DA] bg-white'
                              }`}
                            >
                              <div
                                className={`font-bold ${
                                  isDark ? 'text-amber-200' : 'text-[#1C1917]'
                                }`}
                              >
                                {si + 1}. {st.title}
                              </div>
                              <p>{st.body}</p>
                              {st.tip && (
                                <p
                                  className={`pt-1 font-medium ${
                                    isDark ? 'text-emerald-300' : 'text-emerald-800'
                                  }`}
                                >
                                  Tip: {st.tip}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 4. Optional Plain-English Shop Glossary */}
          {glossary.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowGlossary((v) => !v)}
                className={`inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer ${
                  isDark ? 'text-amber-300 hover:underline' : 'text-[#B45309] hover:underline'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                {showGlossary
                  ? 'Hide Plain-English Shop Terms'
                  : `Plain-English Shop Glossary (${glossary.length} terms)`}
              </button>
              {showGlossary && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {glossary.map((g) => (
                    <div
                      key={g.term}
                      className={`rounded-xl border p-3 text-xs ${
                        isDark
                          ? 'border-white/10 bg-white/[0.04] text-stone-300'
                          : 'border-[#EFE6DA] bg-[#FAF6F0] text-[#44403C]'
                      }`}
                    >
                      <div
                        className={`font-bold mb-0.5 ${
                          isDark ? 'text-amber-200' : 'text-[#1C1917]'
                        }`}
                      >
                        {g.term}
                      </div>
                      <p className="leading-relaxed">{g.plainMeaning}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
