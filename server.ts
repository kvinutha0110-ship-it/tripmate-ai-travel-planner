import dotenv from 'dotenv';
dotenv.config();

import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  isConfiguredKey,
  orchestrateTravelPlan,
  regeneratePlanSection,
} from './server/agents.ts';
import {
  getAllCountries,
  getCitiesForState,
  getStatesForCountry,
  searchGlobalPlaces,
} from './server/geo.ts';
import {
  computeRealRoute,
  discoverExplorerPlaces,
  fetchVerifiedPlaceDetails,
  runAiWorldExplorerSearch,
} from './server/explorer.ts';
import { fetchDestinationPhotos } from './server/photos.ts';
import type {
  ExplorerCategoryId,
  ExplorerRouteMode,
  ExplorerRouteWaypoint,
} from './src/types/explorer.ts';
import type {
  CompleteTravelPlan,
  RegenerableSection,
  TravelFormInput,
  TravelMode,
} from './src/types/travel.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function validateTravelInput(
  body: unknown
): { valid: true; data: TravelFormInput } | { valid: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Invalid JSON request payload.' };
  }
  const raw = body as Record<string, unknown>;
  const naturalLanguagePrompt =
    typeof raw.naturalLanguagePrompt === 'string'
      ? raw.naturalLanguagePrompt.trim().slice(0, 1200)
      : '';
  const origin = typeof raw.origin === 'string' ? raw.origin.trim().slice(0, 100) : '';
  const country = typeof raw.country === 'string' ? raw.country.trim().slice(0, 80) : '';
  const state = typeof raw.state === 'string' ? raw.state.trim().slice(0, 80) : '';
  const city = typeof raw.city === 'string' ? raw.city.trim().slice(0, 80) : '';
  const destination =
    typeof raw.destination === 'string' && raw.destination.trim()
      ? raw.destination.trim().slice(0, 120)
      : city || state || country;

  if (!naturalLanguagePrompt && !destination) {
    return {
      valid: false,
      error: 'Please enter a natural-language travel request or select a country/state/city destination.',
    };
  }

  const durationNum = Number(raw.durationDays);
  const durationDays = Number.isFinite(durationNum)
    ? Math.min(14, Math.max(1, Math.round(durationNum)))
    : 5;

  const travelersNum = Number(raw.travelers);
  const travelers = Number.isFinite(travelersNum)
    ? Math.min(12, Math.max(1, Math.round(travelersNum)))
    : 2;

  const budgetNum = Number(raw.budgetAmount);
  const budgetAmount =
    Number.isFinite(budgetNum) && budgetNum > 0
      ? Math.min(50000000, Math.round(budgetNum))
      : 30000;

  const rawCurrency = typeof raw.currency === 'string' ? raw.currency.toUpperCase() : 'INR';
  const currency = (
    ['INR', 'USD', 'EUR', 'GBP'].includes(rawCurrency) ? rawCurrency : 'INR'
  ) as TravelFormInput['currency'];

  const rawStyle = typeof raw.tripStyle === 'string' ? raw.tripStyle : 'balanced';
  const tripStyle = (
    ['budget', 'balanced', 'comfort'].includes(rawStyle) ? rawStyle : 'balanced'
  ) as TravelFormInput['tripStyle'];

  const rawMode = typeof raw.preferredTravelMode === 'string' ? raw.preferredTravelMode.toLowerCase() : 'any';
  const preferredTravelMode = (
    ['any', 'flight', 'train', 'bus', 'drive'].includes(rawMode) ? rawMode : 'any'
  ) as TravelMode;

  const accommodationPreference =
    typeof raw.accommodationPreference === 'string'
      ? raw.accommodationPreference.trim().slice(0, 80)
      : '';
  const foodPreference =
    typeof raw.foodPreference === 'string' ? raw.foodPreference.trim().slice(0, 80) : '';

  const preferences = Array.isArray(raw.preferences)
    ? raw.preferences
        .filter((p): p is string => typeof p === 'string')
        .map((p) => p.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 8)
    : [];

  const startDate =
    typeof raw.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate)
      ? raw.startDate
      : '';
  const endDate =
    typeof raw.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDate)
      ? raw.endDate
      : '';

  return {
    valid: true,
    data: {
      naturalLanguagePrompt,
      origin,
      destination,
      country,
      state,
      city,
      startDate,
      endDate,
      durationDays,
      travelers,
      budgetAmount,
      currency,
      preferredTravelMode,
      accommodationPreference,
      foodPreference,
      preferences,
      tripStyle,
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  // Connector health (never reveals secrets)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      connectors: {
        gemini: isConfiguredKey(process.env.GEMINI_API_KEY),
        aviationStack: isConfiguredKey(process.env.AVIATIONSTACK_API_KEY),
        tavily: isConfiguredKey(process.env.TAVILY_API_KEY),
      },
    });
  });

  // Global Geography & Destination Search Endpoints
  app.get('/api/geo/countries', async (_req: Request, res: Response) => {
    const result = await getAllCountries();
    res.json(result);
  });

  app.get('/api/geo/states', async (req: Request, res: Response) => {
    const country = typeof req.query.country === 'string' ? req.query.country : '';
    if (!country.trim()) {
      res.status(400).json({ error: 'country query parameter is required.' });
      return;
    }
    const result = await getStatesForCountry(country);
    res.json(result);
  });

  app.get('/api/geo/cities', async (req: Request, res: Response) => {
    const country = typeof req.query.country === 'string' ? req.query.country : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!country.trim()) {
      res.status(400).json({ error: 'country query parameter is required.' });
      return;
    }
    const result = await getCitiesForState(country, state);
    res.json(result);
  });

  app.get('/api/geo/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const country = typeof req.query.country === 'string' ? req.query.country : '';
    if (q.trim().length < 2) {
      res.json({ results: [], source: 'unavailable' });
      return;
    }
    const result = await searchGlobalPlaces(q, { country, limit: 8 });
    res.json(result);
  });

  // Live destination weather endpoint via Open-Meteo (zero-key, 30-min cache)
  const weatherCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

  const WMO_LABELS: Record<number, { label: string; kind: 'sun' | 'cloud' | 'rain' | 'storm' | 'snow' | 'fog' }> = {
    0: { label: 'Clear sky', kind: 'sun' },
    1: { label: 'Mainly clear', kind: 'sun' },
    2: { label: 'Partly cloudy', kind: 'cloud' },
    3: { label: 'Overcast', kind: 'cloud' },
    45: { label: 'Foggy', kind: 'fog' },
    48: { label: 'Rime fog', kind: 'fog' },
    51: { label: 'Light drizzle', kind: 'rain' },
    53: { label: 'Drizzle', kind: 'rain' },
    55: { label: 'Dense drizzle', kind: 'rain' },
    61: { label: 'Light rain', kind: 'rain' },
    63: { label: 'Moderate rain', kind: 'rain' },
    65: { label: 'Heavy rain', kind: 'rain' },
    71: { label: 'Light snow', kind: 'snow' },
    73: { label: 'Snowfall', kind: 'snow' },
    75: { label: 'Heavy snow', kind: 'snow' },
    80: { label: 'Rain showers', kind: 'rain' },
    81: { label: 'Showers', kind: 'rain' },
    82: { label: 'Heavy showers', kind: 'rain' },
    95: { label: 'Thunderstorm', kind: 'storm' },
    96: { label: 'Storm with hail', kind: 'storm' },
    99: { label: 'Severe storm', kind: 'storm' },
  };

  app.get('/api/weather', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ available: false, error: 'Valid lat and lng query parameters are required.' });
      return;
    }

    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cached = weatherCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.searchParams.set('latitude', String(lat));
      url.searchParams.set('longitude', String(lng));
      url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code');
      url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code');
      url.searchParams.set('forecast_days', '5');
      url.searchParams.set('timezone', 'auto');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(url.toString(), { signal: controller.signal });
      clearTimeout(timeout);

      if (!response.ok) {
        res.json({ available: false, reason: 'Weather provider returned an error.' });
        return;
      }

      const data = (await response.json()) as {
        timezone?: string;
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          wind_speed_10m?: number;
          weather_code?: number;
        };
        daily?: {
          time?: string[];
          temperature_2m_max?: number[];
          temperature_2m_min?: number[];
          precipitation_probability_max?: number[];
          weather_code?: number[];
        };
      };

      const currentCode = data.current?.weather_code ?? -1;
      const currentMeta = WMO_LABELS[currentCode] || { label: 'Variable skies', kind: 'cloud' as const };
      const dailyTimes = data.daily?.time || [];
      const forecast = dailyTimes.slice(0, 5).map((dateStr, idx) => {
        const code = data.daily?.weather_code?.[idx] ?? -1;
        const meta = WMO_LABELS[code] || { label: 'Variable', kind: 'cloud' as const };
        return {
          date: dateStr,
          maxC: Math.round(data.daily?.temperature_2m_max?.[idx] ?? 0),
          minC: Math.round(data.daily?.temperature_2m_min?.[idx] ?? 0),
          rainChance: Math.round(data.daily?.precipitation_probability_max?.[idx] ?? 0),
          condition: meta.label,
          kind: meta.kind,
        };
      });

      const payload = {
        available: true,
        source: 'Open-Meteo Live Forecast',
        timezone: data.timezone || 'UTC',
        current: {
          tempC: Math.round(data.current?.temperature_2m ?? 0),
          humidity: Math.round(data.current?.relative_humidity_2m ?? 0),
          windKmh: Math.round(data.current?.wind_speed_10m ?? 0),
          condition: currentMeta.label,
          kind: currentMeta.kind,
        },
        forecast,
      };

      weatherCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60_000, payload });
      res.json(payload);
    } catch {
      res.json({ available: false, reason: 'Live weather forecast is temporarily unavailable.' });
    }
  });

  // World Explorer endpoints (OpenStreetMap / Wikimedia / OSRM / Gemini intent parser)
  const VALID_EXPLORER_CATEGORIES = new Set<ExplorerCategoryId>([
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
    'saved',
  ]);

  app.post('/api/explorer/places', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Valid lat and lng coordinates are required.' });
      return;
    }
    const radiusM = Number.isFinite(Number(body.radiusM)) ? Number(body.radiusM) : 8000;
    const limit = Number.isFinite(Number(body.limit)) ? Number(body.limit) : 65;
    const rawCats = Array.isArray(body.categories) ? body.categories : ['attractions'];
    const categories = rawCats
      .map((c) => String(c) as ExplorerCategoryId)
      .filter((c) => VALID_EXPLORER_CATEGORIES.has(c));

    const rawBounds = body.bounds as Record<string, unknown> | undefined;
    const bounds =
      rawBounds &&
      typeof rawBounds === 'object' &&
      Number.isFinite(Number(rawBounds.west)) &&
      Number.isFinite(Number(rawBounds.south)) &&
      Number.isFinite(Number(rawBounds.east)) &&
      Number.isFinite(Number(rawBounds.north))
        ? {
            west: Math.max(-180, Math.min(180, Number(rawBounds.west))),
            south: Math.max(-90, Math.min(90, Number(rawBounds.south))),
            east: Math.max(-180, Math.min(180, Number(rawBounds.east))),
            north: Math.max(-90, Math.min(90, Number(rawBounds.north))),
          }
        : undefined;

    try {
      const result = await discoverExplorerPlaces({
        lat,
        lng,
        radiusM,
        bounds,
        categories: categories.length > 0 ? categories : ['attractions'],
        limit,
      });
      res.json(result);
    } catch (err) {
      console.error('Explorer places error:', err);
      res.json({ places: [], source: 'unavailable' });
    }
  });

  app.post('/api/explorer/place-details', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = typeof body.id === 'string' ? body.id.trim().slice(0, 120) : '';
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 180) : '';
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!id || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'id, name, lat, and lng are required.' });
      return;
    }
    try {
      const details = await fetchVerifiedPlaceDetails({
        id,
        name,
        city: typeof body.city === 'string' ? body.city.trim().slice(0, 100) : undefined,
        country: typeof body.country === 'string' ? body.country.trim().slice(0, 100) : undefined,
        lat,
        lng,
        wikipedia: typeof body.wikipedia === 'string' ? body.wikipedia.trim().slice(0, 180) : null,
        wikidata: typeof body.wikidata === 'string' ? body.wikidata.trim().slice(0, 60) : null,
      });
      res.json(details);
    } catch (err) {
      console.error('Explorer place-details error:', err);
      res.json({
        photoUrl: null,
        photoAttribution: null,
        photoSourceUrl: null,
        description: null,
        panoramaUrl: null,
        panoramaAttribution: null,
        panoramaTitle: null,
      });
    }
  });

  app.post('/api/explorer/route', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawWaypoints = Array.isArray(body.waypoints) ? body.waypoints : [];
    const waypoints: ExplorerRouteWaypoint[] = rawWaypoints
      .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
      .map((w, idx) => ({
        id: typeof w.id === 'string' ? w.id.slice(0, 120) : `wp-${idx}`,
        name: typeof w.name === 'string' ? w.name.slice(0, 120) : `Stop ${idx + 1}`,
        lat: Number(w.lat),
        lng: Number(w.lng),
      }))
      .filter(
        (w) =>
          Number.isFinite(w.lat) &&
          Number.isFinite(w.lng) &&
          w.lat >= -90 &&
          w.lat <= 90 &&
          w.lng >= -180 &&
          w.lng <= 180
      )
      .slice(0, 8);

    const rawMode = typeof body.mode === 'string' ? body.mode : 'driving';
    const mode: ExplorerRouteMode =
      rawMode === 'walking' || rawMode === 'cycling' ? rawMode : 'driving';

    try {
      const result = await computeRealRoute(waypoints, mode);
      res.json(result);
    } catch (err) {
      console.error('Explorer route error:', err);
      res.json({
        route: null,
        error: 'Unable to calculate a live route right now. Please try again.',
      });
    }
  });

  app.get('/api/photos/destination', async (req: Request, res: Response) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 140) : '';
    const context =
      typeof req.query.context === 'string' ? req.query.context.trim().slice(0, 120) : '';
    const rawHints = typeof req.query.hints === 'string' ? req.query.hints : '';
    const hints = rawHints
      .split(',')
      .map((h) => h.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 3);
    const limitNum = Number(req.query.limit);
    const limit = Number.isFinite(limitNum) ? Math.min(12, Math.max(1, Math.round(limitNum))) : 8;

    if (!query) {
      res.status(400).json({ error: 'Query parameter "q" is required.' });
      return;
    }

    try {
      const result = await fetchDestinationPhotos({
        query,
        context: context || undefined,
        hints,
        limit,
      });
      res.json(result);
    } catch (err) {
      console.error('Destination photography error:', err);
      res.json({
        query,
        matchedPlaceTitle: query,
        photos: [],
        providersUsed: [],
        cached: false,
      });
    }
  });

  app.post('/api/explorer/ai-search', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 500) : '';
    if (!query) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }
    try {
      const result = await runAiWorldExplorerSearch(query);
      res.json(result);
    } catch (err) {
      console.error('Explorer AI search error:', err);
      res.status(500).json({ error: 'Unable to process World Explorer search right now.' });
    }
  });

  // Streaming SSE endpoint for 7-agent workflow execution
  app.post('/api/plan/stream', async (req: Request, res: Response) => {
    const validation = validateTravelInput(req.body);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (!isConfiguredKey(process.env.GEMINI_API_KEY)) {
      res.status(503).json({
        error: 'AI service key is not configured. Please check your environment secrets.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
      }
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      await orchestrateTravelPlan(validation.data, (event) => {
        sendEvent(event);
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while orchestrating the travel plan.';
      console.error('TripMate AI orchestration error:', message);
      sendEvent({
        type: 'error',
        message: message.includes('429')
          ? 'The AI service is temporarily rate-limited. Please wait a moment and try again.'
          : message.includes('API_KEY') || message.includes('PERMISSION_DENIED')
            ? 'Please verify the configured API key in Settings > Secrets.'
            : message,
      });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Targeted partial regeneration endpoint (regenerates only affected agents + re-validates budget)
  app.post(
    '/api/plan/regenerate-section',
    express.json({ limit: '500kb' }),
    async (req: Request, res: Response) => {
      if (!isConfiguredKey(process.env.GEMINI_API_KEY)) {
        res.status(503).json({ error: 'AI service key is not configured.' });
        return;
      }
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawSection = typeof body.section === 'string' ? body.section : '';
      if (rawSection !== 'itinerary' && rawSection !== 'hotels' && rawSection !== 'budget') {
        res.status(400).json({ error: 'section must be "itinerary", "hotels", or "budget".' });
        return;
      }
      const plan = body.plan as CompleteTravelPlan | undefined;
      if (!plan || !plan.sessionId || !plan.request || !plan.destinationResearch || !plan.flights) {
        res.status(400).json({ error: 'Valid existing travel plan is required.' });
        return;
      }
      const rawOverrides =
        body.overrides && typeof body.overrides === 'object'
          ? (body.overrides as Record<string, unknown>)
          : {};
      const overrides = {
        budgetAmount:
          Number.isFinite(Number(rawOverrides.budgetAmount)) && Number(rawOverrides.budgetAmount) > 0
            ? Number(rawOverrides.budgetAmount)
            : undefined,
        accommodationPreference:
          typeof rawOverrides.accommodationPreference === 'string'
            ? rawOverrides.accommodationPreference.slice(0, 80)
            : undefined,
        foodPreference:
          typeof rawOverrides.foodPreference === 'string'
            ? rawOverrides.foodPreference.slice(0, 80)
            : undefined,
        preferences: Array.isArray(rawOverrides.preferences)
          ? rawOverrides.preferences.filter((p): p is string => typeof p === 'string').slice(0, 8)
          : undefined,
      };

      try {
        const updatedPlan = await regeneratePlanSection(
          plan,
          rawSection as RegenerableSection,
          overrides
        );
        res.json({ plan: updatedPlan });
      } catch (err) {
        console.error('Partial regeneration error:', err);
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Unable to regenerate the selected section right now.',
        });
      }
    }
  );

  const maplibreWorkerFile = path.resolve(
    __dirname,
    'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'
  );
  app.get('/maplibre-gl-worker.mjs', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      isProduction ? 'public, max-age=31536000, immutable' : 'no-cache'
    );
    res.sendFile(maplibreWorkerFile);
  });

  const httpServer = http.createServer(app);

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    // Vite 8 still calls transport.connect() inside /@vite/client against default port 24678
    // even when server.ws and server.hmr are explicitly false (DISABLE_HMR=true).
    // Preserve all Vite client exports (createHotContext, updateStyle, removeStyle, injectQuery)
    // while skipping only the unsupported WebSocket dial when HMR is disabled by the host.
    if (hmrDisabled) {
      app.get('/@vite/client', async (_req: Request, res: Response, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            next();
            return;
          }
          const patched = transformed.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            'console.debug("[vite] HMR WebSocket skipped (DISABLE_HMR=true).");'
          );
          res.status(200);
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(patched);
        } catch {
          next();
        }
      });
    }

    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TripMate AI Global server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
