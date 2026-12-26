import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  Calculator,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  Printer,
  Radio,
  Scissors,
  Search,
  Sliders,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import {
  DOC_GUIDES,
  DOC_GUIDE_BY_SLUG,
  DOC_TRACKS,
  type DocAudienceTrack,
  type DocGuide,
  type DocGuideSlug,
  type DocSection,
  type DocStep,
  type DocGlossaryItem,
} from '../../server/data/docsCatalog';

interface DocsPageProps {
  activeGuideSlug: DocGuideSlug | null;
  onSelectGuide: (slug: DocGuideSlug | null) => void;
  onLaunchPath: (path: string) => void;
  onOpenSuggestChannel: () => void;
  onBack: () => void;
}

function guideIcon(slug: DocGuideSlug) {
  switch (slug) {
    case 'getting-started':
      return Compass;
    case 'cad-studio':
      return Box;
    case 'cut-laser-studio':
      return Scissors;
    case 'maker-calculators':
      return Calculator;
    case 'live-directory-suggest':
      return Radio;
    case 'creator-profiles-claims':
      return Tv;
    case 'community-chat-events':
      return MessageSquare;
    case 'admin-studio-guide':
      return Sliders;
    default:
      return Compass;
  }
}

export function DocsPage({
  activeGuideSlug,
  onSelectGuide,
  onLaunchPath,
  onOpenSuggestChannel,
  onBack,
}: DocsPageProps) {
  const [trackFilter, setTrackFilter] = useState<'all' | DocAudienceTrack>('all');
  const [search, setSearch] = useState('');
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const activeGuide: DocGuide | null = activeGuideSlug
    ? DOC_GUIDE_BY_SLUG.get(activeGuideSlug) || null
    : null;

  useEffect(() => {
    if (activeGuide) {
      document.title = `${activeGuide.seoTitle} — BenchCraft`;
    } else {
      document.title = 'BenchCraft User Guide & Help Center — Plain-English Docs for Every Tool';
    }
  }, [activeGuide]);

  const toggleRecipeStep = (key: string) => {
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Search across guides, section headings, steps, glossary, and FAQs
  const filteredGuides = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DOC_GUIDES.filter((g: DocGuide) => {
      if (trackFilter !== 'all' && g.track !== trackFilter) return false;
      if (!q) return true;
      const haystack = [
        g.title,
        g.shortTitle,
        g.subtitle,
        g.quickSummary,
        g.badge,
        g.trackLabel,
        g.tryFirstRecipe.title,
        ...g.tryFirstRecipe.steps,
        ...g.sections.flatMap((s: DocSection) => [
          s.heading,
          s.intro,
          ...(s.steps || []).flatMap((st: DocStep) => [st.title, st.body, st.tip || '']),
          ...(s.bullets || []).flatMap((b: { label: string; detail: string }) => [b.label, b.detail]),
          s.callout ? `${s.callout.title} ${s.callout.text}` : '',
        ]),
        ...(g.glossary || []).flatMap((gl: DocGlossaryItem) => [gl.term, gl.plainMeaning]),
        ...g.faqs.flatMap((f: { q: string; a: string }) => [f.q, f.a]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [trackFilter, search]);

  // Quick matching FAQ / glossary snippets when searching
  const quickAnswers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits: Array<{ kind: 'Glossary' | 'FAQ'; title: string; answer: string; slug: DocGuideSlug; guideName: string }> = [];
    for (const g of DOC_GUIDES) {
      for (const gl of g.glossary || []) {
        if (gl.term.toLowerCase().includes(q) || gl.plainMeaning.toLowerCase().includes(q)) {
          hits.push({
            kind: 'Glossary',
            title: gl.term,
            answer: gl.plainMeaning,
            slug: g.slug,
            guideName: g.shortTitle,
          });
        }
      }
      for (const f of g.faqs) {
        if (f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q)) {
          hits.push({
            kind: 'FAQ',
            title: f.q,
            answer: f.a,
            slug: g.slug,
            guideName: g.shortTitle,
          });
        }
      }
    }
    return hits.slice(0, 6);
  }, [search]);

  const activeIndex = activeGuide ? DOC_GUIDES.findIndex((g: DocGuide) => g.slug === activeGuide.slug) : -1;
  const prevGuide = activeIndex > 0 ? DOC_GUIDES[activeIndex - 1] : null;
  const nextGuide =
    activeIndex >= 0 && activeIndex < DOC_GUIDES.length - 1 ? DOC_GUIDES[activeIndex + 1] : null;

  return (
    <div className="space-y-6">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (activeGuide) {
                onSelectGuide(null);
              } else {
                onBack();
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {activeGuide ? 'All User Guides' : 'Back to BenchCraft Feed'}
          </button>
          {activeGuide && (
            <span className="hidden sm:inline-flex items-center gap-1 text-xs text-[#78716C]">
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="font-semibold text-[#1C1917]">{activeGuide.shortTitle}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSuggestChannel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-[#92400E] hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
          >
            Suggest a Channel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs font-semibold text-[#44403C] hover:border-[#1C1917] hover:text-[#1C1917] transition-colors cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Guide
          </button>
        </div>
      </div>

      {/* =================================================================
          MODE A: DOCS LANDING HUB (/docs)
         ================================================================= */}
      {!activeGuide ? (
        <div className="space-y-6">
          {/* Hero Header & Live Search */}
          <section className="rounded-3xl border border-[#DFD3C3] bg-gradient-to-br from-[#1C1917] via-[#2B1F18] to-[#1A1614] p-6 sm:p-8 text-white shadow-md space-y-5 relative overflow-hidden">
            <div className="absolute inset-0 dark-blueprint opacity-35 pointer-events-none" />
            <div className="relative space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/30 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <BookOpen className="h-3.5 w-3.5" />
                Plain-English User Guide &amp; Help Center
              </div>
              <div className="max-w-3xl space-y-2">
                <h1 className="font-editorial text-2xl sm:text-4xl font-bold text-white leading-tight">
                  How to Do Everything on BenchCraft
                </h1>
                <p className="text-sm text-stone-300 leading-relaxed">
                  Zero jargon, step-by-step instructions for every studio, calculator, creator profile, Discord room, and owner setting. Pick a task below or search any workshop term.
                </p>
              </div>

              {/* Search Bar */}
              <div className="relative max-w-xl">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder='Search anything... e.g. "kerf", "STL", "live app", "epoxy", "banner", "craft fair"'
                  className="w-full rounded-2xl border border-stone-600 bg-stone-900/90 py-3 pl-11 pr-10 text-sm text-white placeholder:text-stone-400 focus:border-amber-400 focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Audience Track Filter Pills */}
              <div className="flex flex-wrap gap-2 pt-1">
                {DOC_TRACKS.map((tr: { id: 'all' | DocAudienceTrack; label: string; desc: string }) => {
                  const active = trackFilter === tr.id;
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => setTrackFilter(tr.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-[#1C1917]'
                          : 'border border-stone-700 bg-stone-900/70 text-stone-200 hover:border-amber-400 hover:text-amber-300'
                      }`}
                    >
                      {tr.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Instant Glossary / FAQ Answers when Searching */}
          {quickAnswers.length > 0 && (
            <section className="rounded-3xl border border-amber-200 bg-amber-50/70 p-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[#92400E] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                Quick Answers Matching &ldquo;{search}&rdquo;
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {quickAnswers.map((hit, idx) => (
                  <button
                    key={`${hit.slug}-${idx}`}
                    type="button"
                    onClick={() => onSelectGuide(hit.slug)}
                    className="rounded-2xl border border-amber-200 bg-white p-3.5 text-left hover:border-[#B45309] transition-colors cursor-pointer space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1C1917]">{hit.title}</span>
                      <span className="rounded-full bg-[#F3ECE2] px-2 py-0.5 text-[10px] font-bold text-[#78716C] shrink-0">
                        {hit.kind} · {hit.guideName}
                      </span>
                    </div>
                    <p className="text-xs text-[#57534E] leading-relaxed">{hit.answer}</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Quick "What Do You Want To Do Today?" Shortcuts (shown when not searching) */}
          {!search && trackFilter === 'all' && (
            <section className="rounded-3xl border border-[#E6DCD0] bg-white p-5 sm:p-6 space-y-4 shadow-2xs">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
                  Quick Start Recipes
                </div>
                <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                  What Do You Want to Do Today?
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(
                  [
                    { label: 'Design a 3D-printable part', sub: 'Tools → 3D CAD: Gridfinity, signs & STL export', slug: 'cad-studio' as DocGuideSlug, color: '#0F766E' },
                    { label: 'Cut planning or laser boxes', sub: 'Tools → Cut & Cost Planning + Laser Tools', slug: 'cut-laser-studio' as DocGuideSlug, color: '#9A3412' },
                    { label: 'Install the Live Feed App (PWA)', sub: 'Leave live & upcoming streams up all day', slug: 'live-directory-suggest' as DocGuideSlug, color: '#DC2626' },
                    { label: 'Find craft fairs or claim profile', sub: 'US & Canada booth fees + Discord co-owners', slug: 'community-chat-events' as DocGuideSlug, color: '#4F46E5' },
                  ]
                ).map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => onSelectGuide(item.slug)}
                    className="group rounded-2xl border border-[#EFE7DC] bg-[#FAF7F2] p-4 text-left hover:border-[#B45309] hover:bg-amber-50/40 transition-all cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="h-2 w-10 rounded-full mb-2.5" style={{ backgroundColor: item.color }} />
                      <div className="text-sm font-bold text-[#1C1917] group-hover:text-[#B45309]">
                        {item.label}
                      </div>
                      <div className="text-xs text-[#78716C] mt-1">{item.sub}</div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#B45309]">
                      Read Step-by-Step Guide <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Complete Guides Directory Grid */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                Component Guides ({filteredGuides.length})
              </h2>
              <span className="text-xs text-[#78716C]">
                Click any guide for step-by-step walkthroughs, glossaries &amp; FAQs
              </span>
            </div>

            {filteredGuides.length === 0 ? (
              <div className="rounded-3xl border border-[#E6DCD0] bg-white p-10 text-center space-y-2">
                <HelpCircle className="h-8 w-8 text-[#B45309] mx-auto" />
                <div className="font-editorial text-lg font-bold text-[#1C1917]">
                  No guides matched &ldquo;{search}&rdquo;
                </div>
                <p className="text-xs text-[#78716C]">
                  Try simpler words like &ldquo;box&rdquo;, &ldquo;plywood&rdquo;, &ldquo;3D&rdquo;, &ldquo;Discord&rdquo;, or &ldquo;claim&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setTrackFilter('all');
                  }}
                  className="mt-2 rounded-full bg-[#1C1917] px-4 py-2 text-xs font-bold text-amber-200 cursor-pointer"
                >
                  Show All {DOC_GUIDES.length} Guides
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredGuides.map((g: DocGuide) => {
                  const Icon = guideIcon(g.slug) as any;
                  return (
                    <article
                      key={g.slug}
                      className="rounded-3xl border border-[#E6DCD0] bg-white p-5 shadow-2xs hover:border-[#B45309] transition-all flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-white shrink-0"
                              style={{ backgroundColor: g.accentColor }}
                            >
                              <Icon className="h-4.5 w-4.5" />
                            </span>
                            <div>
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
                                {g.trackLabel}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className="rounded-full bg-[#F3ECE2] px-2 py-0.5 text-[10px] font-bold text-[#44403C]">
                                  {g.badge}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[10px] text-[#78716C]">
                                  <Clock className="h-3 w-3" /> {g.readMinutes} min read
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div>
                          <h3 className="font-editorial text-lg font-bold text-[#1C1917] leading-snug">
                            <a
                              href={`/docs/${encodeURIComponent(g.slug)}`}
                              onClick={(e) => {
                                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                                  e.preventDefault();
                                  onSelectGuide(g.slug);
                                }
                              }}
                              className="hover:text-[#B45309] transition-colors"
                            >
                              {g.title}
                            </a>
                          </h3>
                          <p className="text-xs text-[#57534E] mt-1.5 leading-relaxed">
                            {g.quickSummary}
                          </p>
                        </div>

                        {/* Section Preview Chips */}
                        <div className="flex flex-wrap gap-1.5">
                          {g.sections.slice(0, 4).map((sec: DocSection) => (
                            <span
                              key={sec.id}
                              className="rounded-lg border border-[#EFE7DC] bg-[#FAF7F2] px-2 py-0.5 text-[10px] font-semibold text-[#57534E]"
                            >
                              {sec.heading.replace(/^\d+\.\s*|Tab \d+\s*—\s*/i, '')}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F2EAE0] pt-3">
                        <a
                          href={`/docs/${encodeURIComponent(g.slug)}`}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                              e.preventDefault();
                              onSelectGuide(g.slug);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-bold text-amber-200 hover:bg-[#B45309] hover:text-white transition-colors"
                        >
                          Read Step-by-Step Guide
                          <ArrowRight className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => onLaunchPath(g.launchPath)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
                        >
                          {g.launchLabel} →
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* =================================================================
           MODE B: INDIVIDUAL GUIDE READER (/docs/:slug)
           ================================================================= */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Sticky Sidebar Navigation */}
          <aside className="lg:col-span-3 space-y-4 lg:sticky lg:top-24 print:hidden">
            <div className="rounded-3xl border border-[#E6DCD0] bg-white p-4 space-y-2 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C] px-2">
                All BenchCraft Guides
              </div>
              <nav className="space-y-1">
                {DOC_GUIDES.map((g: DocGuide) => {
                  const Icon = guideIcon(g.slug) as any;
                  const active = g.slug === activeGuide.slug;
                  return (
                    <a
                      key={g.slug}
                      href={`/docs/${encodeURIComponent(g.slug)}`}
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                          e.preventDefault();
                          onSelectGuide(g.slug);
                        }
                      }}
                      className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#1C1917] text-amber-200'
                          : 'text-[#57534E] hover:bg-[#FAF6F0] hover:text-[#1C1917]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{g.shortTitle}</span>
                    </a>
                  );
                })}
              </nav>
            </div>

            <div className="rounded-3xl border border-[#E6DCD0] bg-white p-4 space-y-2 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C] px-2">
                On This Page
              </div>
              <div className="space-y-1 text-xs">
                <a href="#try-first" className="block rounded-lg px-2 py-1 text-[#B45309] font-semibold hover:bg-amber-50">
                  ★ Quick-Start Recipe
                </a>
                {activeGuide.sections.map((sec) => (
                  <a
                    key={sec.id}
                    href={`#${sec.id}`}
                    className="block rounded-lg px-2 py-1 text-[#57534E] hover:bg-[#FAF6F0] hover:text-[#1C1917]"
                  >
                    {sec.heading}
                  </a>
                ))}
                {activeGuide.glossary && activeGuide.glossary.length > 0 && (
                  <a href="#glossary" className="block rounded-lg px-2 py-1 text-[#57534E] hover:bg-[#FAF6F0]">
                    Plain-English Glossary
                  </a>
                )}
                <a href="#faqs" className="block rounded-lg px-2 py-1 text-[#57534E] hover:bg-[#FAF6F0]">
                  Common Questions (FAQ)
                </a>
              </div>
            </div>
          </aside>

          {/* Main Guide Article */}
          <article className="lg:col-span-9 space-y-6">
            {/* Guide Hero Card */}
            <header className="rounded-3xl border border-[#E6DCD0] bg-white p-6 sm:p-8 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full px-3 py-1 text-[11px] font-bold text-white"
                    style={{ backgroundColor: activeGuide.accentColor }}
                  >
                    {activeGuide.badge}
                  </span>
                  <span className="rounded-full bg-[#F3ECE2] px-3 py-1 text-[11px] font-semibold text-[#57534E]">
                    {activeGuide.trackLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-[#78716C]">
                    <Clock className="h-3.5 w-3.5" /> {activeGuide.readMinutes} min read
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onLaunchPath(activeGuide.launchPath)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-bold text-white hover:bg-[#92400E] transition-colors cursor-pointer print:hidden"
                >
                  {activeGuide.launchLabel}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-2">
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#1C1917] leading-tight">
                  {activeGuide.title}
                </h1>
                <p className="text-sm text-[#57534E] leading-relaxed">{activeGuide.subtitle}</p>
              </div>

              <div className="rounded-2xl border border-[#EFE7DC] bg-[#FAF7F2] p-4 text-xs sm:text-sm text-[#292524] leading-relaxed">
                <strong className="text-[#1C1917]">In plain English:</strong> {activeGuide.quickSummary}
              </div>
            </header>

            {/* Interactive "Try This First" Quick-Start Checklist */}
            <section
              id="try-first"
              className="rounded-3xl border border-amber-300 bg-gradient-to-br from-[#FFFDF7] to-[#FFF7ED] p-6 space-y-3 shadow-2xs"
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#B45309]">
                <Sparkles className="h-4 w-4" />
                Try This First — Hands-On Quick Start
              </div>
              <div>
                <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                  {activeGuide.tryFirstRecipe.title}
                </h2>
                <p className="text-xs text-[#78350F] mt-0.5">{activeGuide.tryFirstRecipe.goal}</p>
              </div>

              <div className="space-y-2 pt-1">
                {activeGuide.tryFirstRecipe.steps.map((st, idx) => {
                  const key = `${activeGuide.slug}-recipe-${idx}`;
                  const done = Boolean(checkedSteps[key]);
                  return (
                    <label
                      key={key}
                      className={`flex items-start gap-3 rounded-2xl border px-3.5 py-2.5 text-xs sm:text-sm cursor-pointer transition-colors ${
                        done
                          ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950 line-through opacity-80'
                          : 'border-amber-200 bg-white text-[#1C1917] hover:border-amber-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={() => toggleRecipeStep(key)}
                        className="mt-1 rounded accent-emerald-600"
                      />
                      <span>
                        <strong className="text-[#B45309] mr-1.5">Step {idx + 1}:</strong>
                        {st}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Main Sections */}
            {activeGuide.sections.map((sec) => (
              <section
                key={sec.id}
                id={sec.id}
                className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-4 shadow-2xs"
              >
                <div className="space-y-1 border-b border-[#F2EAE0] pb-3">
                  <h2 className="font-editorial text-xl font-bold text-[#1C1917]">{sec.heading}</h2>
                  <p className="text-xs sm:text-sm text-[#57534E] leading-relaxed">{sec.intro}</p>
                </div>

                {sec.steps && sec.steps.length > 0 && (
                  <div className="space-y-3">
                    {sec.steps.map((step, sIdx) => (
                      <div
                        key={step.title}
                        className="rounded-2xl border border-[#EFE7DC] bg-[#FAF7F2]/80 p-4 space-y-1.5"
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1C1917] text-[11px] font-bold text-amber-300 mt-0.5">
                            {sIdx + 1}
                          </span>
                          <div className="space-y-1">
                            <h3 className="text-sm font-bold text-[#1C1917]">{step.title}</h3>
                            <p className="text-xs sm:text-sm text-[#44403C] leading-relaxed">{step.body}</p>
                            {step.tip && (
                              <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-950 flex items-start gap-2">
                                <Lightbulb className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5" />
                                <span>
                                  <strong>Workshop Tip:</strong> {step.tip}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {sec.bullets && sec.bullets.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {sec.bullets.map((b) => (
                      <div
                        key={b.label}
                        className="rounded-2xl border border-[#EFE7DC] bg-[#FAF7F2]/70 p-3.5 space-y-1"
                      >
                        <div className="text-xs font-bold text-[#1C1917] flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#B45309] shrink-0" />
                          {b.label}
                        </div>
                        <p className="text-xs text-[#57534E] leading-relaxed">{b.detail}</p>
                      </div>
                    ))}
                  </div>
                )}

                {sec.callout && (
                  <div
                    className={`rounded-2xl border p-4 flex items-start gap-3 text-xs sm:text-sm ${
                      sec.callout.kind === 'warning'
                        ? 'border-red-300 bg-red-50 text-red-950'
                        : 'border-amber-200 bg-amber-50/80 text-[#78350F]'
                    }`}
                  >
                    {sec.callout.kind === 'warning' ? (
                      <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                    ) : (
                      <Lightbulb className="h-5 w-5 text-[#B45309] shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className="font-bold">{sec.callout.title}</div>
                      <p className="leading-relaxed">{sec.callout.text}</p>
                    </div>
                  </div>
                )}
              </section>
            ))}

            {/* Plain-English Workshop Glossary */}
            {activeGuide.glossary && activeGuide.glossary.length > 0 && (
              <section
                id="glossary"
                className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-3 shadow-2xs"
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
                  No-Jargon Dictionary
                </div>
                <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                  Plain-English Workshop Glossary
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeGuide.glossary.map((gl) => (
                    <div
                      key={gl.term}
                      className="rounded-2xl border border-teal-200/70 bg-teal-50/40 p-3.5 space-y-1"
                    >
                      <div className="text-xs font-bold text-[#0F766E]">{gl.term}</div>
                      <p className="text-xs text-[#44403C] leading-relaxed">{gl.plainMeaning}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Common Questions (FAQ) */}
            <section
              id="faqs"
              className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-3 shadow-2xs"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
                Common Questions
              </div>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                Frequently Asked Questions
              </h2>
              <div className="space-y-2.5">
                {activeGuide.faqs.map((faq) => (
                  <div
                    key={faq.q}
                    className="rounded-2xl border border-[#EFE7DC] bg-[#FAF7F2] p-4 space-y-1"
                  >
                    <div className="text-xs sm:text-sm font-bold text-[#1C1917]">{faq.q}</div>
                    <p className="text-xs sm:text-sm text-[#57534E] leading-relaxed">{faq.a}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Bottom Launch & Next/Prev Navigation */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DFD3C3] bg-[#1C1917] p-5 text-white print:hidden">
              <div>
                <div className="text-xs font-bold text-amber-300">Ready to try it?</div>
                <div className="font-editorial text-lg font-bold">{activeGuide.shortTitle}</div>
              </div>
              <button
                type="button"
                onClick={() => onLaunchPath(activeGuide.launchPath)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-bold text-[#1C1917] hover:bg-amber-400 transition-colors cursor-pointer"
              >
                {activeGuide.launchLabel}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
              {prevGuide ? (
                <button
                  type="button"
                  onClick={() => onSelectGuide(prevGuide.slug)}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#DFD3C3] bg-white px-4 py-3 text-left text-xs hover:border-[#B45309] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4 text-[#B45309]" />
                  <div>
                    <div className="text-[10px] uppercase text-[#78716C]">Previous Guide</div>
                    <div className="font-bold text-[#1C1917]">{prevGuide.shortTitle}</div>
                  </div>
                </button>
              ) : (
                <div />
              )}
              {nextGuide && (
                <button
                  type="button"
                  onClick={() => onSelectGuide(nextGuide.slug)}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#DFD3C3] bg-white px-4 py-3 text-right text-xs hover:border-[#B45309] cursor-pointer"
                >
                  <div>
                    <div className="text-[10px] uppercase text-[#78716C]">Next Guide</div>
                    <div className="font-bold text-[#1C1917]">{nextGuide.shortTitle}</div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#B45309]" />
                </button>
              )}
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
