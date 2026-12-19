import { ArrowUpRight, Tag, Sparkles } from 'lucide-react';

interface AmazonSaleBannerProps {
  title: string;
  subtitle: string;
  href: string;
  icon?: React.ReactNode;
  accentColor?: string;
  badgeText?: string;
}

export function AmazonSaleBanner({
  title,
  subtitle,
  href,
  icon,
  accentColor = '#B45309',
  badgeText = 'Amazon Sale',
}: AmazonSaleBannerProps) {
  // Detect external links (Amazon affiliate links) vs internal routes
  const isExternal = href.startsWith('http://') || href.startsWith('https://');

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (isExternal) {
      e.preventDefault();
      // Force open external links in a new browser tab, not the PWA window
      window.open(href, '_blank', 'noopener,noreferrer');
    }
    // For internal links, allow default navigation (same tab)
  };

  return (
    <a
      href={href}
      onClick={handleClick}
      target={isExternal ? '_blank' : undefined}
      rel={isExternal ? 'noopener noreferrer external' : undefined}
      className={`group relative rounded-2xl border border-[${accentColor}]/30 bg-gradient-to-br from-[${accentColor}]/5 via-white to-[${accentColor}]/10 p-5 md:p-6 shadow-sm hover:shadow-md transition-all duration-300 hover:border-[${accentColor}]/60 cursor-pointer`}
      style={{ '--accent': accentColor } as React.CSSProperties & Record<string, string>}
    >
      <div className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: `linear-gradient(135deg, ${accentColor}15, ${accentColor}05)` }} />

      <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start md:items-center gap-4">
          <div
            className="shrink-0 rounded-xl bg-white/80 p-3 shadow-sm group-hover:scale-110 transition-transform"
            style={{ borderColor: `${accentColor}40` }}
          >
            {icon || (
              <Sparkles className="h-6 w-6" style={{ color: accentColor }} />
            )}
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white" style={{ backgroundColor: accentColor }}>
              <Tag className="h-3 w-3" />
              {badgeText}
            </span>
            <h3 className="mt-2 font-editorial text-lg md:text-xl font-bold text-[#1C1917] leading-snug">
              {title}
            </h3>
            <p className="mt-1 text-sm text-[#57534E] max-w-xs">{subtitle}</p>
          </div>
        </div>
        <div className="shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-sm font-semibold text-amber-50 hover:bg-[${accentColor}] transition-colors" style={{ backgroundColor: '#1C1917' }}>
            Shop Sale
            <ArrowUpRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" />
          </span>
        </div>
      </div>

      <div className="absolute bottom-0 right-0 opacity-10 pointer-events-none">
        <Sparkles className="h-16 w-16" style={{ color: accentColor }} />
      </div>
    </a>
  );
}

interface SalePageBannerProps {
  title: string;
  subtitle: string;
  accentColor?: string;
}

export function SalePageBanner({ title, subtitle, accentColor = '#B45309' }: SalePageBannerProps) {
  return (
    <header className="relative rounded-3xl bg-gradient-to-br from-[${accentColor}]/10 via-white to-[${accentColor}]/5 border border-[${accentColor}]/20 p-6 md:p-8 overflow-hidden" style={{ '--accent': accentColor } as React.CSSProperties & Record<string, string>}>
      <div className="absolute inset-0 opacity-5 pointer-events-none">
        <Sparkles className="h-full w-full" style={{ color: accentColor }} />
      </div>
      <div className="relative max-w-4xl mx-auto text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white mb-4" style={{ backgroundColor: accentColor }}>
          <Tag className="h-3.5 w-3.5" />
          Amazon Associates Sale Picks
        </span>
        <h1 className="font-editorial text-3xl md:text-4xl lg:text-5xl font-bold text-[#1C1917] leading-tight mb-3">
          {title}
        </h1>
        <p className="text-lg md:text-xl text-[#57534E] max-w-2xl mx-auto">{subtitle}</p>
        <p className="mt-4 text-sm text-[#78716C]">
          Prices & availability are accurate as of publish time. As an Amazon Associate we earn from qualifying purchases.
        </p>
      </div>
    </header>
  );
}