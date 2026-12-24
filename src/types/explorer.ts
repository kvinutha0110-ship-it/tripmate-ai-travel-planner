export type ExplorerCategoryId =
  | 'hotels'
  | 'attractions'
  | 'restaurants'
  | 'beaches'
  | 'mountains'
  | 'historical'
  | 'temples'
  | 'adventure'
  | 'shopping'
  | 'transport'
  | 'natural'
  | 'saved';

export type ExplorerMapViewMode = 'world' | 'terrain' | 'satellite';
export type ExplorerRouteMode = 'driving' | 'walking' | 'cycling';

export interface ExplorerCategoryMeta {
  id: ExplorerCategoryId;
  label: string;
  shortLabel: string;
  color: string;
  bgTint: string;
  description: string;
}

export const EXPLORER_CATEGORIES: ExplorerCategoryMeta[] = [
  {
    id: 'hotels',
    label: 'Hotels & Resorts',
    shortLabel: 'Hotels',
    color: '#315C3B',
    bgTint: '#D8EEE5',
    description: 'Hotels, resorts, guesthouses, homestays & hostels',
  },
  {
    id: 'attractions',
    label: 'Tourist Attractions',
    shortLabel: 'Attractions',
    color: '#78966B',
    bgTint: '#EDF2ED',
    description: 'Landmarks, viewpoints, museums & sightseeing',
  },
  {
    id: 'restaurants',
    label: 'Restaurants & Cafes',
    shortLabel: 'Dining',
    color: '#A65D46',
    bgTint: '#F2C6B5',
    description: 'Local restaurants, cafes & eateries',
  },
  {
    id: 'beaches',
    label: 'Beaches',
    shortLabel: 'Beaches',
    color: '#3F7D96',
    bgTint: '#B9DDEB',
    description: 'Coastal beaches, bays & shorelines',
  },
  {
    id: 'mountains',
    label: 'Mountains & Hills',
    shortLabel: 'Mountains',
    color: '#4F6B57',
    bgTint: '#E2ECE4',
    description: 'Peaks, ridges, viewpoints & hill stations',
  },
  {
    id: 'historical',
    label: 'Historical Places',
    shortLabel: 'Historical',
    color: '#8D6C35',
    bgTint: '#F2E5C7',
    description: 'Forts, monuments, ruins & heritage sites',
  },
  {
    id: 'temples',
    label: 'Temples & Cultural',
    shortLabel: 'Cultural',
    color: '#9A6324',
    bgTint: '#F6E8CC',
    description: 'Temples, churches, mosques & cultural centers',
  },
  {
    id: 'adventure',
    label: 'Adventure Activities',
    shortLabel: 'Adventure',
    color: '#3B6E5C',
    bgTint: '#D6ECE4',
    description: 'Water sports, hiking, parks & outdoor thrills',
  },
  {
    id: 'shopping',
    label: 'Shopping Centres',
    shortLabel: 'Shopping',
    color: '#7C6C87',
    bgTint: '#EDE9F0',
    description: 'Markets, malls, bazaars & local crafts',
  },
  {
    id: 'transport',
    label: 'Airports & Rail',
    shortLabel: 'Transit',
    color: '#4C6D82',
    bgTint: '#DCEBF2',
    description: 'Airports, railway & major transit hubs',
  },
  {
    id: 'natural',
    label: 'Natural Attractions',
    shortLabel: 'Nature',
    color: '#3D734F',
    bgTint: '#D9EDE0',
    description: 'National parks, waterfalls, lakes & reserves',
  },
  {
    id: 'saved',
    label: 'Saved Places',
    shortLabel: 'Saved',
    color: '#B58932',
    bgTint: '#F5E8C4',
    description: 'Your bookmarked places & destinations',
  },
];

export const CATEGORY_MAP: Record<ExplorerCategoryId, ExplorerCategoryMeta> = EXPLORER_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ExplorerCategoryId, ExplorerCategoryMeta>
);

export interface ExplorerPlace {
  id: string; // Stable provider ID, e.g. "osm:node/123456"
  name: string;
  category: ExplorerCategoryId;
  subCategory: string;
  lat: number;
  lng: number;
  address: string;
  city?: string;
  state?: string;
  country?: string;
  rating: number | null; // Never fabricated
  ratingSource?: string;
  priceLevel?: string | null; // Only when explicitly sourced
  priceNote?: string | null;
  openingHours?: string | null;
  website?: string | null;
  phone?: string | null;
  stars?: number | null;
  facilities: string[];
  roomsNote?: string | null;
  bookingUrl?: string | null;
  wikipedia?: string | null;
  wikidata?: string | null;
  photoUrl: string | null;
  photoAttribution?: string | null;
  photoSourceUrl?: string | null;
  panoramaUrl: string | null;
  panoramaAttribution?: string | null;
  panoramaTitle?: string | null;
  description?: string | null;
  source: 'openstreetmap' | 'nominatim' | 'saved';
  distanceKm?: number;
}

export interface ExplorerRouteWaypoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface ExplorerRouteResult {
  mode: ExplorerRouteMode;
  distanceKm: number;
  durationMin: number;
  coordinates: Array<[number, number]>; // [lng, lat]
  waypoints: ExplorerRouteWaypoint[];
  sourceLabel: string;
}

export interface SavedExplorerRoute {
  id: string;
  name: string;
  createdAt: string;
  route: ExplorerRouteResult;
}

export interface ExplorerAiSearchResponse {
  query: string;
  summary: string;
  destination: {
    name: string;
    displayName?: string;
    category?: string;
    country: string;
    state: string;
    lat: number;
    lng: number;
  } | null;
  categories: ExplorerCategoryId[];
  budgetHint: 'budget' | 'moderate' | 'comfort' | null;
  tripDays: number | null;
  places: ExplorerPlace[];
  source: 'ai_and_osm' | 'osm_direct' | 'unavailable';
  notice?: string;
}
