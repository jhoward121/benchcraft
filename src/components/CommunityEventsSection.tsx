import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Award,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  ExternalLink,
  Filter,
  Globe,
  Grid,
  List,
  Loader2,
  Lock,
  LogIn,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  CommunityEvent,
  CommunityMemberProfile,
  MakerEventCostLine,
  MakerEventType,
} from '../types';

interface CommunityEventsSectionProps {
  member: CommunityMemberProfile | null;
  oauthConfigured: boolean;
  discordLoginHref: string;
  onOpenChatRoom: (roomSlug: string) => void;
}

const CATEGORY_OPTIONS = [
  { slug: 'all', label: 'All Craft Categories' },
  { slug: 'wood-traditional-craft', label: 'Wood & Traditional Craft' },
  { slug: 'digital-fabrication', label: 'Digital Fabrication (3D / CNC / Laser)' },
  { slug: 'electronics-robotics-code', label: 'Electronics, Robotics & Code' },
  { slug: 'textiles-casting-mixed-media', label: 'Textiles, Casting & Mixed Media' },
  { slug: 'workshop-finishing-business', label: 'Workshop, Finishing & Business' },
];

const CATEGORY_LABEL_MAP = new Map(CATEGORY_OPTIONS.map((c) => [c.slug, c.label]));

const EVENT_TYPE_LABELS: Record<MakerEventType, string> = {
  juried_fine_craft: 'Juried Fine Craft',
  indie_craft_market: 'Indie Craft Market',
  maker_faire: 'Maker Faire / Tech Expo',
  holiday_market: 'Holiday Market',
  art_craft_festival: 'Outdoor Art & Craft Fair',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseIsoDateLocal(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatDateRange(startIso: string, endIso: string): string {
  const s = parseIsoDateLocal(startIso);
  const e = parseIsoDateLocal(endIso || startIso);
  const sameDay = startIso === endIso;
  const sameMonth = s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth();
  if (sameDay) {
    return s.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  if (sameMonth) {
    return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}–${e.getDate()}, ${e.getFullYear()}`;
  }
  return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${e.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

function formatMonthKey(year: number, monthIndex0: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

function downloadEventIcs(ev: CommunityEvent): void {
  const clean = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const startDigits = ev.startDate.replace(/-/g, '');
  const endDateObj = parseIsoDateLocal(ev.endDate || ev.startDate);
  endDateObj.setDate(endDateObj.getDate() + 1); // ICS DTEND for VALUE=DATE is exclusive
  const endDigits = `${endDateObj.getFullYear()}${String(endDateObj.getMonth() + 1).padStart(2, '0')}${String(endDateObj.getDate()).padStart(2, '0')}`;
  const location = [ev.venue, `${ev.city}, ${ev.stateProvince}`, ev.country === 'CA' ? 'Canada' : 'USA']
    .filter(Boolean)
    .join(', ');
  const desc = [
    ev.description,
    `Booth Fees: ${ev.boothFeeSummary}`,
    ev.applicationFee ? `Application / Jury Fee: ${ev.applicationFee}` : '',
    ev.applicationDeadline ? `Application Deadline: ${ev.applicationDeadline}` : '',
    ev.emergingDiscount ? `New Maker / Grant Option: ${ev.emergingDiscount}` : '',
    `Apply: ${ev.vendorApplyUrl || ev.websiteUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BenchCraft//Maker Vendor Events Calendar//EN',
    'BEGIN:VEVENT',
    `UID:${ev.slug}@benchcraft.cloud`,
    `DTSTART;VALUE=DATE:${startDigits}`,
    `DTEND;VALUE=DATE:${endDigits}`,
    `SUMMARY:${clean(ev.name)}`,
    `LOCATION:${clean(location)}`,
    `DESCRIPTION:${clean(desc)}`,
    `URL:${ev.vendorApplyUrl || ev.websiteUrl}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ev.slug}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function CommunityEventsSection({
  member,
  oauthConfigured,
  discordLoginHref,
  onOpenChatRoom,
}: CommunityEventsSectionProps) {
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [summary, setSummary] = useState({ totalApproved: 0, usCount: 0, caCount: 0, pendingCount: 0 });
  const [canModerate, setCanModerate] = useState(false);
  const [sessionMember, setSessionMember] = useState<CommunityMemberProfile | null>(member);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  useEffect(() => {
    setSessionMember(member);
  }, [member]);

  const effectiveMember = member || sessionMember;
  const canAddEvents = Boolean(effectiveMember || canModerate);

  // Filters
  const [countryFilter, setCountryFilter] = useState<'ALL' | 'US' | 'CA'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [budgetFilter, setBudgetFilter] = useState<'any' | 'free' | 'under300' | 'under600' | 'under1000' | 'flagship'>('any');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'split' | 'calendar' | 'list'>('split');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(''); // '' = All Months in list, calendar uses activeCalMonth
  const [activeCalDate, setActiveCalDate] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // Modals
  const [selectedEvent, setSelectedEvent] = useState<CommunityEvent | null>(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Submit form state
  const [formName, setFormName] = useState('');
  const [formOrganizer, setFormOrganizer] = useState('');
  const [formEventType, setFormEventType] = useState<MakerEventType>('indie_craft_market');
  const [formJuried, setFormJuried] = useState(true);
  const [formStartDate, setFormStartDate] = useState('2027-05-15');
  const [formEndDate, setFormEndDate] = useState('2027-05-16');
  const [formCity, setFormCity] = useState('');
  const [formState, setFormState] = useState('');
  const [formCountry, setFormCountry] = useState<'US' | 'CA'>('US');
  const [formVenue, setFormVenue] = useState('');
  const [formAttendance, setFormAttendance] = useState('');
  const [formBoothMin, setFormBoothMin] = useState('');
  const [formBoothMax, setFormBoothMax] = useState('');
  const [formBoothSummary, setFormBoothSummary] = useState('');
  const [formAppFee, setFormAppFee] = useState('');
  const [formCommission, setFormCommission] = useState('0% sales commission — makers keep 100% of sales');
  const [formInclusions, setFormInclusions] = useState('');
  const [formDiscount, setFormDiscount] = useState('');
  const [formDeadline, setFormDeadline] = useState('');
  const [formWebsite, setFormWebsite] = useState('');
  const [formVendorApplyUrl, setFormVendorApplyUrl] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCostRows, setFormCostRows] = useState<MakerEventCostLine[]>([
    { label: 'Standard 10×10 Booth', cost: '', note: '' },
  ]);
  const [formCategories, setFormCategories] = useState<string[]>([
    'wood-traditional-craft',
    'workshop-finishing-business',
  ]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCommunityEvents({ includePending: true });
      setEvents(res.events);
      setSummary(res.summary);
      setCanModerate(res.canModerate);
      if (res.currentMember) setSessionMember(res.currentMember);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load maker events calendar');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  // Escape closes modals
  useEffect(() => {
    if (!selectedEvent && !showSubmitModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedEvent(null);
        setShowSubmitModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedEvent, showSubmitModal]);

  // Apply client-side instant filters for silky UX
  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (countryFilter !== 'ALL' && ev.country !== countryFilter) return false;
      if (categoryFilter !== 'all' && !ev.categories.includes(categoryFilter)) return false;
      if (budgetFilter === 'free' && (ev.boothFeeMin === null || ev.boothFeeMin > 0)) return false;
      if (budgetFilter === 'under300' && (ev.boothFeeMin === null || ev.boothFeeMin > 300)) return false;
      if (budgetFilter === 'under600' && (ev.boothFeeMin === null || ev.boothFeeMin > 600)) return false;
      if (budgetFilter === 'under1000' && (ev.boothFeeMin === null || ev.boothFeeMin > 1000)) return false;
      if (budgetFilter === 'flagship' && (ev.boothFeeMin === null || ev.boothFeeMin < 1000)) return false;
      if (q) {
        const hay = [
          ev.name,
          ev.organizer,
          ev.city,
          ev.stateProvince,
          ev.country === 'CA' ? 'canada' : 'usa united states',
          ev.region,
          ev.venue,
          ev.description,
          ev.boothFeeSummary,
          ev.emergingDiscount,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, countryFilter, categoryFilter, budgetFilter, searchQuery]);

  // Group counts by month for quick-jump season pills
  const monthCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of filteredEvents) {
      const key = ev.startDate.slice(0, 7);
      map.set(key, (map.get(key) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredEvents]);

  // Events visible in the Directory List (respects selectedMonthKey if chosen)
  const listEvents = useMemo(() => {
    if (!selectedMonthKey) return filteredEvents;
    return filteredEvents.filter(
      (ev) => ev.startDate.slice(0, 7) <= selectedMonthKey && ev.endDate.slice(0, 7) >= selectedMonthKey
    );
  }, [filteredEvents, selectedMonthKey]);

  // Calendar grid computation for activeCalDate
  const activeCalMonthKey = formatMonthKey(activeCalDate.year, activeCalDate.month);
  const calendarCells = useMemo(() => {
    const firstDay = new Date(activeCalDate.year, activeCalDate.month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(activeCalDate.year, activeCalDate.month + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null; dayEvents: CommunityEvent[] }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ day: null, iso: null, dayEvents: [] });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${activeCalDate.year}-${String(activeCalDate.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayEvents = filteredEvents.filter((ev) => ev.startDate <= iso && ev.endDate >= iso);
      cells.push({ day, iso, dayEvents });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, iso: null, dayEvents: [] });
    }
    return cells;
  }, [activeCalDate, filteredEvents]);

  const calendarMonthEvents = useMemo(
    () =>
      filteredEvents.filter(
        (ev) => ev.startDate.slice(0, 7) <= activeCalMonthKey && ev.endDate.slice(0, 7) >= activeCalMonthKey
      ),
    [filteredEvents, activeCalMonthKey]
  );

  const jumpToMonth = (monthKey: string) => {
    const [y, m] = monthKey.split('-').map(Number);
    if (y && m) {
      setActiveCalDate({ year: y, month: m - 1 });
      setSelectedMonthKey((prev) => (prev === monthKey ? '' : monthKey));
    }
  };

  const stepMonth = (delta: number) => {
    setActiveCalDate((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const handleSubmitEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!canAddEvents) {
      setErrorMsg('Please sign in with Discord to add events to the calendar.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const minFee = formBoothMin.trim() !== '' ? Number(formBoothMin) : null;
      const maxFee = formBoothMax.trim() !== '' ? Number(formBoothMax) : null;
      const currency = formCountry === 'CA' ? 'CAD' : 'USD';
      const cleanedRows = formCostRows
        .filter((r) => r.label.trim() && r.cost.trim())
        .map((r) => ({
          label: r.label.trim(),
          cost: r.cost.trim(),
          ...(r.note?.trim() ? { note: r.note.trim() } : {}),
        }));
      const res = await api.submitCommunityEvent({
        name: formName.trim(),
        organizer: formOrganizer.trim(),
        description: formDescription.trim(),
        startDate: formStartDate,
        endDate: formEndDate || formStartDate,
        eventType: formEventType,
        juried: formJuried,
        venue: formVenue.trim(),
        city: formCity.trim(),
        stateProvince: formState.trim().toUpperCase(),
        country: formCountry,
        currency,
        categories: formCategories,
        boothFeeMin: minFee !== null && !Number.isNaN(minFee) ? minFee : null,
        boothFeeMax: maxFee !== null && !Number.isNaN(maxFee) ? maxFee : null,
        boothFeeSummary:
          formBoothSummary.trim() ||
          (minFee !== null
            ? maxFee !== null && maxFee > minFee
              ? `$${minFee}–$${maxFee} ${currency}`
              : minFee === 0
                ? '$0 Free Maker Booth'
                : `Starts at $${minFee} ${currency}`
            : 'Check official portal'),
        applicationFee: formAppFee.trim(),
        commissionNotes: formCommission.trim(),
        costBreakdown: cleanedRows,
        inclusions: formInclusions.trim(),
        emergingDiscount: formDiscount.trim(),
        expectedAttendance: formAttendance.trim(),
        applicationDeadline: formDeadline.trim(),
        websiteUrl: formWebsite.trim(),
        vendorApplyUrl: formVendorApplyUrl.trim() || formWebsite.trim(),
      });
      setNoticeMsg(res.message);
      setShowSubmitModal(false);
      setFormName('');
      setFormOrganizer('');
      setFormCity('');
      setFormState('');
      setFormVenue('');
      setFormAttendance('');
      setFormBoothMin('');
      setFormBoothMax('');
      setFormBoothSummary('');
      setFormAppFee('');
      setFormInclusions('');
      setFormDiscount('');
      setFormDeadline('');
      setFormWebsite('');
      setFormVendorApplyUrl('');
      setFormDescription('');
      setFormCostRows([{ label: 'Standard 10×10 Booth', cost: '', note: '' }]);
      // Jump calendar directly to the newly added event's month so the member sees it right away
      const [y, m] = res.event.startDate.split('-').map(Number);
      if (y && m) setActiveCalDate({ year: y, month: m - 1 });
      await loadEvents();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add event');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveEvent = async (ev: CommunityEvent) => {
    try {
      await api.updateStudioEvent(ev.id, { status: 'approved' });
      setNoticeMsg(`Approved "${ev.name}" onto the public calendar.`);
      await loadEvents();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not approve event');
    }
  };

  const handleDeleteEvent = async (ev: CommunityEvent) => {
    if (!window.confirm(`Remove "${ev.name}" from the events calendar?`)) return;
    try {
      await api.deleteCommunityEvent(ev.id);
      if (selectedEvent?.id === ev.id) setSelectedEvent(null);
      setNoticeMsg(`Removed "${ev.name}".`);
      await loadEvents();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete event');
    }
  };

  const canRemoveEvent = (ev: CommunityEvent): boolean =>
    canModerate ||
    Boolean(
      effectiveMember &&
        ev.submittedByDiscordId &&
        ev.submittedByDiscordId === effectiveMember.discordUserId
    );

  const affordableCount = useMemo(
    () => events.filter((e) => e.boothFeeMin !== null && e.boothFeeMin <= 500).length,
    [events]
  );

  const toggleFormCategory = (slug: string) => {
    setFormCategories((prev) =>
      prev.includes(slug) ? (prev.length > 1 ? prev.filter((s) => s !== slug) : prev) : [...prev, slug]
    );
  };

  return (
    <div className="space-y-5">
      {/* Overview Stats + Submit CTA */}
      <div className="rounded-3xl border border-[#E6DCD0] bg-white p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#B45309]">
              <Store className="h-3.5 w-3.5" />
              US &amp; Canada Maker Vendor Directory
            </div>
            <h2 className="font-editorial text-2xl font-bold text-[#1C1917]">
              Where to Sell Your Creations — Craft Fairs, Markets &amp; Maker Faires
            </h2>
            <p className="text-xs text-[#57534E] leading-relaxed">
              Verified booth fees, jury/application costs, emerging-maker grants, and deadlines across the United States and Canada. Click any event for its complete vending cost breakdown or download a calendar invite.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canAddEvents ? (
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2.5 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Add Event to Calendar
              </button>
            ) : (
              <>
                <a
                  href={discordLoginHref}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#5865F2] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#4752C4] transition-colors shadow-xs"
                >
                  <LogIn className="h-4 w-4" />
                  Sign in with Discord to Add Events
                </a>
              </>
            )}
          </div>
        </div>

        {/* Discord Member Calendar Posting Status Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
            canAddEvents
              ? 'border-indigo-200 bg-indigo-50/70 text-indigo-950'
              : 'border-[#E6DCD0] bg-[#FAF6F0] text-[#57534E]'
          }`}
        >
          {effectiveMember ? (
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#5865F2] shrink-0" />
              <span>
                Signed in via Discord as <strong>{effectiveMember.displayHandle}</strong> — you can add US &amp; Canada craft fairs, artisan markets, and booth pricing directly to this calendar.
              </span>
            </span>
          ) : canModerate ? (
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>Owner Studio active — you can publish, approve, or remove calendar events.</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-[#5865F2] shrink-0" />
              <span>
                Know a great local craft fair or maker market?{' '}
                <a href={discordLoginHref} className="font-bold text-[#4752C4] hover:underline">
                  Authorize with Discord
                </a>{' '}
                to post events and vending costs straight to the community calendar.
              </span>
            </span>
          )}
          {!canAddEvents && (
            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="text-[11px] font-bold text-[#4752C4] hover:underline cursor-pointer shrink-0"
            >
              How it works →
            </button>
          )}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0] px-4 py-3">
            <div className="text-[11px] font-semibold text-[#78716C]">Total Listed Shows</div>
            <div className="mt-0.5 font-editorial text-xl font-bold text-[#1C1917]">
              {summary.totalApproved || events.length}
            </div>
          </div>
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3">
            <div className="text-[11px] font-semibold text-amber-900">United States Events</div>
            <div className="mt-0.5 font-editorial text-xl font-bold text-amber-950">{summary.usCount}</div>
          </div>
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3">
            <div className="text-[11px] font-semibold text-emerald-900">Canada Events</div>
            <div className="mt-0.5 font-editorial text-xl font-bold text-emerald-950">{summary.caCount}</div>
          </div>
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/70 px-4 py-3">
            <div className="text-[11px] font-semibold text-indigo-900">Under $500 / Free Entry</div>
            <div className="mt-0.5 font-editorial text-xl font-bold text-indigo-950">{affordableCount}</div>
          </div>
        </div>

        {(noticeMsg || errorMsg) && (
          <div
            className={`rounded-2xl border px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
              errorMsg
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <span>{errorMsg || noticeMsg}</span>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setNoticeMsg(null);
              }}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {/* Country Toggle */}
          <div className="inline-flex rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] p-1">
            {(
              [
                { id: 'ALL', label: 'US & Canada' },
                { id: 'US', label: 'United States' },
                { id: 'CA', label: 'Canada' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCountryFilter(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  countryFilter === opt.id
                    ? 'bg-[#1C1917] text-amber-200 shadow-2xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Craft Category Select */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by craft category"
            className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#B45309] focus:outline-none"
          >
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </select>

          {/* Booth Budget Select */}
          <select
            value={budgetFilter}
            onChange={(e) => setBudgetFilter(e.target.value as typeof budgetFilter)}
            aria-label="Filter by booth budget"
            className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#B45309] focus:outline-none"
          >
            <option value="any">Any Booth Budget</option>
            <option value="free">Free ($0) Maker Tables</option>
            <option value="under300">Starter: $300 or Less</option>
            <option value="under600">Indie: $600 or Less</option>
            <option value="under1000">Mid-Tier: $1,000 or Less</option>
            <option value="flagship">Flagship Shows ($1,000+)</option>
          </select>

          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8277]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search city, state/province, event, or 'grant'..."
              className="w-full rounded-xl border border-[#DFD3C3] bg-white pl-8 pr-3 py-2 text-xs text-[#1C1917] placeholder:text-[#8C8277] focus:border-[#B45309] focus:outline-none"
            />
          </div>

          {/* View Switcher */}
          <div className="inline-flex rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] p-1 ml-auto">
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                viewMode === 'split' ? 'bg-white text-[#1C1917] shadow-2xs' : 'text-[#78716C]'
              }`}
              title="Month calendar + event cards"
            >
              <Calendar className="h-3.5 w-3.5" />
              Both
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                viewMode === 'calendar' ? 'bg-white text-[#1C1917] shadow-2xs' : 'text-[#78716C]'
              }`}
              title="Calendar grid only"
            >
              <Grid className="h-3.5 w-3.5" />
              Calendar
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-[#1C1917] shadow-2xs' : 'text-[#78716C]'
              }`}
              title="Directory list only"
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
          </div>
        </div>

        {/* Season Quick-Jump Month Pills */}
        {monthCounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#EFE7DC]">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#78716C] mr-1">
              <Filter className="h-3 w-3" />
              Jump by Month:
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonthKey('')}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                selectedMonthKey === ''
                  ? 'bg-[#1C1917] text-amber-200'
                  : 'border border-[#E6DCD0] bg-white text-[#57534E] hover:border-[#B45309]'
              }`}
            >
              All ({filteredEvents.length})
            </button>
            {monthCounts.map(([mKey, cnt]) => {
              const active = selectedMonthKey === mKey;
              return (
                <button
                  key={mKey}
                  type="button"
                  onClick={() => jumpToMonth(mKey)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#B45309] text-white'
                      : 'border border-[#E6DCD0] bg-[#FAF6F0] text-[#44403C] hover:border-[#B45309]'
                  }`}
                >
                  {formatMonthLabel(mKey)} ({cnt})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-3xl border border-[#E6DCD0] bg-white p-12 text-center text-xs text-[#78716C]">
          <Loader2 className="h-5 w-5 animate-spin text-[#B45309] mx-auto mb-2" />
          Loading US &amp; Canada maker vendor events...
        </div>
      ) : (
        <>
          {/* Interactive Month Calendar Grid */}
          {(viewMode === 'split' || viewMode === 'calendar') && (
            <div className="rounded-3xl border border-[#E6DCD0] bg-white p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stepMonth(-1)}
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
                    aria-label="Previous month"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <h3 className="font-editorial text-lg font-bold text-[#1C1917] min-w-[165px] text-center">
                    {new Date(activeCalDate.year, activeCalDate.month, 1).toLocaleDateString('en-US', {
                      month: 'long',
                      year: 'numeric',
                    })}
                  </h3>
                  <button
                    type="button"
                    onClick={() => stepMonth(1)}
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] text-[#44403C] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
                    aria-label="Next month"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#57534E]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#B45309]" />
                    United States
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                    Canada
                  </span>
                  <span className="rounded-full bg-[#FAF6F0] border border-[#E6DCD0] px-2.5 py-0.5 text-[#1C1917]">
                    {calendarMonthEvents.length} show{calendarMonthEvents.length === 1 ? '' : 's'} this month
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
                {WEEKDAYS.map((wd) => (
                  <div key={wd} className="py-1.5">
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell, idx) => (
                  <div
                    key={idx}
                    className={`min-h-[78px] sm:min-h-[92px] rounded-xl border p-1.5 flex flex-col gap-1 ${
                      cell.day
                        ? cell.dayEvents.length > 0
                          ? 'border-[#DFD1BF] bg-[#FFFDF9]'
                          : 'border-[#F1EAE0] bg-white'
                        : 'border-transparent bg-[#FAF6F0]/40'
                    }`}
                  >
                    {cell.day && (
                      <>
                        <div className="text-[11px] font-bold text-[#78716C] px-0.5">{cell.day}</div>
                        <div className="space-y-1 overflow-hidden">
                          {cell.dayEvents.slice(0, 2).map((ev) => (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => setSelectedEvent(ev)}
                              title={`${ev.name} — ${ev.city}, ${ev.stateProvince} (${ev.boothFeeSummary})`}
                              className={`w-full truncate rounded-md px-1.5 py-0.5 text-left text-[10px] font-bold transition-opacity hover:opacity-85 cursor-pointer ${
                                ev.country === 'CA'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[#B45309] text-white'
                              }`}
                            >
                              {ev.name}
                            </button>
                          ))}
                          {cell.dayEvents.length > 2 && (
                            <button
                              type="button"
                              onClick={() => setSelectedEvent(cell.dayEvents[2])}
                              className="text-[10px] font-bold text-[#B45309] px-1 hover:underline cursor-pointer"
                            >
                              +{cell.dayEvents.length - 2} more
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>

              {calendarMonthEvents.length === 0 && monthCounts.length > 0 && (
                <div className="rounded-2xl border border-dashed border-[#DFD3C3] bg-[#FAF6F0]/60 px-4 py-3 text-center text-xs text-[#57534E]">
                  No filtered shows in this month. Use the <strong>Jump by Month</strong> buttons above (like{' '}
                  <button
                    type="button"
                    onClick={() => jumpToMonth(monthCounts[0][0])}
                    className="font-bold text-[#B45309] hover:underline cursor-pointer"
                  >
                    {formatMonthLabel(monthCounts[0][0])}
                  </button>
                  ) to jump straight to upcoming craft fairs.
                </div>
              )}
            </div>
          )}

          {/* Detailed Directory Cards */}
          {(viewMode === 'split' || viewMode === 'list') && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
                  {selectedMonthKey
                    ? `Shows in ${formatMonthLabel(selectedMonthKey)} (${listEvents.length})`
                    : `Upcoming US & Canada Vendor Shows (${listEvents.length})`}
                </h3>
                {selectedMonthKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedMonthKey('')}
                    className="text-xs font-bold text-[#B45309] hover:underline cursor-pointer"
                  >
                    Show All Months →
                  </button>
                )}
              </div>

              {listEvents.length === 0 ? (
                <div className="rounded-3xl border border-[#E6DCD0] bg-white p-10 text-center space-y-2">
                  <Store className="h-7 w-7 text-[#B45309] mx-auto" />
                  <p className="font-editorial text-base font-bold text-[#1C1917]">
                    No events match those filters
                  </p>
                  <p className="text-xs text-[#78716C]">
                    Try widening your budget cap, clearing the search term, or switching back to US &amp; Canada.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCountryFilter('ALL');
                      setCategoryFilter('all');
                      setBudgetFilter('any');
                      setSearchQuery('');
                      setSelectedMonthKey('');
                    }}
                    className="rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-bold text-amber-300 cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {listEvents.map((ev) => (
                    <article
                      key={ev.id}
                      className="flex flex-col justify-between rounded-3xl border border-[#E6DCD0] bg-white p-5 shadow-2xs hover:border-[#B45309]/60 transition-colors space-y-4"
                    >
                      <div className="space-y-3">
                        {/* Badges Row */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                ev.country === 'CA'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-amber-100 text-amber-950'
                              }`}
                            >
                              <Globe className="h-3 w-3" />
                              {ev.country === 'CA' ? 'Canada' : 'USA'} · {ev.stateProvince}
                            </span>
                            <span className="rounded-full border border-[#E6DCD0] bg-[#FAF6F0] px-2.5 py-0.5 text-[10px] font-semibold text-[#57534E]">
                              {EVENT_TYPE_LABELS[ev.eventType] || 'Craft Market'}
                            </span>
                            {ev.status === 'pending' && (
                              <span className="rounded-full bg-yellow-100 border border-yellow-300 px-2 py-0.5 text-[10px] font-bold text-yellow-900">
                                Pending Review
                              </span>
                            )}
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                              ev.dateConfirmed ? 'text-emerald-800' : 'text-[#78716C]'
                            }`}
                          >
                            <Calendar className="h-3.5 w-3.5 text-[#B45309]" />
                            {formatDateRange(ev.startDate, ev.endDate)}
                          </span>
                        </div>

                        {/* Title & Location */}
                        <div>
                          <h4 className="font-editorial text-lg font-bold text-[#1C1917] leading-snug">
                            <button
                              type="button"
                              onClick={() => setSelectedEvent(ev)}
                              className="text-left hover:text-[#B45309] transition-colors cursor-pointer"
                            >
                              {ev.name}
                            </button>
                          </h4>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#57534E]">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <MapPin className="h-3.5 w-3.5 text-[#B45309]" />
                              {ev.city}, {ev.stateProvince}
                              {ev.venue ? ` · ${ev.venue}` : ''}
                            </span>
                            {ev.expectedAttendance && (
                              <span className="inline-flex items-center gap-1 text-[#78716C]">
                                <Users className="h-3 w-3" />
                                {ev.expectedAttendance}
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="text-xs text-[#44403C] leading-relaxed line-clamp-2">
                          {ev.description}
                        </p>

                        {ev.submittedBy && (
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#57534E]">
                            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-[#4752C4]">
                              Community Added · {ev.submittedBy}
                            </span>
                          </div>
                        )}

                        {/* Highlighted Vending Costs Box */}
                        <div className="rounded-2xl border border-[#E8DEC8] bg-gradient-to-br from-[#FFFDF8] to-[#FAF3E6] p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#92400E]">
                              <DollarSign className="h-3.5 w-3.5" />
                              Vending Costs ({ev.currency})
                            </span>
                            <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                              {ev.juried ? 'Juried Show' : 'Open Maker Reg'}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-[#1C1917]">{ev.boothFeeSummary}</div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#57534E]">
                            {ev.applicationFee && (
                              <span>
                                <strong>App / Jury:</strong> {ev.applicationFee}
                              </span>
                            )}
                            {ev.applicationDeadline && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3 text-[#B45309]" />
                                {ev.applicationDeadline}
                              </span>
                            )}
                          </div>
                          {ev.emergingDiscount && (
                            <div className="rounded-xl bg-emerald-50/90 border border-emerald-200/80 px-2.5 py-1.5 text-[11px] text-emerald-950 flex items-start gap-1.5">
                              <Sparkles className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5" />
                              <span>{ev.emergingDiscount}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Footer Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1EAE0]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedEvent(ev)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3 py-2 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
                          >
                            Full Costs &amp; Details
                          </button>
                          <a
                            href={ev.vendorApplyUrl || ev.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs font-semibold text-[#44403C] hover:border-[#B45309] hover:text-[#B45309]"
                          >
                            Apply
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => downloadEventIcs(ev)}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] px-2.5 py-2 text-xs font-semibold text-[#57534E] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
                            title="Download .ics calendar invite"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            .ics
                          </button>
                        </div>

                        {canRemoveEvent(ev) && (
                          <div className="flex items-center gap-1.5">
                            {canModerate && ev.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => void handleApproveEvent(ev)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Approve
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteEvent(ev)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                              title={
                                canModerate
                                  ? 'Remove event'
                                  : 'Remove event you added'
                              }
                            >
                              <Trash2 className="h-3 w-3" />
                              {!canModerate && <span>Remove</span>}
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Full Vendor Cost Breakdown & Details Modal */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-[#E6DCD0] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#EFE7DC] bg-[#FBF8F3] px-6 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      selectedEvent.country === 'CA'
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-amber-100 text-amber-950'
                    }`}
                  >
                    {selectedEvent.country === 'CA' ? 'Canada' : 'United States'} · {selectedEvent.region}
                  </span>
                  <span className="text-xs font-bold text-[#B45309]">
                    {formatDateRange(selectedEvent.startDate, selectedEvent.endDate)}
                  </span>
                  {!selectedEvent.dateConfirmed && (
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                      Typical Annual Window — confirm exact dates on official site
                    </span>
                  )}
                </div>
                <h3 className="font-editorial text-xl font-bold text-[#1C1917]">
                  {selectedEvent.name}
                </h3>
                <div className="text-xs text-[#57534E]">
                  {selectedEvent.venue ? `${selectedEvent.venue} · ` : ''}
                  {selectedEvent.city}, {selectedEvent.stateProvince}, {selectedEvent.country === 'CA' ? 'Canada' : 'USA'}
                  {selectedEvent.organizer ? ` · Organized by ${selectedEvent.organizer}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#DFD3C3] bg-white text-[#57534E] hover:text-[#1C1917] cursor-pointer shrink-0"
                aria-label="Close event details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <p className="text-sm text-[#292524] leading-relaxed">{selectedEvent.description}</p>

              {/* Complete Vending Costs Breakdown Table */}
              <div className="rounded-2xl border border-[#DFD1BF] bg-[#FAF6F0]/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#92400E]">
                    <DollarSign className="h-4 w-4" />
                    Vending Cost Breakdown ({selectedEvent.currency})
                  </h4>
                  <span className="text-[11px] font-semibold text-emerald-800">
                    {selectedEvent.commissionNotes}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  <div className="rounded-xl border border-[#E6DCD0] bg-white px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-[#78716C]">Application / Jury Fee</div>
                    <div className="font-bold text-[#1C1917] mt-0.5">
                      {selectedEvent.applicationFee || 'Verify on official portal'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#E6DCD0] bg-white px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-[#78716C]">Application Window / Deadline</div>
                    <div className="font-bold text-[#1C1917] mt-0.5">
                      {selectedEvent.applicationDeadline || 'Check organizer portal'}
                    </div>
                  </div>
                </div>

                {selectedEvent.costBreakdown.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-[#E6DCD0] bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F5EFE6] text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                        <tr>
                          <th className="px-3 py-2">Booth / Fee Tier</th>
                          <th className="px-3 py-2">Estimated Cost</th>
                          <th className="px-3 py-2">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1EAE0]">
                        {selectedEvent.costBreakdown.map((line, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2 font-semibold text-[#1C1917]">{line.label}</td>
                            <td className="px-3 py-2 font-bold text-[#92400E] whitespace-nowrap">{line.cost}</td>
                            <td className="px-3 py-2 text-[#57534E]">{line.note || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {selectedEvent.inclusions && (
                  <div className="text-xs text-[#44403C]">
                    <strong className="text-[#1C1917]">Included with Booth:</strong> {selectedEvent.inclusions}
                  </div>
                )}

                {selectedEvent.emergingDiscount && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 flex items-start gap-2">
                    <Award className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">New Maker / Emerging Artist Discount</div>
                      <div>{selectedEvent.emergingDiscount}</div>
                    </div>
                  </div>
                )}
              </div>

              {/* Metadata & Categories */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {selectedEvent.expectedAttendance && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] border border-[#E6DCD0] px-3 py-1 font-semibold text-[#44403C]">
                    <Users className="h-3.5 w-3.5 text-[#B45309]" />
                    Crowd: {selectedEvent.expectedAttendance}
                  </span>
                )}
                {selectedEvent.categories.map((cat) => (
                  <span
                    key={cat}
                    className="rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-[11px] font-semibold text-indigo-900"
                  >
                    {CATEGORY_LABEL_MAP.get(cat) || cat}
                  </span>
                ))}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#EFE7DC]">
                <a
                  href={selectedEvent.vendorApplyUrl || selectedEvent.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#92400E] transition-colors"
                >
                  Official Vendor Application
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => downloadEventIcs(selectedEvent)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-4 py-2.5 text-xs font-bold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Add to Calendar (.ics)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEvent(null);
                    onOpenChatRoom('workshop-finishing-business');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-[#4752C4] hover:bg-[#5865F2] hover:text-white transition-colors cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Discuss Booth Setup in Chat
                </button>
              </div>
              <p className="text-[11px] text-[#78716C]">
                Note: Organizer booth rates, add-ons (electricity, corners, local seller permits), and deadlines can change each cycle. Always confirm final figures on the organizer’s official application portal.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Add US / Canada Vendor Event Modal (Discord-Authorized Members & Admins) */}
      {showSubmitModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setShowSubmitModal(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-[#E6DCD0] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#EFE7DC] bg-[#FBF8F3] px-6 py-4">
              <div>
                <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
                  {canAddEvents
                    ? 'Add a US or Canada Craft / Maker Event'
                    : 'Sign in with Discord to Add Calendar Events'}
                </h3>
                <p className="text-xs text-[#57534E]">
                  {effectiveMember
                    ? `Posting directly to the live BenchCraft calendar as ${effectiveMember.displayHandle} (Discord Verified).`
                    : canModerate
                      ? 'Publishing directly to the live BenchCraft calendar as BenchCraft Staff.'
                      : 'BenchCraft uses Discord sign-in to keep our North American events calendar spam-free and community-verified.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#DFD3C3] bg-white text-[#57534E] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!canAddEvents ? (
              <div className="p-6 space-y-4 text-xs">
                <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-[#EEF2FF] to-white p-5 space-y-3">
                  <div className="flex items-center gap-2 font-editorial text-base font-bold text-indigo-950">
                    <ShieldCheck className="h-5 w-5 text-[#5865F2]" />
                    Discord-Authorized Community Publishing
                  </div>
                  <p className="text-[#44403C] leading-relaxed">
                    Once you sign in with your Discord account, you can immediately add local or regional US &amp; Canada craft fairs, artisan markets, guild shows, and Maker Faires — including booth fees, jury costs, and emerging-artist discounts — right onto the live calendar.
                  </p>
                  <ul className="space-y-1 text-[#44403C] list-disc pl-5">
                    <li>Events publish immediately under your Discord community handle.</li>
                    <li>You can remove any event you added yourself at any time.</li>
                    <li>Redirects straight back to <strong>/community/events</strong> after sign-in.</li>
                  </ul>
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <a
                      href={discordLoginHref}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#5865F2] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#4752C4] transition-colors shadow-xs"
                    >
                      <LogIn className="h-4 w-4" />
                      Continue with Discord
                    </a>
                    <button
                      type="button"
                      onClick={() => setShowSubmitModal(false)}
                      className="rounded-xl border border-[#DFD3C3] bg-white px-4 py-2.5 text-xs font-semibold text-[#57534E] cursor-pointer"
                    >
                      Maybe Later
                    </button>
                  </div>
                  {!oauthConfigured && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                      Owner notice: Discord OAuth requires <code>DISCORD_CLIENT_ID</code> and{' '}
                      <code>DISCORD_CLIENT_SECRET</code> in Cloudflare Secrets.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitEvent} className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-bold text-[#1C1917]">Event Name *</span>
                    <input
                      required
                      type="text"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="e.g. Portland Woodworkers Holiday Market"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">Event Type</span>
                    <select
                      value={formEventType}
                      onChange={(e) => setFormEventType(e.target.value as MakerEventType)}
                      className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    >
                      <option value="indie_craft_market">Indie Craft Market</option>
                      <option value="juried_fine_craft">Juried Fine Craft Show</option>
                      <option value="art_craft_festival">Outdoor Art &amp; Craft Fair</option>
                      <option value="holiday_market">Holiday Market</option>
                      <option value="maker_faire">Maker Faire / Tech Expo</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2 pt-5 font-semibold text-[#44403C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formJuried}
                      onChange={(e) => setFormJuried(e.target.checked)}
                      className="h-4 w-4 rounded border-[#DFD3C3] accent-[#B45309]"
                    />
                    Juried vendor selection process
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">Start Date *</span>
                    <input
                      required
                      type="date"
                      value={formStartDate}
                      onChange={(e) => setFormStartDate(e.target.value)}
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">End Date</span>
                    <input
                      type="date"
                      value={formEndDate}
                      onChange={(e) => setFormEndDate(e.target.value)}
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">City *</span>
                    <input
                      required
                      type="text"
                      value={formCity}
                      onChange={(e) => setFormCity(e.target.value)}
                      placeholder="e.g. Austin or Vancouver"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">State / Prov *</span>
                      <input
                        required
                        type="text"
                        maxLength={8}
                        value={formState}
                        onChange={(e) => setFormState(e.target.value)}
                        placeholder="TX / ON"
                        className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs uppercase focus:border-[#B45309] focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">Country *</span>
                      <select
                        value={formCountry}
                        onChange={(e) => setFormCountry(e.target.value as 'US' | 'CA')}
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      >
                        <option value="US">United States</option>
                        <option value="CA">Canada</option>
                      </select>
                    </label>
                  </div>

                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">Venue</span>
                    <input
                      type="text"
                      value={formVenue}
                      onChange={(e) => setFormVenue(e.target.value)}
                      placeholder="Fairgrounds / Convention Hall"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">Organizer</span>
                    <input
                      type="text"
                      value={formOrganizer}
                      onChange={(e) => setFormOrganizer(e.target.value)}
                      placeholder="Guild or show organizer"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>
                </div>

                {/* Vending Costs & Booth Fees Section */}
                <div className="rounded-2xl border border-[#E8DEC8] bg-[#FAF6F0]/70 p-4 space-y-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#92400E]">
                    <DollarSign className="h-3.5 w-3.5" />
                    Vending Costs &amp; Booth Fees ({formCountry === 'CA' ? 'CAD' : 'USD'})
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">
                        Lowest Booth Fee ({formCountry === 'CA' ? 'CAD' : 'USD'})
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={formBoothMin}
                        onChange={(e) => setFormBoothMin(e.target.value)}
                        placeholder="e.g. 250 (0 if free)"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">
                        Highest Booth Fee ({formCountry === 'CA' ? 'CAD' : 'USD'})
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={formBoothMax}
                        onChange={(e) => setFormBoothMax(e.target.value)}
                        placeholder="e.g. 600 (optional)"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1 sm:col-span-2">
                      <span className="font-bold text-[#1C1917]">Booth Pricing Headline</span>
                      <input
                        type="text"
                        value={formBoothSummary}
                        onChange={(e) => setFormBoothSummary(e.target.value)}
                        placeholder="e.g. $250 (10×10) · $150 (6' table) · $50 power"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">Application / Jury Fee</span>
                      <input
                        type="text"
                        value={formAppFee}
                        onChange={(e) => setFormAppFee(e.target.value)}
                        placeholder="e.g. $25 non-refundable"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">Application Deadline</span>
                      <input
                        type="text"
                        value={formDeadline}
                        onChange={(e) => setFormDeadline(e.target.value)}
                        placeholder="e.g. March 15, 2027"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">Commission Policy</span>
                      <input
                        type="text"
                        value={formCommission}
                        onChange={(e) => setFormCommission(e.target.value)}
                        placeholder="0% sales commission"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="font-bold text-[#1C1917]">Expected Attendance</span>
                      <input
                        type="text"
                        value={formAttendance}
                        onChange={(e) => setFormAttendance(e.target.value)}
                        placeholder="e.g. 5,000+ shoppers"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1 sm:col-span-2">
                      <span className="font-bold text-[#1C1917]">What’s Included / Emerging Maker Discounts</span>
                      <input
                        type="text"
                        value={formInclusions}
                        onChange={(e) => setFormInclusions(e.target.value)}
                        placeholder="Inclusions: e.g. 6' table, electricity, overnight security"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none mb-2"
                      />
                      <input
                        type="text"
                        value={formDiscount}
                        onChange={(e) => setFormDiscount(e.target.value)}
                        placeholder="New maker / student grant or shared booth option (optional)"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                      />
                    </label>
                  </div>

                  {/* Optional Itemized Booth Tier Breakdown */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#1C1917]">Itemized Booth / Add-On Costs (Optional)</span>
                      {formCostRows.length < 6 && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormCostRows((prev) => [...prev, { label: '', cost: '', note: '' }])
                          }
                          className="text-[11px] font-bold text-[#B45309] hover:underline cursor-pointer"
                        >
                          + Add Cost Line
                        </button>
                      )}
                    </div>
                    {formCostRows.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) =>
                            setFormCostRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r))
                            )
                          }
                          placeholder="Tier (e.g. 10×10 Corner)"
                          className="col-span-5 rounded-lg border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-[11px] focus:border-[#B45309] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={row.cost}
                          onChange={(e) =>
                            setFormCostRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, cost: e.target.value } : r))
                            )
                          }
                          placeholder="$350 USD"
                          className="col-span-3 rounded-lg border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-[11px] focus:border-[#B45309] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={row.note || ''}
                          onChange={(e) =>
                            setFormCostRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, note: e.target.value } : r))
                            )
                          }
                          placeholder="Notes (BYO tent)"
                          className="col-span-3 rounded-lg border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-[11px] focus:border-[#B45309] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setFormCostRows((prev) =>
                              prev.length > 1 ? prev.filter((_, i) => i !== idx) : [{ label: '', cost: '', note: '' }]
                            )
                          }
                          className="col-span-1 flex h-7 items-center justify-center rounded-lg text-[#78716C] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          aria-label="Remove cost line"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Links, Categories & Description */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">Official Event Website *</span>
                    <input
                      required
                      type="url"
                      value={formWebsite}
                      onChange={(e) => setFormWebsite(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#1C1917]">Direct Vendor Application URL</span>
                    <input
                      type="url"
                      value={formVendorApplyUrl}
                      onChange={(e) => setFormVendorApplyUrl(e.target.value)}
                      placeholder="Optional (defaults to event website)"
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>

                  <div className="space-y-1.5 sm:col-span-2">
                    <span className="font-bold text-[#1C1917]">Best Craft Categories</span>
                    <div className="flex flex-wrap gap-1.5">
                      {CATEGORY_OPTIONS.filter((c) => c.slug !== 'all').map((c) => {
                        const active = formCategories.includes(c.slug);
                        return (
                          <button
                            key={c.slug}
                            type="button"
                            onClick={() => toggleFormCategory(c.slug)}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                              active
                                ? 'bg-[#1C1917] text-amber-200'
                                : 'border border-[#DFD3C3] bg-[#FAF6F0] text-[#57534E]'
                            }`}
                          >
                            {c.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-bold text-[#1C1917]">Event Description &amp; Maker Tips</span>
                    <textarea
                      rows={3}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="What sells well here, indoor/outdoor setup, load-in tips..."
                      className="w-full rounded-xl border border-[#DFD3C3] px-3 py-2 text-xs focus:border-[#B45309] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFE7DC]">
                  <span className="text-[11px] text-[#78716C]">
                    Publishes live immediately under <strong>{effectiveMember?.displayHandle || 'BenchCraft Staff'}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSubmitModal(false)}
                      className="rounded-xl border border-[#DFD3C3] px-4 py-2 text-xs font-semibold text-[#57534E] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-50 cursor-pointer"
                    >
                      {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Publish Event to Calendar
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
