import type { DestinationPhoto, DestinationPhotoCollection, PhotoProviderId } from '../src/types/photos.ts';

const USER_AGENT =
  'TripMateAI-TravelPlanner/1.0 (https://tripmate.local; travel-photography-fetcher)';
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

const photoCache = new Map<
  string,
  { data: DestinationPhotoCollection; expiresAt: number }
>();
const inFlightRequests = new Map<string, Promise<DestinationPhotoCollection>>();

const NON_PLACE_WIKI_PATTERN =
  /\((?:disambiguation|film|movie|song|album|single|novel|book|tv series|television|band|video game|surname|given name|cricketer|footballer|actor|actress|politician|musician|company|airline|newspaper)\)/i;

const BLOCKED_MEDIA_PATTERN =
  /(?:\.svg|\.png|\.tiff?|\.pdf|\.gif|\.ogv|\.webm|\.djvu|page1-|flag[_\s-]|coat[_\s-]of[_\s-]arms|seal[_\s-]of|emblem|logo|icon|locator|location[_\s-]?map|^File:Location[A-Z]|regions[_\s_-]*map|orthographic|projection|blank[_\s-]map|map[_\s-]of|[_\s-]map[_\s.-]|tram[_\s-]map|subway[_\s-]map|route[_\s-]map|interactive map|diagram|chart|graph|blueprint|gpx|signature|monogram|stamp|coin|banknote|poster|navigo|portrait|headshot|embassy|ambassade|municipality|municipal_council|airbus|boeing|airport_runway|railway[_\s-]station|banner\.jpg)/i;

const SCENIC_KEYWORDS = [
  'beach',
  'coast',
  'shore',
  'bay',
  'island',
  'sea',
  'ocean',
  'waterfall',
  'falls',
  'fort',
  'citadel',
  'temple',
  'shrine',
  'church',
  'cathedral',
  'basilica',
  'mosque',
  'palace',
  'castle',
  'museum',
  'louvre',
  'eiffel',
  'tower',
  'monument',
  'heritage',
  'lake',
  'river',
  'seine',
  'alps',
  'alpine',
  'matterhorn',
  'mountain',
  'glacier',
  'pass',
  'summit',
  'snow',
  'valley',
  'peak',
  'tea',
  'plantation',
  'estate',
  'hill',
  'highland',
  'garden',
  'park',
  'street',
  'bridge',
  'old town',
  'panoram',
  'sunset',
  'sunrise',
  'scenic',
  'view',
  'village',
  'harbor',
  'harbour',
  'terrace',
  'resort',
  'chateau',
  'château',
  'hiking',
  'cliff',
  'lagoon',
];

const UTILITY_PENALTY_KEYWORDS = [
  'airport',
  'air force',
  'air_force',
  'hornet',
  'fighter',
  'aircraft',
  'bus',
  'ticket',
  'card',
  'traffic',
  'beer',
  'absinthe',
  'watch',
  'rolex',
  'sausage',
  'swisschamp',
  'minister',
  'president',
  'mayor',
  'governor',
  'tribunal',
  'court',
  'council',
  'college',
  'school',
  'university',
  'hospital',
  'conference',
  'departure board',
  'arrival screen',
  'street sign',
  'iss0',
  'satellite',
  'militär',
  'militar',
];

function normalizeHttpsUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const withProto = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.protocol === 'http:' && parsed.hostname.endsWith('wikimedia.org')) {
      parsed.protocol = 'https:';
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function stripHtml(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeAuthorName(raw?: string | null): string | undefined {
  const clean = stripHtml(raw);
  if (!clean || /\{\{|\}\}|unknown/i.test(clean) || clean.length > 70) {
    return undefined;
  }
  return clean;
}

function cleanFileTitle(fileTitle: string): string {
  return fileTitle
    .replace(/^File:/i, '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeFileKey(fileTitleOrUrl: string): string {
  const withoutQuery = fileTitleOrUrl.split('?')[0];
  const tail = withoutQuery.split('/').pop() || withoutQuery;
  return tail
    .replace(/^\d+px-/i, '')
    .replace(/^File:/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function tokenizeQuery(str: string): string[] {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (t) =>
        t.length >= 3 &&
        ![
          'the',
          'and',
          'for',
          'with',
          'city',
          'state',
          'country',
          'india',
          'near',
          'area',
          'region',
          'province',
          'tourist',
          'destination',
          'places',
          'visit',
        ].includes(t)
    );
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 5500
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function isUsablePhotoCandidate(params: {
  title: string;
  caption?: string;
  url: string;
  width?: number;
  height?: number;
}): boolean {
  const { title, caption = '', url, width, height } = params;
  const combined = `${title} ${caption} ${url}`;
  if (BLOCKED_MEDIA_PATTERN.test(combined)) return false;
  if (/\.png$/i.test(title) && /map|location|region|canton|border|diagram|chart|flag/i.test(combined)) {
    return false;
  }

  if (typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0) {
    if (width < 480 || height < 300) return false;
    const ratio = width / height;
    // Exclude ultra-wide page banners (> 3.3:1) and ultra-tall strips (< 0.55:1)
    if (ratio > 3.3 || ratio < 0.55) return false;
  }
  return true;
}

function scoreCandidate(params: {
  title: string;
  caption: string;
  queryTokens: string[];
  width?: number;
  providerBonus: number;
  leadBonus?: number;
}): number {
  const text = `${params.title} ${params.caption}`.toLowerCase();
  let score = params.providerBonus;

  let scenicHits = 0;
  for (const tk of params.queryTokens) {
    if (text.includes(tk)) score += 3.2;
  }
  for (const kw of SCENIC_KEYWORDS) {
    if (text.includes(kw)) {
      score += 2.8;
      scenicHits++;
    }
  }
  let utilityPenalty = 0;
  for (const bad of UTILITY_PENALTY_KEYWORDS) {
    if (text.includes(bad)) {
      score -= 8;
      utilityPenalty++;
    }
  }
  if (params.leadBonus && utilityPenalty === 0) {
    score += scenicHits > 0 ? params.leadBonus : Math.min(1.5, params.leadBonus);
  }
  if (typeof params.width === 'number' && params.width >= 1000) {
    score += 1.5;
  }
  return score;
}

interface RankedPhoto extends DestinationPhoto {
  _score: number;
  _dedupeKey: string;
}

async function resolveBestWikiTitle(
  host: 'en.wikipedia.org' | 'en.wikivoyage.org',
  query: string,
  context?: string
): Promise<{ title: string; summary?: string } | null> {
  const searchVariants = [query.trim()];
  if (/waterfall/i.test(query)) {
    searchVariants.push(query.replace(/waterfalls?/i, 'Falls').trim());
  }
  if (context && !query.toLowerCase().includes(context.split(',')[0].trim().toLowerCase())) {
    const primaryContext = context.split(',')[0].trim();
    if (primaryContext) searchVariants.push(`${query.trim()}, ${primaryContext}`);
  }

  for (const candidateQuery of searchVariants) {
    const searchUrl = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      candidateQuery
    )}&srlimit=6&format=json`;
    const data = await fetchJsonWithTimeout<{
      query?: { search?: Array<{ title: string; snippet?: string }> };
    }>(searchUrl);

    const hits = data?.query?.search || [];
    const filtered = hits.filter((h) => !NON_PLACE_WIKI_PATTERN.test(h.title));
    const best =
      filtered.find((h) => h.title.toLowerCase() === query.trim().toLowerCase()) ||
      filtered[0] ||
      hits[0];

    if (best?.title && !NON_PLACE_WIKI_PATTERN.test(best.title)) {
      const cleanSnippet = stripHtml(best.snippet);
      return { title: best.title, summary: cleanSnippet || undefined };
    }
  }
  return null;
}

interface MediaListResponse {
  items?: Array<{
    type?: string;
    title?: string;
    showInGallery?: boolean;
    leadImage?: boolean;
    caption?: { text?: string };
    original?: { source?: string; width?: number; height?: number };
    srcset?: Array<{ src?: string; scale?: string }>;
  }>;
}

function buildCommonsFilePageUrl(fileTitle: string): string {
  const normalized = fileTitle.startsWith('File:') ? fileTitle : `File:${fileTitle}`;
  return `https://commons.wikimedia.org/wiki/${encodeURIComponent(normalized.replace(/\s+/g, '_'))}`;
}

async function fetchMediaListPhotos(
  host: 'en.wikipedia.org' | 'en.wikivoyage.org',
  pageTitle: string,
  matchedPlace: string,
  queryTokens: string[]
): Promise<RankedPhoto[]> {
  const url = `https://${host}/api/rest_v1/page/media-list/${encodeURIComponent(
    pageTitle.replace(/\s+/g, '_')
  )}`;
  const data = await fetchJsonWithTimeout<MediaListResponse>(url);
  if (!data?.items) return [];

  const provider: PhotoProviderId = host === 'en.wikivoyage.org' ? 'wikivoyage' : 'wikipedia';
  const results: RankedPhoto[] = [];

  for (let i = 0; i < data.items.length; i++) {
    const item = data.items[i];
    if (item.type !== 'image' || item.showInGallery === false) continue;

    const rawTitle = item.title || '';
    const srcsetUrls = (item.srcset || [])
      .map((s) => normalizeHttpsUrl(s.src))
      .filter((u): u is string => Boolean(u));
    const origUrl = normalizeHttpsUrl(item.original?.source);
    const thumbUrl = srcsetUrls[Math.min(1, Math.max(0, srcsetUrls.length - 1))] || origUrl;
    const imageUrl = srcsetUrls[srcsetUrls.length - 1] || origUrl || thumbUrl;
    if (!imageUrl || !thumbUrl) continue;

    const cleanName = cleanFileTitle(rawTitle);
    const caption = stripHtml(item.caption?.text) || cleanName || matchedPlace;
    const w = item.original?.width;
    const h = item.original?.height;

    if (
      !isUsablePhotoCandidate({
        title: rawTitle,
        caption,
        url: imageUrl,
        width: w,
        height: h,
      })
    ) {
      continue;
    }

    const score = scoreCandidate({
      title: cleanName,
      caption,
      queryTokens,
      width: w,
      providerBonus: provider === 'wikivoyage' ? 5 : 4,
      leadBonus: item.leadImage || i < 4 ? 3 : 0,
    });

    results.push({
      id: `${provider}-${normalizeFileKey(rawTitle || imageUrl)}`,
      title: rawTitle,
      caption,
      imageUrl,
      thumbUrl,
      width: w,
      height: h,
      provider,
      attribution:
        provider === 'wikivoyage'
          ? `Wikivoyage · Wikimedia Commons`
          : `Wikipedia · Wikimedia Commons`,
      sourceUrl: rawTitle ? buildCommonsFilePageUrl(rawTitle) : imageUrl,
      license: 'Wikimedia Commons',
      matchedPlace,
      _score: score,
      _dedupeKey: normalizeFileKey(rawTitle || imageUrl),
    });
  }

  return results;
}

async function fetchCommonsSearchPhotos(
  searchTerms: string,
  matchedPlace: string,
  queryTokens: string[],
  limit = 10
): Promise<RankedPhoto[]> {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=${limit}&gsrsearch=${encodeURIComponent(
    searchTerms
  )}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&format=json`;

  const data = await fetchJsonWithTimeout<{
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            mime?: string;
            width?: number;
            height?: number;
            extmetadata?: {
              ImageDescription?: { value?: string };
              ObjectName?: { value?: string };
              Artist?: { value?: string };
              LicenseShortName?: { value?: string };
            };
          }>;
        }
      >;
    };
  }>(url);

  const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
  const results: RankedPhoto[] = [];

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const title = page.title || '';
    if (!info || !info.mime?.startsWith('image/') || /svg|gif|tiff/i.test(info.mime)) continue;

    const thumbUrl = normalizeHttpsUrl(info.thumburl || info.url);
    const imageUrl = normalizeHttpsUrl(info.url || info.thumburl);
    if (!thumbUrl || !imageUrl) continue;

    const cleanName = cleanFileTitle(title);
    const rawDesc =
      stripHtml(info.extmetadata?.ImageDescription?.value) ||
      stripHtml(info.extmetadata?.ObjectName?.value) ||
      cleanName;
    const caption = rawDesc.length > 160 ? `${rawDesc.slice(0, 157)}...` : rawDesc;

    if (
      !isUsablePhotoCandidate({
        title,
        caption,
        url: imageUrl,
        width: info.width,
        height: info.height,
      })
    ) {
      continue;
    }

    const authorName = sanitizeAuthorName(info.extmetadata?.Artist?.value);
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value) || 'Wikimedia Commons';

    const score = scoreCandidate({
      title: cleanName,
      caption,
      queryTokens,
      width: info.width,
      providerBonus: 3.5,
    });

    results.push({
      id: `commons-${normalizeFileKey(title)}`,
      title,
      caption: caption || matchedPlace,
      imageUrl,
      thumbUrl,
      width: info.width,
      height: info.height,
      provider: 'wikimedia',
      attribution: authorName ? `${authorName} · Wikimedia Commons` : 'Wikimedia Commons',
      authorName,
      sourceUrl: normalizeHttpsUrl(info.descriptionurl) || buildCommonsFilePageUrl(title),
      license,
      matchedPlace,
      _score: score,
      _dedupeKey: normalizeFileKey(title),
    });
  }

  return results;
}

async function fetchUnsplashPhotos(
  query: string,
  matchedPlace: string,
  queryTokens: string[]
): Promise<RankedPhoto[]> {
  const accessKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
  if (!accessKey || accessKey.startsWith('MY_')) return [];

  const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(
    query
  )}&per_page=8&orientation=landscape&content_filter=high`;
  const data = await fetchJsonWithTimeout<{
    results?: Array<{
      id: string;
      width?: number;
      height?: number;
      description?: string | null;
      alt_description?: string | null;
      urls?: { regular?: string; small?: string; full?: string };
      links?: { html?: string };
      user?: { name?: string; links?: { html?: string } };
      location?: { name?: string | null };
    }>;
  }>(url, {
    Authorization: `Client-ID ${accessKey}`,
    'Accept-Version': 'v1',
  });

  if (!data?.results) return [];
  const out: RankedPhoto[] = [];

  for (const item of data.results) {
    const thumbUrl = normalizeHttpsUrl(item.urls?.regular || item.urls?.small);
    const imageUrl = normalizeHttpsUrl(item.urls?.full || item.urls?.regular);
    if (!thumbUrl || !imageUrl) continue;

    const caption =
      (item.description || item.alt_description || `${matchedPlace} photograph`).trim();
    const authorName = item.user?.name?.trim() || 'Unsplash Photographer';
    const refLink =
      normalizeHttpsUrl(item.links?.html) || 'https://unsplash.com';
    const utmUrl = `${refLink}${refLink.includes('?') ? '&' : '?'}utm_source=tripmate_ai&utm_medium=referral`;

    const relevanceMatch = queryTokens.some((tk) =>
      `${caption} ${item.location?.name || ''}`.toLowerCase().includes(tk)
    );
    const score =
      scoreCandidate({
        title: caption,
        caption: item.location?.name || '',
        queryTokens,
        width: item.width,
        providerBonus: relevanceMatch ? 6.5 : 3.5,
      }) + (relevanceMatch ? 2 : 0);

    out.push({
      id: `unsplash-${item.id}`,
      title: caption,
      caption,
      imageUrl,
      thumbUrl,
      width: item.width,
      height: item.height,
      provider: 'unsplash',
      attribution: `Photo by ${authorName} on Unsplash`,
      authorName,
      sourceUrl: utmUrl,
      license: 'Unsplash License',
      matchedPlace,
      _score: score,
      _dedupeKey: `unsplash-${item.id}`,
    });
  }

  return out;
}

async function fetchPexelsPhotos(
  query: string,
  matchedPlace: string,
  queryTokens: string[]
): Promise<RankedPhoto[]> {
  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey || apiKey.startsWith('MY_')) return [];

  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(
    query
  )}&per_page=8&orientation=landscape`;
  const data = await fetchJsonWithTimeout<{
    photos?: Array<{
      id: number;
      width?: number;
      height?: number;
      url?: string;
      alt?: string;
      photographer?: string;
      src?: { large2x?: string; large?: string; medium?: string };
    }>;
  }>(url, {
    Authorization: apiKey,
  });

  if (!data?.photos) return [];
  const out: RankedPhoto[] = [];

  for (const item of data.photos) {
    const thumbUrl = normalizeHttpsUrl(item.src?.large || item.src?.medium);
    const imageUrl = normalizeHttpsUrl(item.src?.large2x || item.src?.large);
    if (!thumbUrl || !imageUrl) continue;

    const caption = (item.alt || `${matchedPlace} photograph`).trim();
    const authorName = item.photographer?.trim() || 'Pexels Photographer';
    const sourceUrl = normalizeHttpsUrl(item.url) || 'https://www.pexels.com';

    const relevanceMatch = queryTokens.some((tk) =>
      `${caption} ${sourceUrl}`.toLowerCase().includes(tk)
    );
    const score =
      scoreCandidate({
        title: caption,
        caption: sourceUrl,
        queryTokens,
        width: item.width,
        providerBonus: relevanceMatch ? 6 : 3,
      }) + (relevanceMatch ? 2 : 0);

    out.push({
      id: `pexels-${item.id}`,
      title: caption,
      caption,
      imageUrl,
      thumbUrl,
      width: item.width,
      height: item.height,
      provider: 'pexels',
      attribution: `Photo by ${authorName} on Pexels`,
      authorName,
      sourceUrl,
      license: 'Pexels License',
      matchedPlace,
      _score: score,
      _dedupeKey: `pexels-${item.id}`,
    });
  }

  return out;
}

async function enrichWikimediaAttribution(photos: RankedPhoto[]): Promise<void> {
  const wikiCandidates = photos
    .filter(
      (p) =>
        (p.provider === 'wikipedia' || p.provider === 'wikivoyage') &&
        p.title.startsWith('File:')
    )
    .slice(0, 10);

  if (wikiCandidates.length === 0) return;

  const titlesParam = wikiCandidates.map((p) => p.title).join('|');
  const url = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
    titlesParam
  )}&prop=imageinfo&iiprop=size|extmetadata|url&format=json`;

  const data = await fetchJsonWithTimeout<{
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          imageinfo?: Array<{
            descriptionurl?: string;
            width?: number;
            height?: number;
            extmetadata?: {
              Artist?: { value?: string };
              LicenseShortName?: { value?: string };
            };
          }>;
        }
      >;
    };
  }>(url, {}, 4500);

  if (!data?.query?.pages) return;

  const metaByKey = new Map<
    string,
    { author?: string; license?: string; descUrl?: string; width?: number; height?: number }
  >();

  for (const page of Object.values(data.query.pages)) {
    const info = page.imageinfo?.[0];
    if (!page.title || !info) continue;
    const author = sanitizeAuthorName(info.extmetadata?.Artist?.value);
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value);
    metaByKey.set(normalizeFileKey(page.title), {
      author,
      license: license || undefined,
      descUrl: normalizeHttpsUrl(info.descriptionurl) || undefined,
      width: info.width,
      height: info.height,
    });
  }

  for (const photo of wikiCandidates) {
    const meta = metaByKey.get(photo._dedupeKey);
    if (!meta) continue;
    if (meta.author) {
      photo.authorName = meta.author;
      photo.attribution = `${meta.author} · Wikimedia Commons`;
    }
    if (meta.license) photo.license = meta.license;
    if (meta.descUrl) photo.sourceUrl = meta.descUrl;
    if (!photo.width && meta.width) photo.width = meta.width;
    if (!photo.height && meta.height) photo.height = meta.height;
  }
}

export async function fetchDestinationPhotos(params: {
  query: string;
  context?: string;
  hints?: string[];
  limit?: number;
}): Promise<DestinationPhotoCollection> {
  const cleanQuery = params.query.trim().slice(0, 140);
  const cleanContext = (params.context || '').trim().slice(0, 120);
  const cleanHints = (params.hints || [])
    .map((h) => h.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 3);
  const limit = Math.min(12, Math.max(1, params.limit || 8));

  if (!cleanQuery) {
    return {
      query: '',
      matchedPlaceTitle: '',
      photos: [],
      providersUsed: [],
      cached: false,
    };
  }

  const cacheKey = `${cleanQuery.toLowerCase()}|${cleanContext.toLowerCase()}|${cleanHints
    .join(',')
    .toLowerCase()}|${limit}`;

  const cachedEntry = photoCache.get(cacheKey);
  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    return { ...cachedEntry.data, cached: true };
  }

  const pending = inFlightRequests.get(cacheKey);
  if (pending) {
    return pending;
  }

  const work = (async (): Promise<DestinationPhotoCollection> => {
    const queryTokens = tokenizeQuery(`${cleanQuery} ${cleanContext}`);
    const contextualQuery =
      cleanContext &&
      !cleanQuery.toLowerCase().includes(cleanContext.split(',')[0].trim().toLowerCase())
        ? `${cleanQuery} ${cleanContext.split(',')[0].trim()}`
        : cleanQuery;

    // Resolve exact place articles on Wikipedia & Wikivoyage in parallel, plus optional Unsplash/Pexels
    const [wikiMatch, voyageMatch, unsplashPhotos, pexelsPhotos] = await Promise.all([
      resolveBestWikiTitle('en.wikipedia.org', cleanQuery, cleanContext),
      resolveBestWikiTitle('en.wikivoyage.org', cleanQuery, cleanContext),
      fetchUnsplashPhotos(contextualQuery, cleanQuery, queryTokens),
      fetchPexelsPhotos(contextualQuery, cleanQuery, queryTokens),
    ]);

    const matchedPlaceTitle = wikiMatch?.title || voyageMatch?.title || cleanQuery;

    const mediaFetches: Promise<RankedPhoto[]>[] = [];
    if (voyageMatch?.title) {
      mediaFetches.push(
        fetchMediaListPhotos('en.wikivoyage.org', voyageMatch.title, matchedPlaceTitle, queryTokens)
      );
    }
    if (wikiMatch?.title) {
      mediaFetches.push(
        fetchMediaListPhotos('en.wikipedia.org', wikiMatch.title, matchedPlaceTitle, queryTokens)
      );
    }

    const mediaGroups = await Promise.all(mediaFetches);
    let allCandidates: RankedPhoto[] = [
      ...unsplashPhotos,
      ...pexelsPhotos,
      ...mediaGroups.flat(),
    ];

    const scenicMatches = allCandidates.filter((c) => c._score >= 8);
    // If few strong scenic candidates were found (e.g. country articles full of maps/charts), query Commons directly
    if (allCandidates.length < limit || scenicMatches.length < Math.min(limit, 4)) {
      const commonsQueries = [contextualQuery];
      if (scenicMatches.length < 4 && !/beach|falls|temple|tower|museum|lake/i.test(cleanQuery)) {
        commonsQueries.push(`${cleanQuery} landscape lake mountains beach landmark`);
      }
      if (cleanHints[0]) {
        commonsQueries.push(`${cleanHints[0]} ${cleanQuery}`);
      }
      const commonsGroups = await Promise.all(
        commonsQueries.slice(0, 2).map((cq) =>
          fetchCommonsSearchPhotos(cq, matchedPlaceTitle, queryTokens, 10)
        )
      );
      allCandidates = allCandidates.concat(commonsGroups.flat());
    }

    // Optional landmark hint boost when planning a country/state/city trip so iconic sights also appear
    if (cleanHints.length > 0 && allCandidates.length < limit * 2) {
      const hintMatch = await resolveBestWikiTitle('en.wikipedia.org', cleanHints[0], cleanQuery);
      if (hintMatch?.title && hintMatch.title !== wikiMatch?.title) {
        const hintPhotos = await fetchMediaListPhotos(
          'en.wikipedia.org',
          hintMatch.title,
          hintMatch.title,
          tokenizeQuery(`${hintMatch.title} ${cleanQuery}`)
        );
        allCandidates = allCandidates.concat(hintPhotos.slice(0, 3));
      }
    }

    // Deduplicate, filter negative-scoring utility images, and rank by relevance + scenic quality
    const deduped = new Map<string, RankedPhoto>();
    for (const candidate of allCandidates) {
      if (candidate._score < -1) continue;
      const existing = deduped.get(candidate._dedupeKey);
      if (!existing || candidate._score > existing._score) {
        deduped.set(candidate._dedupeKey, candidate);
      }
    }

    const ranked = Array.from(deduped.values())
      .sort((a, b) => b._score - a._score)
      .slice(0, limit);

    await enrichWikimediaAttribution(ranked);

    const photos: DestinationPhoto[] = ranked.map(({ _score: _, _dedupeKey: __, ...clean }) => clean);
    const providersUsed = Array.from(new Set(photos.map((p) => p.provider)));

    const collection: DestinationPhotoCollection = {
      query: cleanQuery,
      matchedPlaceTitle,
      summary: wikiMatch?.summary || voyageMatch?.summary,
      photos,
      providersUsed,
      cached: false,
    };

    // Only cache non-empty results cleanly (or short TTL for misses)
    if (photoCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = photoCache.keys().next().value;
      if (oldestKey) photoCache.delete(oldestKey);
    }
    photoCache.set(cacheKey, {
      data: collection,
      expiresAt: Date.now() + (photos.length > 0 ? SIX_HOURS_MS : 5 * 60 * 1000),
    });

    return collection;
  })();

  inFlightRequests.set(cacheKey, work);
  try {
    return await work;
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}
