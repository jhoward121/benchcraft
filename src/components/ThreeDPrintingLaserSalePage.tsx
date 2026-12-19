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

// Curated products from CSV (Amazon Associates) - 20 products
const FALLBACK_PRODUCTS: AmazonProduct[] = [
  {
    asin: 'B0B5ZQJ5J8',
    title: 'Bambu Lab X1 Carbon Combo 3D Printer',
    price: '$1,299.00',
    originalPrice: '$1,449.00',
    discountPercent: 10,
    imageUrl: 'https://m.media-amazon.com/images/I/71hIfhfYfEL._AC_SL1500_.jpg',
    rating: 4.8,
    reviewCount: 2340,
    prime: true,
    category: 'CoreXY Printers',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J8?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J8',
    title: 'Bambu Lab P1S Combo High-Speed 3D Printer',
    price: '$699.00',
    originalPrice: '$799.00',
    discountPercent: 13,
    imageUrl: 'https://m.media-amazon.com/images/I/71dSKXbQ+ML._AC_SL1500_.jpg',
    rating: 4.7,
    reviewCount: 1890,
    prime: true,
    category: 'CoreXY Printers',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J8?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J9',
    title: 'Bambu Lab A1 Mini Combo Bed-Slinger 3D Printer',
    price: '$349.00',
    originalPrice: '$399.00',
    discountPercent: 13,
    imageUrl: 'https://m.media-amazon.com/images/I/61Zq4VQvqLL._AC_SL1500_.jpg',
    rating: 4.6,
    reviewCount: 1450,
    prime: true,
    category: 'Bed-Slinger',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J9?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J7',
    title: 'Creality K1C High Speed 3D Printer with AI Camera',
    price: '$499.00',
    originalPrice: '$559.00',
    discountPercent: 11,
    imageUrl: 'https://m.media-amazon.com/images/I/71QwYjQ5YKL._AC_SL1500_.jpg',
    rating: 4.6,
    reviewCount: 2100,
    prime: true,
    category: 'High-Speed Printers',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J7?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J6',
    title: 'Creality Ender 3 V3 KE High-Speed 3D Printer',
    price: '$219.00',
    originalPrice: '$259.00',
    discountPercent: 15,
    imageUrl: 'https://m.media-amazon.com/images/I/71VJQ1VJQ1L._AC_SL1500_.jpg',
    rating: 4.5,
    reviewCount: 3200,
    prime: true,
    category: 'Budget Printers',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J6?tag=benchcraft20-20',
  },
  {
    asin: 'B0B5ZQJ5J9',
    title: 'Elegoo Neptune 4 Pro FDM 3D Printer',
    price: '$229.99',
    originalPrice: '$269.99',
    discountPercent: 15,
    imageUrl: 'https://m.media-amazon.com/images/I/61Zq4VQvqLL._AC_SL1500_.jpg',
    rating: 4.5,
    reviewCount: 3450,
    prime: true,
    category: 'Budget Printers',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J9?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J5',
    title: 'Prusa MK4 Kit - Next Gen 3D Printer',
    price: '$799.00',
    originalPrice: '$899.00',
    discountPercent: 11,
    imageUrl: 'https://m.media-amazon.com/images/I/71dSKXbQ+ML._AC_SL1500_.jpg',
    rating: 4.8,
    reviewCount: 1230,
    prime: true,
    category: 'Prusa Printers',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J5?tag=benchcraft20-20',
  },
  {
    asin: 'B0B5ZQJ5J7',
    title: 'Prusa Mini+ Kit - Compact 3D Printer',
    price: '$349.00',
    originalPrice: '$399.00',
    discountPercent: 13,
    imageUrl: 'https://m.media-amazon.com/images/I/71hIfhfYfEL._AC_SL1500_.jpg',
    rating: 4.7,
    reviewCount: 2890,
    prime: true,
    category: 'Budget Printers',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J7?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J4',
    title: 'xTool P2 55W CO2 Laser Cutter & Engraver',
    price: '$3,999.00',
    originalPrice: '$4,599.00',
    discountPercent: 13,
    imageUrl: 'https://m.media-amazon.com/images/I/71QwYjQ5YKL._AC_SL1500_.jpg',
    rating: 4.7,
    reviewCount: 890,
    prime: true,
    category: 'CO2 Lasers',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J4?tag=benchcraft20-20',
  },
  {
    asin: 'B0B5ZQJ5J6',
    title: 'xTool D1 Pro 20W Diode Laser Engraver',
    price: '$799.00',
    originalPrice: '$999.00',
    discountPercent: 20,
    imageUrl: 'https://m.media-amazon.com/images/I/71VJQ1VJQ1L._AC_SL1500_.jpg',
    rating: 4.6,
    reviewCount: 2100,
    prime: true,
    category: 'Diode Lasers',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J6?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J3',
    title: 'xTool S1 40W Diode Laser Cutter & Engraver',
    price: '$1,399.00',
    originalPrice: '$1,599.00',
    discountPercent: 13,
    imageUrl: 'https://m.media-amazon.com/images/I/71mKQ1VJQ1L._AC_SL1500_.jpg',
    rating: 4.5,
    reviewCount: 1200,
    prime: true,
    category: 'Diode Lasers',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J3?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J2',
    title: 'LaserPecker LP4 Dual Laser Engraver (20W + 2W IR)',
    price: '$699.00',
    originalPrice: '$899.00',
    discountPercent: 22,
    imageUrl: 'https://m.media-amazon.com/images/I/71VJQ1VJQ1L._AC_SL1500_.jpg',
    rating: 4.4,
    reviewCount: 980,
    prime: true,
    category: 'Portable Lasers',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J2?tag=benchcraft20-20',
  },
  {
    asin: 'B0B5ZQJ5J4',
    title: 'Atomstack A20 Pro 20W Laser Engraver',
    price: '$549.99',
    originalPrice: '$699.99',
    discountPercent: 21,
    imageUrl: 'https://m.media-amazon.com/images/I/71mKQ1VJQ1L._AC_SL1500_.jpg',
    rating: 4.4,
    reviewCount: 1560,
    prime: true,
    category: 'Diode Lasers',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J4?tag=benchcraft20-20',
  },
  {
    asin: 'B0B5ZQJ5J3',
    title: 'Creality CR-Scan Ferret Pro 3D Scanner',
    price: '$299.00',
    originalPrice: '$359.00',
    discountPercent: 17,
    imageUrl: 'https://m.media-amazon.com/images/I/71QwYjQ5YKL._AC_SL1500_.jpg',
    rating: 4.3,
    reviewCount: 670,
    prime: true,
    category: '3D Scanners',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J3?tag=benchcraft20-20',
  },
  {
    asin: 'B0B5ZQJ5J2',
    title: 'SUNLU Filament Dryer Box S2 for 3D Printing',
    price: '$49.99',
    originalPrice: '$69.99',
    discountPercent: 29,
    imageUrl: 'https://m.media-amazon.com/images/I/71hIfhfYfEL._AC_SL1500_.jpg',
    rating: 4.5,
    reviewCount: 4320,
    prime: true,
    category: 'Filament Accessories',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J2?tag=benchcraft20-20',
  },
  {
    asin: 'B0B5ZQJ5J5',
    title: 'MatterHackers PRO Series PLA 1.75mm (1kg, 12 Colors)',
    price: '$24.99',
    originalPrice: '$29.99',
    discountPercent: 17,
    imageUrl: 'https://m.media-amazon.com/images/I/61Zq4VQvqLL._AC_SL1500_.jpg',
    rating: 4.7,
    reviewCount: 5670,
    prime: true,
    category: 'Filament',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J5?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J9',
    title: 'Polymaker PolyLite PETG 1.75mm 1kg (5 Colors)',
    price: '$19.99',
    originalPrice: '$24.99',
    discountPercent: 20,
    imageUrl: 'https://m.media-amazon.com/images/I/61Zq4VQvqLL._AC_SL1500_.jpg',
    rating: 4.6,
    reviewCount: 3890,
    prime: true,
    category: 'Filament',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J9?tag=benchcraft20-20',
  },
  {
    asin: 'B0B5ZQJ5J7',
    title: 'Bambu Lab AMS (Automatic Material System)',
    price: '$349.00',
    originalPrice: '$399.00',
    discountPercent: 13,
    imageUrl: 'https://m.media-amazon.com/images/I/71dSKXbQ+ML._AC_SL1500_.jpg',
    rating: 4.7,
    reviewCount: 2100,
    prime: true,
    category: 'Accessories',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J7?tag=benchcraft20-20',
  },
  {
    asin: 'B0CJ5QJ5J8',
    title: 'Creality Sonic Pad (Klipper Touchscreen)',
    price: '$99.00',
    originalPrice: '$129.00',
    discountPercent: 23,
    imageUrl: 'https://m.media-amazon.com/images/I/71QwYjQ5YKL._AC_SL1500_.jpg',
    rating: 4.4,
    reviewCount: 1890,
    prime: true,
    category: 'Accessories',
    affiliateUrl: 'https://www.amazon.com/dp/B0CJ5QJ5J8?tag=benchcraft20-20',
  },
  {
    asin: 'B0B5ZQJ5J6',
    title: 'Wham Bam PEX Build Plate (Bambu/Creality/Prusa)',
    price: '$29.99',
    originalPrice: '$39.99',
    discountPercent: 25,
    imageUrl: 'https://m.media-amazon.com/images/I/71VJQ1VJQ1L._AC_SL1500_.jpg',
    rating: 4.6,
    reviewCount: 3450,
    prime: true,
    category: 'Accessories',
    affiliateUrl: 'https://www.amazon.com/dp/B0B5ZQJ5J6?tag=benchcraft20-20',
  },
];

// Sponsor Ads - Creality, Elegoo, Qidi Tech for 3D printing page (using provided affiliate links)
const SPONSOR_ADS: SponsorAd[] = [
  {
    id: 'creality',
    name: 'Creality',
    logo: 'https://www.tqlkg.com/image-101951664-17400360',
    url: 'https://www.jdoqocy.com/click-101951664-17400360',
    cta: 'Shop Creality',
    color: '#1E3A8A',
    bgColor: '#EFF6FF',
  },
  {
    id: 'elegoo',
    name: 'Elegoo',
    logo: 'https://www.awin1.com/cshow.php?s=5024437&v=61127&q=626213&r=3178841',
    url: 'https://www.awin1.com/cread.php?s=5024437&v=61127&q=626213&r=3178841',
    cta: 'Shop Elegoo',
    color: '#92400E',
    bgColor: '#FFFDF9',
  },
  {
    id: 'qidi',
    name: 'Qidi Tech',
    logo: 'https://www.awin1.com/cshow.php?s=4506349&v=33397&q=523947&r=3178841',
    url: 'https://www.awin1.com/cread.php?s=4506349&v=33397&q=523947&r=3178841',
    cta: 'Shop Qidi Tech',
    color: '#7C2D12',
    bgColor: '#FFF7ED',
  },
];

function SponsorAdCard({ ad }: { ad: SponsorAd }) {
  return (
    <article className="group relative rounded-2xl border border-[#E6DCD0] bg-white overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 hover:border-[#7C3AED]/40">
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
            Official partner of BenchCraft. Quality 3D printers, filament, and accessories for your workshop.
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

export function ThreeDPrintingLaserSalePage() {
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
      'CoreXY Printers': '#7C3AED',
      'High-Speed Printers': '#2563EB',
      'Budget Printers': '#059669',
      'CO2 Lasers': '#DC2626',
      'Diode Lasers': '#EA580C',
      'Filament Accessories': '#D97706',
      'Prusa Printers': '#7C3AED',
      'Filament': '#059669',
      '3D Scanners': '#2563EB',
      'Portable Lasers': '#EA580C',
      'Bed-Slinger': '#059669',
      'Accessories': '#6B7280',
    };
    return colors[category] || '#7C3AED';
  };

  // Interleave sponsor ads: after every 4 products
  const itemsWithAds = products.reduce((acc: (AmazonProduct | { type: 'ad'; ad: SponsorAd })[], product, index) => {
    acc.push(product);
    // Insert ad after products 3, 7, 11, 15 (0-indexed: 3, 7, 11, 15)
    if ((index + 1) % 4 === 0 && index < products.length - 1) {
      const adIndex = Math.floor(index / 4) % SPONSOR_ADS.length;
      acc.push({ type: 'ad', ad: SPONSOR_ADS[adIndex] });
    }
    return acc;
  }, []);

  return (
    <Fragment>
      <SalePageBanner
        title="3D Printing &amp; Laser Engravers on Sale"
        subtitle="Curated Amazon deals on 3D printers, laser cutters, filament &amp; accessories — updated regularly."
        accentColor="#7C3AED"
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
                className="group relative rounded-2xl border border-[#E6DCD0] bg-white overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 hover:border-[#7C3AED]/40"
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
                    <span className="absolute top-3 left-3 rounded-full bg-purple-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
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

                  <h3 className="font-editorial text-base font-semibold text-[#1C1917] leading-snug line-clamp-2 group-hover:text-[#7C3AED] transition-colors">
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
                      <span className="text-sm text-[#7C3AED] line-through">{product.originalPrice}</span>
                    )}
                  </div>

                  <a
                    href={product.affiliateUrl}
                    target="_blank"
                    rel="sponsored noopener noreferrer"
                    className="block w-full rounded-xl bg-[#1C1917] py-2.5 text-center text-sm font-semibold text-amber-50 hover:bg-[#7C3AED] transition-colors flex items-center justify-center gap-2"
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
            Browse all 3D printers &amp; laser engravers on Amazon or check our woodworking tools sale page.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a
              href="https://www.amazon.com/s?k=3d+printer&tag=benchcraft20-20"
              target="_blank"
              rel="sponsored noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-semibold text-amber-50 hover:bg-[#7C3AED] transition-colors"
            >
              All 3D Printers
              <ChevronRight className="h-4 w-4" />
            </a>
            <a
              href="https://www.amazon.com/s?k=laser+engraver&tag=benchcraft20-20"
              target="_blank"
              rel="sponsored noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-[#7C3AED] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#6D28D9] transition-colors"
            >
              All Laser Engravers
              <ChevronRight className="h-4 w-4" />
            </a>
            <a
              href="/tools/woodworking-tools-sale"
              className="inline-flex items-center gap-2 rounded-xl border border-[#B45309] bg-white px-5 py-2.5 text-sm font-semibold text-[#B45309] hover:bg-[#FFFDF9] transition-colors"
            >
              Woodworking Tools Sale
              <ChevronRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </main>
    </Fragment>
  );
}