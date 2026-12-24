import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import { haversineDistanceKm, searchGlobalPlaces } from './geo.ts';
import type {
  AffordableAlternative,
  AgentId,
  AgentLogEntry,
  AttractionItem,
  BudgetAllocationTarget,
  BudgetEstimationResult,
  BudgetLineItem,
  CompleteTravelPlan,
  DestinationAttraction,
  DestinationResearchResult,
  FinalRecommendationResult,
  FlightOption,
  FlightResearchResult,
  GroundTransportOption,
  HotelRecommendation,
  HotelResearchResult,
  ItineraryResult,
  ParsedTravelRequest,
  RecommendedDestination,
  RegenerableSection,
  TravelFormInput,
  TravelMode,
  WebSource,
} from '../src/types/travel.ts';

const MODEL_NAME = 'gemini-3.5-flash-lite';

// Time-bounded cooldown when search grounding hits quota or timeout
let searchGroundingBlockedUntil = 0;

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

// Rough realistic conversion factor relative to 1 INR for minimum floor sanity checks
const CURRENCY_TO_INR: Record<string, number> = {
  INR: 1,
  USD: 84,
  EUR: 91,
  GBP: 106,
};

export function isConfiguredKey(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  if (
    upper.startsWith('MY_') ||
    upper.startsWith('YOUR_') ||
    upper.includes('PLACEHOLDER') ||
    upper.includes('REPLACE_ME')
  ) {
    return false;
  }
  return trimmed.length >= 8;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!isConfiguredKey(apiKey)) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 25000,
    },
  });
}

function sanitizeHttpUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function extractCitationsFromInteraction(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>;
}): WebSource[] {
  const seen = new Set<string>();
  const sources: WebSource[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url) {
              const safeUrl = sanitizeHttpUrl(ann.url);
              if (safeUrl && !seen.has(safeUrl)) {
                seen.add(safeUrl);
                sources.push({
                  title: ann.title?.trim() || new URL(safeUrl).hostname,
                  url: safeUrl,
                });
              }
            }
          }
        }
      }
    }
  }
  return sources.slice(0, 8);
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const cleaned = raw
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function normalizeCurrency(raw?: string): 'INR' | 'USD' | 'EUR' | 'GBP' {
  const upper = (raw || 'INR').toUpperCase();
  if (upper === 'USD' || upper === 'EUR' || upper === 'GBP' || upper === 'INR') {
    return upper;
  }
  return 'INR';
}

function normalizeTravelMode(raw?: string): TravelMode {
  const lower = (raw || 'any').toLowerCase();
  if (lower === 'flight' || lower === 'train' || lower === 'bus' || lower === 'drive') {
    return lower;
  }
  return 'any';
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) {
    const base = new Date();
    base.setDate(base.getDate() + 14 + days);
    return base.toISOString().slice(0, 10);
  }
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function isNonRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  if (status && [400, 401, 403, 404, 429].includes(status)) return true;
  return /429|quota|rate limit|api_key|permission_denied|not_found|invalid_argument/i.test(msg);
}

async function runWithRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (retries <= 0 || isNonRetryableError(err)) throw err;
    await new Promise((r) => setTimeout(r, 700));
    return runWithRetry(fn, retries - 1);
  }
}

function computeBudgetAllocation(req: ParsedTravelRequest): BudgetAllocationTarget {
  // Reserve 7% contingency inside the hard budget BEFORE allocating spend
  const usable = Math.round(req.budgetAmount * 0.93);
  const other = req.budgetAmount - usable;
  const isDomesticShort = !req.isInternational && (req.distanceKm === undefined || req.distanceKm < 1200);

  if (isDomesticShort) {
    return {
      transportation: Math.round(usable * 0.25),
      accommodation: Math.round(usable * 0.30),
      food: Math.round(usable * 0.20),
      localTransport: Math.round(usable * 0.12),
      attractions: Math.round(usable * 0.06),
      activities: Math.round(usable * 0.07),
      other,
    };
  }

  return {
    transportation: Math.round(usable * 0.38),
    accommodation: Math.round(usable * 0.27),
    food: Math.round(usable * 0.16),
    localTransport: Math.round(usable * 0.07),
    attractions: Math.round(usable * 0.06),
    activities: Math.round(usable * 0.06),
    other,
  };
}

function fromInr(inrAmount: number, currency: string): number {
  const rate = CURRENCY_TO_INR[currency] || 1;
  return Math.round(inrAmount / rate);
}

function minDailyFoodPerPerson(req: ParsedTravelRequest): number {
  const country = req.country.toLowerCase();
  if (country === 'india' || country === 'nepal' || country === 'sri lanka') {
    return fromInr(280, req.currency);
  }
  if (
    country.includes('thailand') ||
    country.includes('vietnam') ||
    country.includes('indonesia') ||
    country.includes('malaysia')
  ) {
    return fromInr(550, req.currency);
  }
  if (country.includes('singapore') || country.includes('uae') || country.includes('japan') || country.includes('emirates')) {
    return fromInr(1100, req.currency);
  }
  return fromInr(1400, req.currency);
}

function minNightlyRoomCost(req: ParsedTravelRequest): number {
  const country = req.country.toLowerCase();
  if (country === 'india' || country === 'nepal' || country === 'sri lanka') {
    return fromInr(900, req.currency);
  }
  if (country.includes('thailand') || country.includes('vietnam') || country.includes('indonesia') || country.includes('malaysia')) {
    return fromInr(1400, req.currency);
  }
  if (country.includes('singapore')) {
    return fromInr(4800, req.currency);
  }
  if (country.includes('emirates') || country.includes('uae')) {
    return fromInr(3800, req.currency);
  }
  return fromInr(4500, req.currency);
}

/* ---------- Agent 1: Travel Request Agent ---------- */
export async function runTravelRequestAgent(
  input: TravelFormInput
): Promise<ParsedTravelRequest> {
  const ai = getAiClient();
  const prompt = `
Analyze this global travel request and extract accurate structured parameters.
Natural language request: "${input.naturalLanguagePrompt || 'Not provided'}"
Structured form fields:
- Starting location: ${input.origin || 'Not specified'}
- Destination: ${input.destination || 'Not specified'}
- Selected Country: ${input.country || 'Not specified'}
- Selected State/Province: ${input.state || 'Not specified'}
- Selected City/Town: ${input.city || 'Not specified'}
- Start date: ${input.startDate || 'Not specified'}
- End date: ${input.endDate || 'Not specified'}
- Duration (days): ${input.durationDays || 'Not specified'}
- Travelers: ${input.travelers || 'Not specified'}
- Hard Maximum Budget: ${input.budgetAmount || 'Not specified'} ${input.currency || 'INR'}
- Preferred travel mode: ${input.preferredTravelMode || 'any'}
- Accommodation preference: ${input.accommodationPreference || 'Any affordable'}
- Food preference: ${input.foodPreference || 'Any'}
- Interests / Preferences: ${(input.preferences || []).join(', ') || 'None specified'}
- Style: ${input.tripStyle || 'balanced'}

Rules:
- If the natural language request specifies concrete origin, destination, country, state, duration, travelers, budget, currency, transport mode, or preferences, extract them accurately.
- Infer standard 3-letter IATA airport codes for originAirportHint and destinationAirportHint (e.g., HYD, GOI, COK, DEL, BOM, SIN, BKK, DXB, CDG, LHR, HND, JFK).
- Determine isInternational accurately by comparing origin country vs destination country (e.g. Hyderabad to Goa is false; India to Singapore is true).
- Populate clarificationQuestions ONLY for genuinely missing critical details (empty array if enough info exists to plan).
- Populate 1 to 3 validationNotes explaining assumptions or tight budget alerts.
`;

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction:
        'You are the Travel Request Agent in TripMate AI. Extract structured global travel requirements accurately without inventing facts.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            origin: { type: 'string' },
            destination: { type: 'string' },
            country: { type: 'string' },
            state: { type: 'string' },
            city: { type: 'string' },
            isInternational: { type: 'boolean' },
            originAirportHint: { type: 'string' },
            destinationAirportHint: { type: 'string' },
            startDate: { type: 'string' },
            endDate: { type: 'string' },
            durationDays: { type: 'integer' },
            travelers: { type: 'integer' },
            budgetAmount: { type: 'number' },
            currency: { type: 'string' },
            preferredTravelMode: { type: 'string' },
            accommodationPreference: { type: 'string' },
            foodPreference: { type: 'string' },
            tripType: { type: 'string' },
            preferences: { type: 'array', items: { type: 'string' } },
            clarificationQuestions: { type: 'array', items: { type: 'string' } },
            validationNotes: { type: 'array', items: { type: 'string' } },
            summary: { type: 'string' },
          },
          required: [
            'origin',
            'destination',
            'country',
            'isInternational',
            'originAirportHint',
            'destinationAirportHint',
            'durationDays',
            'travelers',
            'budgetAmount',
            'currency',
            'tripType',
            'preferences',
            'validationNotes',
            'summary',
          ],
        },
      },
    })
  );

  const fallbackStart = input.startDate || addDays(new Date().toISOString().slice(0, 10), 14);
  const parsed = safeJsonParse<Partial<ParsedTravelRequest>>(interaction.output_text, {});

  const durationDays = clampNumber(parsed.durationDays ?? input.durationDays, 1, 14, input.durationDays || 5);
  const travelers = clampNumber(parsed.travelers ?? input.travelers, 1, 12, input.travelers || 2);
  const currency = normalizeCurrency(parsed.currency || input.currency);
  const budgetAmount = clampNumber(parsed.budgetAmount ?? input.budgetAmount, 100, 50000000, input.budgetAmount || 30000);
  const startDate =
    parsed.startDate && /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate) ? parsed.startDate : fallbackStart;
  const endDate =
    parsed.endDate && /^\d{4}-\d{2}-\d{2}$/.test(parsed.endDate)
      ? parsed.endDate
      : addDays(startDate, Math.max(0, durationDays - 1));

  const origin = (parsed.origin || input.origin || 'Hyderabad').trim();
  const destination = (parsed.destination || input.city || input.state || input.country || input.destination || 'Goa').trim();
  const country = (input.country || parsed.country || 'India').trim();
  const state = (input.state || parsed.state || '').trim();
  const city = (input.city || parsed.city || destination).trim();

  // Enrich with real Nominatim coordinates (parallel, non-blocking)
  const [originGeo, destGeo] = await Promise.all([
    searchGlobalPlaces(origin, { limit: 1 }),
    searchGlobalPlaces([city, state, country].filter(Boolean).join(', ') || destination, { limit: 1 }),
  ]);

  const originPlace = originGeo.results[0];
  const destPlace = destGeo.results[0];
  const originCoords = originPlace ? { lat: originPlace.lat, lng: originPlace.lng } : undefined;
  const destinationCoords = destPlace ? { lat: destPlace.lat, lng: destPlace.lng } : undefined;
  const distanceKm =
    originCoords && destinationCoords
      ? haversineDistanceKm(originCoords.lat, originCoords.lng, destinationCoords.lat, destinationCoords.lng)
      : undefined;

  const isInternational =
    originPlace?.countryCode && destPlace?.countryCode
      ? originPlace.countryCode !== destPlace.countryCode
      : Boolean(parsed.isInternational);

  return {
    origin,
    destination,
    country: destPlace?.country || country,
    state: destPlace?.state || state,
    city: destPlace?.city || city,
    isInternational,
    originAirportHint: (parsed.originAirportHint || 'HYD').toUpperCase().slice(0, 3),
    destinationAirportHint: (parsed.destinationAirportHint || 'GOI').toUpperCase().slice(0, 3),
    startDate,
    endDate,
    durationDays,
    travelers,
    budgetAmount,
    currency,
    currencySymbol: CURRENCY_SYMBOLS[currency] || '₹',
    preferredTravelMode: normalizeTravelMode(input.preferredTravelMode || parsed.preferredTravelMode),
    accommodationPreference: (input.accommodationPreference || parsed.accommodationPreference || 'Any budget-friendly stay').trim(),
    foodPreference: (input.foodPreference || parsed.foodPreference || 'Local cuisine').trim(),
    tripType: (parsed.tripType || 'Leisure Trip').trim(),
    preferences:
      Array.isArray(parsed.preferences) && parsed.preferences.length > 0
        ? parsed.preferences.slice(0, 6).map(String)
        : input.preferences?.length
          ? input.preferences
          : ['Sightseeing', 'Local Cuisine'],
    clarificationQuestions: Array.isArray(parsed.clarificationQuestions)
      ? parsed.clarificationQuestions.slice(0, 3).map(String)
      : [],
    validationNotes:
      Array.isArray(parsed.validationNotes) && parsed.validationNotes.length > 0
        ? parsed.validationNotes.slice(0, 4).map(String)
        : ['Inputs validated and prepared for global multi-agent planning.'],
    summary:
      parsed.summary ||
      `${durationDays}-day trip from ${origin} to ${destination} (${destPlace?.country || country}) for ${travelers} traveler(s).`,
    originCoords,
    destinationCoords,
    distanceKm,
  };
}

/* ---------- Agent 2: Global Destination Research Agent ---------- */
async function tryTavilyGeneric(query: string): Promise<{ sources: WebSource[]; ok: boolean }> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!isConfiguredKey(apiKey)) return { sources: [], ok: false };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({ query, search_depth: 'basic', max_results: 5 }),
    });
    if (!res.ok) return { sources: [], ok: false };
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };
    const sources: WebSource[] = [];
    for (const r of data.results ?? []) {
      const safeUrl = sanitizeHttpUrl(r.url);
      if (safeUrl) {
        sources.push({
          title: r.title?.trim() || new URL(safeUrl).hostname,
          url: safeUrl,
          snippet: typeof r.content === 'string' ? r.content.trim().slice(0, 300) : undefined,
        });
      }
    }
    return { sources, ok: sources.length > 0 };
  } catch {
    return { sources: [], ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

export async function runDestinationResearchAgent(
  req: ParsedTravelRequest
): Promise<DestinationResearchResult> {
  const ai = getAiClient();
  const isRegionWideSearch = !req.city || req.city.toLowerCase() === req.country.toLowerCase() || req.city.toLowerCase() === req.state.toLowerCase();
  const locationLabel = [req.destination, req.state, req.country]
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join(', ');
  const tavily = await tryTavilyGeneric(
    isRegionWideSearch
      ? `best travel destinations across ${locationLabel} for ${req.preferences.join(' ')} ${req.tripType} ${req.durationDays} days`
      : `top tourist attractions things to do in ${locationLabel} for ${req.preferences.join(' ')} ${req.tripType}`
  );

  const searchContext = tavily.ok
    ? tavily.sources
        .map((s, i) => `${i + 1}. ${s.title} (${s.url})${s.snippet ? ` — ${s.snippet}` : ''}`)
        .join('\n')
    : '';

  const prompt = `
Research REAL, well-known, verified tourist destinations and attractions strictly inside ${locationLabel}.
${isRegionWideSearch ? `REGION-WIDE DISCOVERY: Because the user selected a broad region/state/country (${locationLabel}), evaluate suitable destinations across the ENTIRE selected region — do NOT just pick the same 1-2 cliché hotspots. Rank destinations by fit for interests (${req.preferences.join(', ')}), ${req.durationDays}-day duration, seasonal weather suitability, and total hard budget (${req.currencySymbol}${req.budgetAmount} ${req.currency}).` : ''}
- User preferences: ${req.preferences.join(', ')}
- Trip type & duration: ${req.tripType}, ${req.durationDays} days
- Travelers: ${req.travelers}
- Hard budget limit: ${req.currencySymbol}${req.budgetAmount} ${req.currency}

${searchContext ? `Live Web Research Sources:\n${searchContext}\n` : ''}

Return:
- regionSummary: 2 concise sentences describing ${locationLabel}.
- bestSeasonNote: best visiting period / weather note.
- localTransportTip: practical tip for getting around ${req.destination}.
- recommendedDestinations: 4 REAL, distinct cities/towns/regions inside ${locationLabel} ranked for this user's interests, trip duration, weather suitability, and budget (include name, region, matchReason, bestFor, estimatedCostLevel: "budget"|"moderate"|"higher", and approximate lat/lng).
- attractions: 7 REAL attractions strictly in ${locationLabel} relevant to the user's preferences. NEVER invent unrelated or random locations. Include accurate approximate lat/lng coordinates, category (Beach, Heritage, Nature, Mountain, Culture, Adventure, Family, etc.), area/neighborhood, bestTime, realistic entry fee PER PERSON in ${req.currency} (0 if free public place), estimatedDuration, and sourceUrl ONLY if matching a live URL above.
- experiences: 4 authentic local experiences fitting the preferences.
`;

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction:
        'You are the Global Destination Research Agent in TripMate AI. Evaluate destinations across the entire selected region when a state/country is provided, and recommend only authentic, real attractions inside the specified location.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            regionSummary: { type: 'string' },
            bestSeasonNote: { type: 'string' },
            localTransportTip: { type: 'string' },
            recommendedDestinations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  region: { type: 'string' },
                  matchReason: { type: 'string' },
                  bestFor: { type: 'string' },
                  estimatedCostLevel: { type: 'string', enum: ['budget', 'moderate', 'higher'] },
                  lat: { type: 'number' },
                  lng: { type: 'number' },
                },
                required: ['name', 'region', 'matchReason', 'bestFor', 'estimatedCostLevel'],
              },
            },
            attractions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  category: { type: 'string' },
                  description: { type: 'string' },
                  area: { type: 'string' },
                  bestTime: { type: 'string' },
                  estimatedEntryFee: { type: 'number' },
                  estimatedDuration: { type: 'string' },
                  matchesPreferences: { type: 'array', items: { type: 'string' } },
                  lat: { type: 'number' },
                  lng: { type: 'number' },
                  sourceUrl: { type: 'string' },
                  sourceTitle: { type: 'string' },
                },
                required: [
                  'name',
                  'category',
                  'description',
                  'area',
                  'bestTime',
                  'estimatedEntryFee',
                  'estimatedDuration',
                  'matchesPreferences',
                ],
              },
            },
            experiences: { type: 'array', items: { type: 'string' } },
          },
          required: ['regionSummary', 'bestSeasonNote', 'localTransportTip', 'recommendedDestinations', 'attractions', 'experiences'],
        },
      },
    })
  );

  const parsed = safeJsonParse<{
    regionSummary?: string;
    bestSeasonNote?: string;
    localTransportTip?: string;
    recommendedDestinations?: RecommendedDestination[];
    attractions?: Array<Omit<DestinationAttraction, 'entryFeeLabel'>>;
    experiences?: string[];
  }>(interaction.output_text, {});

  const allowedUrls = new Map<string, WebSource>();
  for (const s of tavily.sources) {
    const norm = sanitizeHttpUrl(s.url);
    if (norm) allowedUrls.set(norm, s);
  }

  const recommendedDestinations: RecommendedDestination[] = (parsed.recommendedDestinations ?? [])
    .slice(0, 4)
    .map((d) => {
      const estimatedCostLevel: RecommendedDestination['estimatedCostLevel'] =
        d.estimatedCostLevel === 'budget' || d.estimatedCostLevel === 'higher'
          ? d.estimatedCostLevel
          : 'moderate';
      return {
        name: String(d.name || '').trim(),
        region: String(d.region || req.state || req.country).trim(),
        matchReason: String(d.matchReason || '').trim(),
        bestFor: String(d.bestFor || '').trim(),
        estimatedCostLevel,
        lat: typeof d.lat === 'number' && Number.isFinite(d.lat) && Math.abs(d.lat) <= 90 ? d.lat : undefined,
        lng: typeof d.lng === 'number' && Number.isFinite(d.lng) && Math.abs(d.lng) <= 180 ? d.lng : undefined,
      };
    })
    .filter((d) => Boolean(d.name));

  // Ground top attraction coordinates safely around destinationCoords (filter out wildly wrong coords)
  const attractions: DestinationAttraction[] = (parsed.attractions ?? []).slice(0, 7).map((a) => {
    const fee = clampNumber(a.estimatedEntryFee, 0, 50000, 0);
    const normUrl = sanitizeHttpUrl(a.sourceUrl);
    const matched = normUrl ? allowedUrls.get(normUrl) : undefined;
    let lat = typeof a.lat === 'number' && Number.isFinite(a.lat) && Math.abs(a.lat) <= 90 ? a.lat : undefined;
    let lng = typeof a.lng === 'number' && Number.isFinite(a.lng) && Math.abs(a.lng) <= 180 ? a.lng : undefined;
    if (lat !== undefined && lng !== undefined && req.destinationCoords) {
      const dist = haversineDistanceKm(req.destinationCoords.lat, req.destinationCoords.lng, lat, lng);
      if (dist > 350) {
        lat = undefined;
        lng = undefined;
      }
    }
    return {
      ...a,
      estimatedEntryFee: fee,
      entryFeeLabel: fee > 0 ? `Est. ${req.currencySymbol}${fee.toLocaleString('en-IN')}/person` : 'Free / public access',
      lat,
      lng,
      sourceUrl: matched?.url,
      sourceTitle: matched ? a.sourceTitle || matched.title : undefined,
    };
  });

  const hasLiveNominatim = Boolean(req.destinationCoords);
  const sourceType: DestinationResearchResult['sourceType'] =
    tavily.ok && hasLiveNominatim
      ? 'live_nominatim_and_search'
      : hasLiveNominatim
        ? 'live_nominatim_only'
        : 'ai_estimate';

  return {
    country: req.country,
    state: req.state,
    city: req.city,
    isRegionWideSearch,
    regionSummary: parsed.regionSummary || `Curated destinations and experiences across ${locationLabel}.`,
    bestSeasonNote: parsed.bestSeasonNote || 'Verify local seasonal weather before finalizing travel dates.',
    localTransportTip: parsed.localTransportTip || 'Use local transit, shared cabs, or rentals to keep transfers affordable.',
    destinationCoords: req.destinationCoords,
    originCoords: req.originCoords,
    distanceKm: req.distanceKm,
    sourceType,
    sourceLabel:
      sourceType === 'live_nominatim_and_search'
        ? 'Verified Map Coordinates + Tavily Search'
        : sourceType === 'live_nominatim_only'
          ? 'OpenStreetMap Coordinates + AI Research'
          : 'AI Destination Research',
    disclaimer: tavily.ok
      ? 'Destination coordinates come from geocoding and attractions are informed by live Tavily search results.'
      : 'Coordinates are verified via geocoding when reachable. Attraction entry fees and descriptions are planning estimates—verify opening hours locally.',
    recommendedDestinations,
    attractions,
    experiences: (parsed.experiences ?? []).slice(0, 5),
    sources: tavily.sources,
  };
}

/* ---------- Agent 3: Flight & Transport Research Agent ---------- */
interface AviationStackLookupResult {
  flights: FlightOption[];
  diagnostic: string;
  status: 'ok' | 'missing_key' | 'api_error' | 'no_results' | 'network_error';
}

function computeDurationLabel(depIso?: string, arrIso?: string): string {
  if (!depIso || !arrIso) return 'Check carrier';
  const depMs = Date.parse(depIso);
  const arrMs = Date.parse(arrIso);
  if (!Number.isFinite(depMs) || !Number.isFinite(arrMs) || arrMs <= depMs) {
    return 'Check carrier';
  }
  const mins = Math.round((arrMs - depMs) / 60000);
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
}

function resolveCandidateDestinationAirports(req: ParsedTravelRequest): string[] {
  const primary = req.destinationAirportHint.toUpperCase().slice(0, 3);
  const destLower = req.destination.toLowerCase();
  if (destLower.includes('goa')) {
    return Array.from(new Set([primary, 'GOI', 'GOX']));
  }
  if (destLower.includes('kerala')) {
    return Array.from(new Set([primary, 'COK', 'TRV', 'CCJ']));
  }
  return [primary];
}

async function tryAviationStack(req: ParsedTravelRequest): Promise<AviationStackLookupResult> {
  const apiKey = process.env.AVIATIONSTACK_API_KEY?.trim();
  if (!isConfiguredKey(apiKey)) {
    return {
      flights: [],
      status: 'missing_key',
      diagnostic: 'AVIATIONSTACK_API_KEY is not configured in server environment secrets.',
    };
  }

  const candidateArrivals = resolveCandidateDestinationAirports(req);
  let lastError = '';

  for (const arrCode of candidateArrivals) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const baseUrl =
        process.env.AVIATIONSTACK_USE_HTTPS === 'true'
          ? 'https://api.aviationstack.com/v1/flights'
          : 'http://api.aviationstack.com/v1/flights';
      const url = new URL(baseUrl);
      url.searchParams.set('access_key', apiKey!);
      url.searchParams.set('dep_iata', req.originAirportHint);
      url.searchParams.set('arr_iata', arrCode);
      url.searchParams.set('limit', '6');

      const res = await fetch(url.toString(), { signal: controller.signal });
      const json = (await res.json().catch(() => null)) as {
        error?: { code?: string | number; message?: string; type?: string };
        data?: Array<{
          airline?: { name?: string };
          flight?: { iata?: string; number?: string };
          departure?: { iata?: string; scheduled?: string };
          arrival?: { iata?: string; scheduled?: string };
          flight_status?: string;
        }>;
      } | null;

      if (json?.error) {
        const errCode = json.error.code || json.error.type || 'api_error';
        return {
          flights: [],
          status: 'api_error',
          diagnostic: `AviationStack returned error (${errCode}): ${json.error.message || 'Check API key plan or quota.'}`,
        };
      }

      if (!res.ok) {
        lastError = `HTTP ${res.status} from AviationStack`;
        continue;
      }

      if (!json?.data || json.data.length === 0) {
        continue;
      }

      const flights: FlightOption[] = json.data
        .filter((item) => item && (item.airline?.name || item.flight?.iata))
        .slice(0, 5)
        .map((item) => {
          const depIso = item.departure?.scheduled;
          const arrIso = item.arrival?.scheduled;
          return {
            airline: item.airline?.name || 'Commercial Carrier',
            flightNumber: item.flight?.iata || item.flight?.number || 'Scheduled',
            departureAirport: item.departure?.iata || req.originAirportHint,
            arrivalAirport: item.arrival?.iata || arrCode,
            departureTime: depIso && depIso.length >= 16 ? depIso.slice(11, 16) : 'TBD',
            arrivalTime: arrIso && arrIso.length >= 16 ? arrIso.slice(11, 16) : 'TBD',
            duration: computeDurationLabel(depIso, arrIso),
            stops: 'Direct / Verify carrier',
            estimatedPricePerPerson: 0,
            estimatedTotalPrice: 0,
            statusNote: item.flight_status
              ? `Live AviationStack status: ${item.flight_status} (ticket fare not provided by API)`
              : 'Live AviationStack schedule (ticket fare not provided by API)',
            isLiveData: true,
          };
        });

      if (flights.length > 0) {
        return {
          flights,
          status: 'ok',
          diagnostic: `Retrieved ${flights.length} live schedule(s) from AviationStack for ${req.originAirportHint} → ${arrCode}.`,
        };
      }
    } catch (err) {
      lastError =
        err instanceof Error && err.name === 'AbortError'
          ? 'AviationStack request timed out.'
          : err instanceof Error
            ? err.message
            : 'Network error calling AviationStack.';
    } finally {
      clearTimeout(timeout);
    }
  }

  if (lastError) {
    return {
      flights: [],
      status: 'network_error',
      diagnostic: `AviationStack lookup failed: ${lastError}`,
    };
  }

  return {
    flights: [],
    status: 'no_results',
    diagnostic: `No active AviationStack schedules returned for ${req.originAirportHint} → ${candidateArrivals.join(' / ')} right now.`,
  };
}

export async function runFlightResearchAgent(
  req: ParsedTravelRequest
): Promise<FlightResearchResult> {
  const lookup = await tryAviationStack(req);
  const ai = getAiClient();

  // Always compute realistic ground transport alternatives for domestic routes so Budget Optimizer has real options
  const groundPrompt = req.isInternational
    ? `International route (${req.origin} to ${req.destination}, ${req.country}). Provide 3 realistic round-trip economy flight estimates per person in ${req.currency} (marked with "(sample)") and an empty groundAlternatives array.`
    : `Domestic route (${req.origin} to ${req.destination}, approx. ${req.distanceKm ?? 'unknown'} km). Provide:
1. 3 realistic airlines with round-trip economy estimated fare per person in ${req.currency} (flightNumber must include "(sample)").
2. 2 realistic round-trip ground transport options in groundAlternatives: one sleeper/AC train ("train") and one overnight AC bus ("bus") with realistic round-trip fare PER PERSON in ${req.currency} and realistic travel duration.`;

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL_NAME,
      input: `
Route: ${req.origin} (${req.originAirportHint}) → ${req.destination} (${req.destinationAirportHint}), ${req.country}
Travelers: ${req.travelers}
Dates: ${req.startDate} to ${req.endDate}
Hard Maximum Trip Budget: ${req.currencySymbol}${req.budgetAmount} ${req.currency}
AviationStack status: ${lookup.diagnostic}
${groundPrompt}
IMPORTANT: Be realistic about market round-trip fares — never understate fares artificially to fit the user's budget.
`,
      system_instruction:
        'You are the Flight & Transport Research Agent inside TripMate AI. Never claim estimated fares are live data.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            routeSummary: { type: 'string' },
            alternativeTransportNote: { type: 'string' },
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  airline: { type: 'string' },
                  flightNumber: { type: 'string' },
                  departureAirport: { type: 'string' },
                  arrivalAirport: { type: 'string' },
                  departureTime: { type: 'string' },
                  arrivalTime: { type: 'string' },
                  duration: { type: 'string' },
                  stops: { type: 'string' },
                  estimatedPricePerPerson: { type: 'number' },
                  statusNote: { type: 'string' },
                },
                required: [
                  'airline',
                  'flightNumber',
                  'departureAirport',
                  'arrivalAirport',
                  'departureTime',
                  'arrivalTime',
                  'duration',
                  'stops',
                  'estimatedPricePerPerson',
                  'statusNote',
                ],
              },
            },
            groundAlternatives: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  mode: { type: 'string', enum: ['train', 'bus', 'drive'] },
                  label: { type: 'string' },
                  providerHint: { type: 'string' },
                  duration: { type: 'string' },
                  estimatedPricePerPerson: { type: 'number' },
                  notes: { type: 'string' },
                },
                required: ['mode', 'label', 'providerHint', 'duration', 'estimatedPricePerPerson', 'notes'],
              },
            },
          },
          required: ['routeSummary', 'alternativeTransportNote', 'options', 'groundAlternatives'],
        },
      },
    })
  );

  const parsed = safeJsonParse<{
    routeSummary?: string;
    alternativeTransportNote?: string;
    options?: Array<Omit<FlightOption, 'estimatedTotalPrice' | 'isLiveData'>>;
    groundAlternatives?: Array<Omit<GroundTransportOption, 'estimatedTotalPrice' | 'isLiveData'>>;
  }>(interaction.output_text, {});

  const groundAlternatives: GroundTransportOption[] = req.isInternational
    ? []
    : (parsed.groundAlternatives ?? []).slice(0, 3).map((g) => {
        const perPerson = clampNumber(g.estimatedPricePerPerson, 200, 200000, 1200);
        return {
          ...g,
          estimatedPricePerPerson: perPerson,
          estimatedTotalPrice: perPerson * req.travelers,
          isLiveData: false,
        };
      });

  if (lookup.status === 'ok' && lookup.flights.length > 0) {
    return {
      sourceType: 'live_aviationstack',
      sourceLabel: 'Live AviationStack API (Schedules Only)',
      disclaimer:
        'Flight schedules are retrieved live from AviationStack. AviationStack does not return live ticket fares; check airline websites for actual fares.',
      apiDiagnostic: lookup.diagnostic,
      routeSummary: `${req.origin} (${req.originAirportHint}) → ${req.destination} (${req.destinationAirportHint})`,
      options: lookup.flights,
      groundAlternatives,
      alternativeTransportNote:
        parsed.alternativeTransportNote ||
        'Compare economy trains or overnight buses if airfare exceeds your budget.',
    };
  }

  const options: FlightOption[] = (parsed.options ?? []).slice(0, 3).map((opt) => {
    const perPerson = clampNumber(opt.estimatedPricePerPerson, 500, 500000, 0);
    const labeledFlightNo = /sample/i.test(opt.flightNumber) ? opt.flightNumber : `${opt.flightNumber} (sample)`;
    return {
      ...opt,
      flightNumber: labeledFlightNo,
      estimatedPricePerPerson: perPerson,
      estimatedTotalPrice: perPerson * req.travelers,
      isLiveData: false,
      statusNote: `Estimated only · ${opt.statusNote}`,
    };
  });

  if (options.length === 0 && groundAlternatives.length === 0) {
    return {
      sourceType: 'unavailable_fallback',
      sourceLabel: 'Unavailable · Live API Required',
      disclaimer:
        'Live AviationStack flight schedules could not be retrieved. Verify directly with airlines or configure AVIATIONSTACK_API_KEY.',
      apiDiagnostic: lookup.diagnostic,
      routeSummary: `${req.origin} (${req.originAirportHint}) → ${req.destination} (${req.destinationAirportHint})`,
      options: [],
      groundAlternatives: [],
      alternativeTransportNote: 'Check airline or rail portals directly for current schedules and fares.',
    };
  }

  return {
    sourceType: 'web_search_estimate',
    sourceLabel: 'Estimated Route Guidance (Not Live Fares)',
    disclaimer:
      'Options below are estimated typical carriers and approximate round-trip planning fares—NOT live AviationStack availability or ticket prices.',
    apiDiagnostic: lookup.diagnostic,
    routeSummary:
      parsed.routeSummary || `${req.origin} (${req.originAirportHint}) → ${req.destination} (${req.destinationAirportHint})`,
    options,
    groundAlternatives,
    alternativeTransportNote:
      parsed.alternativeTransportNote ||
      'Compare direct trains or overnight buses if airfare exceeds your target budget.',
  };
}

/* ---------- Agent 4: Hotel Research Agent ---------- */
interface TavilyLookupResult {
  sources: WebSource[];
  status: 'ok' | 'missing_key' | 'api_error' | 'no_results' | 'network_error';
  diagnostic: string;
}

async function tryTavilyHotels(
  req: ParsedTravelRequest,
  targetNightlyBudget: number
): Promise<TavilyLookupResult> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!isConfiguredKey(apiKey)) {
    return {
      sources: [],
      status: 'missing_key',
      diagnostic: 'TAVILY_API_KEY is not configured in server environment secrets.',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const loc = [req.destination, req.state, req.country].filter(Boolean).join(', ');
    const query = `budget and mid-range hotels guesthouses in ${loc} around ${req.currencySymbol}${targetNightlyBudget} per night for ${req.startDate} to ${req.endDate} ${req.accommodationPreference}`;

    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        query,
        search_depth: 'basic',
        topic: 'general',
        max_results: 6,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        sources: [],
        status: 'api_error',
        diagnostic: `Tavily returned HTTP ${res.status}${errText ? `: ${errText.slice(0, 120)}` : '.'}`,
      };
    }

    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };

    const sources: WebSource[] = [];
    const seen = new Set<string>();
    for (const r of data.results ?? []) {
      const safeUrl = sanitizeHttpUrl(r.url);
      if (safeUrl && !seen.has(safeUrl)) {
        seen.add(safeUrl);
        sources.push({
          title: r.title?.trim() || new URL(safeUrl).hostname,
          url: safeUrl,
          snippet: typeof r.content === 'string' ? r.content.trim().slice(0, 360) : undefined,
        });
      }
    }

    if (sources.length === 0) {
      return {
        sources: [],
        status: 'no_results',
        diagnostic: `Tavily returned no valid accommodation results for ${req.destination}.`,
      };
    }

    return {
      sources,
      status: 'ok',
      diagnostic: `Retrieved ${sources.length} live accommodation source(s) from Tavily Search API.`,
    };
  } catch (err) {
    return {
      sources: [],
      status: 'network_error',
      diagnostic:
        err instanceof Error && err.name === 'AbortError'
          ? 'Tavily search request timed out.'
          : err instanceof Error
            ? `Tavily search error: ${err.message}`
            : 'Network error calling Tavily API.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function runHotelResearchAgent(
  req: ParsedTravelRequest,
  allocation: BudgetAllocationTarget
): Promise<HotelResearchResult> {
  const ai = getAiClient();
  const nights = Math.max(1, req.durationDays - 1);
  const roomsNeeded = Math.max(1, Math.ceil(req.travelers / 2));
  const floorNightly = minNightlyRoomCost(req);
  const targetNightlyBudget = Math.max(
    floorNightly,
    Math.round(allocation.accommodation / nights / roomsNeeded)
  );

  const tavily = await tryTavilyHotels(req, targetNightlyBudget);
  let groundedSummary = '';
  let sources: WebSource[] = tavily.sources;
  let sourceType: HotelResearchResult['sourceType'] =
    tavily.status === 'ok' ? 'live_tavily' : 'estimated_fallback';
  let apiDiagnostic = tavily.diagnostic;

  if (tavily.status !== 'ok' && Date.now() >= searchGroundingBlockedUntil) {
    try {
      const searchPromise = ai.interactions.create({
        model: MODEL_NAME,
        input: `Search for 4 affordable well-reviewed hotels or homestays in ${req.destination}, ${req.country} for ${req.travelers} traveler(s) from ${req.startDate} to ${req.endDate}, targeting around ${req.currencySymbol}${targetNightlyBudget}/room/night.`,
        tools: [{ type: 'google_search' }],
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      searchPromise.catch(() => {
        searchGroundingBlockedUntil = Date.now() + 10 * 60 * 1000;
      });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('SEARCH_TIMEOUT')), 7000)
      );
      const searchInteraction = await Promise.race([searchPromise, timeoutPromise]);
      groundedSummary = searchInteraction.output_text ?? '';
      const cited = extractCitationsFromInteraction(searchInteraction);
      if (cited.length > 0) {
        sources = cited;
        sourceType = 'live_web_search';
        apiDiagnostic = `${tavily.diagnostic} Used live Google Search grounding (${cited.length} citation(s)).`;
      } else {
        apiDiagnostic = `${tavily.diagnostic} Live web search returned no citation links.`;
      }
    } catch (err) {
      if (isNonRetryableError(err)) {
        searchGroundingBlockedUntil = Date.now() + 10 * 60 * 1000;
        apiDiagnostic = `${tavily.diagnostic} Gemini web search grounding is quota-limited; showing clearly labeled estimates.`;
      } else {
        searchGroundingBlockedUntil = Date.now() + 60 * 1000;
        apiDiagnostic = `${tavily.diagnostic} Web search grounding timed out; showing clearly labeled estimates.`;
      }
      groundedSummary = '';
      sourceType = 'estimated_fallback';
    }
  } else if (tavily.status !== 'ok') {
    apiDiagnostic = `${tavily.diagnostic} Web search grounding paused temporarily after prior quota/timeout error; showing clearly labeled estimates.`;
  }

  const tavilyContextBlock =
    tavily.status === 'ok'
      ? sources
          .map((s, i) => `${i + 1}. ${s.title}\n   URL: ${s.url}${s.snippet ? `\n   Excerpt: ${s.snippet}` : ''}`)
          .join('\n')
      : '';

  const structuredPrompt = `
Recommend 4 REAL accommodations in ${req.destination}, ${req.state ? req.state + ', ' : ''}${req.country}:
- Stay: ${req.startDate} to ${req.endDate} (${nights} night(s), ${roomsNeeded} room(s) for ${req.travelers} travelers)
- Accommodation preference: ${req.accommodationPreference}
- Target nightly budget per room: ~${req.currencySymbol}${targetNightlyBudget} ${req.currency} (minimum realistic market rate in ${req.country}: ~${req.currencySymbol}${floorNightly})
- Trip preferences: ${req.preferences.join(', ')}

${tavilyContextBlock ? `Live Tavily Search Results:\n${tavilyContextBlock}\n` : ''}
${groundedSummary ? `Live Web Search Context:\n${groundedSummary.slice(0, 3000)}\n` : ''}

Instructions:
- Always include at least 1 ultra-budget guesthouse/homestay/hostel option (family-appropriate if family trip) priced realistically for ${req.country}.
- Do NOT invent unrealistically cheap prices below market rates for expensive cities like Singapore, London, Paris, or Tokyo.
- Attach sourceUrl ONLY if it matches an exact URL from the Live Tavily or Search Results above.
- Include approximate lat/lng near ${req.destination}.
`;

  const structured = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL_NAME,
      input: structuredPrompt,
      system_instruction:
        'You are the Hotel Research Agent inside TripMate AI. Output realistic accommodation options strictly as JSON and never fabricate source URLs or fake availability.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            hotels: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  area: { type: 'string' },
                  tier: { type: 'string' },
                  pricePerNight: { type: 'number' },
                  ratingNote: { type: 'string' },
                  whyRecommended: { type: 'string' },
                  amenities: { type: 'array', items: { type: 'string' } },
                  sourceUrl: { type: 'string' },
                  sourceTitle: { type: 'string' },
                  lat: { type: 'number' },
                  lng: { type: 'number' },
                },
                required: ['name', 'area', 'tier', 'pricePerNight', 'ratingNote', 'whyRecommended', 'amenities'],
              },
            },
          },
          required: ['hotels'],
        },
      },
    })
  );

  const parsed = safeJsonParse<{ hotels?: Array<Omit<HotelRecommendation, 'totalEstimatedStayCost'>> }>(
    structured.output_text,
    {}
  );

  const sourceByUrl = new Map<string, WebSource>();
  for (const s of sources) {
    const norm = sanitizeHttpUrl(s.url);
    if (norm) sourceByUrl.set(norm, s);
  }

  const hotels: HotelRecommendation[] = (parsed.hotels ?? []).slice(0, 4).map((h) => {
    // Enforce realistic minimum floor so optimizer never hallucinates impossible rates
    const perNight = Math.max(floorNightly, clampNumber(h.pricePerNight, 300, 250000, targetNightlyBudget));
    const normCandidate = sanitizeHttpUrl(h.sourceUrl);
    const matched = normCandidate ? sourceByUrl.get(normCandidate) : undefined;
    let lat = typeof h.lat === 'number' && Number.isFinite(h.lat) && Math.abs(h.lat) <= 90 ? h.lat : undefined;
    let lng = typeof h.lng === 'number' && Number.isFinite(h.lng) && Math.abs(h.lng) <= 180 ? h.lng : undefined;
    if (lat !== undefined && lng !== undefined && req.destinationCoords) {
      if (haversineDistanceKm(req.destinationCoords.lat, req.destinationCoords.lng, lat, lng) > 200) {
        lat = undefined;
        lng = undefined;
      }
    }
    return {
      ...h,
      pricePerNight: perNight,
      totalEstimatedStayCost: perNight * nights * roomsNeeded,
      amenities: (h.amenities ?? []).slice(0, 4),
      sourceUrl: matched?.url,
      sourceTitle: matched ? h.sourceTitle || matched.title : undefined,
      sourceSnippet: matched?.snippet,
      isLiveSource: Boolean(matched),
      priceIsEstimate: true,
      lat,
      lng,
    };
  });

  const sourceLabel =
    sourceType === 'live_tavily'
      ? 'Live Tavily Search API'
      : sourceType === 'live_web_search'
        ? 'Live Web Search Grounding'
        : 'AI Planning Estimate (No Live Search)';

  const disclaimer =
    sourceType === 'live_tavily'
      ? 'Accommodation sources and snippets retrieved live via Tavily API. Nightly prices are estimates unless stated in the source link—verify availability before booking.'
      : sourceType === 'live_web_search'
        ? 'Hotel research grounded with live web search citations. Nightly rates are approximate planning estimates.'
        : 'Live Tavily or web search results were unavailable. Accommodations and nightly rates below are planning estimates only—verify availability before booking.';

  return {
    sourceType,
    sourceLabel,
    disclaimer,
    apiDiagnostic,
    targetNightlyBudget,
    roomsNeeded,
    nights,
    hotels,
    sources,
  };
}

/* ---------- Agent 5: Itinerary Planning Agent (Budget-Aware) ---------- */
export async function runItineraryAgent(
  req: ParsedTravelRequest,
  destResearch: DestinationResearchResult,
  hotels: HotelResearchResult,
  allocation: BudgetAllocationTarget
): Promise<ItineraryResult> {
  const ai = getAiClient();
  const topAreas = hotels.hotels.map((h) => h.area).slice(0, 2).join(', ');
  const attractionList = destResearch.attractions
    .map((a) => `- ${a.name} (${a.area}, ${a.category}, ${a.entryFeeLabel})`)
    .join('\n');

  const prompt = `
Create a BUDGET-AWARE, geographically grouped ${req.durationDays}-day itinerary strictly inside ${req.destination}, ${req.country}.
- Dates: ${req.startDate} to ${req.endDate}
- Travelers: ${req.travelers} (${req.tripType})
- Food preference: ${req.foodPreference}
- Preferences: ${req.preferences.join(', ')}
- Hard Total Trip Budget: ${req.currencySymbol}${req.budgetAmount} ${req.currency}
  * Target cap for Tourist Attraction entry fees across whole trip: ${req.currencySymbol}${allocation.attractions}
  * Target cap for Optional Paid Activities across whole trip: ${req.currencySymbol}${allocation.activities}
- Suggested accommodation zones: ${topAreas || req.destination}
- Verified Attractions to use (do NOT add random unrelated destinations):
${attractionList || `Use well-known real attractions inside ${req.destination}.`}

CRITICAL RULES:
- Generate EXACTLY ${req.durationDays} day entries (dayNumber 1..${req.durationDays}).
- Each day must have exactly 3 blocks: Morning, Afternoon, Evening.
- Group nearby attractions in the same zone on the same day to minimize travel time and cost.
- Include realistic transitFromPrevious (e.g. "Est. 20 min by scooter/cab") and transportSuggestion for each day.
- Include 2 recommended restaurants per day matching "${req.foodPreference}".
- NO DOUBLE COUNTING:
  * Set costCategory to "free" and estimatedCost = 0 for beaches, public parks, viewpoints, temples, walking tours, markets, and meals.
  * Set costCategory to "attraction" for entry tickets only (group total for ${req.travelers} pax).
  * Set costCategory to "activity" and isOptionalPaidActivity = true for paid cruises, water sports, guided tours, or theme parks.
`;

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction:
        'You are the Budget-Aware Itinerary Planning Agent inside TripMate AI. Group nearby attractions logically, stick to the target destination and duration, and keep entry/activity costs clearly separated from food and transit.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            pacingNote: { type: 'string' },
            days: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  dayNumber: { type: 'integer' },
                  theme: { type: 'string' },
                  areaFocus: { type: 'string' },
                  transportSuggestion: { type: 'string' },
                  blocks: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        timeOfDay: { type: 'string', enum: ['Morning', 'Afternoon', 'Evening'] },
                        title: { type: 'string' },
                        description: { type: 'string' },
                        locationArea: { type: 'string' },
                        transitFromPrevious: { type: 'string' },
                        isOptionalPaidActivity: { type: 'boolean' },
                        costCategory: { type: 'string', enum: ['attraction', 'activity', 'free'] },
                        estimatedCost: { type: 'number' },
                        tip: { type: 'string' },
                      },
                      required: ['timeOfDay', 'title', 'description', 'costCategory', 'estimatedCost'],
                    },
                  },
                  recommendedRestaurants: { type: 'array', items: { type: 'string' } },
                },
                required: ['dayNumber', 'theme', 'areaFocus', 'transportSuggestion', 'blocks', 'recommendedRestaurants'],
              },
            },
          },
          required: ['pacingNote', 'days'],
        },
      },
    })
  );

  const parsed = safeJsonParse<Partial<ItineraryResult>>(interaction.output_text, {});
  const days = (parsed.days ?? []).slice(0, req.durationDays).map((day, idx) => ({
    ...day,
    dayNumber: idx + 1,
    transportSuggestion: day.transportSuggestion || destResearch.localTransportTip,
    blocks: (day.blocks ?? []).slice(0, 3).map((b) => ({
      ...b,
      costCategory: b.costCategory || 'free',
      estimatedCost: b.costCategory === 'free' ? 0 : clampNumber(b.estimatedCost, 0, 500000, 0),
      isOptionalPaidActivity: Boolean(b.isOptionalPaidActivity || b.costCategory === 'activity'),
    })),
    recommendedRestaurants: (day.recommendedRestaurants ?? []).slice(0, 3),
  }));

  const attractions: AttractionItem[] = destResearch.attractions.slice(0, 6).map((a) => ({
    name: a.name,
    category: a.category,
    bestTime: a.bestTime,
    estimatedEntryFee: a.entryFeeLabel,
    reason: a.description,
  }));

  return {
    pacingNote:
      parsed.pacingNote ||
      `Geographically grouped ${req.durationDays}-day itinerary keeping travel time and daily spending low.`,
    days,
    attractions,
  };
}

/* ---------- Agent 6: Strict Budget Optimization Agent ---------- */
function isFoodOrTransitBlock(title: string, description: string): boolean {
  const combined = `${title} ${description}`.toLowerCase();
  return /\b(breakfast|lunch|dinner|brunch|meal|restaurant|cafe|dining|shack|flight|airport transfer|check[- ]?in|check[- ]?out|train|bus|taxi|cab drive)\b/.test(
    combined
  );
}

export async function runBudgetOptimizationAgent(
  req: ParsedTravelRequest,
  flights: FlightResearchResult,
  hotels: HotelResearchResult,
  itinerary: ItineraryResult,
  allocation: BudgetAllocationTarget
): Promise<BudgetEstimationResult> {
  const nights = Math.max(1, req.durationDays - 1);
  const roomsNeeded = Math.max(1, Math.ceil(req.travelers / 2));
  const sym = req.currencySymbol;
  const minFoodDaily = minDailyFoodPerPerson(req);
  const minRoomRate = minNightlyRoomCost(req);

  // 1. Gather ALL real/estimated intercity transport choices
  const pricedFlights = flights.options
    .filter((f) => f.estimatedTotalPrice > 0)
    .sort((a, b) => a.estimatedTotalPrice - b.estimatedTotalPrice);
  const cheapestFlight = pricedFlights[0];

  const pricedGround = [...flights.groundAlternatives]
    .filter((g) => g.estimatedTotalPrice > 0)
    .sort((a, b) => a.estimatedTotalPrice - b.estimatedTotalPrice);
  const cheapestGround = pricedGround[0];

  // Respect explicit user preference when feasible; otherwise evaluate optimizer switch
  const initialFlightCost = cheapestFlight?.estimatedTotalPrice ?? 0;
  const initialGroundCost = cheapestGround?.estimatedTotalPrice ?? 0;

  let selectedTransportMode: BudgetEstimationResult['selectedTransportMode'] = 'flight';
  let selectedTransportLabel = cheapestFlight
    ? `${cheapestFlight.airline} Round-Trip (est.)`
    : 'Estimated Round-Trip Intercity Travel';
  let transportation =
    initialFlightCost > 0
      ? initialFlightCost
      : fromInr(req.isInternational ? 22000 : 4500, req.currency) * req.travelers;

  if (
    !req.isInternational &&
    (req.preferredTravelMode === 'train' || req.preferredTravelMode === 'bus') &&
    pricedGround.length > 0
  ) {
    const preferredMatch = pricedGround.find((g) => g.mode === req.preferredTravelMode) || cheapestGround;
    transportation = preferredMatch.estimatedTotalPrice;
    selectedTransportMode = preferredMatch.mode;
    selectedTransportLabel = `${preferredMatch.label} (${preferredMatch.providerHint})`;
  }

  // 2. Gather hotel choices (standard room count vs single family/homestay consolidation)
  const pricedHotels = [...hotels.hotels]
    .filter((h) => h.totalEstimatedStayCost > 0)
    .sort((a, b) => a.totalEstimatedStayCost - b.totalEstimatedStayCost);
  const cheapestHotel = pricedHotels[0];
  let selectedHotelName = cheapestHotel ? cheapestHotel.name : 'Budget Accommodation (est.)';
  let roomsUsed = roomsNeeded;
  let accommodation = cheapestHotel ? cheapestHotel.totalEstimatedStayCost : minRoomRate * nights * roomsNeeded;

  // 3. Separate Tourist Attraction entry fees vs Optional Paid Activities (strict zero double-counting)
  let attractionFees = 0;
  const paidOptionalActivities: Array<{ title: string; cost: number }> = [];
  let excludedDuplicateBlocks = 0;

  for (const day of itinerary.days) {
    for (const block of day.blocks) {
      const cost = Math.max(0, Math.round(Number(block.estimatedCost) || 0));
      if (cost <= 0 || block.costCategory === 'free') continue;
      if (isFoodOrTransitBlock(block.title, block.description)) {
        excludedDuplicateBlocks += 1;
        continue;
      }
      if (block.costCategory === 'activity' || block.isOptionalPaidActivity) {
        paidOptionalActivities.push({ title: `Day ${day.dayNumber}: ${block.title}`, cost });
      } else {
        attractionFees += cost;
      }
    }
  }

  let activitiesCost = paidOptionalActivities.reduce((sum, a) => sum + a.cost, 0);

  // 4. Compute realistic baseline food and local transit
  const tripTypeLower = (req.tripType || '').toLowerCase();
  const isBudgetStyle = tripTypeLower.includes('budget') || req.budgetAmount / Math.max(1, req.travelers * req.durationDays) <= fromInr(2000, req.currency);
  const isComfortStyle = tripTypeLower.includes('comfort') || tripTypeLower.includes('luxury');

  const standardFoodPerDay = req.country.toLowerCase() === 'india'
    ? fromInr(isBudgetStyle ? 450 : isComfortStyle ? 950 : 650, req.currency)
    : Math.round(minFoodDaily * (isBudgetStyle ? 1.15 : isComfortStyle ? 2.0 : 1.45));
  let food = standardFoodPerDay * req.travelers * req.durationDays;

  const baseLocalTransitDaily = req.country.toLowerCase() === 'india'
    ? fromInr(isBudgetStyle ? 500 : 850, req.currency)
    : fromInr(900, req.currency);
  let localTransit = baseLocalTransitDaily * req.durationDays;

  const calcTotalWithReserve = (reserveRate: number) => {
    const sub = transportation + accommodation + food + localTransit + attractionFees + activitiesCost;
    const reserve = Math.round(sub * reserveRate);
    return { sub, reserve, total: sub + reserve };
  };

  let reserveRate = 0.06;
  let { sub: subtotal, reserve: contingencyAmount, total: estimatedTotal } = calcTotalWithReserve(reserveRate);

  const optimizationLog: string[] = [];
  const excludedOptionalActivities: string[] = [];
  const affordableAlternatives: AffordableAlternative[] = [];

  const initialTotal = estimatedTotal;

  // --- STRICT HARD-BUDGET OPTIMIZATION LOOP (NEVER fabricates fake discounts!) ---
  // Step 1: Switch domestic flight -> cheapest ground transport (train/bus) if over budget
  if (
    estimatedTotal > req.budgetAmount &&
    !req.isInternational &&
    selectedTransportMode === 'flight' &&
    cheapestGround &&
    initialGroundCost > 0 &&
    initialGroundCost < transportation
  ) {
    const saved = transportation - initialGroundCost;
    optimizationLog.push(
      `Switched intercity travel from ${selectedTransportLabel} (${sym}${transportation.toLocaleString('en-IN')}) to ${cheapestGround.label} (${sym}${initialGroundCost.toLocaleString('en-IN')}), saving ${sym}${saved.toLocaleString('en-IN')}.`
    );
    transportation = initialGroundCost;
    selectedTransportMode = cheapestGround.mode;
    selectedTransportLabel = `${cheapestGround.label} (${cheapestGround.providerHint})`;
    ({ sub: subtotal, reserve: contingencyAmount, total: estimatedTotal } = calcTotalWithReserve(reserveRate));
  }

  // Step 2: Consolidate to 1 family room / homestay if multiple rooms push trip over budget
  if (estimatedTotal > req.budgetAmount && roomsUsed > 1) {
    const singleFamilyRoomRate = Math.max(
      minRoomRate,
      Math.round((cheapestHotel?.pricePerNight ?? minRoomRate) * 1.25)
    );
    const candidateStay = singleFamilyRoomRate * nights;
    if (candidateStay < accommodation) {
      const saved = accommodation - candidateStay;
      optimizationLog.push(
        `Consolidated lodging from ${roomsUsed} separate rooms (${sym}${accommodation.toLocaleString('en-IN')}) to 1 family room/homestay at ~${sym}${singleFamilyRoomRate.toLocaleString('en-IN')}/night (${sym}${candidateStay.toLocaleString('en-IN')}), saving ${sym}${saved.toLocaleString('en-IN')}.`
      );
      accommodation = candidateStay;
      roomsUsed = 1;
      selectedHotelName = cheapestHotel
        ? `${cheapestHotel.name} (1 family room est.)`
        : 'Budget Family Room / Homestay (est.)';
      ({ sub: subtotal, reserve: contingencyAmount, total: estimatedTotal } = calcTotalWithReserve(reserveRate));
    }
  }

  // Step 3: Remove optional paid activities (highest cost first) until within budget
  if (estimatedTotal > req.budgetAmount && paidOptionalActivities.length > 0) {
    const sortedPaid = [...paidOptionalActivities].sort((a, b) => b.cost - a.cost);
    for (const act of sortedPaid) {
      if (estimatedTotal <= req.budgetAmount) break;
      activitiesCost = Math.max(0, activitiesCost - act.cost);
      excludedOptionalActivities.push(`${act.title} (${sym}${act.cost.toLocaleString('en-IN')})`);
      optimizationLog.push(
        `Replaced optional paid activity "${act.title}" with free sightseeing, saving ${sym}${act.cost.toLocaleString('en-IN')}.`
      );
      ({ sub: subtotal, reserve: contingencyAmount, total: estimatedTotal } = calcTotalWithReserve(reserveRate));
    }
  }

  // Step 4: Tune Food & Dining down ONLY to realistic local-eatery floor (never below real floor)
  const floorFoodTotal = minFoodDaily * req.travelers * req.durationDays;
  if (estimatedTotal > req.budgetAmount && food > floorFoodTotal) {
    const saved = food - floorFoodTotal;
    optimizationLog.push(
      `Adjusted dining estimate from mid-range restaurants (${sym}${food.toLocaleString('en-IN')}) to local budget eateries/thalis (${sym}${floorFoodTotal.toLocaleString('en-IN')}), saving ${sym}${saved.toLocaleString('en-IN')}.`
    );
    food = floorFoodTotal;
    ({ sub: subtotal, reserve: contingencyAmount, total: estimatedTotal } = calcTotalWithReserve(reserveRate));
  }

  // Step 5: Switch Local Transit to public buses/shared auto floor if still over budget
  const floorTransitTotal = Math.round(fromInr(req.country.toLowerCase() === 'india' ? 300 : 500, req.currency) * req.durationDays);
  if (estimatedTotal > req.budgetAmount && localTransit > floorTransitTotal) {
    const saved = localTransit - floorTransitTotal;
    optimizationLog.push(
      `Switched local transit estimate to public buses/shared rides (${sym}${floorTransitTotal.toLocaleString('en-IN')}), saving ${sym}${saved.toLocaleString('en-IN')}.`
    );
    localTransit = floorTransitTotal;
    ({ sub: subtotal, reserve: contingencyAmount, total: estimatedTotal } = calcTotalWithReserve(reserveRate));
  }

  // Step 6: Trim contingency buffer within hard cap (keep at least 3% if feasible, down to 0% headroom only if subtotal <= budget)
  if (estimatedTotal > req.budgetAmount && subtotal <= req.budgetAmount) {
    const allowedReserve = req.budgetAmount - subtotal;
    contingencyAmount = allowedReserve;
    estimatedTotal = subtotal + contingencyAmount;
    optimizationLog.push(
      `Capped Other & Contingency reserve at ${sym}${allowedReserve.toLocaleString('en-IN')} so total stays strictly within the ${sym}${req.budgetAmount.toLocaleString('en-IN')} hard budget.`
    );
  }

  if (initialTotal > req.budgetAmount && estimatedTotal <= req.budgetAmount) {
    optimizationLog.unshift(
      `Initial proposed cost (${sym}${initialTotal.toLocaleString('en-IN')}) exceeded your hard budget (${sym}${req.budgetAmount.toLocaleString('en-IN')}); optimizer applied realistic cost reductions to bring the plan within budget.`
    );
  }

  const remainingBalance = req.budgetAmount - estimatedTotal;
  const isFeasible = estimatedTotal <= req.budgetAmount;
  const status: BudgetEstimationResult['status'] = !isFeasible
    ? 'over_budget'
    : remainingBalance < req.budgetAmount * 0.08
      ? 'tight_budget'
      : 'within_budget';

  const statusLabel = !isFeasible
    ? 'Over Hard Budget (Feasible Plan Not Found)'
    : status === 'tight_budget'
      ? 'Within Budget (Tight Margin)'
      : 'Within Hard Budget';

  let infeasibilityReason: string | undefined;
  if (!isFeasible) {
    const shortfall = Math.abs(remainingBalance);
    infeasibilityReason = `Even after switching to the most economical realistic transport, budget accommodation (${roomsUsed} room(s) for ${nights} nights), local eateries, and free sightseeing, the minimum realistic cost for ${req.travelers} traveler(s) over ${req.durationDays} days in ${req.destination} (${req.country}) is ${sym}${estimatedTotal.toLocaleString('en-IN')} — ${sym}${shortfall.toLocaleString('en-IN')} above your hard maximum budget of ${sym}${req.budgetAmount.toLocaleString('en-IN')}. We do not fabricate lower costs.`;

    const shorterDays = Math.max(2, Math.floor(req.durationDays * 0.6));
    affordableAlternatives.push(
      {
        title: `Shorten trip from ${req.durationDays} days to ${shorterDays} days`,
        category: 'Duration',
        estimatedSavings: Math.round(((accommodation + food + localTransit) / req.durationDays) * (req.durationDays - shorterDays)),
        details: 'Trimming nights and daily expenses is the fastest way to keep the same destination affordable.',
      },
      {
        title: `Plan with a realistic budget of ~${sym}${Math.ceil(estimatedTotal / 1000) * 1000}`,
        category: 'Budget Target',
        estimatedSavings: 0,
        details: `Adding ${sym}${shortfall.toLocaleString('en-IN')} covers minimum round-trip travel, stay, and daily meals without skipping necessities.`,
      }
    );
    if (req.isInternational) {
      affordableAlternatives.push({
        title: 'Choose a closer domestic destination instead',
        category: 'Destination',
        estimatedSavings: Math.round(transportation * 0.65),
        details: 'International airfare and higher daily living expenses dominate this shortfall; rail-accessible domestic destinations fit far more comfortably.',
      });
    }
    if (req.travelers > 2) {
      affordableAlternatives.push({
        title: 'Travel with fewer participants or split a shared group stay',
        category: 'Group Size',
        estimatedSavings: Math.round(estimatedTotal * 0.3),
        details: `Reducing group size lowers round-trip ticket multiplication and per-person food totals.`,
      });
    }
  } else {
    affordableAlternatives.push(
      {
        title: 'Book transport early to lock lower fares',
        category: 'Transportation',
        estimatedSavings: Math.round(transportation * 0.15),
        details: 'Booking train/flight tickets 4–6 weeks prior helps preserve your remaining contingency buffer.',
      },
      {
        title: 'Prefer free public viewpoints and heritage walks',
        category: 'Activities',
        estimatedSavings: Math.round(activitiesCost * 0.5),
        details: 'Optional paid activities can be skipped anytime to grow your remaining balance.',
      }
    );
  }

  const rawLines: Array<{
    category: BudgetLineItem['category'];
    description: string;
    estimatedAmount: number;
    basisType: BudgetLineItem['basisType'];
  }> = [
    {
      category: 'Transportation',
      description: `${selectedTransportLabel} · Round-trip for ${req.travelers} pax`,
      estimatedAmount: transportation,
      basisType:
        selectedTransportMode === 'flight'
          ? cheapestFlight
            ? 'matched_flight'
            : 'ai_estimate'
          : 'matched_ground',
    },
    {
      category: 'Accommodation',
      description: `${selectedHotelName} · ${nights} night(s) × ${roomsUsed} room(s)`,
      estimatedAmount: accommodation,
      basisType: cheapestHotel ? 'matched_hotel' : 'ai_estimate',
    },
    {
      category: 'Food & Dining',
      description: `${req.foodPreference} meals · ${req.travelers} pax × ${req.durationDays} day(s)`,
      estimatedAmount: food,
      basisType: 'formula',
    },
    {
      category: 'Local Transportation',
      description: 'Transfers, local buses, shared rides, or rentals',
      estimatedAmount: localTransit,
      basisType: 'formula',
    },
    {
      category: 'Tourist Attractions',
      description: 'Entry tickets only (free beaches, parks & temples = ₹0)',
      estimatedAmount: attractionFees,
      basisType: 'activity_audit',
    },
    {
      category: 'Activities',
      description:
        excludedOptionalActivities.length > 0
          ? `Optional paid experiences (${excludedOptionalActivities.length} trimmed to fit budget)`
          : 'Optional paid tours and experiences only',
      estimatedAmount: activitiesCost,
      basisType: 'activity_audit',
    },
    {
      category: 'Other & Contingency',
      description: isFeasible
        ? 'Reserve included INSIDE your hard budget limit'
        : 'Minimum 6% reserve for incidental travel costs',
      estimatedAmount: contingencyAmount,
      basisType: 'formula',
    },
  ];

  const breakdown: BudgetLineItem[] = rawLines.map((line) => ({
    ...line,
    sharePercent: estimatedTotal > 0 ? Math.round((line.estimatedAmount / estimatedTotal) * 100) : 0,
  }));

  const exactSum = breakdown.reduce((s, item) => s + item.estimatedAmount, 0);
  const calculationAudit = `TOTAL BUDGET: ${sym}${req.budgetAmount.toLocaleString('en-IN')} · PLANNED COST: ${sym}${exactSum.toLocaleString('en-IN')} · REMAINING BALANCE: ${sym}${remainingBalance.toLocaleString('en-IN')} (${exactSum === estimatedTotal ? 'verified exact sum' : 'mismatch'}).`;

  const duplicateProtectionNote =
    excludedDuplicateBlocks > 0
      ? `Filtered ${excludedDuplicateBlocks} meal/transit block(s) out of Attractions & Activities to prevent double-counting.`
      : 'All 7 categories are strictly separated (round-trip transport, stay, food, local transit, entry fees, optional activities, and contingency).';

  return {
    currency: req.currency,
    currencySymbol: sym,
    userBudget: req.budgetAmount,
    subtotal,
    contingencyAmount,
    estimatedTotal,
    remainingBalance,
    estimatedPerPerson: Math.round(estimatedTotal / Math.max(1, req.travelers)),
    difference: remainingBalance,
    isFeasible,
    status,
    statusLabel,
    selectedTransportLabel,
    selectedTransportMode,
    selectedHotelName,
    roomsUsed,
    nightsUsed: nights,
    allocationTargets: allocation,
    optimizationLog,
    excludedOptionalActivities,
    infeasibilityReason,
    revisionCount: optimizationLog.length,
    breakdown,
    savingsTips:
      optimizationLog.length > 0
        ? optimizationLog.slice(0, 4)
        : ['Book transport and accommodations early to lock in these estimates.'],
    affordableAlternatives,
    calculationAudit,
    duplicateProtectionNote,
  };
}

/* ---------- Agent 7: Final Recommendation Agent (Strictly Budget-Validated) ---------- */
export async function runSynthesisAgent(
  req: ParsedTravelRequest,
  destResearch: DestinationResearchResult,
  flights: FlightResearchResult,
  hotels: HotelResearchResult,
  itinerary: ItineraryResult,
  budget: BudgetEstimationResult
): Promise<FinalRecommendationResult> {
  const ai = getAiClient();
  const sym = req.currencySymbol;

  const prompt = `
Synthesize the final recommendation strictly honoring the Budget Optimization Agent's validated result (DO NOT bypass or alter budget figures!).
- Trip: ${req.durationDays}-day trip from ${req.origin} to ${req.destination} (${req.country}) for ${req.travelers} traveler(s)
- Destination sources: ${destResearch.sourceLabel}
- Flight sources: ${flights.sourceLabel}
- Hotel sources: ${hotels.sourceLabel}
- Selected Transport: ${budget.selectedTransportLabel}
- Selected Stay: ${budget.selectedHotelName} (${budget.roomsUsed} room(s), ${budget.nightsUsed} night(s))
- TOTAL BUDGET: ${sym}${budget.userBudget}
- PLANNED COST: ${sym}${budget.estimatedTotal}
- REMAINING BALANCE: ${sym}${budget.remainingBalance}
- FEASIBLE UNDER HARD BUDGET: ${budget.isFeasible ? 'YES' : 'NO — explain honestly why and highlight alternatives!'}
${budget.infeasibilityReason ? `- Infeasibility reason: ${budget.infeasibilityReason}` : ''}
${budget.optimizationLog.length > 0 ? `- Optimizations applied:\n${budget.optimizationLog.map((l) => `  * ${l}`).join('\n')}` : ''}

Produce JSON with:
- headline: crisp 1-line title (reflecting whether budget was met or exceeded honestly; no emojis)
- executiveSummary: 2–3 sentences stating exact budget outcome and key plan highlights
- highlights: 4 concrete highlights from the actual destination/itinerary
- budgetVerdict: 1–2 honest sentences citing TOTAL BUDGET, PLANNED COST, and REMAINING BALANCE
- bookingPriorities: 3 ordered next steps
- packingAndTravelTips: 3 practical tips for ${req.destination}
- importantNotices: 2–3 transparent disclaimers covering live vs estimated data
`;

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction:
        'You are the Final Recommendation Agent inside TripMate AI. Never approve an over-budget trip as affordable and never change validated budget totals.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            executiveSummary: { type: 'string' },
            highlights: { type: 'array', items: { type: 'string' } },
            budgetVerdict: { type: 'string' },
            bookingPriorities: { type: 'array', items: { type: 'string' } },
            packingAndTravelTips: { type: 'array', items: { type: 'string' } },
            importantNotices: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'headline',
            'executiveSummary',
            'highlights',
            'budgetVerdict',
            'bookingPriorities',
            'packingAndTravelTips',
            'importantNotices',
          ],
        },
      },
    })
  );

  const parsed = safeJsonParse<Partial<FinalRecommendationResult>>(interaction.output_text, {});

  return {
    headline:
      parsed.headline ||
      (budget.isFeasible
        ? `${req.durationDays} Days in ${req.destination}: Budget-Validated Plan`
        : `${req.durationDays} Days in ${req.destination}: Exceeds Hard Budget`),
    executiveSummary:
      parsed.executiveSummary ||
      (budget.isFeasible
        ? `This ${req.durationDays}-day plan from ${req.origin} to ${req.destination} stays within your hard budget of ${sym}${budget.userBudget.toLocaleString('en-IN')} with ${sym}${budget.remainingBalance.toLocaleString('en-IN')} remaining.`
        : budget.infeasibilityReason || `Minimum realistic cost (${sym}${budget.estimatedTotal.toLocaleString('en-IN')}) exceeds your hard budget (${sym}${budget.userBudget.toLocaleString('en-IN')}).`),
    budgetValidated: budget.isFeasible,
    highlights: (parsed.highlights ?? []).slice(0, 4),
    budgetVerdict:
      parsed.budgetVerdict ||
      `TOTAL BUDGET: ${sym}${budget.userBudget.toLocaleString('en-IN')} · PLANNED COST: ${sym}${budget.estimatedTotal.toLocaleString('en-IN')} · REMAINING BALANCE: ${sym}${budget.remainingBalance.toLocaleString('en-IN')}.`,
    bookingPriorities: (parsed.bookingPriorities ?? []).slice(0, 4),
    packingAndTravelTips: (parsed.packingAndTravelTips ?? []).slice(0, 4),
    importantNotices:
      parsed.importantNotices && parsed.importantNotices.length > 0
        ? parsed.importantNotices.slice(0, 3)
        : [flights.disclaimer, hotels.disclaimer, destResearch.disclaimer],
  };
}

/* ---------- 7-Agent Orchestrator (LangGraph-style Shared-State Pipeline) ---------- */
export async function orchestrateTravelPlan(
  input: TravelFormInput,
  emit: (event: { type: string; [key: string]: unknown }) => void
): Promise<CompleteTravelPlan> {
  const sessionId = crypto.randomUUID();
  const agentLogs: AgentLogEntry[] = [];

  emit({ type: 'session', sessionId });

  const track = async <T>(
    agentId: AgentId,
    name: string,
    fn: () => Promise<T>,
    statusResolver?: (result: T) => { status: AgentLogEntry['status']; sourceNote?: string }
  ): Promise<T> => {
    const start = Date.now();
    emit({ type: 'agent_start', agentId, name });
    try {
      const result = await fn();
      const durationMs = Date.now() - start;
      const meta = statusResolver ? statusResolver(result) : { status: 'completed' as const };
      agentLogs.push({ id: agentId, name, status: meta.status, durationMs, sourceNote: meta.sourceNote });
      emit({
        type: 'agent_complete',
        agentId,
        name,
        durationMs,
        status: meta.status,
        sourceNote: meta.sourceNote,
        data: result,
      });
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Agent execution failed';
      agentLogs.push({ id: agentId, name, status: 'error', durationMs: Date.now() - start, errorMessage: message });
      emit({ type: 'agent_error', agentId, name, error: message });
      throw err;
    }
  };

  // Node 1: Travel Request Agent (+ real Nominatim geocoding)
  const request = await track(
    'request',
    'Travel Request Agent',
    () => runTravelRequestAgent(input),
    (res) => ({
      status: 'completed',
      sourceNote: `${res.origin} → ${res.destination}, ${res.country} · ${res.durationDays}d`,
    })
  );

  // Pre-compute budget allocation envelope BEFORE researching hotels & itinerary!
  const allocation = computeBudgetAllocation(request);

  // Nodes 2, 3, 4 run in parallel with isolated failure handling
  const [destinationResearch, flights, hotels] = await Promise.all([
    track(
      'destination',
      'Destination Research Agent',
      () => runDestinationResearchAgent(request),
      (res) => ({
        status: res.sourceType === 'ai_estimate' ? 'fallback' : 'completed',
        sourceNote: `${res.attractions.length} attractions · ${res.sourceLabel}`,
      })
    ),
    track(
      'flights',
      'Flight Research Agent',
      async () => {
        try {
          return await runFlightResearchAgent(request);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Flight lookup error';
          return {
            sourceType: 'unavailable_fallback' as const,
            sourceLabel: 'Unavailable · Fallback Active',
            disclaimer: 'Flight research could not complete due to an API error.',
            apiDiagnostic: msg,
            routeSummary: `${request.origin} (${request.originAirportHint}) → ${request.destination} (${request.destinationAirportHint})`,
            options: [],
            groundAlternatives: [],
            alternativeTransportNote: 'Verify transport directly with airlines or rail portals.',
          };
        }
      },
      (res) => ({
        status: res.sourceType === 'live_aviationstack' ? 'completed' : 'fallback',
        sourceNote: res.sourceLabel,
      })
    ),
    track(
      'hotels',
      'Hotel Research Agent',
      async () => {
        try {
          return await runHotelResearchAgent(request, allocation);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Hotel lookup error';
          return {
            sourceType: 'estimated_fallback' as const,
            sourceLabel: 'Unavailable · Fallback Active',
            disclaimer: 'Hotel research could not complete due to an API error.',
            apiDiagnostic: msg,
            targetNightlyBudget: Math.round(allocation.accommodation / Math.max(1, request.durationDays - 1)),
            roomsNeeded: Math.max(1, Math.ceil(request.travelers / 2)),
            nights: Math.max(1, request.durationDays - 1),
            hotels: [],
            sources: [],
          };
        }
      },
      (res) => ({
        status: res.sourceType === 'estimated_fallback' ? 'fallback' : 'completed',
        sourceNote: res.sourceLabel,
      })
    ),
  ]);

  // Node 5: Budget-Aware Itinerary Planning Agent
  const itinerary = await track(
    'itinerary',
    'Itinerary Planning Agent',
    () => runItineraryAgent(request, destinationResearch, hotels, allocation),
    (res) => ({
      status: 'completed',
      sourceNote: `${res.days.length} days grouped by area`,
    })
  );

  // Node 6: Strict Budget Optimization Agent (Hard Maximum Limit Enforcer)
  const budget = await track(
    'budget',
    'Budget Optimization Agent',
    () => runBudgetOptimizationAgent(request, flights, hotels, itinerary, allocation),
    (res) => ({
      status: res.isFeasible ? 'completed' : 'fallback',
      sourceNote: `${res.currencySymbol}${res.estimatedTotal.toLocaleString('en-IN')} / ${res.currencySymbol}${res.userBudget.toLocaleString('en-IN')} · ${res.statusLabel}`,
    })
  );

  // Node 7: Final Recommendation Agent (cannot bypass budget validation)
  const finalRecommendation = await track(
    'synthesis',
    'Final Recommendation Agent',
    () => runSynthesisAgent(request, destinationResearch, flights, hotels, itinerary, budget),
    (res) => ({
      status: res.budgetValidated ? 'completed' : 'fallback',
      sourceNote: res.budgetValidated ? 'Budget-validated plan ready' : 'Over-budget warning attached',
    })
  );

  const plan: CompleteTravelPlan = {
    sessionId,
    createdAt: new Date().toISOString(),
    originalInput: input,
    request,
    destinationResearch,
    flights,
    hotels,
    itinerary,
    budget,
    finalRecommendation,
    agentLogs,
  };

  emit({ type: 'complete', plan });
  return plan;
}

/* ---------- Partial Section Regeneration (Targeted Multi-Agent Update) ---------- */
export async function regeneratePlanSection(
  plan: CompleteTravelPlan,
  section: RegenerableSection,
  overrides: {
    budgetAmount?: number;
    accommodationPreference?: string;
    foodPreference?: string;
    preferences?: string[];
  }
): Promise<CompleteTravelPlan> {
  const updatedReq: ParsedTravelRequest = {
    ...plan.request,
    budgetAmount:
      typeof overrides.budgetAmount === 'number' && overrides.budgetAmount > 0
        ? Math.min(50000000, Math.round(overrides.budgetAmount))
        : plan.request.budgetAmount,
    accommodationPreference:
      typeof overrides.accommodationPreference === 'string' && overrides.accommodationPreference.trim()
        ? overrides.accommodationPreference.trim().slice(0, 80)
        : plan.request.accommodationPreference,
    foodPreference:
      typeof overrides.foodPreference === 'string' && overrides.foodPreference.trim()
        ? overrides.foodPreference.trim().slice(0, 80)
        : plan.request.foodPreference,
    preferences:
      Array.isArray(overrides.preferences) && overrides.preferences.length > 0
        ? overrides.preferences.slice(0, 8)
        : plan.request.preferences,
  };

  const allocation = computeBudgetAllocation(updatedReq);
  let hotels = plan.hotels;
  let itinerary = plan.itinerary;
  const agentLogs = [...plan.agentLogs];

  const recordLog = (id: AgentId, name: string, status: AgentLogEntry['status'], durationMs: number, sourceNote: string) => {
    const idx = agentLogs.findIndex((l) => l.id === id);
    const entry: AgentLogEntry = { id, name, status, durationMs, sourceNote };
    if (idx >= 0) agentLogs[idx] = entry;
    else agentLogs.push(entry);
  };

  if (section === 'hotels') {
    const start = Date.now();
    hotels = await runHotelResearchAgent(updatedReq, allocation);
    recordLog('hotels', 'Hotel Research Agent', hotels.sourceType === 'estimated_fallback' ? 'fallback' : 'completed', Date.now() - start, `Regenerated · ${hotels.sourceLabel}`);
  } else if (section === 'itinerary') {
    const start = Date.now();
    itinerary = await runItineraryAgent(updatedReq, plan.destinationResearch, hotels, allocation);
    recordLog('itinerary', 'Itinerary Planning Agent', 'completed', Date.now() - start, `Regenerated · ${itinerary.days.length} days`);
  }

  // Always re-run strict Budget Optimizer + Final Recommendation after any partial update
  const budgetStart = Date.now();
  const budget = await runBudgetOptimizationAgent(updatedReq, plan.flights, hotels, itinerary, allocation);
  recordLog(
    'budget',
    'Budget Optimization Agent',
    budget.isFeasible ? 'completed' : 'fallback',
    Date.now() - budgetStart,
    `Re-validated · ${budget.currencySymbol}${budget.estimatedTotal.toLocaleString('en-IN')} / ${budget.currencySymbol}${budget.userBudget.toLocaleString('en-IN')}`
  );

  const synthStart = Date.now();
  const finalRecommendation = await runSynthesisAgent(
    updatedReq,
    plan.destinationResearch,
    plan.flights,
    hotels,
    itinerary,
    budget
  );
  recordLog(
    'synthesis',
    'Final Recommendation Agent',
    finalRecommendation.budgetValidated ? 'completed' : 'fallback',
    Date.now() - synthStart,
    finalRecommendation.budgetValidated ? 'Re-synthesized & validated' : 'Over-budget warning attached'
  );

  return {
    ...plan,
    originalInput: {
      ...plan.originalInput,
      budgetAmount: updatedReq.budgetAmount,
      accommodationPreference: updatedReq.accommodationPreference,
      foodPreference: updatedReq.foodPreference,
      preferences: updatedReq.preferences,
    },
    request: updatedReq,
    hotels,
    itinerary,
    budget,
    finalRecommendation,
    agentLogs,
  };
}
