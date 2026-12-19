import { Fragment, useEffect, useState } from 'react';
import { ExternalLink, ChevronRight, ShieldCheck, Truck, RotateCcw, Star, Store, Box, Tag } from 'lucide-react';
import { SalePageBanner } from './AmazonSaleBanner';
import { api } from '../lib/api';
import type { AdCampaign } from '../types';

interface AmazonProduct {
  asin: string;
  title: string;
  price: string;
  originalPrice?: string;
  discountPercent?: number;
  imageUrl: string;
  rating: number;
  reviewCount: number;
  prime: boolean;
  category: string;
  affiliateUrl: string;
}

// Sponsor Ad interface
interface SponsorAd {
  id: string;
  name: string;
  logo: string;
  url: string;
  cta: string;
  color: string;
  bgColor: string;
}

// Curated products from CSV (Amazon Associates)
const FALLBACK_PRODUCTS: AmazonProduct[] = [
  {
    asin: 'B00IJ0ALYS',
    title: 'DEWALT 20V MAX Cordless Drill and Impact Driver (DCK240C2)',
    price: '$129.00',
    originalPrice: '$239.00',
    discountPercent: 46,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/81XPDrUh9sL._AC_SL1500_.jpg',
    rating: 4.7,
    reviewCount: 61759,
    prime: true,
    category: 'Power Tools',
    affiliateUrl: 'https://www.amazon.com/DEWALT-DCK240C2-Lithium-Driver-Impact/dp/B00IJ0ALYS?tag=benchcraft20-20',
  },
  {
    asin: 'B0CTGNXGSM',
    title: 'DEWALT 20V MAX 3-Tool Combo Kit (Router, Sander, Jig Saw)',
    price: '$369.00',
    originalPrice: '$449.00',
    discountPercent: 18,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/61p0bLHJrbL._AC_SL1000_.jpg',
    rating: 4.8,
    reviewCount: 298,
    prime: true,
    category: 'Routers',
    affiliateUrl: 'https://www.amazon.com/DEWALT-20V-3-Tool-Combo-DCK307D1P1/dp/B0CTGNXGSM?tag=benchcraft20-20',
  },
  {
    asin: 'B0C7Q7QBM1',
    title: 'WEN 12.5\" Two-Blade Benchtop Planer & Joiner Combo',
    price: '$354.11',
    originalPrice: '$354.11',
    discountPercent: 0,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/51v-NHwQTkL._AC_SL1001_.jpg',
    rating: 4.7,
    reviewCount: 748,
    prime: true,
    category: 'Planers',
    affiliateUrl: 'https://www.amazon.com/WEN-12-5-Inch-Two-Blade-Benchtop-Thickness/dp/B0C7Q7QBM1?tag=benchcraft20-20',
  },
  {
    asin: 'B00005RHPD',
    title: 'BOSCH 1617EVSPK 2.25 HP Router Combo Kit',
    price: '$239.00',
    originalPrice: '$289.00',
    discountPercent: 17,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/51zQNSnhx6L._AC_SL1000_.jpg',
    rating: 4.7,
    reviewCount: 5012,
    prime: true,
    category: 'Routers',
    affiliateUrl: 'https://www.amazon.com/1617EVSPK-Variable-Speed-woodworking-exclusive-quick-clamp/dp/B00005RHPD?tag=benchcraft20-20',
  },
  {
    asin: 'B001DYFISG',
    title: 'Kreg Pocket Hole Jig K4',
    price: '$69.98',
    originalPrice: '$99.00',
    discountPercent: 29,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/61IlK1d2lIL._AC_SL1500_.jpg',
    rating: 4.8,
    reviewCount: 7507,
    prime: true,
    category: 'Joinery',
    affiliateUrl: 'https://www.amazon.com/Kreg-K4-Pocket-Hole-System/dp/B001DYFISG?tag=benchcraft20-20',
  },
  {
    asin: 'B00FYUMOIW',
    title: 'Makita RT0701CX3 1-1/4 HP Compact Router Kit',
    price: '$314.66',
    originalPrice: '$314.66',
    discountPercent: 0,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/61PA8RteRNL._AC_SL1000_.jpg',
    rating: 4.8,
    reviewCount: 795,
    prime: true,
    category: 'Routers',
    affiliateUrl: 'https://www.amazon.com/Makita-RT0701CX3-1-1-Compact-Router/dp/B00FYUMOIW?tag=benchcraft20-20',
  },
  {
    asin: 'B07M87G655',
    title: 'EZARC 6PC Wood Chisel Set with Wooden Case',
    price: '$43.97',
    originalPrice: '$43.97',
    discountPercent: 0,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/71Xb3Pgu26L._AC_SL1500_.jpg',
    rating: 4.6,
    reviewCount: 922,
    prime: true,
    category: 'Chisels',
    affiliateUrl: 'https://www.amazon.com/EZARC-6pc-Wood-Chisel-Woodworking/dp/B07M87G655?tag=benchcraft20-20',
  },
  {
    asin: 'B01F66V0XS',
    title: 'DEWALT 13\" Planer & Stand Bundle (DW735X + DW7350)',
    price: '$729.99',
    originalPrice: '$849.99',
    discountPercent: 14,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/71otQyyPXwL._AC_SL1500_.jpg',
    rating: 4.8,
    reviewCount: 295,
    prime: true,
    category: 'Planers',
    affiliateUrl: 'https://www.amazon.com/DEWALT-Thickness-13-inch-DW735X-Integrated/dp/B01F66V0XS?tag=benchcraft20-20',
  },
  {
    asin: 'B01BD81BLO',
    title: 'SKIL 15 Amp 7-1/4\" Circular Saw with Laser Guide',
    price: '$59.00',
    originalPrice: '$69.00',
    discountPercent: 16,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/616jB6IRDPS._SL1000_.jpg',
    rating: 4.6,
    reviewCount: 14272,
    prime: true,
    category: 'Saws',
    affiliateUrl: 'https://www.amazon.com/gp/aw/d/B01BD81BLO?tag=benchcraft20-20',
  },
  {
    asin: 'B0DPLWMSTG',
    title: 'JORGENSEN 24\" Parallel Clamps 2-Pack (2200 lbs)',
    price: '$80.99',
    originalPrice: '$89.99',
    discountPercent: 10,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/61ZeP52JjYL._AC_SL1500_.jpg',
    rating: 4.6,
    reviewCount: 387,
    prime: true,
    category: 'Clamps',
    affiliateUrl: 'https://www.amazon.com/JORGENSEN-Parallel-Heavy-Duty-Woodworking-Spreader/dp/B0DPLWMSTG?tag=benchcraft20-20',
  },
  {
    asin: 'B00M9IHYIC',
    title: 'IRWIN QUICK-GRIP Bar Clamp Set (4-Pack)',
    price: '$43.99',
    originalPrice: '$43.99',
    discountPercent: 0,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/61jFe-vIPSL._AC_SL1500_.jpg',
    rating: 4.6,
    reviewCount: 1633,
    prime: true,
    category: 'Clamps',
    affiliateUrl: 'https://www.amazon.com/IRWINQUICK-GRIPOne-Handed-Mini-Clamp-Pack-1964749/dp/B00M9IHYIC?tag=benchcraft20-20',
  },
  {
    asin: 'B0HS52ZDFS',
    title: 'RIKON 10-311 10\" Bandsaw, 1/3 HP, 5\" Cutting Height',
    price: '$399.99',
    originalPrice: '$369.99',
    discountPercent: 0,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/712kmCJh0NL._AC_SL1500_.jpg',
    rating: 5.0,
    reviewCount: 1,
    prime: true,
    category: 'Saws',
    affiliateUrl: 'https://www.amazon.com/RIKON-10-311-Tool-Less-SP-coated-Quick-Align/dp/B0HS52ZDFS?tag=benchcraft20-20',
  },
  {
    asin: 'B00F2CGXGG',
    title: 'DEWALT 10\" Table Saw with Rolling Stand (DWE7491RS)',
    price: '$699.00',
    originalPrice: '$699.00',
    discountPercent: 0,
    imageUrl: 'https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/71O6fCUHLZL._AC_SL1500_.jpg',
    rating: 4.7,
    reviewCount: 5817,
    prime: true,
    category: 'Saws',
    affiliateUrl: 'https://www.amazon.com/DEWALT-10-Inch-2-Inch-Capacity-DWE7491RS/dp/B00F2CGXGG?tag=benchcraft20-20',
  },
];

// Sponsor Ads - Rockler, NorthSky, Creality for woodworking page
const SPONSOR_ADS: SponsorAd[] = [
  {
    id: 'rockler',
    name: 'Rockler',
    logo: 'https://www.rockler.com/media/logo/rockler-logo.svg',
    url: 'https://www.rockler.com?utm_source=benchcraft&utm_medium=referral&utm_campaign=woodworking_sale',
    cta: 'Shop Rockler',
    color: '#1B5E20', // Dark green
    bgColor: '#E8F5E9',
  },
  {
    id: 'northsky',
    name: 'NorthSky Supply',
    logo: 'https://www.awin1.com/cshow.php?s=4565108&v=119387&q=586162&r=3178841',
    url: 'https://www.awin1.com/cread.php?s=4565108&v=119387&q=586162&r=3178841',
    cta: 'Shop NorthSky',
    color: '#166534',
    bgColor: '#F0FDF4',
  },
  {
    id: 'creality',
    name: 'Creality',
    logo: 'https://www.tqlkg.com/image-101951664-17400360',
    url: 'https://www.jdoqocy.com/click-101951664-17400360',
    cta: 'Shop Creality',
    color: '#1E3A8A',
    bgColor: '#EFF6FF',
  },
];

function SponsorAdCard({ ad }: { ad: SponsorAd }) {
  return (
    <article className="group relative rounded-2xl border border-[#E6DCD0] bg-white overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 hover:border-[#D97706]/40">
      <a
        href={ad.url}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="block h-full"
      >
        <div className="relative aspect-[4/3] bg-gradient-to-br from-[${ad.bgColor}] to-white overflow-hidden p-6 flex items-center justify-center" style={{ '--ad-bg': ad.bgColor } as React.CSSProperties & Record<string, string>}>
          <img
            src={ad.logo}
            alt={ad.name}
            className="max-w-full max-h-full object-contain filter grayscale group-hover:grayscale-0 transition-all duration-300"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
              const nextEl = e.currentTarget.nextElementSibling as HTMLElement | null;
              if (nextEl) nextEl.style.display = 'flex';
            }}
          />
          <div className="hidden items-center justify-center w-full h-full">
            <span className="font-editorial text-2xl font-bold" style={{ color: ad.color }}>
              {ad.name}
            </span>
          </div>
          <div className="absolute top-3 right-3 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
            Sponsor
          </div>
        </div>
        <div className="p-4 space-y-3 border-t border-[#E6DCD0]">
          <h3 className="font-editorial text-base font-semibold text-[#1C1917] leading-snug">
            {ad.name} — Trusted by Makers
          </h3>
          <p className="text-sm text-[#57534E]">
            Official partner of BenchCraft. Quality tools, materials, and equipment for your workshop.
          </p>
          <button
            onClick={(e) => e.stopPropagation()}
            className="block w-full rounded-xl py-2.5 text-center text-sm font-semibold text-white transition-colors flex items-center justify-center gap-2"
            style={{ backgroundColor: ad.color }}
            onMouseOver={(e) => { e.currentTarget.style.filter = 'brightness(1.1)'; }}
            onMouseOut={(e) => { e.currentTarget.style.filter = 'brightness(1)'; }}
          >
            {ad.cta}
            <ExternalLink className="h-4 w-4" />
          </button>
          <p className="text-[11px] text-[#78716C] text-center">
            Sponsored — supports BenchCraft
          </p>
        </div>
      </a>
    </article>
  );
}

export function WoodworkingToolsSalePage() {
  const [products, setProducts] = useState<AmazonProduct[]>(FALLBACK_PRODUCTS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchDeals = async () => {
      setLoading(true);
      try {
        setProducts(FALLBACK_PRODUCTS);
      } catch (err) {
        setError('Failed to load deals. Showing curated picks.');
        setProducts(FALLBACK_PRODUCTS);
      } finally {
        setLoading(false);
      }
    };
    fetchDeals();
  }, []);

  const getCategoryColor = (category: string) => {
    const colors: Record<string, string> = {
      'Power Tools': '#B45309',
      'Woodworking Machinery': '#78716C',
      'Routers': '#92400E',
      'Joinery': '#D97706',
      'Hand Tools': '#A16207',
      'Saws': '#B45309',
      'Planers': '#78716C',
      'Scroll Saws': '#92400E',
      'Clamps': '#D97706',
      'Band Saws': '#A16207',
      'Chisels': '#78716C',
      'Pocket Hole System': '#D97706',
    };
    return colors[category] || '#B45309';
  };

  // Interleave sponsor ads: after every 4 products
  const itemsWithAds = products.reduce((acc: (AmazonProduct | { type: 'ad'; ad: SponsorAd })[], product, index) => {
    acc.push(product);
    // Insert ad after products 3, 7, 11 (0-indexed: 3, 7, 11)
    if ((index + 1) % 4 === 0 && index < products.length - 1) {
      const adIndex = Math.floor(index / 4) % SPONSOR_ADS.length;
      acc.push({ type: 'ad', ad: SPONSOR_ADS[adIndex] });
    }
    return acc;
  }, []);

  return (
    <Fragment>
      <SalePageBanner
        title="Woodworking &amp; Crafting Tools on Sale"
        subtitle="Curated Amazon deals on power tools, hand tools, machinery &amp; workshop essentials — updated regularly."
        accentColor="#B45309"
      />

      <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-[#57534E]">
            <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 bg-amber-50 text-amber-800 font-semibold">
              <ShieldCheck className="h-3.5 w-3.5" />
              As an Amazon Associate we earn from qualifying purchases
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 bg-green-50 text-green-800 font-semibold">
              <Truck className="h-3.5 w-3.5" />
              Prime eligible
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 bg-blue-50 text-blue-800 font-semibold">
              <RotateCcw className="h-3.5 w-3.5" />
              Easy returns
            </span>
          </div>
          <div className="text-sm text-[#78716C]">
            {products.length} deals found
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6">
          {itemsWithAds.map((item, index) => {
            if ('type' in item && item.type === 'ad') {
              return <SponsorAdCard key={`ad-${item.ad.id}`} ad={item.ad} />;
            }
            const product = item as AmazonProduct;
            return (
              <article
                key={product.asin}
                className="group relative rounded-2xl border border-[#E6DCD0] bg-white overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 hover:border-[#D97706]/40"
              >
                <div className="relative aspect-[4/3] bg-[#FAF6F0] overflow-hidden">
                  <img
                    src={product.imageUrl}
                    alt={product.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    onError={(e) => {
                      e.currentTarget.src = 'https://via.placeholder.com/400x300/E6DCD0/1C1917?text=No+Image';
                    }}
                  />
                  {product.discountPercent && product.discountPercent > 0 && (
                    <span className="absolute top-3 left-3 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
                      -{product.discountPercent}%
                    </span>
                  )}
                  {product.prime && (
                    <span className="absolute top-3 right-3 rounded-full bg-blue-600 px-2.5 py-1 text-[10px] font-bold text-white shadow-sm flex items-center gap-1">
                      <Truck className="h-3 w-3" />
                      Prime
                    </span>
                  )}
                </div>

                <div className="p-4 space-y-3">
                  <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white" style={{ backgroundColor: getCategoryColor(product.category) }}>
                    {product.category}
                  </span>

                  <h3 className="font-editorial text-base font-semibold text-[#1C1917] leading-snug line-clamp-2 group-hover:text-[#B45309] transition-colors">
                    {product.title}
                  </h3>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-0.5 text-amber-500">
                      <Star className="h-3.5 w-3.5 fill-current" />
                      <span className="text-sm font-semibold">{product.rating.toFixed(1)}</span>
                      <span className="text-[11px] text-[#78716C]">({product.reviewCount.toLocaleString()})</span>
                    </div>
                  </div>

                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-bold text-[#1C1917]">{product.price}</span>
                    {product.originalPrice && product.originalPrice !== product.price && (
                      <span className="text-sm text-[#92400E] line-through">{product.originalPrice}</span>
                    )}
                  </div>

                  <a
                    href={product.affiliateUrl}
                    target="_blank"
                    rel="sponsored noopener noreferrer"
                    className="block w-full rounded-xl bg-[#1C1917] py-2.5 text-center text-sm font-semibold text-amber-50 hover:bg-[#B45309] transition-colors flex items-center justify-center gap-2"
                  >
                    View on Amazon
                    <ExternalLink className="h-4 w-4" />
                  </a>

                  <p className="text-[11px] text-[#78716C] text-center">
                    Prices &amp; availability accurate at publish time
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-12 rounded-2xl border border-[#E6DCD0] bg-white p-6 md:p-8 text-center">
          <h2 className="font-editorial text-2xl font-bold text-[#1C1917] mb-3">
            Didn't find what you need?
          </h2>
          <p className="text-[#57534E] mb-6 max-w-xl mx-auto">
            Browse all woodworking tools on Amazon or check our other curated sale pages.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a
              href="https://www.amazon.com/s?k=woodworking+tools&tag=benchcraft20-20"
              target="_blank"
              rel="sponsored noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-semibold text-amber-50 hover:bg-[#B45309] transition-colors"
            >
              All Woodworking Tools
              <ChevronRight className="h-4 w-4" />
            </a>
            <a
              href="/tools/3d-printing-laser-sale"
              className="inline-flex items-center gap-2 rounded-xl border border-[#D97706] bg-white px-5 py-2.5 text-sm font-semibold text-[#B45309] hover:bg-[#FFFDF9] transition-colors"
            >
              3D Printing &amp; Laser Sale
              <ChevronRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </main>
    </Fragment>
  );
}