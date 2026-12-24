import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe2,
  HelpCircle,
  Loader2,
  MapPin,
  Printer,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type {
  BudgetCategoryName,
  BudgetLineItem,
  CompleteTravelPlan,
  RegenerableSection,
} from '../types/travel';
import { DestinationMap } from './DestinationMap';
import { DestinationPhotoGallery } from './DestinationPhotoGallery';
import { WeatherForecastCard } from './WeatherForecastCard';

interface ResultsDashboardProps {
  plan: CompleteTravelPlan;
  onEditRequest: () => void;
  onOpenInExplorer?: () => void;
  onRegenerateSection?: (
    section: RegenerableSection,
    overrides: {
      budgetAmount?: number;
      accommodationPreference?: string;
      foodPreference?: string;
    }
  ) => void;
  regeneratingSection?: RegenerableSection | null;
}

const STAY_BANNER = '/src/assets/images/stay_sage_courtyard_1798007006323.jpg';
const HERITAGE_THUMB = '/src/assets/images/dest_kyoto_garden_1798007005535.jpg';

const SECTION_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'map', label: 'Map' },
  { id: 'flights', label: 'Transport' },
  { id: 'hotels', label: 'Hotels' },
  { id: 'itinerary', label: 'Itinerary' },
  { id: 'budget', label: 'Budget' },
  { id: 'attractions', label: 'Attractions' },
] as const;

type SectionTab = (typeof SECTION_TABS)[number]['id'];

function formatMoney(symbol: string, value: number): string {
  const abs = Math.round(Math.abs(value)).toLocaleString('en-IN');
  return value < 0 ? `-${symbol}${abs}` : `${symbol}${abs}`;
}

function safeHref(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

const BAR_COLORS = [
  'bg-[#1E3F32]',
  'bg-[#5584A0]',
  'bg-[#5E836D]',
  'bg-[#9A6324]',
  'bg-[#44574C]',
  'bg-[#687A70]',
  'bg-[#C7D2C6]',
];

interface SelectableTransportOption {
  id: string;
  label: string;
  mode: string;
  totalPrice: number;
  isLiveData: boolean;
  note: string;
}

export const ResultsDashboard: React.FC<ResultsDashboardProps> = ({
  plan,
  onEditRequest,
  onOpenInExplorer,
  onRegenerateSection,
  regeneratingSection = null,
}) => {
  const [activeSection, setActiveSection] = useState<SectionTab>('overview');
  const [selectedDay, setSelectedDay] = useState<number>(0);
  const [stayImgFailed, setStayImgFailed] = useState(false);
  const [attractionPhotoQuery, setAttractionPhotoQuery] = useState<string | null>(null);

  const {
    request,
    flights,
    hotels,
    itinerary,
    budget,
    finalRecommendation,
    destinationResearch,
  } = plan;
  const sym = request.currencySymbol;

  const nights = hotels.nights || Math.max(1, request.durationDays - 1);
  const baseRooms = budget.roomsUsed || hotels.roomsNeeded || Math.max(1, Math.ceil(request.travelers / 2));

  // Build unified list of selectable transport options (Flights + Ground Alternatives)
  const transportChoices = useMemo<SelectableTransportOption[]>(() => {
    const choices: SelectableTransportOption[] = [];
    flights.options.forEach((opt, idx) => {
      if (opt.estimatedTotalPrice > 0) {
        choices.push({
          id: `flight-${idx}`,
          label: `${opt.airline} (${opt.flightNumber})`,
          mode: 'flight',
          totalPrice: Math.round(opt.estimatedTotalPrice),
          isLiveData: opt.isLiveData,
          note: `${opt.departureAirport} → ${opt.arrivalAirport} · ${opt.duration}`,
        });
      }
    });
    (flights.groundAlternatives || []).forEach((g, idx) => {
      if (g.estimatedTotalPrice > 0) {
        choices.push({
          id: `ground-${idx}`,
          label: `${g.label} (${g.providerHint})`,
          mode: g.mode,
          totalPrice: Math.round(g.estimatedTotalPrice),
          isLiveData: g.isLiveData,
          note: `${g.duration} · ${g.notes}`,
        });
      }
    });
    return choices;
  }, [flights.options, flights.groundAlternatives]);

  // Identify optional paid activities from itinerary
  const optionalActivities = useMemo(() => {
    const list: Array<{ id: string; title: string; day: number; cost: number }> = [];
    itinerary.days.forEach((day) => {
      day.blocks.forEach((block, bIdx) => {
        if (block.costCategory === 'activity' && block.estimatedCost > 0) {
          list.push({
            id: `d${day.dayNumber}-b${bIdx}`,
            title: block.title,
            day: day.dayNumber,
            cost: Math.round(block.estimatedCost),
          });
        }
      });
    });
    return list;
  }, [itinerary.days]);

  // Interactive client-side overrides (null = use server optimizer selection)
  const [selectedTransportId, setSelectedTransportId] = useState<string | null>(null);
  const [selectedHotelIdx, setSelectedHotelIdx] = useState<number | null>(null);
  const [customRooms, setCustomRooms] = useState<number | null>(null);
  const [customBudgetCap, setCustomBudgetCap] = useState<number | null>(null);
  const activeBudgetCap = customBudgetCap !== null && customBudgetCap > 0 ? customBudgetCap : budget.userBudget;
  const matchExcludedName = (a: { day: number; title: string }, names: Set<string>) =>
    names.has(a.title.toLowerCase().trim()) ||
    names.has(`day ${a.day}: ${a.title.toLowerCase().trim()}`);

  const [excludedActivityIds, setExcludedActivityIds] = useState<string[]>(() => {
    const excludedNames = new Set(
      (budget.excludedOptionalActivities || []).map((name) => name.toLowerCase().trim())
    );
    return optionalActivities
      .filter((a) => matchExcludedName(a, excludedNames))
      .map((a) => a.id);
  });

  const hasCustomOverride =
    selectedTransportId !== null ||
    selectedHotelIdx !== null ||
    customRooms !== null ||
    customBudgetCap !== null;

  const toggleOptionalActivity = (id: string) => {
    setExcludedActivityIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const resetToOptimizerPlan = () => {
    setSelectedTransportId(null);
    setSelectedHotelIdx(null);
    setCustomRooms(null);
    setCustomBudgetCap(null);
    const excludedNames = new Set(
      (budget.excludedOptionalActivities || []).map((name) => name.toLowerCase().trim())
    );
    setExcludedActivityIds(
      optionalActivities
        .filter((a) => matchExcludedName(a, excludedNames))
        .map((a) => a.id)
    );
  };

  React.useEffect(() => {
    setCustomBudgetCap(null);
    setSelectedTransportId(null);
    setSelectedHotelIdx(null);
    setCustomRooms(null);
  }, [plan.sessionId, plan.budget.userBudget, plan.hotels.hotels.length, plan.itinerary.days.length]);

  // Compute live budget state (server baseline or interactive override)
  const liveBudget = useMemo(() => {
    const baseRemaining =
      typeof budget.remainingBalance === 'number'
        ? budget.remainingBalance
        : budget.userBudget - budget.estimatedTotal;

    const findBase = (cat: BudgetCategoryName, fallback = 0) =>
      budget.breakdown.find((b) => b.category === cat)?.estimatedAmount ?? fallback;

    const defaultActivityOverrideCheck = (() => {
      const serverExcluded = new Set(
        (budget.excludedOptionalActivities || []).map((n) => n.toLowerCase().trim())
      );
      const serverExcludedIds = optionalActivities
        .filter((a) => matchExcludedName(a, serverExcluded))
        .map((a) => a.id)
        .sort()
        .join('|');
      const currentExcludedIds = [...excludedActivityIds].sort().join('|');
      return serverExcludedIds !== currentExcludedIds;
    })();

    if (!hasCustomOverride && !defaultActivityOverrideCheck) {
      return {
        breakdown: budget.breakdown,
        subtotal: budget.subtotal,
        contingency: budget.contingencyAmount,
        plannedCost: budget.estimatedTotal,
        remainingBalance: baseRemaining,
        perPerson: budget.estimatedPerPerson,
        isFeasible:
          typeof budget.isFeasible === 'boolean'
            ? budget.isFeasible
            : budget.estimatedTotal <= budget.userBudget,
        statusLabel: budget.statusLabel,
        selectedTransportLabel: budget.selectedTransportLabel || flights.routeSummary,
        selectedHotelName: budget.selectedHotelName || hotels.hotels[0]?.name || 'Recommended stay',
        roomsUsed: baseRooms,
        isCustomized: false,
      };
    }

    const baseTransportAmount = findBase('Transportation', 0);
    const chosenTransport = transportChoices.find((t) => t.id === selectedTransportId);
    const transportCost = chosenTransport ? chosenTransport.totalPrice : baseTransportAmount;
    const transportLabel = chosenTransport
      ? chosenTransport.label
      : budget.selectedTransportLabel || flights.routeSummary;

    const roomsUsed = customRooms ?? baseRooms;
    const baseStayAmount = findBase('Accommodation', 0);
    const chosenHotel =
      selectedHotelIdx !== null && hotels.hotels[selectedHotelIdx]
        ? hotels.hotels[selectedHotelIdx]
        : null;
    const stayCost = chosenHotel
      ? Math.round(chosenHotel.pricePerNight * nights * roomsUsed)
      : customRooms !== null && baseRooms > 0
        ? Math.round((baseStayAmount / baseRooms) * roomsUsed)
        : baseStayAmount;
    const hotelLabel = chosenHotel
      ? chosenHotel.name
      : budget.selectedHotelName || hotels.hotels[0]?.name || 'Recommended stay';

    const foodCost = findBase('Food & Dining', 0);
    const localTransitCost = findBase('Local Transportation', 0);
    const attractionsCost = findBase('Tourist Attractions', 0);

    const activeActivitiesCost = optionalActivities
      .filter((a) => !excludedActivityIds.includes(a.id))
      .reduce((sum, a) => sum + a.cost, 0);

    const subtotal =
      transportCost +
      stayCost +
      foodCost +
      localTransitCost +
      attractionsCost +
      activeActivitiesCost;

    const targetContingency = Math.round(subtotal * 0.07);
    const contingency =
      subtotal <= activeBudgetCap
        ? Math.min(targetContingency, Math.max(0, activeBudgetCap - subtotal))
        : targetContingency;

    const plannedCost = subtotal + contingency;
    const remainingBalance = activeBudgetCap - plannedCost;
    const isFeasible = plannedCost <= activeBudgetCap;
    const statusLabel = !isFeasible
      ? 'Over Hard Budget (Custom Selection)'
      : remainingBalance >= activeBudgetCap * 0.08
        ? 'Within Hard Budget (Custom)'
        : 'Tight Hard Budget (Custom)';

    const rawItems: Array<Omit<BudgetLineItem, 'sharePercent'>> = [
      {
        category: 'Transportation',
        description: transportLabel,
        estimatedAmount: transportCost,
        basisType: chosenTransport ? 'user_override' : 'matched_flight',
      },
      {
        category: 'Accommodation',
        description: `${hotelLabel} · ${roomsUsed} room(s) × ${nights} night(s)`,
        estimatedAmount: stayCost,
        basisType: chosenHotel || customRooms !== null ? 'user_override' : 'matched_hotel',
      },
      {
        category: 'Food & Dining',
        description: `Group meal allowance (${request.travelers} pax × ${request.durationDays} days)`,
        estimatedAmount: foodCost,
        basisType: 'ai_estimate',
      },
      {
        category: 'Local Transportation',
        description: 'Local buses, metro, auto/cab or scooter rentals',
        estimatedAmount: localTransitCost,
        basisType: 'ai_estimate',
      },
      {
        category: 'Tourist Attractions',
        description: 'Entry tickets & heritage site fees (free beaches/parks ₹0)',
        estimatedAmount: attractionsCost,
        basisType: 'activity_audit',
      },
      {
        category: 'Activities',
        description: `${optionalActivities.length - excludedActivityIds.length} of ${optionalActivities.length} optional paid activities enabled`,
        estimatedAmount: activeActivitiesCost,
        basisType: 'user_override',
      },
      {
        category: 'Other & Contingency',
        description: 'Contingency reserve within total budget cap',
        estimatedAmount: contingency,
        basisType: 'formula',
      },
    ];

    const breakdown: BudgetLineItem[] = rawItems.map((item) => ({
      ...item,
      sharePercent: plannedCost > 0 ? Math.round((item.estimatedAmount / plannedCost) * 100) : 0,
    }));

    return {
      breakdown,
      subtotal,
      contingency,
      plannedCost,
      remainingBalance,
      perPerson: request.travelers > 0 ? Math.round(plannedCost / request.travelers) : plannedCost,
      isFeasible,
      statusLabel,
      selectedTransportLabel: transportLabel,
      selectedHotelName: hotelLabel,
      roomsUsed,
      isCustomized: true,
    };
  }, [
    budget,
    flights.routeSummary,
    hotels.hotels,
    nights,
    baseRooms,
    request.travelers,
    request.durationDays,
    transportChoices,
    optionalActivities,
    selectedTransportId,
    selectedHotelIdx,
    customRooms,
    activeBudgetCap,
    excludedActivityIds,
    hasCustomOverride,
  ]);

  const handleDownloadJson = () => {
    const payload = {
      ...plan,
      activeLiveBudgetSelection: liveBudget,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tripmate-${request.destination.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const budgetToneClass = !liveBudget.isFeasible
    ? 'text-[#9F3530]'
    : liveBudget.remainingBalance >= activeBudgetCap * 0.08
      ? 'text-[#1E6041]'
      : 'text-[#9A6324]';

  const visibleDays =
    selectedDay === 0
      ? itinerary.days
      : itinerary.days.filter((d) => d.dayNumber === selectedDay);

  const locationLine = [request.city, request.state, request.country]
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join(', ');

  return (
    <div className="space-y-7 tm-fade-in">
      {/* Trip Completion Celebration Banner */}
      <div className="bg-[#E9F1EB] border border-[#C7D2C6] rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-white border border-[#DFE5DD] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#1E3F32]" strokeWidth={1.75} />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#18261E]">
              Your personalized {request.destination} journey is ready!
            </p>
            <p className="text-xs text-[#44574C] mt-0.5 tabular-nums">
              {request.durationDays} days · {request.travelers} traveler(s) ·{' '}
              {liveBudget.isFeasible
                ? `${formatMoney(sym, liveBudget.remainingBalance)} remaining within your ${formatMoney(sym, activeBudgetCap)} cap.`
                : `${formatMoney(sym, Math.abs(liveBudget.remainingBalance))} above your ${formatMoney(sym, activeBudgetCap)} cap — adjust below to explore cheaper trade-offs.`}
            </p>
          </div>
        </div>
        {onOpenInExplorer && (
          <button
            type="button"
            onClick={onOpenInExplorer}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#FBF9F4] bg-[#1E3F32] hover:bg-[#163026] rounded-xl transition-colors cursor-pointer whitespace-nowrap self-start sm:self-center"
          >
            <Globe2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Explore on Map</span>
          </button>
        )}
      </div>

      {/* 1. Travel Summary Header */}
      <section className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-6 border-b border-[#DFE5DD]">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#687A70]">
              <span>
                {request.origin} ({request.originAirportHint}) → {request.destination} ({request.destinationAirportHint})
              </span>
              {locationLine && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{locationLine}</span>
                </>
              )}
              {request.distanceKm && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">~{Math.round(request.distanceKm).toLocaleString('en-IN')} km</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{request.startDate} to {request.endDate}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-medium text-[#18261E] tracking-tight [text-wrap:balance]">
              {finalRecommendation.headline}
            </h1>
            <p className="text-[15px] leading-relaxed text-[#44574C]">
              {finalRecommendation.executiveSummary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
            {onOpenInExplorer && (
              <button
                type="button"
                onClick={onOpenInExplorer}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#315C3B] bg-[#D8EEE5] hover:bg-[#C6E5D8] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <Globe2 className="w-3.5 h-3.5" />
                <span>World Explorer</span>
              </button>
            )}
            <button
              type="button"
              onClick={onEditRequest}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18261E] bg-[#EDF2ED] hover:bg-[#E2ECE4] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Modify Trip</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18261E] bg-[#EDF2ED] hover:bg-[#E2ECE4] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#FBF9F4] bg-[#1E3F32] hover:bg-[#163026] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Plan</span>
            </button>
          </div>
        </div>

        {/* Strict Hard-Budget Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-6">
          <div>
            <p className="text-xs font-medium text-[#687A70] tracking-wide">TOTAL BUDGET</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#18261E] tabular-nums">
              {formatMoney(sym, activeBudgetCap)}
            </p>
            <p className="text-xs text-[#687A70] mt-0.5 tabular-nums">
              {request.durationDays}d · {request.travelers} pax · {request.isInternational ? 'International' : 'Domestic'}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#687A70] tracking-wide">PLANNED COST</p>
            <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${budgetToneClass}`}>
              {formatMoney(sym, liveBudget.plannedCost)}
            </p>
            <p className="text-xs font-mono text-[#687A70] mt-0.5 tabular-nums">
              {formatMoney(sym, liveBudget.perPerson)} / traveler
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#687A70] tracking-wide">REMAINING BALANCE</p>
            <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${budgetToneClass}`}>
              {formatMoney(sym, liveBudget.remainingBalance)}
            </p>
            <p className="text-xs text-[#687A70] mt-0.5">
              {liveBudget.remainingBalance >= 0 ? 'Unspent headroom inside cap' : 'Shortfall above hard limit'}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#687A70] tracking-wide">BUDGET VERDICT</p>
            <p className={`mt-1.5 text-sm font-semibold ${budgetToneClass}`}>
              {liveBudget.isFeasible ? 'Within Hard Limit' : 'Infeasible Within Limit'}
            </p>
            <p className="text-xs text-[#687A70] mt-0.5 truncate" title={liveBudget.selectedTransportLabel}>
              {liveBudget.selectedTransportLabel}
            </p>
          </div>
        </div>

        {/* Inline Live Total Budget Adjuster */}
        <div className="mt-5 pt-4 border-t border-[#EDF2ED] flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 text-xs text-[#44574C]">
            <Wallet className="w-4 h-4 text-[#5E836D] shrink-0" strokeWidth={1.75} />
            <span className="font-medium text-[#18261E]">Adjust budget live:</span>
            <input
              type="number"
              aria-label="Adjust total budget live"
              min={1000}
              step={500}
              value={activeBudgetCap}
              onChange={(e) => {
                const v = Math.max(0, Number(e.target.value) || 0);
                setCustomBudgetCap(v > 0 ? v : budget.userBudget);
              }}
              className="w-32 h-8 rounded-lg border border-[#C7D2C6] bg-white px-2.5 text-xs font-mono text-[#18261E] tabular-nums focus:border-[#1E3F32] outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCustomBudgetCap(Math.max(1000, Math.round(activeBudgetCap * 0.9)))}
              className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-[#C7D2C6] bg-[#FBF9F4] hover:bg-[#EDF2ED] text-[#18261E] cursor-pointer"
            >
              -10%
            </button>
            <button
              type="button"
              onClick={() => setCustomBudgetCap(Math.round(activeBudgetCap * 1.1))}
              className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-[#C7D2C6] bg-[#FBF9F4] hover:bg-[#EDF2ED] text-[#18261E] cursor-pointer"
            >
              +10%
            </button>
            {customBudgetCap !== null && (
              <>
                {onRegenerateSection && (
                  <button
                    type="button"
                    disabled={Boolean(regeneratingSection)}
                    onClick={() =>
                      onRegenerateSection('budget', { budgetAmount: activeBudgetCap })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg bg-[#1E3F32] hover:bg-[#163026] disabled:opacity-60 text-[#FBF9F4] cursor-pointer"
                  >
                    {regeneratingSection === 'budget' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    <span>Re-optimize Plan</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCustomBudgetCap(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg bg-[#EDF2ED] hover:bg-[#E2ECE4] text-[#18261E] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset ({formatMoney(sym, budget.userBudget)})</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Feasibility / Infeasibility Notice */}
        {!liveBudget.isFeasible ? (
          <div className="mt-5 rounded-xl border border-[#E5C6C3] bg-[#FAF0EF] p-4 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-[#9F3530] mt-0.5 shrink-0" strokeWidth={1.75} />
            <div className="space-y-1 text-xs leading-relaxed text-[#6E2A26]">
              <p className="font-semibold text-[#9F3530]">
                Hard budget exceeded by {formatMoney(sym, Math.abs(liveBudget.remainingBalance))} — realistic prices cannot fit {formatMoney(sym, activeBudgetCap)}.
              </p>
              <p>
                {budget.infeasibilityReason ||
                  'Minimum realistic round-trip transportation, accommodation, and daily essentials exceed your selected maximum budget. Try switching to train/bus transport, reducing rooms, trimming optional activities in the Budget tab, or lowering trip duration.'}
              </p>
            </div>
          </div>
        ) : liveBudget.isCustomized ? (
          <div className="mt-6 rounded-xl border border-[#C7D2C6] bg-[#FBF9F4] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#44574C]">
            <span>Showing your custom transport, stay, or activity selections recalculated live.</span>
            <button
              type="button"
              onClick={resetToOptimizerPlan}
              className="inline-flex items-center gap-1 font-medium text-[#1E3F32] hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
              <span>Reset to optimizer plan</span>
            </button>
          </div>
        ) : null}

        {/* Clarification questions if Agent 1 flagged anything */}
        {request.clarificationQuestions && request.clarificationQuestions.length > 0 && (
          <div className="mt-5 rounded-xl border border-[#E8D5B5] bg-[#FBF5E8] p-4 flex items-start gap-3">
            <HelpCircle className="w-4 h-4 text-[#9A6324] mt-0.5 shrink-0" strokeWidth={1.75} />
            <div className="space-y-1 text-xs text-[#6E4618]">
              <p className="font-semibold text-[#9A6324]">Clarifications recommended for tighter accuracy</p>
              {request.clarificationQuestions.map((q, idx) => (
                <p key={idx}>• {q}</p>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section Navigation Bar */}
      <div className="flex items-center gap-1 p-1 bg-[#EDF2ED] rounded-xl overflow-x-auto no-print">
        {SECTION_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSection(tab.id)}
            className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeSection === tab.id
                ? 'bg-white text-[#18261E] border border-[#DFE5DD]'
                : 'text-[#44574C] hover:text-[#18261E]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Overview / Final Recommendations */}
      {activeSection === 'overview' && (
        <div className="space-y-6">
          <WeatherForecastCard
            destinationName={request.city || request.destination}
            lat={(destinationResearch?.destinationCoords || request.destinationCoords)?.lat}
            lng={(destinationResearch?.destinationCoords || request.destinationCoords)?.lng}
          />
          <DestinationPhotoGallery
            destinationName={request.destination}
            locationContext={[request.city, request.state, request.country].filter(Boolean).join(', ')}
            attractionHints={destinationResearch?.attractions?.slice(0, 3).map((a) => a.name)}
            limit={6}
            variant="section"
          />
          {destinationResearch?.recommendedDestinations &&
            destinationResearch.recommendedDestinations.length > 0 && (
              <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EDF2ED]">
                  <div>
                    <h2 className="font-display text-lg font-medium text-[#18261E]">
                      {destinationResearch.isRegionWideSearch
                        ? `Top Destinations Across ${destinationResearch.state || destinationResearch.country}`
                        : `Recommended Areas & Nearby Highlights`}
                    </h2>
                    <p className="text-xs text-[#687A70] mt-0.5">
                      Evaluated across your interests, {request.durationDays}-day duration, seasonal weather, and budget cap.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {destinationResearch.recommendedDestinations.map((dest, idx) => (
                    <div
                      key={`${dest.name}-${idx}`}
                      className="rounded-xl border border-[#DFE5DD] bg-[#FBF9F4] p-4 flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-[#18261E] flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#5E836D] shrink-0" strokeWidth={1.75} />
                            <span className="truncate">{dest.name}</span>
                          </p>
                        </div>
                        <p className="text-[11px] font-medium text-[#5E836D] mt-0.5">{dest.region}</p>
                        <p className="text-xs text-[#44574C] mt-1.5 leading-relaxed">
                          {dest.matchReason}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-[#EDF2ED] flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#687A70] truncate">{dest.bestFor}</span>
                        <span className="font-mono font-medium capitalize text-[#1E3F32] shrink-0">
                          {dest.estimatedCostLevel}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 sm:p-7 space-y-6">
            <div>
              <h2 className="font-display text-lg font-medium text-[#18261E]">
                Trip Highlights
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm text-[#24352B]">
                {finalRecommendation.highlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#1E3F32] mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-5 border-t border-[#DFE5DD]">
              <h2 className="font-display text-lg font-medium text-[#18261E]">
                Booking Priorities
              </h2>
              <ol className="mt-3 space-y-2 text-sm text-[#24352B] list-decimal list-inside">
                {finalRecommendation.bookingPriorities.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">{step}</li>
                ))}
              </ol>
            </div>

            {budget.optimizationLog && budget.optimizationLog.length > 0 && (
              <div className="pt-5 border-t border-[#DFE5DD]">
                <h2 className="font-display text-base font-medium text-[#18261E]">
                  Budget Optimization Actions Taken
                </h2>
                <ul className="mt-2.5 space-y-1.5 text-xs text-[#44574C]">
                  {budget.optimizationLog.map((entry, idx) => (
                    <li key={idx}>• {entry}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 sm:p-7 space-y-6">
            <div>
              <h2 className="font-display text-lg font-medium text-[#18261E]">
                Budget Verdict
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#44574C]">
                {finalRecommendation.budgetVerdict}
              </p>
            </div>

            {destinationResearch?.bestSeasonNote && (
              <div className="pt-5 border-t border-[#DFE5DD]">
                <h3 className="text-sm font-medium text-[#18261E]">Best Season &amp; Local Transit</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#44574C]">
                  {destinationResearch.bestSeasonNote}
                </p>
                {destinationResearch.localTransportTip && (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#687A70]">
                    {destinationResearch.localTransportTip}
                  </p>
                )}
              </div>
            )}

            <div className="pt-5 border-t border-[#DFE5DD]">
              <h3 className="text-sm font-medium text-[#18261E]">
                Packing &amp; Travel Tips
              </h3>
              <ul className="mt-2.5 space-y-2 text-sm text-[#44574C]">
                {finalRecommendation.packingAndTravelTips.map((tip, idx) => (
                  <li key={idx}>• {tip}</li>
                ))}
              </ul>
            </div>

            <div className="pt-5 border-t border-[#DFE5DD]">
              <h3 className="text-sm font-medium text-[#18261E]">
                Data Transparency Notices
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-[#687A70]">
                {finalRecommendation.importantNotices.map((notice, idx) => (
                  <li key={idx}>• {notice}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Interactive Destination & Route Map */}
      {activeSection === 'map' && (
        <DestinationMap
          originName={request.origin}
          destinationName={request.destination}
          originCoords={destinationResearch?.originCoords || request.originCoords}
          destinationCoords={destinationResearch?.destinationCoords || request.destinationCoords}
          distanceKm={destinationResearch?.distanceKm || request.distanceKm}
          attractions={destinationResearch?.attractions || []}
          hotels={hotels.hotels}
          currencySymbol={sym}
        />
      )}

      {/* Flights & Ground Transport Options */}
      {activeSection === 'flights' && (
        <section className="space-y-6">
          <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 sm:p-7 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#DFE5DD]">
              <div>
                <h2 className="font-display text-xl font-medium text-[#18261E]">
                  Flight Options
                </h2>
                <p className="text-sm text-[#687A70] mt-0.5">{flights.routeSummary}</p>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-medium">
                {flights.sourceType === 'live_aviationstack' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#1E6041]" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[#9A6324]" />
                )}
                <span
                  className={
                    flights.sourceType === 'live_aviationstack'
                      ? 'text-[#1E6041]'
                      : 'text-[#9A6324]'
                  }
                >
                  {flights.sourceLabel}
                </span>
              </div>
            </div>

            <div className="text-xs leading-relaxed text-[#44574C] bg-[#FBF9F4] border border-[#DFE5DD] rounded-lg px-4 py-3 space-y-1">
              <p>{flights.disclaimer}</p>
              {flights.apiDiagnostic && (
                <p className="text-[#687A70]">Diagnostic: {flights.apiDiagnostic}</p>
              )}
            </div>

            {flights.options.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DFE5DD] text-xs font-medium text-[#687A70]">
                      <th className="py-3 pr-4">Airline / Reference</th>
                      <th className="py-3 px-4">Data Source</th>
                      <th className="py-3 px-4">Route</th>
                      <th className="py-3 px-4">Schedule</th>
                      <th className="py-3 px-4">Duration</th>
                      <th className="py-3 px-4 text-right">Per Person</th>
                      <th className="py-3 px-4 text-right">Group Total</th>
                      <th className="py-3 pl-4 text-right no-print">Budget</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2ED] text-sm">
                    {flights.options.map((opt, idx) => {
                      const optId = `flight-${idx}`;
                      const isActive = selectedTransportId === optId;
                      return (
                        <tr key={idx} className="hover:bg-[#FBF9F4]">
                          <td className="py-3.5 pr-4">
                            <p className="font-medium text-[#18261E]">{opt.airline}</p>
                            <p className="text-xs text-[#687A70]">{opt.flightNumber}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs font-medium">
                            <span className={opt.isLiveData ? 'text-[#1E6041]' : 'text-[#9A6324]'}>
                              {opt.isLiveData ? 'Live schedule' : 'Estimate only'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#24352B]">
                            {opt.departureAirport} → {opt.arrivalAirport}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#24352B] tabular-nums">
                            {opt.departureTime} – {opt.arrivalTime}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#44574C]">
                            {opt.duration} · {opt.stops}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs text-[#18261E] tabular-nums">
                            {opt.estimatedPricePerPerson > 0
                              ? formatMoney(sym, opt.estimatedPricePerPerson)
                              : 'Check airline'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs font-medium text-[#18261E] tabular-nums">
                            {opt.estimatedTotalPrice > 0
                              ? formatMoney(sym, opt.estimatedTotalPrice)
                              : '—'}
                          </td>
                          <td className="py-3.5 pl-4 text-right no-print">
                            {opt.estimatedTotalPrice > 0 && (
                              <button
                                type="button"
                                onClick={() => setSelectedTransportId(optId)}
                                className={`px-2.5 py-1 text-xs font-medium rounded-xl cursor-pointer transition-colors ${
                                  isActive
                                    ? 'bg-[#1E3F32] text-[#FBF9F4]'
                                    : 'bg-[#EDF2ED] text-[#18261E] hover:bg-[#E2ECE4]'
                                }`}
                              >
                                {isActive ? 'Selected' : 'Use'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-[#687A70] py-4">
                No flight schedule options were returned for this route.
              </p>
            )}
          </div>

          {/* Domestic Ground Alternatives */}
          {flights.groundAlternatives && flights.groundAlternatives.length > 0 && (
            <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 sm:p-7 space-y-4">
              <div>
                <h3 className="font-display text-lg font-medium text-[#18261E]">
                  Budget Ground Transport Alternatives
                </h3>
                <p className="text-xs text-[#687A70] mt-0.5">
                  Domestic train, sleeper bus, or road estimates used by the Budget Optimizer when flights exceed the hard budget cap.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {flights.groundAlternatives.map((alt, idx) => {
                  const optId = `ground-${idx}`;
                  const isActive = selectedTransportId === optId;
                  return (
                    <div
                      key={idx}
                      className={`rounded-lg border p-4 flex flex-col justify-between gap-3 ${
                        isActive
                          ? 'border-[#1E3F32] bg-[#E9F1EB]'
                          : 'border-[#DFE5DD] bg-[#FBF9F4]'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-medium uppercase tracking-wide text-[#1E3F32]">
                              {alt.mode} · Estimate
                            </p>
                            <p className="text-sm font-medium text-[#18261E]">{alt.label}</p>
                          </div>
                          <p className="font-mono text-sm font-medium text-[#18261E] tabular-nums shrink-0">
                            {formatMoney(sym, alt.estimatedTotalPrice)}
                          </p>
                        </div>
                        <p className="text-xs text-[#44574C] mt-1.5">
                          {alt.providerHint} · {alt.duration} · {formatMoney(sym, alt.estimatedPricePerPerson)}/person
                        </p>
                        <p className="text-xs text-[#687A70] mt-1">{alt.notes}</p>
                      </div>
                      <div className="flex justify-end no-print">
                        <button
                          type="button"
                          onClick={() => setSelectedTransportId(optId)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-xl cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-[#1E3F32] text-[#FBF9F4]'
                              : 'bg-white border border-[#C7D2C6] text-[#18261E] hover:border-[#1E3F32]'
                          }`}
                        >
                          {isActive ? 'Active in budget' : 'Use in budget'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {flights.alternativeTransportNote && (
            <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow px-6 py-4 text-sm text-[#44574C]">
              <span className="font-medium text-[#18261E]">Transport note: </span>
              {flights.alternativeTransportNote}
            </div>
          )}
        </section>
      )}

      {/* Hotel Recommendations */}
      {activeSection === 'hotels' && (
        <section className="space-y-6">
          <div className="relative rounded-2xl overflow-hidden border border-[#DFE5DD] tm-shadow h-48 sm:h-56 bg-gradient-to-r from-[#18261E] to-[#3B5E50]">
            {!stayImgFailed && (
              <img
                src={STAY_BANNER}
                alt="Minimalist boutique eco-hotel courtyard with ivory plaster walls, olive trees, and reflecting pool"
                referrerPolicy="no-referrer"
                onError={() => setStayImgFailed(true)}
                className="w-full h-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#101C16]/80 via-[#101C16]/30 to-transparent flex flex-col justify-end p-6">
              <p className="text-xs font-medium text-white/85">
                {hotels.sourceLabel} · {nights} night(s) · Target max {hotels.targetNightlyBudget ? formatMoney(sym, hotels.targetNightlyBudget) : '—'}/room/night
              </p>
              <h2 className="font-display text-2xl font-bold text-white mt-0.5">
                Recommended Stays in {request.destination}
              </h2>
            </div>
          </div>

          <div className="text-xs text-[#44574C] bg-white border border-[#DFE5DD] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p>{hotels.disclaimer}</p>
              {hotels.apiDiagnostic && (
                <p className="text-[#687A70]">Diagnostic: {hotels.apiDiagnostic}</p>
              )}
            </div>
            {onRegenerateSection && (
              <button
                type="button"
                disabled={Boolean(regeneratingSection)}
                onClick={() =>
                  onRegenerateSection('hotels', { budgetAmount: activeBudgetCap })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#C7D2C6] bg-[#FBF9F4] hover:bg-[#EDF2ED] disabled:opacity-60 text-[#18261E] cursor-pointer whitespace-nowrap shrink-0 no-print"
              >
                {regeneratingSection === 'hotels' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Regenerate Stays</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {hotels.hotels.map((hotel, idx) => {
              const isSelected = selectedHotelIdx === idx;
              const href = safeHref(hotel.sourceUrl);
              return (
                <article
                  key={idx}
                  className={`bg-white border rounded-2xl tm-shadow p-6 flex flex-col justify-between gap-4 ${
                    isSelected ? 'border-[#1E3F32]' : 'border-[#DFE5DD]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs text-[#687A70]">
                          {hotel.area} · {hotel.tier} ·{' '}
                          <span className={hotel.isLiveSource ? 'text-[#1E6041] font-medium' : 'text-[#9A6324] font-medium'}>
                            {hotel.isLiveSource ? 'Verified link' : 'AI estimate'}
                          </span>
                        </p>
                        <h3 className="font-display text-lg font-medium text-[#18261E] mt-0.5">
                          {hotel.name}
                        </h3>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-base font-medium text-[#18261E] tabular-nums">
                          {formatMoney(sym, hotel.pricePerNight)}
                        </p>
                        <p className="text-[11px] text-[#687A70]">per room/night est.</p>
                      </div>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-[#44574C]">
                      {hotel.whyRecommended}
                    </p>
                    {hotel.sourceSnippet && (
                      <p className="mt-2 text-xs leading-relaxed text-[#687A70] border-t border-[#EDF2ED] pt-2">
                        Source excerpt: {hotel.sourceSnippet}
                      </p>
                    )}
                    <p className="mt-2.5 text-xs text-[#687A70]">
                      {hotel.amenities.join(' · ')}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#DFE5DD] flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="text-[#44574C] font-mono tabular-nums">
                      Est. ({liveBudget.roomsUsed} rm × {nights} nt): {formatMoney(sym, hotel.pricePerNight * nights * liveBudget.roomsUsed)}
                    </span>
                    <div className="flex items-center gap-3">
                      {href && (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#1E3F32] hover:underline"
                        >
                          <span>{hotel.sourceTitle || 'Source'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedHotelIdx(idx)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-xl cursor-pointer transition-colors no-print ${
                          isSelected
                            ? 'bg-[#1E3F32] text-[#FBF9F4]'
                            : 'bg-[#EDF2ED] text-[#18261E] hover:bg-[#E2ECE4]'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Use in budget'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {hotels.sources.length > 0 && (
            <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6">
              <h3 className="text-sm font-medium text-[#18261E] mb-3">
                Verified Search Sources
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {hotels.sources.map((src, idx) => {
                  const href = safeHref(src.url);
                  if (!href) return null;
                  return (
                    <li key={idx}>
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#1E3F32] hover:underline truncate max-w-full"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Day-by-Day Itinerary */}
      {activeSection === 'itinerary' && (
        <section className="space-y-6">
          <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-medium text-[#18261E]">
                {itinerary.days.length}-Day Geographically Grouped Itinerary
              </h2>
              <p className="text-sm text-[#687A70] mt-0.5">{itinerary.pacingNote}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 no-print">
              <button
                type="button"
                onClick={() => setSelectedDay(0)}
                className={`px-3 py-1.5 text-xs font-medium rounded-xl cursor-pointer transition-colors ${
                  selectedDay === 0
                    ? 'bg-[#1E3F32] text-[#FBF9F4]'
                    : 'bg-[#EDF2ED] text-[#44574C] hover:text-[#18261E]'
                }`}
              >
                All Days
              </button>
              {itinerary.days.map((d) => (
                <button
                  key={d.dayNumber}
                  type="button"
                  onClick={() => setSelectedDay(d.dayNumber)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-xl cursor-pointer transition-colors tabular-nums ${
                    selectedDay === d.dayNumber
                      ? 'bg-[#1E3F32] text-[#FBF9F4]'
                      : 'bg-[#EDF2ED] text-[#44574C] hover:text-[#18261E]'
                  }`}
                >
                  Day {d.dayNumber}
                </button>
              ))}
              {onRegenerateSection && (
                <button
                  type="button"
                  disabled={Boolean(regeneratingSection)}
                  onClick={() =>
                    onRegenerateSection('itinerary', { budgetAmount: activeBudgetCap })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#C7D2C6] bg-[#FBF9F4] hover:bg-[#EDF2ED] disabled:opacity-60 text-[#18261E] cursor-pointer"
                >
                  {regeneratingSection === 'itinerary' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Regenerate</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-5">
            {visibleDays.map((day) => (
              <article
                key={day.dayNumber}
                className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6"
              >
                <div className="pb-4 border-b border-[#DFE5DD] flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                  <h3 className="font-display text-lg font-medium text-[#18261E]">
                    Day {day.dayNumber}: {day.theme}
                  </h3>
                  <p className="text-xs text-[#687A70]">
                    Zone: {day.areaFocus}
                  </p>
                </div>

                <div className="divide-y divide-[#EDF2ED]">
                  {day.blocks.map((block, bIdx) => {
                    const blockId = `d${day.dayNumber}-b${bIdx}`;
                    const isOptional = block.costCategory === 'activity' && block.estimatedCost > 0;
                    const isExcluded = isOptional && excludedActivityIds.includes(blockId);

                    return (
                      <div
                        key={bIdx}
                        className={`py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 ${
                          isExcluded ? 'opacity-55' : ''
                        }`}
                      >
                        <div className="sm:col-span-2 text-xs font-semibold text-[#1E3F32] pt-0.5">
                          <p>{block.timeOfDay}</p>
                          <p className="text-[11px] font-medium text-[#687A70] mt-0.5">
                            {block.costCategory === 'free'
                              ? 'Free'
                              : block.costCategory === 'attraction'
                                ? 'Entry fee'
                                : 'Optional activity'}
                          </p>
                        </div>
                        <div className="sm:col-span-7">
                          <p className="text-sm font-medium text-[#18261E]">
                            {block.title}
                            {isExcluded && (
                              <span className="ml-2 text-xs font-medium text-[#9A6324]">
                                (Skipped for budget)
                              </span>
                            )}
                          </p>
                          <p className="text-sm text-[#44574C] mt-1 leading-relaxed">
                            {block.description}
                          </p>
                          {(block.locationArea || block.transitFromPrevious) && (
                            <p className="text-xs text-[#687A70] mt-1.5">
                              {block.locationArea ? `Area: ${block.locationArea}` : ''}
                              {block.locationArea && block.transitFromPrevious ? ' · ' : ''}
                              {block.transitFromPrevious ? `Transit: ${block.transitFromPrevious}` : ''}
                            </p>
                          )}
                          {block.tip && (
                            <p className="text-xs text-[#687A70] mt-1">Tip: {block.tip}</p>
                          )}
                        </div>
                        <div className="sm:col-span-3 sm:text-right flex sm:flex-col items-center sm:items-end justify-between gap-1.5 pt-0.5">
                          <span className="font-mono text-xs text-[#18261E] tabular-nums">
                            {block.estimatedCost > 0
                              ? `Est. ${formatMoney(sym, block.estimatedCost)}`
                              : 'Free'}
                          </span>
                          {isOptional && (
                            <button
                              type="button"
                              onClick={() => toggleOptionalActivity(blockId)}
                              className="text-[11px] font-medium text-[#1E3F32] hover:underline cursor-pointer no-print"
                            >
                              {isExcluded ? 'Add back to budget' : 'Remove to save'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-4 border-t border-[#DFE5DD] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#44574C]">
                  <div>
                    {day.recommendedRestaurants.length > 0 && (
                      <>
                        <span className="font-medium text-[#18261E]">Dining picks: </span>
                        {day.recommendedRestaurants.join(' · ')}
                      </>
                    )}
                  </div>
                  {day.transportSuggestion && (
                    <div className="text-[#687A70]">
                      <span className="font-medium text-[#18261E]">Getting around: </span>
                      {day.transportSuggestion}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 7-Category Hard-Budget Optimizer & Live Calculator */}
      {activeSection === 'budget' && (
        <section className="space-y-6">
          {/* Interactive Controls */}
          <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 space-y-4 no-print">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-medium text-[#18261E]">
                  Live Budget Recalculator
                </h2>
                <p className="text-xs text-[#687A70]">
                  Swap transport, stay, room count, or optional activities to verify totals against your {formatMoney(sym, budget.userBudget)} hard cap.
                </p>
              </div>
              {liveBudget.isCustomized && (
                <button
                  type="button"
                  onClick={resetToOptimizerPlan}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18261E] bg-[#EDF2ED] hover:bg-[#E2ECE4] rounded-md cursor-pointer self-start"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-[#44574C] mb-1.5">
                  Transportation option
                </label>
                <select
                  value={selectedTransportId || ''}
                  onChange={(e) => setSelectedTransportId(e.target.value || null)}
                  className="w-full h-10 rounded-lg border border-[#C7D2C6] bg-white px-3 text-xs text-[#18261E] focus:border-[#1E3F32] outline-none"
                >
                  <option value="">Optimizer choice: {budget.selectedTransportLabel}</option>
                  {transportChoices.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} — {formatMoney(sym, opt.totalPrice)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-[#44574C] mb-1.5">
                  Accommodation option
                </label>
                <select
                  value={selectedHotelIdx !== null ? String(selectedHotelIdx) : ''}
                  onChange={(e) =>
                    setSelectedHotelIdx(e.target.value === '' ? null : Number(e.target.value))
                  }
                  className="w-full h-10 rounded-lg border border-[#C7D2C6] bg-white px-3 text-xs text-[#18261E] focus:border-[#1E3F32] outline-none"
                >
                  <option value="">Optimizer choice: {budget.selectedHotelName}</option>
                  {hotels.hotels.map((h, idx) => (
                    <option key={idx} value={String(idx)}>
                      {h.name} — {formatMoney(sym, h.pricePerNight)}/night
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#44574C] mb-1.5">
                  Rooms ({nights} nt)
                </label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={liveBudget.roomsUsed}
                  onChange={(e) =>
                    setCustomRooms(Math.max(1, Math.min(6, Number(e.target.value) || 1)))
                  }
                  className="w-full h-10 rounded-lg border border-[#C7D2C6] bg-white px-3 text-sm text-[#18261E] focus:border-[#1E3F32] outline-none tabular-nums"
                />
              </div>
            </div>

            {optionalActivities.length > 0 && (
              <div className="pt-2">
                <p className="text-xs font-medium text-[#44574C] mb-2">Optional paid activities</p>
                <div className="flex flex-wrap gap-2">
                  {optionalActivities.map((act) => {
                    const enabled = !excludedActivityIds.includes(act.id);
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => toggleOptionalActivity(act.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-xl border cursor-pointer transition-colors ${
                          enabled
                            ? 'bg-[#1E3F32] text-[#FBF9F4] border-[#1E3F32]'
                            : 'bg-white text-[#687A70] border-[#C7D2C6] hover:border-[#1E3F32]'
                        }`}
                      >
                        D{act.day}: {act.title} ({formatMoney(sym, act.cost)})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 7-Category Expense Table */}
          <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#DFE5DD]">
              <div>
                <h2 className="font-display text-xl font-medium text-[#18261E]">
                  7-Category Expense Breakdown
                </h2>
                <p className="text-sm text-[#687A70] mt-0.5">
                  Zero duplicate counting across transportation, stay, food, local transit, attractions, optional activities, and contingency reserve.
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className={`text-sm font-semibold ${budgetToneClass}`}>
                  {liveBudget.statusLabel}
                </p>
                <p className="font-mono text-xs text-[#687A70] tabular-nums mt-0.5">
                  {liveBudget.remainingBalance >= 0
                    ? `${formatMoney(sym, liveBudget.remainingBalance)} remaining balance`
                    : `${formatMoney(sym, Math.abs(liveBudget.remainingBalance))} over hard budget`}
                </p>
              </div>
            </div>

            {/* Proportional bar */}
            <div className="space-y-2.5">
              <div className="h-3 w-full rounded-full overflow-hidden flex bg-[#EDF2ED]">
                {liveBudget.breakdown.map((item, idx) => (
                  <div
                    key={item.category}
                    style={{ width: `${Math.max(item.sharePercent, item.estimatedAmount > 0 ? 2 : 0)}%` }}
                    className={`${BAR_COLORS[idx % BAR_COLORS.length]} h-full`}
                    title={`${item.category}: ${item.sharePercent}%`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#44574C]">
                {liveBudget.breakdown.map((item, idx) => (
                  <span key={item.category} className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-sm inline-block ${BAR_COLORS[idx % BAR_COLORS.length]}`}
                    />
                    <span>{item.category}</span>
                    <span className="font-mono text-[#687A70] tabular-nums">{item.sharePercent}%</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DFE5DD] text-xs font-medium text-[#687A70]">
                    <th className="py-3 pr-4">Category</th>
                    <th className="py-3 px-4">Basis</th>
                    <th className="py-3 px-4 text-right">Share</th>
                    <th className="py-3 pl-4 text-right">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2ED] text-sm">
                  {liveBudget.breakdown.map((item) => (
                    <tr key={item.category}>
                      <td className="py-3 pr-4 font-medium text-[#18261E]">{item.category}</td>
                      <td className="py-3 px-4 text-xs text-[#44574C]">{item.description}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#687A70] tabular-nums">
                        {item.sharePercent}%
                      </td>
                      <td className="py-3 pl-4 text-right font-mono text-sm text-[#18261E] tabular-nums">
                        {formatMoney(sym, item.estimatedAmount)}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-[#DFE5DD] font-semibold">
                    <td className="py-3.5 pr-4 text-[#18261E]">Planned Total Cost</td>
                    <td className="py-3.5 px-4 text-xs font-normal text-[#687A70] tabular-nums">
                      Hard cap: {formatMoney(sym, activeBudgetCap)} · {formatMoney(sym, liveBudget.perPerson)} / traveler
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-[#687A70] tabular-nums">
                      100%
                    </td>
                    <td className={`py-3.5 pl-4 text-right font-mono text-base tabular-nums ${budgetToneClass}`}>
                      {formatMoney(sym, liveBudget.plannedCost)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="text-xs leading-relaxed text-[#44574C] bg-[#FBF9F4] border border-[#DFE5DD] rounded-lg px-4 py-3 space-y-1.5">
              {budget.calculationAudit && (
                <p className="font-mono text-[#18261E]">{budget.calculationAudit}</p>
              )}
              {budget.duplicateProtectionNote && (
                <p className="text-[#687A70]">{budget.duplicateProtectionNote}</p>
              )}
            </div>

            {/* Optimization log & excluded optional activities */}
            {budget.optimizationLog && budget.optimizationLog.length > 0 && (
              <div className="pt-4 border-t border-[#DFE5DD] space-y-2">
                <h3 className="text-sm font-medium text-[#18261E]">
                  Hard-Budget Optimization Log
                </h3>
                <ul className="space-y-1 text-xs text-[#44574C]">
                  {budget.optimizationLog.map((step, idx) => (
                    <li key={idx}>• {step}</li>
                  ))}
                </ul>
                {budget.excludedOptionalActivities && budget.excludedOptionalActivities.length > 0 && (
                  <p className="text-xs text-[#687A70] pt-1">
                    Trimmed optional paid activities: {budget.excludedOptionalActivities.join(', ')}
                  </p>
                )}
              </div>
            )}

            {/* Affordable Alternatives */}
            {budget.affordableAlternatives && budget.affordableAlternatives.length > 0 && (
              <div className="pt-5 border-t border-[#DFE5DD] space-y-3">
                <div>
                  <h3 className="text-sm font-medium text-[#18261E]">
                    Realistic Lower-Cost Alternatives
                  </h3>
                  <p className="text-xs text-[#687A70] mt-0.5">
                    Actionable trade-offs to reduce expenses further without understating prices:
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {budget.affordableAlternatives.map((alt, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[#DFE5DD] bg-[#FBF9F4] p-4 space-y-1.5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-medium text-[#18261E]">{alt.title}</p>
                        {alt.estimatedSavings > 0 && (
                          <span className="font-mono text-xs font-medium text-[#1E6041] whitespace-nowrap shrink-0 tabular-nums">
                            Save ~{formatMoney(sym, alt.estimatedSavings)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-medium text-[#1E3F32]">{alt.category}</p>
                      <p className="text-xs leading-relaxed text-[#44574C]">{alt.details}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-5 border-t border-[#DFE5DD]">
              <h3 className="text-sm font-medium text-[#18261E] mb-2">
                Practical Ways to Save
              </h3>
              <ul className="space-y-1.5 text-sm text-[#44574C]">
                {budget.savingsTips.map((tip, idx) => (
                  <li key={idx}>• {tip}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Global Destination Research & Attractions */}
      {activeSection === 'attractions' && (
        <section className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white border border-[#DFE5DD] rounded-2xl tm-shadow overflow-hidden">
              <DestinationPhotoGallery
                destinationName={request.destination}
                locationContext={[request.city, request.state, request.country].filter(Boolean).join(', ')}
                attractionHints={destinationResearch?.attractions?.slice(0, 3).map((a) => a.name)}
                limit={5}
                variant="spotlight"
                fallbackImage={HERITAGE_THUMB}
              />
              <div className="p-5 space-y-2.5">
                <p className="text-xs text-[#687A70]">
                  {destinationResearch?.sourceLabel || 'Destination Sightseeing'}
                </p>
                <h2 className="font-display text-lg font-medium text-[#18261E]">
                  Discover {request.destination}
                </h2>
                <p className="text-sm text-[#44574C] leading-relaxed">
                  {destinationResearch?.regionSummary ||
                    `Curated around your selected interests: ${request.preferences.join(', ')}.`}
                </p>
                {destinationResearch?.disclaimer && (
                  <p className="text-xs text-[#687A70] pt-2 border-t border-[#EDF2ED]">
                    {destinationResearch.disclaimer}
                  </p>
                )}
                {destinationResearch?.experiences && destinationResearch.experiences.length > 0 && (
                  <div className="pt-2 border-t border-[#EDF2ED]">
                    <p className="text-xs font-medium text-[#18261E] mb-1">Recommended experiences</p>
                    <ul className="text-xs text-[#44574C] space-y-1">
                      {destinationResearch.experiences.map((exp, idx) => (
                        <li key={idx}>• {exp}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-[#DFE5DD] rounded-2xl tm-shadow divide-y divide-[#EDF2ED]">
              {destinationResearch?.attractions && destinationResearch.attractions.length > 0
                ? destinationResearch.attractions.map((spot, idx) => {
                    const href = safeHref(spot.sourceUrl);
                    return (
                      <div key={idx} className="p-5 sm:p-6">
                        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                          <h3 className="font-display text-base font-medium text-[#18261E]">
                            {spot.name}
                          </h3>
                          <span className="text-xs font-mono text-[#687A70] shrink-0">
                            {spot.entryFeeLabel}
                          </span>
                        </div>
                        <p className="text-xs text-[#1E3F32] mt-0.5">
                          {spot.category}
                          {spot.area ? ` · ${spot.area}` : ''}
                          {spot.estimatedDuration ? ` · ${spot.estimatedDuration}` : ''}
                          {spot.bestTime ? ` · Best: ${spot.bestTime}` : ''}
                        </p>
                        <p className="text-sm text-[#44574C] mt-2 leading-relaxed">
                          {spot.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 mt-2.5">
                          <button
                            type="button"
                            onClick={() => setAttractionPhotoQuery(spot.name)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EDF2ED] hover:bg-[#E2ECE4] text-xs font-medium text-[#1E3F32] cursor-pointer"
                          >
                            <Camera className="w-3 h-3" />
                            <span>Real Photos</span>
                          </button>
                          {href && (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3F32] hover:underline"
                            >
                              <span>{spot.sourceTitle || 'Source'}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })
                : itinerary.attractions.map((spot, idx) => (
                    <div key={idx} className="p-5 sm:p-6">
                      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                        <h3 className="font-display text-base font-medium text-[#18261E]">
                          {spot.name}
                        </h3>
                        <span className="text-xs font-mono text-[#687A70] shrink-0">
                          {spot.estimatedEntryFee}
                        </span>
                      </div>
                      <p className="text-xs text-[#1E3F32] mt-0.5">
                        {spot.category} · Best time: {spot.bestTime}
                      </p>
                      <p className="text-sm text-[#44574C] mt-2 leading-relaxed">{spot.reason}</p>
                      <button
                        type="button"
                        onClick={() => setAttractionPhotoQuery(spot.name)}
                        className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EDF2ED] hover:bg-[#E2ECE4] text-xs font-medium text-[#1E3F32] cursor-pointer"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Real Photos</span>
                      </button>
                    </div>
                  ))}
            </div>
          </div>

          {destinationResearch?.sources && destinationResearch.sources.length > 0 && (
            <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6">
              <h3 className="text-sm font-medium text-[#18261E] mb-3">
                Destination Research Sources
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {destinationResearch.sources.map((src, idx) => {
                  const href = safeHref(src.url);
                  if (!href) return null;
                  return (
                    <li key={idx}>
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#1E3F32] hover:underline truncate max-w-full"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}
      {/* On-demand Attraction Photography Modal */}
      {attractionPhotoQuery && (
        <div
          className="fixed inset-0 z-40 bg-[#0D1712]/65 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`Photographs of ${attractionPhotoQuery}`}
          onClick={() => setAttractionPhotoQuery(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[88vh] overflow-y-auto rounded-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setAttractionPhotoQuery(null)}
              className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-[#EDF2ED] hover:bg-[#DCE4D5] text-[#18261E] flex items-center justify-center cursor-pointer"
              aria-label="Close attraction photos"
            >
              <X className="w-4 h-4" />
            </button>
            <DestinationPhotoGallery
              destinationName={attractionPhotoQuery}
              locationContext={request.destination}
              limit={6}
              variant="section"
              title={`Real Photographs · ${attractionPhotoQuery}`}
              subtitle={`Matched to ${attractionPhotoQuery} (${request.destination}). Click any image to view larger.`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
