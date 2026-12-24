export type AgentId =
  | 'request'
  | 'destination'
  | 'flights'
  | 'hotels'
  | 'itinerary'
  | 'budget'
  | 'synthesis';

export type AgentStatus = 'idle' | 'running' | 'completed' | 'fallback' | 'error';

export type TravelMode = 'any' | 'flight' | 'train' | 'bus' | 'drive';

export interface TravelFormInput {
  naturalLanguagePrompt: string;
  origin: string;
  destination: string;
  country?: string;
  state?: string;
  city?: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  travelers: number;
  budgetAmount: number;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  preferredTravelMode?: TravelMode;
  accommodationPreference?: string;
  foodPreference?: string;
  preferences: string[];
  tripStyle: 'budget' | 'balanced' | 'comfort';
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface ParsedTravelRequest {
  origin: string;
  destination: string;
  country: string;
  state: string;
  city: string;
  isInternational: boolean;
  originAirportHint: string;
  destinationAirportHint: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  travelers: number;
  budgetAmount: number;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  currencySymbol: string;
  preferredTravelMode: TravelMode;
  accommodationPreference: string;
  foodPreference: string;
  tripType: string;
  preferences: string[];
  clarificationQuestions: string[];
  validationNotes: string[];
  summary: string;
  originCoords?: Coordinates;
  destinationCoords?: Coordinates;
  distanceKm?: number;
}

export interface DestinationAttraction {
  name: string;
  category: string;
  description: string;
  area: string;
  bestTime: string;
  estimatedEntryFee: number;
  entryFeeLabel: string;
  estimatedDuration: string;
  matchesPreferences: string[];
  lat?: number;
  lng?: number;
  sourceUrl?: string;
  sourceTitle?: string;
}

export interface RecommendedDestination {
  name: string;
  region: string;
  matchReason: string;
  bestFor: string;
  estimatedCostLevel: 'budget' | 'moderate' | 'higher';
  lat?: number;
  lng?: number;
}

export interface DestinationResearchResult {
  country: string;
  state: string;
  city: string;
  isRegionWideSearch?: boolean;
  regionSummary: string;
  bestSeasonNote: string;
  localTransportTip: string;
  destinationCoords?: Coordinates;
  originCoords?: Coordinates;
  distanceKm?: number;
  sourceType: 'live_nominatim_and_search' | 'live_nominatim_only' | 'ai_estimate';
  sourceLabel: string;
  disclaimer: string;
  recommendedDestinations?: RecommendedDestination[];
  attractions: DestinationAttraction[];
  experiences: string[];
  sources: WebSource[];
}

export interface FlightOption {
  airline: string;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  stops: string;
  estimatedPricePerPerson: number;
  estimatedTotalPrice: number;
  statusNote: string;
  isLiveData: boolean;
}

export interface GroundTransportOption {
  mode: 'train' | 'bus' | 'drive' | 'flight';
  label: string;
  providerHint: string;
  duration: string;
  estimatedPricePerPerson: number;
  estimatedTotalPrice: number;
  notes: string;
  isLiveData: boolean;
}

export interface FlightResearchResult {
  sourceType: 'live_aviationstack' | 'web_search_estimate' | 'unavailable_fallback';
  sourceLabel: string;
  disclaimer: string;
  apiDiagnostic?: string;
  routeSummary: string;
  options: FlightOption[];
  groundAlternatives: GroundTransportOption[];
  alternativeTransportNote: string;
}

export interface HotelRecommendation {
  name: string;
  area: string;
  tier: string;
  pricePerNight: number;
  totalEstimatedStayCost: number;
  ratingNote: string;
  whyRecommended: string;
  amenities: string[];
  sourceUrl?: string;
  sourceTitle?: string;
  sourceSnippet?: string;
  isLiveSource?: boolean;
  priceIsEstimate?: boolean;
  lat?: number;
  lng?: number;
}

export interface WebSource {
  title: string;
  url: string;
  snippet?: string;
}

export interface HotelResearchResult {
  sourceType: 'live_tavily' | 'live_web_search' | 'estimated_fallback';
  sourceLabel: string;
  disclaimer: string;
  apiDiagnostic?: string;
  targetNightlyBudget: number;
  roomsNeeded: number;
  nights: number;
  hotels: HotelRecommendation[];
  sources: WebSource[];
}

export interface ItineraryBlock {
  timeOfDay: 'Morning' | 'Afternoon' | 'Evening';
  title: string;
  description: string;
  locationArea?: string;
  transitFromPrevious?: string;
  isOptionalPaidActivity?: boolean;
  costCategory: 'attraction' | 'activity' | 'free';
  estimatedCost: number;
  tip?: string;
}

export interface ItineraryDay {
  dayNumber: number;
  theme: string;
  areaFocus: string;
  blocks: ItineraryBlock[];
  recommendedRestaurants: string[];
  transportSuggestion: string;
}

export interface AttractionItem {
  name: string;
  category: string;
  bestTime: string;
  estimatedEntryFee: string;
  reason: string;
}

export interface ItineraryResult {
  days: ItineraryDay[];
  attractions: AttractionItem[];
  pacingNote: string;
}

export type BudgetCategoryName =
  | 'Transportation'
  | 'Accommodation'
  | 'Food & Dining'
  | 'Local Transportation'
  | 'Tourist Attractions'
  | 'Activities'
  | 'Other & Contingency';

export interface BudgetLineItem {
  category: BudgetCategoryName;
  description: string;
  estimatedAmount: number;
  sharePercent: number;
  basisType?: 'matched_flight' | 'matched_ground' | 'matched_hotel' | 'activity_audit' | 'ai_estimate' | 'formula' | 'user_override';
}

export interface AffordableAlternative {
  title: string;
  category: string;
  estimatedSavings: number;
  details: string;
}

export interface BudgetAllocationTarget {
  transportation: number;
  accommodation: number;
  food: number;
  localTransport: number;
  attractions: number;
  activities: number;
  other: number;
}

export interface BudgetEstimationResult {
  currency: string;
  currencySymbol: string;
  userBudget: number;
  subtotal: number;
  contingencyAmount: number;
  estimatedTotal: number; // planned cost
  remainingBalance: number; // userBudget - estimatedTotal
  estimatedPerPerson: number;
  difference: number; // same as remainingBalance for compatibility
  isFeasible: boolean; // strictly true iff estimatedTotal <= userBudget
  status: 'within_budget' | 'tight_budget' | 'over_budget';
  statusLabel: string;
  selectedTransportLabel: string;
  selectedTransportMode: TravelMode | 'train' | 'bus' | 'flight';
  selectedHotelName: string;
  roomsUsed: number;
  nightsUsed: number;
  allocationTargets?: BudgetAllocationTarget;
  optimizationLog: string[];
  excludedOptionalActivities: string[];
  infeasibilityReason?: string;
  revisionCount?: number;
  breakdown: BudgetLineItem[];
  savingsTips: string[];
  affordableAlternatives: AffordableAlternative[];
  calculationAudit: string;
  duplicateProtectionNote: string;
}

export type RegenerableSection = 'itinerary' | 'hotels' | 'budget';

export interface FinalRecommendationResult {
  headline: string;
  executiveSummary: string;
  budgetValidated: boolean;
  highlights: string[];
  budgetVerdict: string;
  bookingPriorities: string[];
  packingAndTravelTips: string[];
  importantNotices: string[];
}

export interface AgentLogEntry {
  id: AgentId;
  name: string;
  status: AgentStatus;
  durationMs?: number;
  sourceNote?: string;
  errorMessage?: string;
}

export interface CompleteTravelPlan {
  sessionId: string;
  createdAt: string;
  originalInput: TravelFormInput;
  request: ParsedTravelRequest;
  destinationResearch: DestinationResearchResult;
  flights: FlightResearchResult;
  hotels: HotelResearchResult;
  itinerary: ItineraryResult;
  budget: BudgetEstimationResult;
  finalRecommendation: FinalRecommendationResult;
  agentLogs: AgentLogEntry[];
}

export type StreamEvent =
  | { type: 'session'; sessionId: string }
  | { type: 'agent_start'; agentId: AgentId; name: string }
  | { type: 'agent_complete'; agentId: AgentId; name: string; durationMs: number; status: AgentStatus; sourceNote?: string; data: unknown }
  | { type: 'agent_error'; agentId: AgentId; name: string; error: string }
  | { type: 'complete'; plan: CompleteTravelPlan }
  | { type: 'error'; message: string };
