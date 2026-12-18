import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Mail,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../lib/api';

export type LegalPageSlug =
  | 'about'
  | 'contact'
  | 'privacy-policy'
  | 'affiliate-disclosure'
  | 'terms';

interface LegalPageProps {
  slug: LegalPageSlug;
  onBack: () => void;
  onNavigateLegal: (slug: LegalPageSlug) => void;
}

const NAV_ITEMS: Array<{ slug: LegalPageSlug; label: string; pageTitle: string }> = [
  { slug: 'about', label: 'About Us', pageTitle: 'About BenchCraft — Editorial Mission & Standards' },
  { slug: 'contact', label: 'Contact', pageTitle: 'Contact BenchCraft — Editorial & Sponsorship Desk' },
  {
    slug: 'privacy-policy',
    label: 'Privacy Policy',
    pageTitle: 'Privacy Policy & Cookie Notice — BenchCraft',
  },
  {
    slug: 'affiliate-disclosure',
    label: 'Affiliate Disclosure',
    pageTitle: 'Affiliate & Advertising Disclosure — BenchCraft',
  },
  { slug: 'terms', label: 'Terms of Service', pageTitle: 'Terms of Service — BenchCraft' },
];

export function LegalPage({ slug, onBack, onNavigateLegal }: LegalPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState('editorial');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const found = NAV_ITEMS.find((n) => n.slug === slug);
    if (found) {
      document.title = found.pageTitle;
    }
  }, [slug]);

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, target: LegalPageSlug) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateLegal(target);
  };

  const handleBackClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onBack();
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSentNotice(null);
    try {
      const res = await api.submitContact({ name, email, category, message });
      setSentNotice(res.message);
      setName('');
      setEmail('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a
          href="/"
          onClick={handleBackClick}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to BenchCraft
        </a>

        <nav aria-label="Trust and policy pages" className="flex flex-wrap gap-1.5">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.slug}
              href={`/${item.slug}`}
              onClick={(e) => handleNavClick(e, item.slug)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                slug === item.slug
                  ? 'bg-[#1C1917] text-amber-200'
                  : 'border border-[#E5DACB] bg-white text-[#57534E] hover:border-[#B45309]'
              }`}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </div>

      <article className="mx-auto max-w-4xl rounded-3xl border border-[#E6DCD0] bg-white p-6 sm:p-10 shadow-2xs space-y-6">
        {slug === 'about' && (
          <>
            <div className="space-y-2 border-b border-[#EFE6DA] pb-5">
              <span className="font-mono-tech text-xs font-semibold uppercase tracking-wider text-[#B45309]">
                Editorial Mission &amp; Publication Standards
              </span>
              <h1 className="font-editorial text-3xl font-bold text-[#1C1917]">
                About BenchCraft
              </h1>
              <p className="text-sm text-[#57534E]">
                An independent, reader-supported makerspace publication dedicated to woodworking, 3D printing, crafting, CNC &amp; laser fabrication, electronics, metalworking, and leathercraft.
              </p>
            </div>

            <div className="space-y-4 text-sm leading-relaxed text-[#292524]">
              <p>
                <strong>BenchCraft</strong> (published at <strong>benchcraft.cloud</strong>) was created for hands-on makers who spend their evenings and weekends at the workbench, printer bed, laser table, or soldering iron. Instead of forcing hobbyists and workshop owners to hunt across dozens of fragmented feeds, BenchCraft organizes practical YouTube build tutorials, workshop reference book excerpts, specialist craft magazine features, and makerspace industry news into clear topic channels.
              </p>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                Our Editorial Curation &amp; Creator Attribution Policy
              </h2>
              <p>
                Every item featured on BenchCraft is selected for hands-on craft utility—accurate joinery techniques, tested filament and material settings, shop safety practices, and enduring reference literature. We strictly respect original creators and publishers:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Official Video Embeds:</strong> YouTube tutorials are embedded using YouTube’s official privacy-enhanced player (<code className="font-mono-tech text-xs">youtube-nocookie.com</code>) with clear attribution and direct links to the creator’s channel so creators keep full views and watch time.
                </li>
                <li>
                  <strong>Fair-Use Excerpts &amp; Publisher Links:</strong> Book excerpts and magazine features display concise public preview snippets, ISBN metadata, author credit, and a direct button to continue reading or purchase from the original publisher.
                </li>
                <li>
                  <strong>Prompt Creator Updates:</strong> Creators or publishers can request attribution edits or removal at any time via our{' '}
                  <a
                    href="/contact"
                    onClick={(e) => handleNavClick(e, 'contact')}
                    className="font-semibold text-[#B45309] underline"
                  >
                    Contact page
                  </a>
                  .
                </li>
              </ul>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                How BenchCraft Is Funded
              </h2>
              <p>
                BenchCraft is free to browse and reader-supported. Our publication is funded through clearly labeled contextual display advertising (such as Google AdSense and direct workshop sponsors) and affiliate partnerships with specialty craft merchants and bookstores. Read our complete{' '}
                <a
                  href="/affiliate-disclosure"
                  onClick={(e) => handleNavClick(e, 'affiliate-disclosure')}
                  className="font-semibold text-[#B45309] underline"
                >
                  Affiliate &amp; Advertising Disclosure
                </a>{' '}
                for full transparency on every partner program.
              </p>

              <div className="rounded-2xl border border-[#EFE6DA] bg-[#FAF6F0] p-4 text-xs text-[#44403C] space-y-1">
                <div className="font-bold text-[#1C1917]">Editorial Desk Contact</div>
                <div>
                  General &amp; Editorial Inquiries:{' '}
                  <a href="mailto:editor@benchcraft.cloud" className="font-semibold text-[#B45309] underline">
                    editor@benchcraft.cloud
                  </a>
                </div>
                <div>
                  Based in the United States • Serving woodworkers, 3D printing makers, and community makerspaces worldwide.
                </div>
              </div>
            </div>
          </>
        )}

        {slug === 'affiliate-disclosure' && (
          <>
            <div className="space-y-2 border-b border-[#EFE6DA] pb-5">
              <span className="inline-flex items-center gap-1.5 font-mono-tech text-xs font-semibold uppercase tracking-wider text-emerald-800">
                <ShieldCheck className="h-4 w-4" />
                FTC 16 CFR Part 255 &amp; Affiliate Partner Transparency
              </span>
              <h1 className="font-editorial text-3xl font-bold text-[#1C1917]">
                Affiliate &amp; Advertising Disclosure
              </h1>
              <p className="text-xs text-[#78716C]">
                Last updated: December 8, 2026 • Applies across benchcraft.cloud
              </p>
            </div>

            <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-5 text-sm font-bold text-amber-950">
              As an Amazon Associate I earn from qualifying purchases.
            </div>

            <div className="space-y-4 text-sm leading-relaxed text-[#292524]">
              <p>
                In compliance with the U.S. Federal Trade Commission (FTC) guidelines concerning the use of endorsements and testimonials in advertising (16 CFR Part 255), <strong>BenchCraft (benchcraft.cloud)</strong> discloses that we have financial relationships with certain merchants, bookstores, tool suppliers, and advertising networks featured on this website.
              </p>
              <p>
                When you click a product, book, or tool recommendation link—including tracked links routed through our <code className="font-mono-tech text-xs">/go/</code> redirect URLs—and complete a qualifying purchase on the merchant’s site, BenchCraft may earn an affiliate commission at <strong>no additional cost to you</strong>. All affiliate and sponsored outbound links are clearly labeled (e.g., <em>Featured Gear</em>, <em>Recommended Gear</em>, or <em>Sponsored</em>) and carry the HTML attribute <code className="font-mono-tech text-xs">rel=&quot;sponsored noopener noreferrer&quot;</code>.
              </p>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                Affiliate &amp; Advertising Programs We Participate In
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Amazon Services LLC Associates Program:</strong> An affiliate advertising program designed to provide a means for sites to earn advertising fees by advertising and linking to Amazon.com and affiliated sites (tracking ID <code className="font-mono-tech text-xs">benchcraft20-20</code>).
                </li>
                <li>
                  <strong>NorthSky Supply (via Awin Affiliate Network):</strong> Workshop workbenches, clamps, hand tools, drill bits, digital calipers, tool storage, electrical test instruments, tape/adhesives, and shop safety PPE linked through Awin.
                </li>
                <li>
                  <strong>Qidi Tech (via Awin Affiliate Network):</strong> High-speed CoreXY enclosed 3D printers, actively heated chambers, engineering filaments, and desktop fabrication accessories linked through Awin.
                </li>
                <li>
                  <strong>Creality US (via CJ Affiliate):</strong> Creality K-Series and Ender 3D printers, laser engravers, filaments, and digital fabrication workshop equipment linked through CJ Affiliate.
                </li>
                <li>
                  <strong>Contextual Advertising &amp; Direct Workshop Sponsors:</strong> As our publication grows, clearly labeled contextual display ads and direct makerspace sponsors may also appear outside editorial text and embedded YouTube video frames.
                </li>
              </ul>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                Pricing, Availability &amp; Editorial Independence
              </h2>
              <p>
                Product prices and availability—especially on Amazon—change frequently without notice. BenchCraft does not display hardcoded static prices for Amazon products; always verify the live price, shipping terms, and availability directly on the merchant’s checkout page. Our tool and book pairings are matched to the workshop topics covered in each story, and affiliate partnerships never increase the price you pay.
              </p>
            </div>
          </>
        )}

        {slug === 'privacy-policy' && (
          <>
            <div className="space-y-2 border-b border-[#EFE6DA] pb-5">
              <span className="font-mono-tech text-xs font-semibold uppercase tracking-wider text-[#B45309]">
                Privacy, Advertising Cookies &amp; Data Rights
              </span>
              <h1 className="font-editorial text-3xl font-bold text-[#1C1917]">
                Privacy Policy
              </h1>
              <p className="text-xs text-[#78716C]">
                Effective Date: December 5, 2026 • Applies to benchcraft.cloud
              </p>
            </div>

            <div className="space-y-4 text-sm leading-relaxed text-[#292524]">
              <p>
                BenchCraft (<strong>benchcraft.cloud</strong>) is committed to protecting your privacy. This Privacy Policy describes what information is collected when you visit our website, read articles or book excerpts, watch embedded YouTube videos, click affiliate links, interact with third-party advertisements, or contact us.
              </p>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                1. Google AdSense &amp; Third-Party Advertising Cookies
              </h2>
              <p>
                Third-party vendors, including <strong>Google (Google AdSense)</strong>, use cookies to serve ads based on a user’s prior visits to benchcraft.cloud or other websites on the Internet. Google’s use of advertising cookies enables it and its partners to serve ads to our visitors based on their visit to this site and/or other sites across the web.
              </p>
              <p>
                You can manage or opt out of personalized advertising at any time using these official tools:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <a
                    href="https://adssettings.google.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#B45309] underline"
                  >
                    Google Ads Settings <ExternalLink className="h-3 w-3" />
                  </a>{' '}
                  — Opt out of Google personalized advertising.
                </li>
                <li>
                  <a
                    href="https://optout.aboutads.info/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#B45309] underline"
                  >
                    Digital Advertising Alliance (aboutads.info) <ExternalLink className="h-3 w-3" />
                  </a>{' '}
                  — Opt out of third-party vendor personalized ad cookies.
                </li>
                <li>
                  <a
                    href="https://policies.google.com/technologies/partner-sites"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#B45309] underline"
                  >
                    How Google uses data when you use partner sites <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
              </ul>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                2. Affiliate Referral Tracking &amp; Aggregate Analytics
              </h2>
              <p>
                BenchCraft logs aggregate, non-personally-identifiable impression and click counts (such as page view tallies and <code className="font-mono-tech text-xs">/go/:slug</code> outbound clicks) to measure which maker topics and tool recommendations are most useful. When you follow an outbound link to an affiliate merchant (Amazon, NorthSky Supply, Qidi Tech, or Creality US), that merchant or affiliate network (Amazon Associates, Awin, or CJ Affiliate) may set a referral cookie subject to its own privacy policy.
              </p>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                3. Embedded YouTube Videos
              </h2>
              <p>
                Embedded workshop videos use YouTube’s privacy-enhanced domain (<code className="font-mono-tech text-xs">youtube-nocookie.com</code>). Playing an embedded video may allow YouTube/Google to set cookies or collect playback telemetry under the{' '}
                <a
                  href="https://policies.google.com/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#B45309] underline"
                >
                  Google Privacy Policy
                </a>
                .
              </p>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                4. Contact Form Information &amp; Data Retention
              </h2>
              <p>
                When you voluntarily submit an inquiry through our{' '}
                <a
                  href="/contact"
                  onClick={(e) => handleNavClick(e, 'contact')}
                  className="font-semibold text-[#B45309] underline"
                >
                  Contact page
                </a>
                , we store your name, email address, inquiry category, and message solely to respond to you. We never sell or rent visitor email addresses.
              </p>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                5. Your Privacy Rights (GDPR &amp; CCPA/CPRA)
              </h2>
              <p>
                Depending on your location (including the European Economic Area, United Kingdom, and California), you have the right to request access to, correction of, or deletion of personal information you submitted to us, and the right to opt out of personalized advertising cookies via your browser settings or the opt-out links above. To submit a privacy request, email{' '}
                <a href="mailto:privacy@benchcraft.cloud" className="font-semibold text-[#B45309] underline">
                  privacy@benchcraft.cloud
                </a>{' '}
                or use our Contact form.
              </p>

              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                6. Children’s Privacy (COPPA)
              </h2>
              <p>
                BenchCraft is intended for general makerspace audiences and does not knowingly collect personal information from children under 13 years of age. If you believe a child has submitted personal data through our Contact form, please notify us immediately for prompt deletion.
              </p>
            </div>
          </>
        )}

        {slug === 'terms' && (
          <>
            <div className="space-y-2 border-b border-[#EFE6DA] pb-5">
              <span className="font-mono-tech text-xs font-semibold uppercase tracking-wider text-[#B45309]">
                Site Terms &amp; Attribution Policy
              </span>
              <h1 className="font-editorial text-3xl font-bold text-[#1C1917]">
                Terms of Service
              </h1>
              <p className="text-xs text-[#78716C]">Effective Date: December 5, 2026</p>
            </div>
            <div className="space-y-4 text-sm leading-relaxed text-[#292524]">
              <p>
                By accessing or using BenchCraft (<strong>benchcraft.cloud</strong>), you agree to these Terms of Service. All curated summaries, editorial notes, and topic indexes are provided for informational and educational makerspace purposes.
              </p>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                1. Workshop Safety Disclaimer
              </h2>
              <p>
                Woodworking machinery, routers, table saws, laser cutters, CNC spindles, 3D printers, resins, soldering irons, and welding equipment carry inherent safety risks. Always follow manufacturer safety manuals, wear appropriate eye/hearing/respiratory PPE, and verify instructions before starting any build. BenchCraft assumes no liability for shop injury or property damage.
              </p>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                2. Intellectual Property, Attribution &amp; DMCA / Takedowns
              </h2>
              <p>
                All third-party videos, book covers, excerpts, and publication trademarks remain the property of their respective creators and publishers. BenchCraft curates public RSS feeds, official YouTube embeds, and public book previews with attribution links back to the source. If you are a copyright holder or creator and want an item updated or removed, contact{' '}
                <a href="mailto:editor@benchcraft.cloud" className="font-semibold text-[#B45309] underline">
                  editor@benchcraft.cloud
                </a>{' '}
                or submit a Creator Removal Request on our{' '}
                <a
                  href="/contact"
                  onClick={(e) => handleNavClick(e, 'contact')}
                  className="font-semibold text-[#B45309] underline"
                >
                  Contact page
                </a>
                .
              </p>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917] pt-2">
                3. External Merchant Purchases
              </h2>
              <p>
                BenchCraft does not directly sell or ship physical tools, supplies, or books. All transactions, warranties, shipping, and returns are governed by the third-party merchant from which you purchase.
              </p>
            </div>
          </>
        )}

        {slug === 'contact' && (
          <>
            <div className="space-y-2 border-b border-[#EFE6DA] pb-5">
              <span className="inline-flex items-center gap-1.5 font-mono-tech text-xs font-semibold uppercase tracking-wider text-[#B45309]">
                <Mail className="h-4 w-4" />
                Editorial, Creator &amp; Sponsorship Desk
              </span>
              <h1 className="font-editorial text-3xl font-bold text-[#1C1917]">
                Contact BenchCraft
              </h1>
              <p className="text-sm text-[#57534E]">
                Suggest a maker YouTube channel or craft magazine, inquire about direct workshop sponsorships, or submit a creator attribution or privacy request. We typically respond within 1–2 business days.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-2xl border border-[#EFE6DA] bg-[#FAF6F0] p-4">
                <div className="font-bold text-[#1C1917]">Editorial &amp; Creators</div>
                <a href="mailto:editor@benchcraft.cloud" className="mt-1 block font-mono-tech text-[#B45309] hover:underline">
                  editor@benchcraft.cloud
                </a>
                <p className="mt-1 text-[11px] text-[#78716C]">Channel tips, corrections &amp; removals</p>
              </div>
              <div className="rounded-2xl border border-[#EFE6DA] bg-[#FAF6F0] p-4">
                <div className="font-bold text-[#1C1917]">Advertising &amp; Sponsors</div>
                <a href="mailto:sponsors@benchcraft.cloud" className="mt-1 block font-mono-tech text-[#B45309] hover:underline">
                  sponsors@benchcraft.cloud
                </a>
                <p className="mt-1 text-[11px] text-[#78716C]">Direct makerspace brand placements</p>
              </div>
              <div className="rounded-2xl border border-[#EFE6DA] bg-[#FAF6F0] p-4">
                <div className="font-bold text-[#1C1917]">Privacy &amp; Compliance</div>
                <a href="mailto:privacy@benchcraft.cloud" className="mt-1 block font-mono-tech text-[#B45309] hover:underline">
                  privacy@benchcraft.cloud
                </a>
                <p className="mt-1 text-[11px] text-[#78716C]">GDPR, CCPA &amp; cookie inquiries</p>
              </div>
            </div>

            {sentNotice && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-950 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>{sentNotice}</span>
              </div>
            )}

            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleContactSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Mercer"
                    className="w-full rounded-xl border border-[#D8CBB8] px-3.5 py-2.5 text-sm focus:border-[#B45309] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@example.com"
                    className="w-full rounded-xl border border-[#D8CBB8] px-3.5 py-2.5 text-sm focus:border-[#B45309] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                  Inquiry Topic
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3.5 py-2.5 text-sm focus:border-[#B45309] focus:outline-none"
                >
                  <option value="editorial">Editorial / Suggest a Maker Channel or Magazine</option>
                  <option value="sponsorship">Direct Makerspace Advertising &amp; Sponsorships</option>
                  <option value="creator">Creator Attribution or Removal Request</option>
                  <option value="privacy">Privacy / GDPR / CCPA Request</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1C1917] mb-1">
                  Message *
                </label>
                <textarea
                  required
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="How can our editorial desk help?"
                  className="w-full rounded-xl border border-[#D8CBB8] px-3.5 py-2.5 text-sm focus:border-[#B45309] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#B45309] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          </>
        )}
      </article>
    </div>
  );
}
