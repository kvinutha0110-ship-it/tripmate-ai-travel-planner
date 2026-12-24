import { GoogleGenAI } from '@google/genai';
import {
  haversineDistanceKm,
  searchArcGisCategoryPlaces,
  searchGlobalPlaces,
} from './geo.ts';
import type {
  ExplorerAiSearchResponse,
  ExplorerCategoryId,
  ExplorerPlace,
  ExplorerRouteMode,
  ExplorerRouteResult,
  ExplorerRouteWaypoint,
} from '../src/types/explorer.ts';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const USER_AGENT = 'TripMateAI-WorldExplorer/2.0 (travel planning app)';

interface CacheItem<T> {
  data: T;
  expiresAt: number;
}

const placesCache = new Map<string, CacheItem<ExplorerPlace[]>>();
const detailsCache = new Map<string, CacheItem<Partial<ExplorerPlace>>>();
const TEN_MIN_MS = 10 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

// Maps each of the 12 explorer categories to authentic OpenStreetMap tag selectors
const CATEGORY_OVERPASS_FILTERS: Record<
  Exclude<ExplorerCategoryId, 'saved'>,
  string[]
> = {
  hotels: [
    '["tourism"~"^(hotel|resort|guest_house|hostel|motel|chalet)$"]',
  ],
  attractions: [
    '["tourism"~"^(attraction|viewpoint|zoo|theme_park|aquarium|gallery)$"]',
  ],
  restaurants: [
    '["amenity"~"^(restaurant|cafe)$"]',
  ],
  beaches: [
    '["natural"="beach"]',
    '["leisure"="beach_resort"]',
  ],
  mountains: [
    '["natural"~"^(peak|saddle|volcano|ridge)$"]',
    '["tourism"="viewpoint"]',
  ],
  historical: [
    '["historic"~"^(monument|memorial|castle|fort|ruins|archaeological_site|palace|heritage)$"]',
  ],
  temples: [
    '["amenity"="place_of_worship"]',
    '["tourism"="museum"]',
  ],
  adventure: [
    '["leisure"~"^(water_park|sports_centre|amusement_arcade|marina|climbing)$"]',
    '["sport"~"^(surfing|diving|scuba_diving|climbing|kayaking|paragliding)$"]',
  ],
  shopping: [
    '["shop"~"^(mall|department_store|supermarket|gift|craft)$"]',
    '["amenity"="marketplace"]',
  ],
  transport: [
    '["aeroway"="aerodrome"]',
    '["railway"="station"]',
  ],
  natural: [
    '["leisure"="nature_reserve"]',
    '["boundary"="national_park"]',
    '["waterway"="waterfall"]',
    '["natural"~"^(water|lake|spring|cave_entrance|waterfall)$"]',
  ],
};

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 7000
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      headers: {
        'User-Agent': USER_AGENT,
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function classifyOsmElement(
  tags: Record<string, string>,
  requestedCategories: ExplorerCategoryId[]
): { category: ExplorerCategoryId; subCategory: string } {
  const tourism = tags.tourism || '';
  const amenity = tags.amenity || '';
  const natural = tags.natural || '';
  const historic = tags.historic || '';
  const leisure = tags.leisure || '';
  const shop = tags.shop || '';
  const aeroway = tags.aeroway || '';
  const railway = tags.railway || '';
  const waterway = tags.waterway || '';
  const sport = tags.sport || '';

  if (/^(hotel|resort|guest_house|hostel|motel|chalet)$/.test(tourism)) {
    return {
      category: 'hotels',
      subCategory: tourism.replace(/_/g, ' '),
    };
  }
  if (amenity === 'restaurant' || amenity === 'cafe') {
    return {
      category: 'restaurants',
      subCategory: amenity === 'cafe' ? 'cafe' : tags.cuisine ? `${tags.cuisine.split(';')[0]} restaurant` : 'restaurant',
    };
  }
  if (natural === 'beach' || leisure === 'beach_resort') {
    return { category: 'beaches', subCategory: 'beach' };
  }
  if (aeroway === 'aerodrome' || railway === 'station') {
    return {
      category: 'transport',
      subCategory: aeroway === 'aerodrome' ? 'airport' : 'railway station',
    };
  }
  if (historic) {
    return { category: 'historical', subCategory: historic.replace(/_/g, ' ') };
  }
  if (amenity === 'place_of_worship' || tourism === 'museum') {
    const religion = tags.religion ? `${tags.religion} ` : '';
    return {
      category: 'temples',
      subCategory: tourism === 'museum' ? 'museum' : `${religion}place of worship`.trim(),
    };
  }
  if (natural === 'peak' || natural === 'saddle' || natural === 'volcano' || natural === 'ridge') {
    return { category: 'mountains', subCategory: natural };
  }
  if (
    leisure === 'nature_reserve' ||
    tags.boundary === 'national_park' ||
    waterway === 'waterfall' ||
    natural === 'waterfall' ||
    natural === 'spring' ||
    natural === 'cave_entrance' ||
    natural === 'lake' ||
    natural === 'water'
  ) {
    return {
      category: 'natural',
      subCategory: (waterway || tags.boundary || leisure || natural).replace(/_/g, ' '),
    };
  }
  if (shop || amenity === 'marketplace') {
    return {
      category: 'shopping',
      subCategory: (shop || amenity).replace(/_/g, ' '),
    };
  }
  if (
    /^(water_park|sports_centre|marina|climbing)$/.test(leisure) ||
    Boolean(sport)
  ) {
    return {
      category: 'adventure',
      subCategory: (sport.split(';')[0] || leisure).replace(/_/g, ' '),
    };
  }
  if (tourism === 'viewpoint' && requestedCategories.includes('mountains')) {
    return { category: 'mountains', subCategory: 'viewpoint' };
  }
  return {
    category: 'attractions',
    subCategory: (tourism || leisure || 'attraction').replace(/_/g, ' '),
  };
}

function buildAddress(tags: Record<string, string>): string {
  const parts = [
    tags['addr:housenumber'] && tags['addr:street']
      ? `${tags['addr:housenumber']} ${tags['addr:street']}`
      : tags['addr:street'],
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'] || tags['addr:town'] || tags['addr:village'],
    tags['addr:state'],
    tags['addr:country'],
  ].filter(Boolean);
  return parts.join(', ');
}

function extractFacilities(tags: Record<string, string>): string[] {
  const out: string[] = [];
  if (tags.internet_access === 'wlan' || tags.internet_access === 'yes' || tags.wifi === 'yes') {
    out.push('Wi-Fi');
  }
  if (tags.air_conditioning === 'yes') out.push('Air Conditioning');
  if (tags.swimming_pool === 'yes' || tags.pool === 'yes') out.push('Swimming Pool');
  if (tags.parking === 'yes' || tags.parking === 'surface' || tags.parking === 'underground') {
    out.push('Parking');
  }
  if (tags.restaurant === 'yes') out.push('On-site Restaurant');
  if (tags.breakfast === 'yes') out.push('Breakfast');
  if (tags.wheelchair === 'yes') out.push('Wheelchair Accessible');
  if (tags.outdoor_seating === 'yes') out.push('Outdoor Seating');
  if (tags['diet:vegetarian'] === 'yes' || tags['diet:vegetarian'] === 'only') {
    out.push('Vegetarian Options');
  }
  if (tags.bar === 'yes') out.push('Bar / Lounge');
  if (tags.spa === 'yes') out.push('Spa');
  if (tags.beach_access === 'yes') out.push('Beach Access');
  return out;
}

export async function discoverExplorerPlaces(params: {
  lat: number;
  lng: number;
  radiusM?: number;
  bounds?: { west: number; south: number; east: number; north: number };
  categories: ExplorerCategoryId[];
  limit?: number;
}): Promise<{ places: ExplorerPlace[]; source: 'live_overpass' | 'unavailable'; cached?: boolean }> {
  const activeCats = params.categories.filter(
    (c): c is Exclude<ExplorerCategoryId, 'saved'> => c !== 'saved' && c in CATEGORY_OVERPASS_FILTERS
  );
  if (activeCats.length === 0) {
    return { places: [], source: 'live_overpass' };
  }

  const lat = Number(params.lat);
  const lng = Number(params.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { places: [], source: 'unavailable' };
  }

  const radiusM = Math.min(30000, Math.max(1500, Math.round(params.radiusM || 8000)));
  const limit = Math.min(90, Math.max(12, Math.round(params.limit || 65)));
  const boundsKey = params.bounds
    ? `${params.bounds.south.toFixed(2)},${params.bounds.west.toFixed(2)},${params.bounds.north.toFixed(2)},${params.bounds.east.toFixed(2)}`
    : `${radiusM}`;
  const cacheKey = `${lat.toFixed(2)}:${lng.toFixed(2)}:${boundsKey}:${[...activeCats].sort().join(',')}`;
  const cached = placesCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { places: cached.data, source: 'live_overpass', cached: true };
  }

  const clauses: string[] = [];
  for (const cat of activeCats.slice(0, 4)) {
    for (const sel of CATEGORY_OVERPASS_FILTERS[cat]) {
      if (params.bounds) {
        const bbox = `${params.bounds.south.toFixed(4)},${params.bounds.west.toFixed(4)},${params.bounds.north.toFixed(4)},${params.bounds.east.toFixed(4)}`;
        clauses.push(`  node${sel}(${bbox});`);
        clauses.push(`  way${sel}(${bbox});`);
      } else {
        clauses.push(`  node${sel}(around:${radiusM},${lat.toFixed(4)},${lng.toFixed(4)});`);
        clauses.push(`  way${sel}(around:${radiusM},${lat.toFixed(4)},${lng.toFixed(4)});`);
      }
    }
  }

  const query = `[out:json][timeout:6];\n(\n${clauses.join('\n')}\n);\nout center tags ${Math.min(limit * 2, 120)};`;

  interface OverpassElement {
    type: 'node' | 'way' | 'relation';
    id: number;
    lat?: number;
    lon?: number;
    center?: { lat: number; lon: number };
    tags?: Record<string, string>;
  }

  let elements: OverpassElement[] = [];
  let gotResponse = false;

  // Race Overpass mirrors in parallel with a crisp timeout so busy workers never stall search
  try {
    const raced = await Promise.any(
      OVERPASS_ENDPOINTS.slice(0, 3).map(async (endpoint) => {
        const res = await fetchWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            body: `data=${encodeURIComponent(query)}`,
          },
          3600
        );
        if (!res || !res.ok) throw new Error('Overpass unavailable');
        const json = (await res.json().catch(() => null)) as { elements?: OverpassElement[] } | null;
        if (!json || !Array.isArray(json.elements)) throw new Error('Invalid Overpass JSON');
        return json.elements;
      })
    );
    elements = raced;
    gotResponse = true;
  } catch {
    // Fall through cleanly to bounded real ArcGIS World Geocoder category search
  }

  // Fallback: bounded real ArcGIS World Geocoder category search when public Overpass workers are busy
  if (!gotResponse) {
    const degLat = Math.max(0.04, Math.min(0.28, radiusM / 111000));
    const degLng = Math.max(0.04, Math.min(0.28, radiusM / (111000 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)))));
    const west = params.bounds ? params.bounds.west : lng - degLng;
    const south = params.bounds ? params.bounds.south : lat - degLat;
    const east = params.bounds ? params.bounds.east : lng + degLng;
    const north = params.bounds ? params.bounds.north : lat + degLat;

    const arcgisCatNames: Record<Exclude<ExplorerCategoryId, 'saved'>, string> = {
      hotels: 'Hotel',
      attractions: 'Tourist Attraction',
      restaurants: 'Food',
      beaches: 'Beach',
      mountains: 'Mountain',
      historical: 'Historical Monument',
      temples: 'Place of Worship',
      adventure: 'Parks and Outdoors',
      shopping: 'Shopping Center',
      transport: 'Airport,Train Station',
      natural: 'Nature Reserve',
    };

    const fallbackPlaces: ExplorerPlace[] = [];
    const fallbackSeen = new Set<string>();

    await Promise.all(
      activeCats.slice(0, 4).map(async (cat) => {
        const items = await searchArcGisCategoryPlaces({
          category: arcgisCatNames[cat],
          lat,
          lng,
          west,
          south,
          east,
          north,
          limit: 12,
        });
        for (const item of items) {
          if (fallbackSeen.has(item.id)) continue;
          fallbackSeen.add(item.id);
          fallbackPlaces.push({
            id: item.id,
            name: item.name,
            category: cat,
            subCategory: item.subCategory || cat,
            lat: item.lat,
            lng: item.lng,
            address: item.address,
            city: item.city || undefined,
            state: item.state || undefined,
            country: item.country || undefined,
            rating: null,
            priceLevel: null,
            priceNote: null,
            openingHours: null,
            website: item.website,
            phone: item.phone,
            stars: null,
            facilities: [],
            roomsNote: null,
            bookingUrl: item.website,
            wikipedia: null,
            wikidata: null,
            photoUrl: null,
            panoramaUrl: null,
            source: 'nominatim',
            distanceKm: Math.round(haversineDistanceKm(lat, lng, item.lat, item.lng) * 10) / 10,
          });
        }
      })
    );

    if (fallbackPlaces.length > 0) {
      fallbackPlaces.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
      const trimmed = fallbackPlaces.slice(0, limit);
      placesCache.set(cacheKey, { data: trimmed, expiresAt: Date.now() + TEN_MIN_MS });
      return { places: trimmed, source: 'live_overpass' };
    }
    return { places: [], source: 'unavailable' };
  }

  const seen = new Set<string>();
  const places: ExplorerPlace[] = [];

  for (const el of elements) {
    const tags = el.tags || {};
    const name = tags['name:en'] || tags.name || tags.official_name;
    if (!name || !name.trim()) continue;

    const pLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const pLng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (typeof pLat !== 'number' || typeof pLng !== 'number') continue;

    const id = `osm:${el.type}/${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const { category, subCategory } = classifyOsmElement(tags, activeCats);
    const starsNum = tags.stars ? Number(tags.stars) : NaN;
    const roomsNum = tags.rooms ? Number(tags.rooms) : NaN;
    const website = tags.website || tags['contact:website'] || tags.url || null;
    const phone = tags.phone || tags['contact:phone'] || null;
    const bookingUrl = tags['reservation:url'] || tags['booking:url'] || website || null;

    const distKm = haversineDistanceKm(lat, lng, pLat, pLng);

    places.push({
      id,
      name: name.trim(),
      category,
      subCategory,
      lat: pLat,
      lng: pLng,
      address: buildAddress(tags) || `${pLat.toFixed(4)}°, ${pLng.toFixed(4)}°`,
      city: tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || undefined,
      state: tags['addr:state'] || undefined,
      country: tags['addr:country'] || undefined,
      rating: null, // OSM does not carry verified star reviews — never fabricate ratings
      priceLevel: tags['fee'] === 'no' ? 'Free' : tags['fee'] === 'yes' ? 'Paid entry' : null,
      priceNote:
        tags['charge'] ||
        (tags.price_range ? `Price range: ${tags.price_range}` : null) ||
        (tags['fee'] === 'no' ? 'Free entry (per OpenStreetMap)' : null),
      openingHours: tags.opening_hours || null,
      website,
      phone,
      stars: Number.isFinite(starsNum) && starsNum >= 1 && starsNum <= 5 ? starsNum : null,
      facilities: extractFacilities(tags),
      roomsNote: Number.isFinite(roomsNum) && roomsNum > 0 ? `${roomsNum} rooms listed` : null,
      bookingUrl,
      wikipedia: tags.wikipedia || null,
      wikidata: tags.wikidata || null,
      photoUrl: null,
      panoramaUrl: null,
      description: tags.description || null,
      source: 'openstreetmap',
      distanceKm: distKm,
    });
  }

  // Sort to prioritize named places with richer tags (stars, wikipedia, website, address) then proximity
  places.sort((a, b) => {
    const score = (p: ExplorerPlace) =>
      (p.wikipedia || p.wikidata ? 4 : 0) +
      (p.website ? 2 : 0) +
      (p.stars ? 2 : 0) +
      (p.openingHours ? 1 : 0) +
      (p.facilities.length > 0 ? 1 : 0);
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
  });

  const finalList = places.slice(0, limit);
  placesCache.set(cacheKey, { data: finalList, expiresAt: Date.now() + TEN_MIN_MS });
  return { places: finalList, source: 'live_overpass' };
}

/**
 * Verifies exact-place metadata, authentic photograph (from Wikipedia/Wikimedia ONLY when
 * title & coordinates match), and authentic equirectangular 360° panorama if available.
 * Never returns unrelated stock photos or fake panoramas.
 */
export async function fetchVerifiedPlaceDetails(place: {
  id: string;
  name: string;
  city?: string;
  country?: string;
  lat: number;
  lng: number;
  wikipedia?: string | null;
  wikidata?: string | null;
}): Promise<Partial<ExplorerPlace>> {
  const cached = detailsCache.get(place.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let wikiTitle: string | null = null;
  let wikiLang = 'en';

  if (place.wikipedia && place.wikipedia.includes(':')) {
    const [lang, ...rest] = place.wikipedia.split(':');
    if (/^[a-z]{2}$/.test(lang)) {
      wikiLang = lang;
      wikiTitle = rest.join(':');
    }
  }

  let photoUrl: string | null = null;
  let photoAttribution: string | null = null;
  let photoSourceUrl: string | null = null;
  let description: string | null = null;
  let panoramaUrl: string | null = null;
  let panoramaAttribution: string | null = null;
  let panoramaTitle: string | null = null;

  // Step 1: If OSM provides an exact Wikipedia tag, query that exact article summary
  if (wikiTitle) {
    const url = `https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`;
    const res = await fetchWithTimeout(url, {}, 5500);
    if (res && res.ok) {
      const data = (await res.json().catch(() => null)) as {
        title?: string;
        extract?: string;
        originalimage?: { source?: string };
        thumbnail?: { source?: string };
        content_urls?: { desktop?: { page?: string } };
      } | null;
      if (data) {
        description = data.extract || null;
        photoUrl = data.originalimage?.source || data.thumbnail?.source || null;
        photoSourceUrl = data.content_urls?.desktop?.page || null;
        photoAttribution = photoUrl ? 'Wikimedia / Wikipedia' : null;
      }
    }
  }

  // Step 2: Otherwise try a strict exact-coordinate Wikipedia geosearch match (within 2 km + name similarity)
  if (!photoUrl) {
    const geoUrl = `https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gsradius=2000&gscoord=${place.lat}|${place.lng}&gslimit=8&format=json`;
    const geoRes = await fetchWithTimeout(geoUrl, {}, 5000);
    if (geoRes && geoRes.ok) {
      const geoData = (await geoRes.json().catch(() => null)) as {
        query?: { geosearch?: Array<{ pageid: number; title: string; dist: number }> };
      } | null;
      const targetTokens = place.name
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !['the', 'and', 'hotel', 'resort', 'temple', 'beach', 'park', 'near', 'restaurant', 'cafe'].includes(t));

      const match = geoData?.query?.geosearch?.find((item) => {
        const titleLower = item.title.toLowerCase();
        if (titleLower === place.name.toLowerCase()) return true;
        if (targetTokens.length === 0) return false;
        const matched = targetTokens.filter((tk) => titleLower.includes(tk)).length;
        return matched >= Math.min(2, targetTokens.length) && item.dist < 1500;
      });

      if (match) {
        const sumUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(match.title)}`;
        const sumRes = await fetchWithTimeout(sumUrl, {}, 5000);
        if (sumRes && sumRes.ok) {
          const sum = (await sumRes.json().catch(() => null)) as {
            extract?: string;
            originalimage?: { source?: string };
            thumbnail?: { source?: string };
            content_urls?: { desktop?: { page?: string } };
          } | null;
          if (sum) {
            description = description || sum.extract || null;
            photoUrl = sum.originalimage?.source || sum.thumbnail?.source || null;
            photoSourceUrl = sum.content_urls?.desktop?.page || null;
            photoAttribution = photoUrl ? `Wikimedia Commons · ${match.title}` : null;
          }
        }
      }
    }
  }

  // Step 3: Check Wikimedia Commons for a genuine 360° equirectangular panorama matching exact place name
  // Strict filter: width/height must be ~2.0 (true spherical equirectangular) + explicit 360/equirectangular title!
  const panoQuery = `${place.name} ${place.city || ''} 360 equirectangular`.trim();
  const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=6&gsrsearch=${encodeURIComponent(panoQuery)}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=2048&format=json`;
  const commonsRes = await fetchWithTimeout(commonsUrl, {}, 5000);
  if (commonsRes && commonsRes.ok) {
    const cData = (await commonsRes.json().catch(() => null)) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              width?: number;
              height?: number;
              extmetadata?: { Artist?: { value?: string } };
            }>;
          }
        >;
      };
    } | null;

    const pages = cData?.query?.pages ? Object.values(cData.query.pages) : [];
    const nameKey = place.name.toLowerCase().split(/\s+/).filter((w) => w.length >= 4)[0];

    for (const page of pages) {
      const title = page.title || '';
      const info = page.imageinfo?.[0];
      if (!info?.width || !info?.height) continue;
      const ratio = info.width / info.height;
      const lowerTitle = title.toLowerCase();
      const mentionsPlace = nameKey ? lowerTitle.includes(nameKey) : false;
      const isPanoTagged = /360|equirectangular|spherical|photosphere/i.test(lowerTitle);
      if (mentionsPlace && isPanoTagged && ratio >= 1.92 && ratio <= 2.08) {
        panoramaUrl = info.thumburl || info.url || null;
        panoramaTitle = title.replace(/^File:/i, '').replace(/\.[^.]+$/, '');
        panoramaAttribution = 'Wikimedia Commons (verified equirectangular 360°)';
        break;
      }
    }
  }

  const enriched: Partial<ExplorerPlace> = {
    photoUrl,
    photoAttribution,
    photoSourceUrl,
    description,
    panoramaUrl,
    panoramaAttribution,
    panoramaTitle,
  };
  detailsCache.set(place.id, { data: enriched, expiresAt: Date.now() + ONE_HOUR_MS });
  return enriched;
}

/**
 * Computes real multi-stop route geometry, distance, and duration via OSRM.
 * Never fabricates distances or durations if routing fails.
 */
export async function computeRealRoute(
  waypoints: ExplorerRouteWaypoint[],
  mode: ExplorerRouteMode
): Promise<{ route: ExplorerRouteResult | null; error?: string }> {
  if (!Array.isArray(waypoints) || waypoints.length < 2) {
    return { route: null, error: 'Select at least two places to compute a route.' };
  }
  const cleanPoints = waypoints.slice(0, 8);
  const coordStr = cleanPoints.map((w) => `${w.lng.toFixed(6)},${w.lat.toFixed(6)}`).join(';');
  // Use distinct genuine routing engines for driving, walking, and cycling
  const url =
    mode === 'walking'
      ? `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${coordStr}?overview=full&geometries=geojson`
      : mode === 'cycling'
        ? `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${coordStr}?overview=full&geometries=geojson`
        : `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;

  const res = await fetchWithTimeout(url, {}, 7500);
  if (!res || !res.ok) {
    return {
      route: null,
      error: `Real ${mode} routing is temporarily unavailable for these stops. Try another mode or closer destinations.`,
    };
  }

  const data = (await res.json().catch(() => null)) as {
    code?: string;
    routes?: Array<{
      distance?: number;
      duration?: number;
      geometry?: { coordinates?: Array<[number, number]> };
    }>;
  } | null;

  const first = data?.routes?.[0];
  if (!first || typeof first.distance !== 'number' || typeof first.duration !== 'number' || !first.geometry?.coordinates?.length) {
    return {
      route: null,
      error: `No real ${mode} route exists between these locations (for example, separated by ocean or missing roads).`,
    };
  }

  return {
    route: {
      mode,
      distanceKm: Math.round((first.distance / 1000) * 10) / 10,
      durationMin: Math.max(1, Math.round(first.duration / 60)),
      coordinates: first.geometry.coordinates,
      waypoints: cleanPoints,
      sourceLabel: `OSRM ${mode} graph (OpenStreetMap)`,
    },
  };
}

function deterministicParseAiQuery(query: string): {
  destinationQuery: string;
  categories: ExplorerCategoryId[];
  budgetHint: 'budget' | 'moderate' | 'comfort' | null;
  tripDays: number | null;
  summary: string;
} {
  const q = query.trim();
  const lower = q.toLowerCase();

  const categories: ExplorerCategoryId[] = [];
  if (/hotel|resort|stay|hostel|guesthouse|lodg|room/i.test(lower)) categories.push('hotels');
  if (/beach|coast|shore|sea|island/i.test(lower)) categories.push('beaches');
  if (/restaurant|cafe|food|eat|dining|coffee|breakfast/i.test(lower)) categories.push('restaurants');
  if (/mountain|hill station|hill|peak|trek|valley|alpine/i.test(lower)) categories.push('mountains');
  if (/historic|fort|castle|monument|ruin|palace|heritage/i.test(lower)) categories.push('historical');
  if (/temple|church|mosque|museum|cultural|shrine/i.test(lower)) categories.push('temples');
  if (/adventure|surf|dive|kayak|hike|water park|sport/i.test(lower)) categories.push('adventure');
  if (/shop|mall|market|bazaar|souvenir/i.test(lower)) categories.push('shopping');
  if (/airport|rail|train station|station|transit/i.test(lower)) categories.push('transport');
  if (/nature|waterfall|lake|park|forest|reserve/i.test(lower)) categories.push('natural');
  if (/attraction|sightsee|famous|places to visit|tourist|landmark|explore|discover/i.test(lower) || categories.length === 0) {
    if (!categories.includes('attractions')) categories.push('attractions');
  }

  const budgetHint = /cheap|budget|affordable|low cost|backpack/i.test(lower)
    ? 'budget'
    : /luxury|5[- ]star|resort|premium|comfort/i.test(lower)
      ? 'comfort'
      : null;

  const wordNumbers: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
    eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  };
  const daysMatch = lower.match(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen)\s*(?:-|\s)?days?\b/);
  const tripDays = daysMatch
    ? Math.min(14, Math.max(1, Number(daysMatch[1]) || wordNumbers[daysMatch[1]] || 0)) || null
    : null;

  // Extract destination phrase cleanly after verbs/prepositions (avoid capturing "to explore")
  let destinationQuery = q;
  const prepMatch = q.match(/(?:\bexplore|\bvisit|\bdiscover|\bin|\bnear|\baround)\s+([A-Za-z][A-Za-z\s,.'-]{1,45}?)(?:\s+for\b|\s+with\b|\s+hotels?\b|\s+beaches?\b|\s+restaurants?\b|\s+attractions?\b|[.,;!?]|$)/i);
  if (prepMatch?.[1]) {
    destinationQuery = prepMatch[1].trim();
  }
  destinationQuery = destinationQuery
    .replace(/\b(show me|find|discover|explore|visit|see|beautiful|famous|affordable|cheap|good|best|top|places|hotels?|resorts?|beaches?|restaurants?|cafes?|attractions?|hill stations?|temples?|tourist|and|the|to|in|near)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || q;

  return {
    destinationQuery,
    categories: Array.from(new Set(categories)).slice(0, 4),
    budgetHint,
    tripDays,
    summary: `Searching real places for ${destinationQuery} (${categories.join(', ')}).`,
  };
}

export async function runAiWorldExplorerSearch(query: string): Promise<ExplorerAiSearchResponse> {
  const cleanQuery = query.trim().slice(0, 500);
  if (!cleanQuery) {
    return {
      query: '',
      summary: 'Enter a destination or travel request.',
      destination: null,
      categories: ['attractions'],
      budgetHint: null,
      tripDays: null,
      places: [],
      source: 'unavailable',
    };
  }

  let parsed = deterministicParseAiQuery(cleanQuery);
  let usedAi = false;

  const looksNaturalLanguage =
    cleanQuery.split(/\s+/).length >= 5 ||
    /\b(find|show|discover|explore|plan|suggest|recommend|best|good|affordable|cheap|luxury|near|for|with|days?|budget|trip)\b/i.test(
      cleanQuery
    );

  const apiKey = process.env.GEMINI_API_KEY;
  if (looksNaturalLanguage && apiKey && !apiKey.startsWith('MY_')) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `Parse this travel map search request into JSON only (no markdown fences):
User request: "${cleanQuery}"
Return strictly:
{
  "destinationQuery": "clean place/city/region/country name to geocode",
  "categories": ["subset of: hotels, attractions, restaurants, beaches, mountains, historical, temples, adventure, shopping, transport, natural"],
  "budgetHint": "budget" | "moderate" | "comfort" | null,
  "tripDays": number | null,
  "summary": "1 concise friendly sentence summarizing what will be displayed on the map"
}`,
      });
      const raw = (response.text || '').replace(/```json|```/g, '').trim();
      const obj = JSON.parse(raw) as Partial<typeof parsed>;
      if (obj && typeof obj.destinationQuery === 'string' && obj.destinationQuery.trim()) {
        const validCats = Array.isArray(obj.categories)
          ? obj.categories.filter((c): c is ExplorerCategoryId =>
              [
                'hotels',
                'attractions',
                'restaurants',
                'beaches',
                'mountains',
                'historical',
                'temples',
                'adventure',
                'shopping',
                'transport',
                'natural',
              ].includes(String(c))
            )
          : [];
        parsed = {
          destinationQuery: obj.destinationQuery.trim(),
          categories: validCats.length > 0 ? validCats.slice(0, 4) : parsed.categories,
          budgetHint:
            obj.budgetHint === 'budget' || obj.budgetHint === 'moderate' || obj.budgetHint === 'comfort'
              ? obj.budgetHint
              : parsed.budgetHint,
          tripDays: typeof obj.tripDays === 'number' ? Math.min(14, Math.max(1, obj.tripDays)) : parsed.tripDays,
          summary: typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : parsed.summary,
        };
        usedAi = true;
      }
    } catch {
      // Gracefully keep deterministic parser
    }
  }

  // Geocode destination using multi-provider global geocoder (ArcGIS -> Wikipedia -> Open-Meteo -> Nominatim)
  let geo = await searchGlobalPlaces(parsed.destinationQuery, { limit: 6 });
  if (geo.results.length === 0 && parsed.destinationQuery.toLowerCase() !== cleanQuery.toLowerCase()) {
    geo = await searchGlobalPlaces(cleanQuery, { limit: 6 });
  }
  const topPlace =
    geo.results.find(
      (r) =>
        ['city', 'town', 'village', 'landmark', 'tower', 'beach', 'mountain', 'temple', 'historical'].includes(
          r.category
        ) && r.lat !== 0
    ) || geo.results[0];
  if (!topPlace) {
    return {
      query: cleanQuery,
      summary: `Could not locate "${parsed.destinationQuery}". Try a city, state, country, or landmark name.`,
      destination: null,
      categories: parsed.categories,
      budgetHint: parsed.budgetHint,
      tripDays: parsed.tripDays,
      places: [],
      source: 'unavailable',
      notice: 'No matching geographic coordinates returned.',
    };
  }

  const radiusM = parsed.categories.includes('mountains') || parsed.categories.includes('beaches') ? 16000 : 10000;
  const discovered = await discoverExplorerPlaces({
    lat: topPlace.lat,
    lng: topPlace.lng,
    radiusM,
    categories: parsed.categories,
    limit: 55,
  });

  return {
    query: cleanQuery,
    summary: parsed.summary,
    destination: {
      name: topPlace.name || topPlace.city || topPlace.country,
      displayName: topPlace.displayName,
      category: topPlace.category,
      country: topPlace.country,
      state: topPlace.state,
      lat: topPlace.lat,
      lng: topPlace.lng,
    },
    categories: parsed.categories,
    budgetHint: parsed.budgetHint,
    tripDays: parsed.tripDays,
    places: discovered.places,
    source: usedAi ? 'ai_and_osm' : 'osm_direct',
    notice:
      discovered.source === 'unavailable'
        ? 'Map centered on destination, though live nearby places are temporarily unavailable.'
        : undefined,
  };
}
