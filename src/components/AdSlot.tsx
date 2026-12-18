import { useEffect, useRef } from 'react';
import {
  ArrowUpRight,
  ExternalLink,
  Megaphone,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import type { AdCampaign, MatchedAdView } from '../types';
import { api } from '../lib/api';

interface AdSlotProps {
  campaign: AdCampaign;
  matchInfo?: MatchedAdView;
  variant: 'leaderboard' | 'in_feed' | 'sidebar' | 'under_video' | 'compact_inline';
  contentItemId?: number | null;
  showXray?: boolean;
  onTrackedClick?: (campaign: AdCampaign) => void;
}

export function AdSlot({
  campaign,
  matchInfo,
  variant,
  contentItemId,
  showXray = false,
  onTrackedClick,
}: AdSlotProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const trackedImp = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || trackedImp.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !trackedImp.current) {
          trackedImp.current = true;
          void api
            .trackAdEvent({
              campaignId: campaign.id,
              offerId: campaign.offerId,
              contentItemId: contentItemId ?? null,
              topicId: campaign.topicId,
              eventType: 'impression',
              slotType: variant,
            })
            .catch(() => {});
          observer.disconnect();
        }
      },
      { threshold: 0.35 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [campaign.id, campaign.offerId, campaign.topicId, contentItemId, variant]);

  const goUrl = `/go/${encodeURIComponent(campaign.trackingSlug)}?slot=${encodeURIComponent(variant)}${
    contentItemId ? `&cid=${contentItemId}` : ''
  }`;

  const isAffiliate = campaign.adType === 'affiliate';
  const isSpecific = matchInfo?.matchType === 'specific' || campaign.matchScope === 'specific';

  const handleLinkClick = () => {
    onTrackedClick?.(campaign);
  };

  if (variant === 'compact_inline') {
    return (
      <div
        ref={ref}
        className="mt-3 rounded-xl border border-[#EAE0D3] bg-[#FAF6F0] px-3 py-2.5 transition-colors hover:border-[#D97706]/50"
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#78716C]">
              <span className="inline-flex items-center gap-1 text-[#92400E]">
                {isAffiliate ? <ShoppingBag className="h-3 w-3" /> : <Megaphone className="h-3 w-3" />}
                {isSpecific ? 'Featured Gear' : 'Sponsored'}
              </span>
              <span>• {campaign.advertiser}</span>
              {showXray && matchInfo && (
                <span className="font-mono-tech text-emerald-700 normal-case">
                  ({Math.round(matchInfo.relevanceScore)}% match)
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs font-semibold text-[#1C1917] line-clamp-1">
              {campaign.headline}
            </p>
          </div>
          <a
            href={goUrl}
            target="_blank"
            rel="sponsored noopener noreferrer"
            onClick={handleLinkClick}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#1C1917] px-2.5 py-1.5 text-[11px] font-semibold text-amber-50 hover:bg-[#B45309] transition-colors"
          >
            <span>{campaign.ctaText.length > 15 ? 'Shop' : campaign.ctaText}</span>
            <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>
        {showXray && (
          <div className="mt-2 border-t border-dashed border-[#DFD3C3] pt-1.5 font-mono-tech text-[10px] text-[#57534E] flex flex-wrap gap-x-3 gap-y-0.5">
            <span>Scope: {matchInfo?.matchType || campaign.matchScope}</span>
            <span>Link: /go/{campaign.trackingSlug}</span>
            <span>Weight: {campaign.weight.toFixed(2)}x</span>
            {matchInfo?.reason && <span className="text-amber-800">{matchInfo.reason}</span>}
          </div>
        )}
      </div>
    );
  }

  if (variant === 'leaderboard') {
    return (
      <div
        ref={ref}
        className="relative overflow-hidden rounded-2xl border border-[#DFD3C3] bg-gradient-to-r from-[#211D1A] via-[#2C251F] to-[#3A2C20] text-stone-100 shadow-xs"
      >
        <div className="workshop-grid absolute inset-0 opacity-25 pointer-events-none" />
        <div className="relative flex flex-col gap-3 px-5 py-3.5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-0.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-wider">
              <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-300">
                Sponsored
              </span>
              <span className="text-stone-400">{campaign.advertiser}</span>
              {showXray && (
                <span className="font-mono-tech normal-case text-emerald-300">
                  [{campaign.network} • {campaign.pricingModel.toUpperCase()} ${campaign.rateUsd} • Weight {campaign.weight.toFixed(2)}x]
                </span>
              )}
            </div>
            <h3 className="font-editorial text-base font-semibold text-white leading-snug">
              {campaign.headline}
            </h3>
            <p className="text-xs text-stone-300 line-clamp-1">{campaign.body}</p>
          </div>
          <a
            href={goUrl}
            target="_blank"
            rel="sponsored noopener noreferrer"
            onClick={handleLinkClick}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 shadow-xs hover:bg-amber-400 transition-colors"
          >
            <span>{campaign.ctaText}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    );
  }

  if (variant === 'in_feed') {
    return (
      <div
        ref={ref}
        className="col-span-1 md:col-span-2 rounded-2xl border border-[#DFD1BF] bg-gradient-to-br from-[#FFFDF9] to-[#F6EDE0] p-5 shadow-2xs"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#1C1917] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                <Sparkles className="h-3 w-3" />
                Sponsored
              </span>
              <span className="font-semibold text-[#57534E]">{campaign.advertiser}</span>
              {campaign.topicName && (
                <span className="rounded-md bg-amber-100/80 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                  {campaign.topicName}
                </span>
              )}
            </div>
            <h3 className="font-editorial text-lg font-bold text-[#1C1917] leading-snug">
              {campaign.headline}
            </h3>
            <p className="text-sm text-[#57534E] max-w-2xl">{campaign.body}</p>
            {showXray && (
              <div className="pt-1 font-mono-tech text-[11px] text-emerald-800 flex flex-wrap gap-3">
                <span>Slot: in_feed</span>
                <span>Network: {campaign.network}</span>
                <span>Model: {campaign.pricingModel.toUpperCase()} (${campaign.rateUsd})</span>
                <span>Weight: {campaign.weight.toFixed(2)}x</span>
              </div>
            )}
          </div>
          <a
            href={goUrl}
            target="_blank"
            rel="sponsored noopener noreferrer"
            onClick={handleLinkClick}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#B45309] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#92400E] transition-colors shadow-xs"
          >
            <span>{campaign.ctaText}</span>
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>
      </div>
    );
  }

  // sidebar & under_video card
  return (
    <div
      ref={ref}
      className={`rounded-2xl border p-4 transition-all ${
        isSpecific
          ? 'border-[#E6D6BE] bg-[#FFFDF9] hover:border-[#D97706]/60'
          : 'border-[#E5DACB] bg-white hover:border-[#C8B296]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
            isSpecific
              ? 'bg-amber-100 text-amber-900'
              : 'bg-[#F3ECE2] text-[#57534E]'
          }`}
        >
          {isAffiliate ? <ShoppingBag className="h-3 w-3" /> : <Megaphone className="h-3 w-3" />}
          {isSpecific ? 'Recommended Gear' : 'Sponsored'}
        </span>
        {showXray && matchInfo && (
          <span className="font-mono-tech text-[11px] font-semibold normal-case text-emerald-700">
            {Math.round(matchInfo.relevanceScore)}% Match
          </span>
        )}
      </div>

      <h4 className="mt-2.5 font-editorial text-sm font-bold text-[#1C1917] leading-snug">
        {campaign.headline}
      </h4>
      <p className="mt-1 text-xs text-[#57534E] leading-relaxed line-clamp-3">
        {campaign.body}
      </p>

      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#EFE7DC] pt-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#1C1917] truncate">
            {campaign.advertiser}
          </div>
          <div className="text-[10px] text-[#78716C] truncate">
            {isAffiliate ? 'Affiliate Partner' : 'Workshop Sponsor'}
          </div>
        </div>
        <a
          href={goUrl}
          target="_blank"
          rel="sponsored noopener noreferrer"
          onClick={handleLinkClick}
          className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-semibold text-amber-50 hover:bg-[#B45309] transition-colors"
        >
          <span>{campaign.ctaText}</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>

      {showXray && (
        <div className="mt-2.5 rounded-lg bg-stone-900 px-2.5 py-2 font-mono-tech text-[10px] text-amber-200/90 space-y-0.5">
          <div>Route: /go/{campaign.trackingSlug}</div>
          <div>
            Pricing: {campaign.pricingModel.toUpperCase()} (${campaign.rateUsd}) • Weight:{' '}
            {campaign.weight.toFixed(2)}x
          </div>
          {matchInfo?.reason && <div className="text-emerald-300">{matchInfo.reason}</div>}
        </div>
      )}
    </div>
  );
}
