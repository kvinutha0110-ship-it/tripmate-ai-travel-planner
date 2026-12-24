export interface CountryRecord {
  name: string;
  code: string;
  region: string;
  subregion: string;
  capital: string;
  currencyCode: string;
  lat: number | null;
  lng: number | null;
}

export interface GeoPlaceResult {
  name: string;
  displayName: string;
  country: string;
  countryCode: string;
  state: string;
  city: string;
  category: string;
  lat: number;
  lng: number;
  source: 'arcgis' | 'wikipedia' | 'openmeteo' | 'nominatim' | 'fallback_geo';
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const countriesCache: { entry: CacheEntry<CountryRecord[]> | null } = { entry: null };
const statesCache = new Map<string, CacheEntry<string[]>>();
const citiesCache = new Map<string, CacheEntry<string[]>>();
const geocodeCache = new Map<string, CacheEntry<GeoPlaceResult[]>>();
let lastNominatimRequestAt = 0;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

const FALLBACK_COUNTRIES: CountryRecord[] = [
  { name: 'India', code: 'IN', region: 'Asia', subregion: 'Southern Asia', capital: 'New Delhi', currencyCode: 'INR', lat: 20.5937, lng: 78.9629 },
  { name: 'Singapore', code: 'SG', region: 'Asia', subregion: 'South-Eastern Asia', capital: 'Singapore', currencyCode: 'SGD', lat: 1.3521, lng: 103.8198 },
  { name: 'Thailand', code: 'TH', region: 'Asia', subregion: 'South-Eastern Asia', capital: 'Bangkok', currencyCode: 'THB', lat: 15.87, lng: 100.9925 },
  { name: 'Indonesia', code: 'ID', region: 'Asia', subregion: 'South-Eastern Asia', capital: 'Jakarta', currencyCode: 'IDR', lat: -0.7893, lng: 113.9213 },
  { name: 'Japan', code: 'JP', region: 'Asia', subregion: 'Eastern Asia', capital: 'Tokyo', currencyCode: 'JPY', lat: 36.2048, lng: 138.2529 },
  { name: 'United Arab Emirates', code: 'AE', region: 'Asia', subregion: 'Western Asia', capital: 'Abu Dhabi', currencyCode: 'AED', lat: 23.4241, lng: 53.8478 },
  { name: 'France', code: 'FR', region: 'Europe', subregion: 'Western Europe', capital: 'Paris', currencyCode: 'EUR', lat: 46.2276, lng: 2.2137 },
  { name: 'Italy', code: 'IT', region: 'Europe', subregion: 'Southern Europe', capital: 'Rome', currencyCode: 'EUR', lat: 41.8719, lng: 12.5674 },
  { name: 'Switzerland', code: 'CH', region: 'Europe', subregion: 'Western Europe', capital: 'Bern', currencyCode: 'CHF', lat: 46.8182, lng: 8.2275 },
  { name: 'United Kingdom', code: 'GB', region: 'Europe', subregion: 'Northern Europe', capital: 'London', currencyCode: 'GBP', lat: 55.3781, lng: -3.436 },
  { name: 'United States', code: 'US', region: 'Americas', subregion: 'North America', capital: 'Washington, D.C.', currencyCode: 'USD', lat: 37.0902, lng: -95.7129 },
  { name: 'Australia', code: 'AU', region: 'Oceania', subregion: 'Australia and New Zealand', capital: 'Canberra', currencyCode: 'AUD', lat: -25.2744, lng: 133.7751 },
  { name: 'Malaysia', code: 'MY', region: 'Asia', subregion: 'South-Eastern Asia', capital: 'Kuala Lumpur', currencyCode: 'MYR', lat: 4.2105, lng: 101.9758 },
  { name: 'Vietnam', code: 'VN', region: 'Asia', subregion: 'South-Eastern Asia', capital: 'Hanoi', currencyCode: 'VND', lat: 14.0583, lng: 108.2772 },
  { name: 'Sri Lanka', code: 'LK', region: 'Asia', subregion: 'Southern Asia', capital: 'Sri Jayawardenepura Kotte', currencyCode: 'LKR', lat: 7.8731, lng: 80.7718 },
  { name: 'Nepal', code: 'NP', region: 'Asia', subregion: 'Southern Asia', capital: 'Kathmandu', currencyCode: 'NPR', lat: 28.3949, lng: 84.124 },
  { name: 'Spain', code: 'ES', region: 'Europe', subregion: 'Southern Europe', capital: 'Madrid', currencyCode: 'EUR', lat: 40.4637, lng: -3.7492 },
  { name: 'Germany', code: 'DE', region: 'Europe', subregion: 'Western Europe', capital: 'Berlin', currencyCode: 'EUR', lat: 51.1657, lng: 10.4515 },
  { name: 'Canada', code: 'CA', region: 'Americas', subregion: 'North America', capital: 'Ottawa', currencyCode: 'CAD', lat: 56.1304, lng: -106.3468 },
  { name: 'South Korea', code: 'KR', region: 'Asia', subregion: 'Eastern Asia', capital: 'Seoul', currencyCode: 'KRW', lat: 35.9078, lng: 127.7669 },
];

async function fetchJsonWithTimeout<T>(url: string, init: RequestInit = {}, timeoutMs = 5500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getAllCountries(): Promise<{
  countries: CountryRecord[];
  source: 'live_countriesnow' | 'live_restcountries' | 'fallback_subset';
}> {
  if (countriesCache.entry && countriesCache.entry.expiresAt > Date.now()) {
    return { countries: countriesCache.entry.data, source: 'live_countriesnow' };
  }

  // Primary: CountriesNow ISO list (reliable, live, zero auth)
  const cnData = await fetchJsonWithTimeout<{
    error?: boolean;
    data?: Array<{ name?: string; Iso2?: string; Iso3?: string }>;
  }>('https://countriesnow.space/api/v0.1/countries/iso', {}, 6000);

  if (cnData && !cnData.error && Array.isArray(cnData.data) && cnData.data.length > 50) {
    const countries: CountryRecord[] = cnData.data
      .filter((c) => c.name && c.Iso2)
      .map((c) => ({
        name: c.name!.trim(),
        code: c.Iso2!.trim().toUpperCase(),
        region: 'Global',
        subregion: '',
        capital: '',
        currencyCode: '',
        lat: null,
        lng: null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    countriesCache.entry = { data: countries, expiresAt: Date.now() + ONE_DAY_MS };
    return { countries, source: 'live_countriesnow' };
  }

  // Secondary: REST Countries
  const data = await fetchJsonWithTimeout<
    Array<{
      name?: { common?: string };
      cca2?: string;
      region?: string;
      subregion?: string;
      capital?: string[];
      currencies?: Record<string, { name?: string; symbol?: string }>;
      latlng?: number[];
    }>
  >('https://restcountries.com/v3.1/all?fields=name,cca2,region,subregion,capital,currencies,latlng', {}, 5000);

  if (Array.isArray(data) && data.length > 50) {
    const countries: CountryRecord[] = data
      .filter((c) => c.name?.common && c.cca2)
      .map((c) => ({
        name: c.name!.common!.trim(),
        code: c.cca2!.trim(),
        region: c.region || 'Other',
        subregion: c.subregion || '',
        capital: Array.isArray(c.capital) && c.capital[0] ? c.capital[0] : '',
        currencyCode: c.currencies ? Object.keys(c.currencies)[0] || '' : '',
        lat: Array.isArray(c.latlng) && Number.isFinite(c.latlng[0]) ? c.latlng[0] : null,
        lng: Array.isArray(c.latlng) && Number.isFinite(c.latlng[1]) ? c.latlng[1] : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    countriesCache.entry = { data: countries, expiresAt: Date.now() + ONE_DAY_MS };
    return { countries, source: 'live_restcountries' };
  }

  return { countries: FALLBACK_COUNTRIES, source: 'fallback_subset' };
}

export async function getStatesForCountry(country: string): Promise<{ states: string[]; source: 'live_countriesnow' | 'unavailable' }> {
  const clean = country.trim().slice(0, 80);
  if (!clean) return { states: [], source: 'unavailable' };

  const key = clean.toLowerCase();
  const cached = statesCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { states: cached.data, source: 'live_countriesnow' };
  }

  const data = await fetchJsonWithTimeout<{
    error?: boolean;
    data?: { states?: Array<{ name?: string }> };
  }>(
    'https://countriesnow.space/api/v0.1/countries/states',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ country: clean }),
    },
    6000
  );

  if (data && !data.error && Array.isArray(data.data?.states)) {
    const states = data.data.states
      .map((s) => s.name?.trim() || '')
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    statesCache.set(key, { data: states, expiresAt: Date.now() + ONE_DAY_MS });
    return { states, source: 'live_countriesnow' };
  }

  return { states: [], source: 'unavailable' };
}

export async function getCitiesForState(
  country: string,
  state?: string
): Promise<{ cities: string[]; source: 'live_countriesnow' | 'unavailable' }> {
  const cleanCountry = country.trim().slice(0, 80);
  const cleanState = (state || '').trim().slice(0, 80);
  if (!cleanCountry) return { cities: [], source: 'unavailable' };

  const key = `${cleanCountry.toLowerCase()}::${cleanState.toLowerCase()}`;
  const cached = citiesCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { cities: cached.data, source: 'live_countriesnow' };
  }

  const endpoint = cleanState
    ? 'https://countriesnow.space/api/v0.1/countries/state/cities'
    : 'https://countriesnow.space/api/v0.1/countries/cities';

  const body = cleanState
    ? { country: cleanCountry, state: cleanState }
    : { country: cleanCountry };

  const data = await fetchJsonWithTimeout<{
    error?: boolean;
    data?: string[];
  }>(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    6000
  );

  if (data && !data.error && Array.isArray(data.data)) {
    const cities = Array.from(
      new Set(
        data.data
          .filter((c): c is string => typeof c === 'string')
          .map((c) => c.trim())
          .filter(Boolean)
      )
    )
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 300);

    citiesCache.set(key, { data: cities, expiresAt: Date.now() + ONE_DAY_MS });
    return { cities, source: 'live_countriesnow' };
  }

  return { cities: [], source: 'unavailable' };
}

function normalizeArcGisCategory(rawType: string): string {
  const t = (rawType || '').toLowerCase();
  if (t.includes('country')) return 'country';
  if (t.includes('region') || t.includes('state') || t.includes('province')) return 'state';
  if (t.includes('city') || t.includes('town') || t.includes('locality') || t.includes('municipality')) return 'city';
  if (t.includes('village') || t.includes('hamlet')) return 'village';
  if (t.includes('beach')) return 'beach';
  if (t.includes('mountain') || t.includes('peak') || t.includes('ridge')) return 'mountain';
  if (t.includes('hotel') || t.includes('resort') || t.includes('motel') || t.includes('lodging')) return 'hotel';
  if (t.includes('restaurant') || t.includes('cafe') || t.includes('food')) return 'restaurant';
  if (t.includes('temple') || t.includes('church') || t.includes('mosque') || t.includes('worship')) return 'temple';
  if (t.includes('historic') || t.includes('monument') || t.includes('castle') || t.includes('museum')) return 'historical';
  if (t.includes('tower') || t.includes('landmark') || t.includes('tourist') || t.includes('attraction') || t.includes('park')) return 'landmark';
  return t || 'place';
}

interface ArcGisCandidate {
  address?: string;
  score?: number;
  location?: { x?: number; y?: number };
  attributes?: {
    PlaceName?: string;
    Match_addr?: string;
    LongLabel?: string;
    ShortLabel?: string;
    City?: string;
    Region?: string;
    Subregion?: string;
    CntryName?: string;
    CountryCode?: string;
    Type?: string;
    Phone?: string;
    URL?: string;
    StAddr?: string;
  };
}

export async function searchArcGisCategoryPlaces(params: {
  category: string;
  lat: number;
  lng: number;
  west: number;
  south: number;
  east: number;
  north: number;
  limit?: number;
}): Promise<
  Array<{
    id: string;
    name: string;
    subCategory: string;
    lat: number;
    lng: number;
    address: string;
    city: string;
    state: string;
    country: string;
    phone: string | null;
    website: string | null;
  }>
> {
  const url = new URL('https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates');
  url.searchParams.set('category', params.category);
  url.searchParams.set('location', `${params.lng.toFixed(5)},${params.lat.toFixed(5)}`);
  url.searchParams.set(
    'searchExtent',
    `${params.west.toFixed(4)},${params.south.toFixed(4)},${params.east.toFixed(4)},${params.north.toFixed(4)}`
  );
  url.searchParams.set('maxLocations', String(Math.min(20, Math.max(4, params.limit || 12))));
  url.searchParams.set('langCode', 'en');
  url.searchParams.set(
    'outFields',
    'PlaceName,Match_addr,LongLabel,StAddr,City,Region,CntryName,Type,Phone,URL'
  );
  url.searchParams.set('f', 'json');

  const data = await fetchJsonWithTimeout<{ candidates?: ArcGisCandidate[] }>(url.toString(), {}, 6500);
  if (!data || !Array.isArray(data.candidates)) return [];

  const out: Array<{
    id: string;
    name: string;
    subCategory: string;
    lat: number;
    lng: number;
    address: string;
    city: string;
    state: string;
    country: string;
    phone: string | null;
    website: string | null;
  }> = [];

  for (const c of data.candidates) {
    const pLat = Number(c.location?.y);
    const pLng = Number(c.location?.x);
    if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;
    const attr = c.attributes || {};
    const name = (attr.PlaceName || attr.Match_addr || c.address || '').trim();
    if (!name) continue;
    const addr =
      attr.LongLabel ||
      [attr.StAddr, attr.City, attr.Region, attr.CntryName].filter(Boolean).join(', ') ||
      attr.Match_addr ||
      name;
    out.push({
      id: `arcgis:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 42)}@${pLat.toFixed(4)},${pLng.toFixed(4)}`,
      name,
      subCategory: (attr.Type || params.category).toLowerCase(),
      lat: pLat,
      lng: pLng,
      address: addr,
      city: attr.City || '',
      state: attr.Region || '',
      country: attr.CntryName || '',
      phone: attr.Phone?.trim() || null,
      website: attr.URL?.trim() || null,
    });
  }
  return out;
}

async function geocodeViaArcGis(fullQuery: string, limit: number): Promise<GeoPlaceResult[]> {
  const url = new URL('https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates');
  url.searchParams.set('SingleLine', fullQuery);
  url.searchParams.set('maxLocations', String(limit));
  url.searchParams.set('langCode', 'en');
  url.searchParams.set(
    'outFields',
    'PlaceName,Match_addr,LongLabel,City,Region,Subregion,CntryName,CountryCode,Type'
  );
  url.searchParams.set('f', 'json');

  const data = await fetchJsonWithTimeout<{ candidates?: ArcGisCandidate[] }>(url.toString(), {}, 6000);
  if (!data || !Array.isArray(data.candidates)) return [];

  const results: GeoPlaceResult[] = [];
  const seen = new Set<string>();
  for (const c of data.candidates) {
    if (typeof c.score === 'number' && c.score < 65) continue;
    const lat = Number(c.location?.y);
    const lng = Number(c.location?.x);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const attr = c.attributes || {};
    const name = (attr.PlaceName || attr.Match_addr?.split(',')[0] || c.address?.split(',')[0] || fullQuery).trim();
    const city = attr.City || '';
    const state = attr.Region || attr.Subregion || '';
    const country = attr.CntryName || '';
    const displayName =
      attr.LongLabel ||
      [name, city && city !== name ? city : '', state && state !== name ? state : '', country && country !== name ? country : '']
        .filter(Boolean)
        .join(', ');
    const dedupeKey = `${name.toLowerCase()}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      name,
      displayName: displayName || name,
      country,
      countryCode: (attr.CountryCode || '').toUpperCase().slice(0, 3),
      state,
      city,
      category: normalizeArcGisCategory(attr.Type || ''),
      lat,
      lng,
      source: 'arcgis',
    });
  }
  return results;
}

async function geocodeViaWikipedia(fullQuery: string, limit: number): Promise<GeoPlaceResult[]> {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', fullQuery);
  url.searchParams.set('gsrlimit', String(Math.min(limit, 5)));
  url.searchParams.set('prop', 'coordinates|description');
  url.searchParams.set('format', 'json');

  const data = await fetchJsonWithTimeout<{
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          index?: number;
          description?: string;
          coordinates?: Array<{ lat?: number; lon?: number }>;
        }
      >;
    };
  }>(
    url.toString(),
    { headers: { 'User-Agent': 'TripMateAI-WorldExplorer/2.0 (global travel planning app)' } },
    5500
  );

  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const results: GeoPlaceResult[] = [];
  for (const p of pages) {
    const coord = p.coordinates?.[0];
    const lat = Number(coord?.lat);
    const lng = Number(coord?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !p.title) continue;
    results.push({
      name: p.title,
      displayName: p.description ? `${p.title} — ${p.description}` : p.title,
      country: '',
      countryCode: '',
      state: '',
      city: '',
      category: 'landmark',
      lat,
      lng,
      source: 'wikipedia',
    });
  }
  return results;
}

async function geocodeViaOpenMeteo(fullQuery: string, limit: number): Promise<GeoPlaceResult[]> {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', fullQuery.split(',')[0].trim());
  url.searchParams.set('count', String(Math.min(limit, 8)));
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  const data = await fetchJsonWithTimeout<{
    results?: Array<{
      name?: string;
      latitude?: number;
      longitude?: number;
      country?: string;
      country_code?: string;
      admin1?: string;
      feature_code?: string;
    }>;
  }>(url.toString(), {}, 5000);

  if (!Array.isArray(data?.results)) return [];
  return data!.results
    .filter((r) => Number.isFinite(Number(r.latitude)) && Number.isFinite(Number(r.longitude)) && r.name)
    .map((r) => ({
      name: r.name!,
      displayName: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
      country: r.country || '',
      countryCode: (r.country_code || '').toUpperCase(),
      state: r.admin1 || '',
      city: r.name || '',
      category: r.feature_code?.startsWith('PPL') ? 'city' : r.feature_code === 'PCLI' ? 'country' : 'place',
      lat: Number(r.latitude),
      lng: Number(r.longitude),
      source: 'openmeteo' as const,
    }));
}

async function geocodeViaNominatim(fullQuery: string, limit: number): Promise<GeoPlaceResult[]> {
  // Respect public Nominatim 1 req/sec rate limit
  const now = Date.now();
  if (now - lastNominatimRequestAt < 1100) {
    return [];
  }
  lastNominatimRequestAt = now;

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', fullQuery);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('accept-language', 'en');

  const data = await fetchJsonWithTimeout<
    Array<{
      name?: string;
      display_name?: string;
      lat?: string;
      lon?: string;
      category?: string;
      type?: string;
      address?: {
        country?: string;
        country_code?: string;
        state?: string;
        region?: string;
        province?: string;
        city?: string;
        town?: string;
        village?: string;
        county?: string;
      };
    }>
  >(
    url.toString(),
    { headers: { 'User-Agent': 'TripMateAI-GlobalPlanner/2.0 (travel planning app)' } },
    5000
  );

  if (!Array.isArray(data) || data.length === 0) return [];
  const results: GeoPlaceResult[] = [];
  for (const item of data) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const addr = item.address || {};
    const city = addr.city || addr.town || addr.village || addr.county || '';
    const state = addr.state || addr.province || addr.region || '';
    const country = addr.country || '';
    results.push({
      name: item.name?.trim() || city || state || country || fullQuery,
      displayName: item.display_name || fullQuery,
      country,
      countryCode: (addr.country_code || '').toUpperCase(),
      state,
      city,
      category: item.type || item.category || 'place',
      lat,
      lng,
      source: 'nominatim',
    });
  }
  return results;
}

export async function searchGlobalPlaces(
  query: string,
  options?: { country?: string; limit?: number }
): Promise<{
  results: GeoPlaceResult[];
  source: 'live_arcgis' | 'live_wikipedia' | 'live_openmeteo' | 'live_nominatim' | 'unavailable';
}> {
  const cleanQ = query.trim().slice(0, 120);
  if (cleanQ.length < 2) return { results: [], source: 'unavailable' };

  const fullQuery = options?.country?.trim()
    ? `${cleanQ}, ${options.country.trim().slice(0, 60)}`
    : cleanQ;
  const limit = Math.min(10, Math.max(1, options?.limit || 6));
  const key = `${fullQuery.toLowerCase()}::${limit}`;
  const cached = geocodeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    const cachedSource = cached.data[0]?.source;
    return {
      results: cached.data,
      source:
        cachedSource === 'arcgis'
          ? 'live_arcgis'
          : cachedSource === 'wikipedia'
            ? 'live_wikipedia'
            : cachedSource === 'openmeteo'
              ? 'live_openmeteo'
              : 'live_nominatim',
    };
  }

  // 1. Primary: ArcGIS World Geocoder (countries, states, cities, beaches, mountains, hotels, restaurants, landmarks)
  const arcgisResults = await geocodeViaArcGis(fullQuery, limit);
  if (arcgisResults.length > 0) {
    geocodeCache.set(key, { data: arcgisResults, expiresAt: Date.now() + ONE_HOUR_MS });
    return { results: arcgisResults, source: 'live_arcgis' };
  }

  // 2. Secondary: Wikipedia API (notable landmarks, temples, monuments, cities)
  const wikiResults = await geocodeViaWikipedia(fullQuery, limit);
  if (wikiResults.length > 0) {
    geocodeCache.set(key, { data: wikiResults, expiresAt: Date.now() + ONE_HOUR_MS });
    return { results: wikiResults, source: 'live_wikipedia' };
  }

  // 3. Tertiary: Open-Meteo Geocoding (cities, states, countries)
  const meteoResults = await geocodeViaOpenMeteo(fullQuery, limit);
  if (meteoResults.length > 0) {
    geocodeCache.set(key, { data: meteoResults, expiresAt: Date.now() + ONE_HOUR_MS });
    return { results: meteoResults, source: 'live_openmeteo' };
  }

  // 4. Last resort: throttled OpenStreetMap Nominatim
  const osmResults = await geocodeViaNominatim(fullQuery, limit);
  if (osmResults.length > 0) {
    geocodeCache.set(key, { data: osmResults, expiresAt: Date.now() + ONE_HOUR_MS });
    return { results: osmResults, source: 'live_nominatim' };
  }

  return { results: [], source: 'unavailable' };
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}
