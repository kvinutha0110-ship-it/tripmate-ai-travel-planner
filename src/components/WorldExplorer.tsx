import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from '../lib/maplibre';
import {
  ArrowDown,
  ArrowUp,
  BedDouble,
  Bookmark,
  Camera,
  Check,
  Compass,
  Crosshair,
  ExternalLink,
  Globe2,
  Landmark,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  Minus,
  Mountain,
  Navigation,
  Plus,
  Route,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  TrainFront,
  Trees,
  Trash2,
  Umbrella,
  Utensils,
  Waves,
  X,
} from 'lucide-react';
import { useLivingSky } from '../contexts/LivingSkyContext';
import { DestinationPhotoGallery, PhotoLightboxModal } from './DestinationPhotoGallery';
import { Panorama360Modal } from './Panorama360Modal';
import {
  CATEGORY_MAP,
  EXPLORER_CATEGORIES,
  type ExplorerAiSearchResponse,
  type ExplorerCategoryId,
  type ExplorerMapViewMode,
  type ExplorerPlace,
  type ExplorerRouteMode,
  type ExplorerRouteResult,
  type ExplorerRouteWaypoint,
  type SavedExplorerRoute,
} from '../types/explorer';

export interface ExplorerFocusTarget {
  name: string;
  country?: string;
  state?: string;
  lat: number;
  lng: number;
  zoom?: number;
  categories?: ExplorerCategoryId[];
}

export interface AddToTripPayload {
  destination: string;
  city?: string;
  state?: string;
  country?: string;
  note: string;
  tripDays?: number | null;
  budgetHint?: 'budget' | 'moderate' | 'comfort' | null;
}

interface WorldExplorerProps {
  initialFocus?: ExplorerFocusTarget | null;
  onAddToTrip: (payload: AddToTripPayload) => void;
}

interface GeoAutocompleteItem {
  name: string;
  displayName: string;
  country: string;
  state: string;
  city: string;
  lat: number;
  lng: number;
  type?: string;
  category?: string;
}

interface SavedExplorerState {
  places: ExplorerPlace[];
  routes: SavedExplorerRoute[];
}

const STORAGE_KEY = 'tripmate_saved_explorer_v1';
const WORLD_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

const QUICK_PROMPTS = [
  { label: 'Pondicherry', query: 'Explore Pondicherry hotels, beaches, attractions and restaurants' },
  { label: 'Andhra Pradesh', query: 'Discover tourist attractions and temples in Andhra Pradesh' },
  { label: 'Tirupati', query: 'Show temples, hotels and attractions in Tirupati' },
  { label: 'Beaches in Goa', query: 'Show beaches and resorts in Goa' },
  { label: 'Eiffel Tower dining', query: 'Find restaurants near Eiffel Tower Paris' },
  { label: 'India hill stations', query: 'Show hill stations and mountains in Munnar India' },
];

const FACILITY_FILTERS = ['Wi-Fi', 'Parking', 'Swimming Pool', 'Vegetarian Options', 'Breakfast'];

const CATEGORY_SVG_PATHS: Record<ExplorerCategoryId, string> = {
  hotels: '<path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8"/><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M2 16h20"/>',
  attractions: '<circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  restaurants: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  beaches: '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
  mountains: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
  historical: '<line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
  temples: '<path d="M12 2 4 7v2h16V7l-8-5z"/><path d="M6 9v10"/><path d="M18 9v10"/><path d="M10 19v-5a2 2 0 0 1 4 0v5"/><path d="M3 19h18"/>',
  adventure: '<path d="M2 20c2-1 4-1 6 0s4 1 6 0 4-1 6 0"/><path d="M12 3v12"/><path d="m8 11 4-8 4 8"/>',
  shopping: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  transport: '<rect width="16" height="16" x="4" y="3" rx="2"/><path d="M4 11h16"/><path d="M12 3v8"/><path d="m8 19-2 3"/><path d="m18 22-2-3"/>',
  natural: '<path d="M10 10v.2A3 3 0 0 1 8.9 16v0H5v0h0a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z"/><path d="M7 16v6"/><path d="M17 16v6"/><path d="M14 10v.2a3 3 0 0 0 1.1 5.8H19a3 3 0 0 0 1-5.8V10a3 3 0 0 0-6 0Z"/>',
  saved: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
};

function CategoryIcon({ id, className = 'w-3.5 h-3.5' }: { id: ExplorerCategoryId; className?: string }) {
  switch (id) {
    case 'hotels':
      return <BedDouble className={className} />;
    case 'attractions':
      return <Compass className={className} />;
    case 'restaurants':
      return <Utensils className={className} />;
    case 'beaches':
      return <Umbrella className={className} />;
    case 'mountains':
      return <Mountain className={className} />;
    case 'historical':
      return <Landmark className={className} />;
    case 'temples':
      return <Landmark className={className} />;
    case 'adventure':
      return <Waves className={className} />;
    case 'shopping':
      return <ShoppingBag className={className} />;
    case 'transport':
      return <TrainFront className={className} />;
    case 'natural':
      return <Trees className={className} />;
    case 'saved':
      return <Bookmark className={className} />;
  }
}

function loadSavedState(): SavedExplorerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { places: [], routes: [] };
    const parsed = JSON.parse(raw) as Partial<SavedExplorerState>;
    return {
      places: Array.isArray(parsed.places) ? parsed.places.filter((p) => p && p.id && p.name) : [],
      routes: Array.isArray(parsed.routes) ? parsed.routes.filter((r) => r && r.id && r.route) : [],
    };
  } catch {
    return { places: [], routes: [] };
  }
}

function applyNatureThemeToPositron(map: maplibregl.Map) {
  const safeSetPaint = (layerId: string, prop: string, val: unknown) => {
    try {
      if (map.getLayer(layerId)) {
        map.setPaintProperty(layerId, prop as never, val as never);
      }
    } catch {
      // Ignore layers whose paint properties differ between tile style revisions
    }
  };

  // Soft sage-green land & warm ivory undertones
  safeSetPaint('background', 'background-color', '#E8F0E0');
  safeSetPaint('park', 'fill-color', '#CFE0C8');
  safeSetPaint('landcover_wood', 'fill-color', '#C8D9BE');
  safeSetPaint('landuse_residential', 'fill-color', '#F1F4E9');
  safeSetPaint('landcover_ice_shelf', 'fill-color', '#F8FAF1');
  safeSetPaint('landcover_glacier', 'fill-color', '#F8FAF1');

  // Pale powder-blue oceans & waterways
  safeSetPaint('water', 'fill-color', '#B9DDEB');
  safeSetPaint('waterway', 'line-color', '#9ECBDD');

  // Subtle buildings & roads harmonized to ivory/cream
  safeSetPaint('building', 'fill-color', '#E2E7DA');
  safeSetPaint('highway_motorway_inner', 'line-color', '#F8FAF1');
  safeSetPaint('highway_major_inner', 'line-color', '#F8FAF1');
  safeSetPaint('highway_minor', 'line-color', '#F1F4E9');

  // Crisp, restrained country & state boundaries
  safeSetPaint('boundary_2', 'line-color', '#698562');
  safeSetPaint('boundary_2', 'line-opacity', 0.72);
  safeSetPaint('boundary_3', 'line-color', '#8CA484');
  safeSetPaint('boundary_3', 'line-opacity', 0.55);

  // Elegant forest-green & coastal labels
  for (const labelId of ['label_country_1', 'label_country_2', 'label_country_3', 'label_city_capital', 'label_city', 'label_state', 'label_town', 'label_village', 'label_other']) {
    safeSetPaint(labelId, 'text-color', '#23412B');
    safeSetPaint(labelId, 'text-halo-color', 'rgba(248, 250, 241, 0.88)');
  }
  for (const waterLabelId of ['water_name_point_label', 'water_name_line_label']) {
    safeSetPaint(waterLabelId, 'text-color', '#47768B');
    safeSetPaint(waterLabelId, 'text-halo-color', 'rgba(232, 244, 249, 0.75)');
  }
}

function addOverlaySourcesAndLayers(map: maplibregl.Map) {
  // Raster overlays for Terrain & Satellite modes
  if (!map.getSource('opentopomap-src')) {
    map.addSource('opentopomap-src', {
      type: 'raster',
      tiles: [
        'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenTopoMap (CC-BY-SA)',
    });
  }
  if (!map.getSource('esri-sat-src')) {
    map.addSource('esri-sat-src', {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: '© Esri, Maxar, Earthstar Geographics',
    });
  }

  const firstSymbolLayer = map
    .getStyle()
    .layers?.find((l: maplibregl.LayerSpecification) => l.type === 'symbol')?.id;

  if (!map.getLayer('terrain-raster-layer')) {
    map.addLayer(
      {
        id: 'terrain-raster-layer',
        type: 'raster',
        source: 'opentopomap-src',
        layout: { visibility: 'none' },
        paint: { 'raster-opacity': 0.96 },
      },
      firstSymbolLayer
    );
  }

  if (!map.getLayer('satellite-raster-layer')) {
    map.addLayer(
      {
        id: 'satellite-raster-layer',
        type: 'raster',
        source: 'esri-sat-src',
        layout: { visibility: 'none' },
        paint: { 'raster-opacity': 1 },
      },
      firstSymbolLayer
    );
  }

  // Real route geometry source & layers
  if (!map.getSource('explorer-route-src')) {
    map.addSource('explorer-route-src', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }
  if (!map.getLayer('explorer-route-casing')) {
    map.addLayer({
      id: 'explorer-route-casing',
      type: 'line',
      source: 'explorer-route-src',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#F8FAF1', 'line-width': 7, 'line-opacity': 0.9 },
    });
  }
  if (!map.getLayer('explorer-route-line')) {
    map.addLayer({
      id: 'explorer-route-line',
      type: 'line',
      source: 'explorer-route-src',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#315C3B', 'line-width': 4, 'line-dasharray': [1, 0] },
    });
  }

  // Clustered GeoJSON source for places (HTML icons render unclustered points)
  if (!map.getSource('explorer-places-src')) {
    map.addSource('explorer-places-src', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      cluster: true,
      clusterMaxZoom: 12,
      clusterRadius: 46,
    });
  }
  if (!map.getLayer('explorer-clusters')) {
    map.addLayer({
      id: 'explorer-clusters',
      type: 'circle',
      source: 'explorer-places-src',
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': [
          'step',
          ['get', 'point_count'],
          '#78966B',
          10,
          '#4B7455',
          25,
          '#315C3B',
        ],
        'circle-radius': ['step', ['get', 'point_count'], 18, 10, 22, 25, 26],
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#F8FAF1',
        'circle-opacity': 0.92,
      },
    });
  }
  if (!map.getLayer('explorer-cluster-count')) {
    map.addLayer({
      id: 'explorer-cluster-count',
      type: 'symbol',
      source: 'explorer-places-src',
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-size': 12,
        'text-font': ['Noto Sans Bold'],
      },
      paint: {
        'text-color': '#F8FAF1',
      },
    });
  }
}

function buildMarkerElement(place: ExplorerPlace, isSelected: boolean, isSaved: boolean): HTMLButtonElement {
  const cat = CATEGORY_MAP[place.category] || CATEGORY_MAP.attractions;
  const el = document.createElement('button');
  el.type = 'button';
  el.title = place.name;
  el.setAttribute('aria-label', `${place.name} (${cat.shortLabel})`);
  const bg = isSelected ? '#315C3B' : isSaved ? '#D9B978' : cat.color;
  const size = isSelected ? 36 : 30;
  el.style.cssText = `
    width:${size}px;
    height:${size}px;
    border-radius:9999px;
    background:${bg};
    color:#F8FAF1;
    border:${isSelected ? '3px solid #D8EEE5' : '2px solid #F8FAF1'};
    box-shadow:${isSelected ? '0 6px 18px rgba(49,92,59,0.45)' : '0 3px 10px rgba(24,38,30,0.28)'};
    display:flex;
    align-items:center;
    justify-content:center;
    cursor:pointer;
    transition:transform 0.14s ease, box-shadow 0.14s ease;
    padding:0;
  `;
  el.innerHTML = `<svg width="${isSelected ? 17 : 14}" height="${isSelected ? 17 : 14}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${CATEGORY_SVG_PATHS[place.category] || CATEGORY_SVG_PATHS.attractions}</svg>`;
  el.onmouseenter = () => {
    el.style.transform = 'scale(1.14)';
  };
  el.onmouseleave = () => {
    el.style.transform = 'scale(1)';
  };
  return el;
}

export const WorldExplorer: React.FC<WorldExplorerProps> = ({ initialFocus, onAddToTrip }) => {
  const { isDarkTheme, isSkyActive, syncDestinationLocation } = useLivingSky();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const htmlMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const routeMarkersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const destinationMarkerRef = useRef<maplibregl.Marker | null>(null);
  const placesByIdRef = useRef<Map<string, ExplorerPlace>>(new Map());

  const [mapReady, setMapReady] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ExplorerMapViewMode>('world');
  const [selectedCategories, setSelectedCategories] = useState<ExplorerCategoryId[]>([
    'attractions',
    'hotels',
  ]);

  // Search & AI state
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<GeoAutocompleteItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isSearchingAi, setIsSearchingAi] = useState(false);
  const [aiResult, setAiResult] = useState<ExplorerAiSearchResponse | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [selectedDestination, setSelectedDestination] = useState<{
    name: string;
    label: string;
    lat: number;
    lng: number;
  } | null>(null);

  // Places state
  const [discoveredPlaces, setDiscoveredPlaces] = useState<ExplorerPlace[]>([]);
  const [isLoadingPlaces, setIsLoadingPlaces] = useState(false);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [loadingDetailsFor, setLoadingDetailsFor] = useState<string | null>(null);
  const [listFilterText, setListFilterText] = useState('');

  // Sidebar & filters
  const [sideTab, setSideTab] = useState<'discover' | 'nearby' | 'route' | 'saved'>('discover');
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [radiusKm, setRadiusKm] = useState(10);
  const [facilityFilter, setFacilityFilter] = useState<string[]>([]);
  const [priceFilter, setPriceFilter] = useState<'all' | 'free'>('all');

  // Route planner state
  const [waypoints, setWaypoints] = useState<ExplorerRouteWaypoint[]>([]);
  const [routeMode, setRouteMode] = useState<ExplorerRouteMode>('driving');
  const [routeResult, setRouteResult] = useState<ExplorerRouteResult | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [isComputingRoute, setIsComputingRoute] = useState(false);
  const [routeSaveName, setRouteSaveName] = useState('');

  // Saved places & routes
  const [savedState, setSavedState] = useState<SavedExplorerState>(() => loadSavedState());

  // 360° panorama viewer modal & photo lightbox
  const [panoramaPlace, setPanoramaPlace] = useState<ExplorerPlace | null>(null);
  const [placeLightboxOpen, setPlaceLightboxOpen] = useState(false);

  // Current map center tracker
  const lastSearchCenterRef = useRef<{ lat: number; lng: number; label: string } | null>(null);

  const persistSaved = useCallback((next: SavedExplorerState) => {
    setSavedState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const savedIdSet = useMemo(
    () => new Set(savedState.places.map((p) => p.id)),
    [savedState.places]
  );

  // Combine discovered places with saved places if 'saved' category is active
  const visiblePlaces = useMemo(() => {
    const map = new Map<string, ExplorerPlace>();
    for (const p of discoveredPlaces) {
      if (selectedCategories.includes(p.category)) {
        map.set(p.id, p);
      }
    }
    if (selectedCategories.includes('saved')) {
      for (const s of savedState.places) {
        map.set(s.id, { ...s, category: s.category || 'saved' });
      }
    }
    const list = Array.from(map.values());
    return list.filter((place) => {
      if (facilityFilter.length > 0) {
        const lowerFacs = place.facilities.map((f) => f.toLowerCase());
        const matchesAll = facilityFilter.every((req) =>
          lowerFacs.some((f) => f.includes(req.toLowerCase()))
        );
        if (!matchesAll) return false;
      }
      if (priceFilter === 'free') {
        const pNote = (place.priceNote || place.priceLevel || '').toLowerCase();
        if (!pNote.includes('free')) return false;
      }
      return true;
    });
  }, [discoveredPlaces, savedState.places, selectedCategories, facilityFilter, priceFilter]);

  const filteredListPlaces = useMemo(() => {
    const q = listFilterText.trim().toLowerCase();
    if (!q) return visiblePlaces;
    return visiblePlaces.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.subCategory.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q)
    );
  }, [visiblePlaces, listFilterText]);

  const selectedPlace = useMemo(() => {
    if (!selectedPlaceId) return null;
    return (
      discoveredPlaces.find((p) => p.id === selectedPlaceId) ||
      savedState.places.find((p) => p.id === selectedPlaceId) ||
      null
    );
  }, [selectedPlaceId, discoveredPlaces, savedState.places]);

  useEffect(() => {
    const m = new Map<string, ExplorerPlace>();
    for (const p of visiblePlaces) m.set(p.id, p);
    for (const s of savedState.places) if (!m.has(s.id)) m.set(s.id, s);
    placesByIdRef.current = m;
  }, [visiblePlaces, savedState.places]);

  const placeDestinationPin = useCallback(
    (name: string, label: string, lat: number, lng: number) => {
      setSelectedDestination({ name, label, lat, lng });
      const map = mapRef.current;
      if (!map) return;
      destinationMarkerRef.current?.remove();
      const pin = document.createElement('div');
      pin.style.cssText = `
        display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;
      `;
      const labelEl = document.createElement('div');
      labelEl.style.cssText =
        'background:#315C3B;color:#F8FAF1;font-size:11px;font-weight:600;padding:3px 9px;border-radius:9999px;border:1.5px solid #D9B978;box-shadow:0 4px 12px rgba(24,38,30,0.3);white-space:nowrap;max-width:210px;overflow:hidden;text-overflow:ellipsis;margin-bottom:4px;';
      labelEl.textContent = name;
      const dotEl = document.createElement('div');
      dotEl.style.cssText =
        'width:18px;height:18px;border-radius:9999px;background:#D9B978;border:3px solid #315C3B;box-shadow:0 3px 10px rgba(24,38,30,0.38);';
      pin.appendChild(labelEl);
      pin.appendChild(dotEl);

      const popupEl = document.createElement('div');
      popupEl.style.cssText = 'font-size:12px;color:#18261E;';
      const strongEl = document.createElement('strong');
      strongEl.textContent = label;
      const coordsEl = document.createElement('div');
      coordsEl.style.cssText = 'color:#556B5B;margin-top:2px;';
      coordsEl.textContent = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      popupEl.appendChild(strongEl);
      popupEl.appendChild(coordsEl);

      destinationMarkerRef.current = new maplibregl.Marker({ element: pin, anchor: 'bottom' })
        .setLngLat([lng, lat])
        .setPopup(new maplibregl.Popup({ offset: 28 }).setDOMContent(popupEl))
        .addTo(map);
    },
    []
  );

  const fetchPlacesAround = useCallback(
    async (
      lat: number,
      lng: number,
      categories: ExplorerCategoryId[],
      radiusOverrideKm?: number,
      label?: string,
      bounds?: { west: number; south: number; east: number; north: number }
    ) => {
      const osmCats = categories.filter((c) => c !== 'saved');
      if (osmCats.length === 0) {
        setDiscoveredPlaces([]);
        return;
      }
      setIsLoadingPlaces(true);
      setStatusNotice(null);
      lastSearchCenterRef.current = { lat, lng, label: label || 'Current map area' };
      try {
        const res = await fetch('/api/explorer/places', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lat,
            lng,
            radiusM: Math.round((radiusOverrideKm ?? radiusKm) * 1000),
            bounds,
            categories: osmCats,
            limit: 70,
          }),
        });
        const data = (await res.json()) as {
          places?: ExplorerPlace[];
          source?: string;
        };
        if (Array.isArray(data.places)) {
          setDiscoveredPlaces(data.places);
          if (data.source === 'unavailable') {
            setStatusNotice('Live place directory is temporarily busy. Zoom closer or retry shortly.');
          } else if (data.places.length === 0) {
            setStatusNotice('No mapped places matched those categories in this area. Try widening the radius or adding categories.');
          }
        }
      } catch {
        setStatusNotice('Unable to reach live place data right now.');
      } finally {
        setIsLoadingPlaces(false);
      }
    },
    [radiusKm]
  );

  const loadPlaceDetails = useCallback(async (place: ExplorerPlace) => {
    setSelectedPlaceId(place.id);
    setLoadingDetailsFor(place.id);
    try {
      const res = await fetch('/api/explorer/place-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: place.id,
          name: place.name,
          city: place.city,
          country: place.country,
          lat: place.lat,
          lng: place.lng,
          wikipedia: place.wikipedia,
          wikidata: place.wikidata,
        }),
      });
      if (!res.ok) return;
      const details = (await res.json()) as Partial<ExplorerPlace>;
      setDiscoveredPlaces((prev) =>
        prev.map((item) => (item.id === place.id ? { ...item, ...details } : item))
      );
      setSavedState((prev) => {
        if (!prev.places.some((s) => s.id === place.id)) return prev;
        const nextPlaces = prev.places.map((s) =>
          s.id === place.id ? { ...s, ...details } : s
        );
        const next = { ...prev, places: nextPlaces };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    } catch {
      // Keep base place details intact
    } finally {
      setLoadingDetailsFor((cur) => (cur === place.id ? null : cur));
    }
  }, []);

  // Sync custom HTML markers for unclustered points in viewport
  const syncHtmlMarkers = useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getSource('explorer-places-src')) return;

    let unclusteredFeatures: maplibregl.GeoJSONFeature[] = [];
    try {
      unclusteredFeatures = map.querySourceFeatures('explorer-places-src', {
        filter: ['!', ['has', 'point_count']],
      });
    } catch {
      return;
    }

    const bounds = map.getBounds();
    const visibleIds = new Set<string>();
    const zoom = map.getZoom();

    for (const feature of unclusteredFeatures) {
      const id = String(feature.properties?.id || '');
      if (!id || visibleIds.has(id)) continue;
      const place = placesByIdRef.current.get(id);
      if (!place) continue;
      if (zoom >= 3 && !bounds.contains([place.lng, place.lat])) continue;
      visibleIds.add(id);

      const existing = htmlMarkersRef.current.get(id);
      const isSelected = selectedPlaceId === id;
      const isSaved = savedIdSet.has(id);

      if (existing) {
        const nextEl = buildMarkerElement(place, isSelected, isSaved);
        nextEl.onclick = (e) => {
          e.stopPropagation();
          loadPlaceDetails(place);
          map.easeTo({ center: [place.lng, place.lat], zoom: Math.max(map.getZoom(), 13.5), duration: 600 });
        };
        const currentEl = existing.getElement();
        currentEl.style.cssText = nextEl.style.cssText;
        currentEl.innerHTML = nextEl.innerHTML;
        currentEl.onclick = nextEl.onclick;
        currentEl.title = place.name;
      } else if (htmlMarkersRef.current.size < 85) {
        const el = buildMarkerElement(place, isSelected, isSaved);
        el.onclick = (e) => {
          e.stopPropagation();
          loadPlaceDetails(place);
          map.easeTo({ center: [place.lng, place.lat], zoom: Math.max(map.getZoom(), 13.5), duration: 600 });
        };
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([place.lng, place.lat])
          .addTo(map);
        htmlMarkersRef.current.set(id, marker);
      }
    }

    for (const [id, marker] of htmlMarkersRef.current.entries()) {
      if (!visibleIds.has(id)) {
        marker.remove();
        htmlMarkersRef.current.delete(id);
      }
    }
  }, [loadPlaceDetails, savedIdSet, selectedPlaceId]);

  // Initialize MapLibre GL map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      setWebglError('WebGL is disabled or unavailable in this browser. Please enable hardware acceleration to view the interactive world map.');
      return;
    }

    const startCenter: [number, number] = initialFocus
      ? [initialFocus.lng, initialFocus.lat]
      : [20, 18];
    const startZoom = initialFocus ? (initialFocus.zoom ?? 11.5) : 1.75;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: WORLD_STYLE_URL,
      center: startCenter,
      zoom: startZoom,
      minZoom: 1.2,
      maxZoom: 19,
      pitchWithRotate: true,
      dragRotate: true,
      localIdeographFontFamily: "'Noto Sans', sans-serif",
      attributionControl: { compact: true },
      transformRequest: (url, resourceType) => {
        if (
          resourceType === 'Glyphs' &&
          url.startsWith('https://tiles.openfreemap.org/fonts/')
        ) {
          const match = url.match(
            /^https:\/\/tiles\.openfreemap\.org\/fonts\/([^/]+)\/([^/?#]+\.pbf)/
          );
          if (match) {
            const rawFontStack = decodeURIComponent(match[1]);
            const rangePart = match[2];
            if (rawFontStack.includes(',') || !/^Noto Sans (Regular|Bold|Italic)$/.test(rawFontStack)) {
              const lower = rawFontStack.toLowerCase();
              const normalizedFont = lower.includes('bold')
                ? 'Noto Sans Bold'
                : lower.includes('italic')
                  ? 'Noto Sans Italic'
                  : 'Noto Sans Regular';
              return {
                url: `https://tiles.openfreemap.org/fonts/${encodeURIComponent(normalizedFont)}/${rangePart}`,
              };
            }
          }
        }
        return { url };
      },
    });

    map.on('load', () => {
      applyNatureThemeToPositron(map);
      addOverlaySourcesAndLayers(map);

      // Click cluster to smoothly expand
      map.on('click', 'explorer-clusters', async (e: maplibregl.MapLayerMouseEvent) => {
        const features = map.queryRenderedFeatures(e.point, {
          layers: ['explorer-clusters'],
        });
        const cluster = features[0];
        if (!cluster) return;
        const clusterId = cluster.properties?.cluster_id as number;
        const src = map.getSource('explorer-places-src') as maplibregl.GeoJSONSource | undefined;
        if (!src) return;
        try {
          const nextZoom = await src.getClusterExpansionZoom(clusterId);
          const coords = (cluster.geometry as GeoJSON.Point).coordinates as [number, number];
          map.easeTo({ center: coords, zoom: nextZoom + 0.5, duration: 550 });
        } catch {
          // ignore
        }
      });

      map.on('mouseenter', 'explorer-clusters', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'explorer-clusters', () => {
        map.getCanvas().style.cursor = '';
      });

      setMapReady(true);
    });

    map.on('error', () => {
      // Non-fatal tile load failures are handled gracefully
    });

    mapRef.current = map;
    const markersMap = htmlMarkersRef.current;

    return () => {
      for (const m of markersMap.values()) m.remove();
      markersMap.clear();
      for (const rm of routeMarkersRef.current) rm.remove();
      routeMarkersRef.current = [];
      userMarkerRef.current?.remove();
      destinationMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Re-sync HTML markers on map pan/zoom/idle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const handler = () => syncHtmlMarkers();
    map.on('moveend', handler);
    map.on('zoomend', handler);
    map.on('sourcedata', handler);
    syncHtmlMarkers();
    return () => {
      map.off('moveend', handler);
      map.off('zoomend', handler);
      map.off('sourcedata', handler);
    };
  }, [mapReady, syncHtmlMarkers]);

  // Push GeoJSON features whenever visiblePlaces changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('explorer-places-src') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    const geojson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: visiblePlaces.map((p) => ({
        type: 'Feature',
        properties: {
          id: p.id,
          name: p.name,
          category: p.category,
        },
        geometry: {
          type: 'Point',
          coordinates: [p.lng, p.lat],
        },
      })),
    };
    src.setData(geojson);
    setTimeout(() => syncHtmlMarkers(), 80);
  }, [mapReady, visiblePlaces, syncHtmlMarkers]);

  // Toggle view mode layers (World / Terrain / Satellite)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer('terrain-raster-layer')) {
      map.setLayoutProperty(
        'terrain-raster-layer',
        'visibility',
        viewMode === 'terrain' ? 'visible' : 'none'
      );
    }
    if (map.getLayer('satellite-raster-layer')) {
      map.setLayoutProperty(
        'satellite-raster-layer',
        'visibility',
        viewMode === 'satellite' ? 'visible' : 'none'
      );
    }
  }, [mapReady, viewMode]);

  // Handle initial focus passed from Planner or ResultsDashboard
  useEffect(() => {
    if (!mapReady || !initialFocus || !mapRef.current) return;
    const cats = initialFocus.categories?.length
      ? initialFocus.categories
      : ['attractions', 'hotels'];
    setSelectedCategories(cats as ExplorerCategoryId[]);
    mapRef.current.flyTo({
      center: [initialFocus.lng, initialFocus.lat],
      zoom: initialFocus.zoom ?? 12.2,
      duration: 1200,
    });
    fetchPlacesAround(
      initialFocus.lat,
      initialFocus.lng,
      cats as ExplorerCategoryId[],
      10,
      initialFocus.name
    );
  }, [mapReady, initialFocus, fetchPlacesAround]);

  // Push route line + numbered waypoint pins onto map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('explorer-route-src') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features: routeResult?.coordinates?.length
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: routeResult.coordinates,
                },
              },
            ]
          : [],
      });
    }

    for (const rm of routeMarkersRef.current) rm.remove();
    routeMarkersRef.current = [];
    waypoints.forEach((wp, idx) => {
      const badge = document.createElement('div');
      badge.style.cssText = `
        width:24px;height:24px;border-radius:9999px;
        background:#D9B978;color:#18261E;font-weight:700;font-size:11px;
        border:2px solid #315C3B;display:flex;align-items:center;justify-content:center;
        box-shadow:0 3px 10px rgba(24,38,30,0.28);
      `;
      badge.textContent = String(idx + 1);
      const marker = new maplibregl.Marker({ element: badge, anchor: 'bottom' })
        .setLngLat([wp.lng, wp.lat])
        .setPopup(new maplibregl.Popup({ offset: 16 }).setText(`Stop ${idx + 1}: ${wp.name}`))
        .addTo(map);
      routeMarkersRef.current.push(marker);
    });
  }, [mapReady, routeResult, waypoints]);

  // Autocomplete search debounce
  useEffect(() => {
    const q = searchInput.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
        const data = (await res.json()) as { results?: GeoAutocompleteItem[] };
        setSuggestions(Array.isArray(data.results) ? data.results.slice(0, 6) : []);
      } catch {
        setSuggestions([]);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleSelectSuggestion = (item: GeoAutocompleteItem) => {
    setSearchInput(item.displayName || item.name);
    setShowSuggestions(false);
    setAiResult(null);
    const map = mapRef.current;
    if (!map) return;

    const kind = (item.category || item.type || '').toLowerCase();
    const zoomByType =
      kind === 'country'
        ? 4.8
        : kind === 'state' || kind === 'administrative'
          ? 6.8
          : ['landmark', 'tower', 'beach', 'mountain', 'temple', 'historical', 'hotel', 'restaurant'].includes(kind)
            ? 14.8
            : 12.2;
    const label = item.displayName || [item.name, item.state, item.country].filter(Boolean).join(', ');
    placeDestinationPin(item.name, label, item.lat, item.lng);
    map.flyTo({ center: [item.lng, item.lat], zoom: zoomByType, duration: 1100 });
    syncDestinationLocation({
      name: item.city || item.name || item.country,
      country: item.country,
      lat: item.lat,
      lng: item.lng,
    });
    const fetchRadius = kind === 'country' || kind === 'state' || kind === 'administrative' ? 22 : radiusKm;
    fetchPlacesAround(item.lat, item.lng, selectedCategories, fetchRadius, item.name);
    setSideTab('discover');
  };

  const handleAiSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? searchInput).trim();
    if (!q) return;
    if (queryOverride) setSearchInput(queryOverride);
    setShowSuggestions(false);
    setIsSearchingAi(true);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/explorer/ai-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const data = (await res.json()) as ExplorerAiSearchResponse;
      setAiResult(data);
      if (Array.isArray(data.places)) {
        setDiscoveredPlaces(data.places);
      }
      const returnedCats = new Set<ExplorerCategoryId>(data.categories || []);
      if (Array.isArray(data.places)) {
        for (const p of data.places) returnedCats.add(p.category);
      }
      if (returnedCats.size > 0) {
        setSelectedCategories(Array.from(returnedCats));
      }
      if (data.destination && mapRef.current) {
        const destKind = (data.destination.category || '').toLowerCase();
        const destZoom =
          destKind === 'country'
            ? 4.8
            : destKind === 'state' || destKind === 'administrative'
              ? 6.8
              : ['landmark', 'tower', 'beach', 'mountain', 'temple', 'historical', 'hotel', 'restaurant'].includes(destKind)
                ? 14.8
                : 12.2;
        const destLabel =
          data.destination.displayName ||
          [data.destination.name, data.destination.state, data.destination.country].filter(Boolean).join(', ');
        placeDestinationPin(
          data.destination.name,
          destLabel,
          data.destination.lat,
          data.destination.lng
        );
        mapRef.current.flyTo({
          center: [data.destination.lng, data.destination.lat],
          zoom: destZoom,
          duration: 1200,
        });
        lastSearchCenterRef.current = {
          lat: data.destination.lat,
          lng: data.destination.lng,
          label: destLabel,
        };
        syncDestinationLocation({
          name: data.destination.name,
          country: data.destination.country,
          lat: data.destination.lat,
          lng: data.destination.lng,
        });
      }
      if (data.notice) setStatusNotice(data.notice);
      setSideTab('discover');
    } catch {
      setStatusNotice('World Explorer search failed temporarily. Please try again.');
    } finally {
      setIsSearchingAi(false);
    }
  };

  const toggleCategory = (catId: ExplorerCategoryId) => {
    setSelectedCategories((prev) => {
      const next = prev.includes(catId)
        ? prev.filter((c) => c !== catId)
        : [...prev, catId];
      const finalCats = next.length > 0 ? next : [catId];

      // Fetch live OSM data if we've already focused on a place
      if (
        catId !== 'saved' &&
        !prev.includes(catId) &&
        lastSearchCenterRef.current
      ) {
        fetchPlacesAround(
          lastSearchCenterRef.current.lat,
          lastSearchCenterRef.current.lng,
          finalCats,
          radiusKm,
          lastSearchCenterRef.current.label
        );
      } else if (
        catId !== 'saved' &&
        !prev.includes(catId) &&
        mapRef.current &&
        mapRef.current.getZoom() >= 6
      ) {
        const c = mapRef.current.getCenter();
        fetchPlacesAround(c.lat, c.lng, finalCats, radiusKm, 'Map view');
      }
      return finalCats;
    });
  };

  const handleToggleSavePlace = (place: ExplorerPlace) => {
    const exists = savedState.places.some((p) => p.id === place.id);
    const nextPlaces = exists
      ? savedState.places.filter((p) => p.id !== place.id)
      : [{ ...place, source: 'saved' as const }, ...savedState.places].slice(0, 80);
    persistSaved({ ...savedState, places: nextPlaces });
  };

  const handleAddToRoute = (place: ExplorerPlace) => {
    setWaypoints((prev) => {
      if (prev.some((w) => w.id === place.id)) return prev;
      return [...prev, { id: place.id, name: place.name, lat: place.lat, lng: place.lng }].slice(0, 8);
    });
    setRouteError(null);
    setSideTab('route');
    setMobilePanelOpen(true);
  };

  const handleMoveWaypoint = (idx: number, dir: -1 | 1) => {
    setWaypoints((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    setRouteResult(null);
  };

  const handleComputeRoute = async () => {
    if (waypoints.length < 2) {
      setRouteError('Add at least 2 places to compute a real route.');
      return;
    }
    setIsComputingRoute(true);
    setRouteError(null);
    try {
      const res = await fetch('/api/explorer/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ waypoints, mode: routeMode }),
      });
      const data = (await res.json()) as { route: ExplorerRouteResult | null; error?: string };
      if (!data.route) {
        setRouteResult(null);
        setRouteError(data.error || 'Unable to find a route for these stops.');
        return;
      }
      setRouteResult(data.route);
      if (mapRef.current && data.route.coordinates.length > 1) {
        const bounds = new maplibregl.LngLatBounds();
        for (const coord of data.route.coordinates) bounds.extend(coord);
        mapRef.current.fitBounds(bounds, { padding: 72, duration: 800 });
      }
    } catch {
      setRouteError('Routing service could not be reached right now.');
    } finally {
      setIsComputingRoute(false);
    }
  };

  const handleSaveRoute = () => {
    if (!routeResult) return;
    const label =
      routeSaveName.trim() ||
      `${waypoints[0]?.name || 'Start'} → ${waypoints[waypoints.length - 1]?.name || 'End'}`;
    const entry: SavedExplorerRoute = {
      id: `route-${Date.now()}`,
      name: label,
      createdAt: new Date().toISOString(),
      route: routeResult,
    };
    persistSaved({ ...savedState, routes: [entry, ...savedState.routes].slice(0, 20) });
    setRouteSaveName('');
    setStatusNotice(`Saved route "${label}" locally.`);
  };

  const handleLocateUser = () => {
    if (!navigator.geolocation) {
      setStatusNotice('Geolocation is not supported in this browser.');
      return;
    }
    setStatusNotice('Requesting your current location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setStatusNotice(null);
        const map = mapRef.current;
        if (!map) return;
        userMarkerRef.current?.remove();
        const dot = document.createElement('div');
        dot.style.cssText =
          'width:16px;height:16px;border-radius:9999px;background:#3F7D96;border:3px solid #F8FAF1;box-shadow:0 0 0 6px rgba(63,125,150,0.28);';
        userMarkerRef.current = new maplibregl.Marker({ element: dot })
          .setLngLat([lng, lat])
          .addTo(map);
        map.flyTo({ center: [lng, lat], zoom: 12.8, duration: 1000 });
        fetchPlacesAround(lat, lng, selectedCategories, radiusKm, 'Your location');
      },
      () => {
        setStatusNotice('Location access was denied. You can search any destination above instead.');
      },
      { timeout: 8000 }
    );
  };

  const handleSearchThisArea = () => {
    const map = mapRef.current;
    if (!map) return;
    const c = map.getCenter();
    const b = map.getBounds();
    const bounds = {
      west: b.getWest(),
      south: b.getSouth(),
      east: b.getEast(),
      north: b.getNorth(),
    };
    fetchPlacesAround(c.lat, c.lng, selectedCategories, radiusKm, 'Current map area', bounds);
  };

  // Living Sky harmonized translucent surface tokens
  const surfacePanel = !isSkyActive
    ? 'bg-[#F8FAF1]/96 border-[#DCE4D5] text-[#18261E]'
    : isDarkTheme
      ? 'bg-[#0E1E18]/76 border-white/18 text-[#F1F4E9]'
      : 'bg-[#F8FAF1]/80 border-white/65 text-[#18261E]';

  const subtleCard = !isSkyActive
    ? 'bg-[#F1F4E9] border-[#DCE4D5]'
    : isDarkTheme
      ? 'bg-[#162C24]/72 border-white/12'
      : 'bg-[#F1F4E9]/84 border-[#D6E0D0]';

  const mutedText = isDarkTheme ? 'text-[#C2D2C7]' : 'text-[#4F6555]';

  return (
    <section className="space-y-4">
      {/* Header & Top AI Search Bar */}
      <div className={`rounded-2xl border p-4 sm:p-5 tm-shadow transition-colors ${surfacePanel}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3.5">
          <div>
            <div className="flex items-center gap-2">
              <Globe2 className={`w-5 h-5 ${isDarkTheme ? 'text-[#9AD0B3]' : 'text-[#315C3B]'}`} />
              <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">
                World Explorer
              </h1>
            </div>
            <p className={`text-xs sm:text-sm mt-0.5 ${mutedText}`}>
              Explore countries, regions, cities, beaches, mountains, stays & real routes worldwide.
            </p>
          </div>

          {/* 3 Map View Mode Switcher */}
          <div className={`inline-flex items-center p-1 rounded-xl border self-start ${subtleCard}`}>
            {(
              [
                { id: 'world', label: 'World' },
                { id: 'terrain', label: 'Terrain' },
                { id: 'satellite', label: 'Satellite' },
              ] as Array<{ id: ExplorerMapViewMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  viewMode === m.id
                    ? 'bg-[#315C3B] text-[#F8FAF1]'
                    : isDarkTheme
                      ? 'text-[#D0DDD4] hover:text-white'
                      : 'text-[#315C3B] hover:bg-[#D8EEE5]/60'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Rounded Sage/Mint Search Bar */}
        <div className="relative">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#78966B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAiSearch();
                  }
                }}
                placeholder='Search a country, city, or ask e.g. "Find hotels in Pondicherry"...'
                className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#F8FAF1] text-[#18261E] placeholder-[#6B7E70] border border-[#C6D6BF] focus:outline-none focus:ring-2 focus:ring-[#78966B] text-sm"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSuggestions([]);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7E70] hover:text-[#18261E] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {/* Autocomplete dropdown */}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl bg-[#F8FAF1] border border-[#C6D6BF] shadow-xl overflow-hidden text-[#18261E]">
                  {suggestions.map((s) => (
                    <button
                      key={`${s.lat}-${s.lng}-${s.displayName}`}
                      type="button"
                      onMouseDown={() => handleSelectSuggestion(s)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-[#D8EEE5]/60 border-b last:border-b-0 border-[#E7ECE2] flex items-start gap-2.5 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-[#315C3B] mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{s.name}</p>
                        <p className="text-[11px] text-[#556B5B] truncate">{s.displayName}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleAiSearch()}
              disabled={isSearchingAi || !searchInput.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#315C3B] hover:bg-[#24452C] disabled:opacity-60 text-[#F8FAF1] text-sm font-medium cursor-pointer whitespace-nowrap"
            >
              {isSearchingAi ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 text-[#D9B978]" />
              )}
              <span>AI Explore</span>
            </button>
          </div>

          {/* Quick natural-language prompts */}
          <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                onClick={() => handleAiSearch(qp.query)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                  isDarkTheme
                    ? 'bg-[#173026]/65 hover:bg-[#214235] border-white/15 text-[#D8EEE5]'
                    : 'bg-[#EDF2ED] hover:bg-[#D8EEE5] border-[#CEDBC8] text-[#315C3B]'
                }`}
              >
                {qp.label}
              </button>
            ))}
          </div>
        </div>

        {/* 12 Multi-Select Category Chips */}
        <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-3 border-t border-[#D6E0D0]/60">
          {EXPLORER_CATEGORIES.map((cat) => {
            const active = selectedCategories.includes(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => toggleCategory(cat.id)}
                title={cat.description}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-all ${
                  active
                    ? 'bg-[#315C3B] text-[#F8FAF1] border-[#315C3B] shadow-sm'
                    : isDarkTheme
                      ? 'bg-[#152B23]/65 text-[#D8E5DC] border-white/15 hover:bg-[#1E3D31]'
                      : 'bg-[#F8FAF1]/90 text-[#2E4836] border-[#D6E0D0] hover:bg-[#D8EEE5]/60'
                }`}
              >
                <CategoryIcon id={cat.id} className="w-3.5 h-3.5 shrink-0" />
                <span>{cat.shortLabel}</span>
                {cat.id === 'saved' && savedState.places.length > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] bg-[#D9B978] text-[#18261E] font-semibold">
                    {savedState.places.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* AI Result Summary Banner */}
        {aiResult && (
          <div className={`mt-3 rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${subtleCard}`}>
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-[#D9B978] shrink-0" />
              <span className="font-medium">{aiResult.summary}</span>
              {aiResult.budgetHint && (
                <span className="px-2 py-0.5 rounded-md bg-[#D8EEE5] text-[#315C3B] font-medium capitalize">
                  {aiResult.budgetHint}
                </span>
              )}
              {aiResult.tripDays && (
                <span className="px-2 py-0.5 rounded-md bg-[#B9DDEB] text-[#1E3F52] font-medium">
                  {aiResult.tripDays} days
                </span>
              )}
            </div>
            {aiResult.destination && (
              <button
                type="button"
                onClick={() =>
                  onAddToTrip({
                    destination: aiResult.destination!.name,
                    city: aiResult.destination!.name,
                    state: aiResult.destination!.state,
                    country: aiResult.destination!.country,
                    note: aiResult.query,
                    tripDays: aiResult.tripDays,
                    budgetHint: aiResult.budgetHint,
                  })
                }
                className="px-3 py-1 rounded-lg bg-[#315C3B] text-[#F8FAF1] font-medium cursor-pointer hover:bg-[#24452C]"
              >
                Plan This Trip
              </button>
            )}
          </div>
        )}

        {statusNotice && (
          <p className={`mt-2 text-xs ${isDarkTheme ? 'text-[#F2C6B5]' : 'text-[#8D4B34]'}`}>
            {statusNotice}
          </p>
        )}
      </div>

      {/* Main Map + Right Side Panel Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Map Canvas Container */}
        <div
          className={`lg:col-span-8 relative rounded-2xl overflow-hidden border tm-shadow min-h-[480px] h-[68vh] max-h-[760px] ${
            isDarkTheme ? 'border-white/18 bg-[#182920]' : 'border-[#C8D8C2] bg-[#B9DDEB]'
          }`}
        >
          {webglError ? (
            <div className="w-full h-full flex items-center justify-center p-6 bg-[#F1F4E9]">
              <div className="max-w-md text-center space-y-2">
                <Globe2 className="w-10 h-10 text-[#78966B] mx-auto" />
                <p className="font-display font-semibold text-[#18261E]">
                  Interactive Map Unavailable
                </p>
                <p className="text-xs text-[#4F6555]">{webglError}</p>
              </div>
            </div>
          ) : (
            <div ref={mapContainerRef} className="w-full h-full" />
          )}

          {/* Top-left floating map action bar */}
          <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSearchThisArea}
              disabled={isLoadingPlaces}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F8FAF1]/95 hover:bg-[#D8EEE5] text-[#315C3B] border border-[#C6D6BF] shadow-md text-xs font-medium cursor-pointer"
            >
              {isLoadingPlaces ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>Search This Area</span>
            </button>

            <button
              type="button"
              onClick={() => setMobilePanelOpen((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#315C3B] text-[#F8FAF1] shadow-md text-xs font-medium cursor-pointer"
            >
              <span>Places ({visiblePlaces.length})</span>
            </button>

            {selectedDestination && (
              <button
                type="button"
                onClick={() =>
                  mapRef.current?.flyTo({
                    center: [selectedDestination.lng, selectedDestination.lat],
                    zoom: Math.max(mapRef.current.getZoom(), 12.2),
                    duration: 800,
                  })
                }
                title={`Focus ${selectedDestination.label} (${selectedDestination.lat.toFixed(4)}, ${selectedDestination.lng.toFixed(4)})`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#315C3B]/94 hover:bg-[#24452C] text-[#F8FAF1] border border-[#D9B978] shadow-md text-xs font-medium cursor-pointer max-w-[260px]"
              >
                <MapPin className="w-3.5 h-3.5 text-[#D9B978] shrink-0" />
                <span className="truncate">{selectedDestination.name}</span>
              </button>
            )}
          </div>

          {/* Right-side minimalist rounded map controls */}
          <div className="absolute top-3 right-3 z-20 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              className="w-9 h-9 rounded-xl bg-[#F8FAF1]/94 hover:bg-[#D8EEE5] text-[#315C3B] border border-[#C6D6BF] shadow-md flex items-center justify-center cursor-pointer"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              className="w-9 h-9 rounded-xl bg-[#F8FAF1]/94 hover:bg-[#D8EEE5] text-[#315C3B] border border-[#C6D6BF] shadow-md flex items-center justify-center cursor-pointer"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.resetNorthPitch({ duration: 500 })}
              className="w-9 h-9 rounded-xl bg-[#F8FAF1]/94 hover:bg-[#D8EEE5] text-[#315C3B] border border-[#C6D6BF] shadow-md flex items-center justify-center cursor-pointer"
              title="Reset north & tilt"
              aria-label="Reset north and tilt"
            >
              <Compass className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                mapRef.current?.flyTo({ center: [20, 18], zoom: 1.75, pitch: 0, bearing: 0, duration: 900 })
              }
              className="w-9 h-9 rounded-xl bg-[#F8FAF1]/94 hover:bg-[#D8EEE5] text-[#315C3B] border border-[#C6D6BF] shadow-md flex items-center justify-center cursor-pointer"
              title="Whole World View"
              aria-label="Whole World View"
            >
              <Globe2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleLocateUser}
              className="w-9 h-9 rounded-xl bg-[#F8FAF1]/94 hover:bg-[#B9DDEB] text-[#315C3B] border border-[#C6D6BF] shadow-md flex items-center justify-center cursor-pointer"
              title="Use my current location"
              aria-label="Use my current location"
            >
              <Crosshair className="w-4 h-4" />
            </button>
          </div>

          {/* Selected Place Preview Card / Detail Drawer */}
          {selectedPlace && (
            <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:w-[370px] max-h-[62%] overflow-y-auto z-30 rounded-2xl bg-[#F8FAF1]/97 border border-[#C6D6BF] shadow-2xl text-[#18261E]">
              <div className="relative h-36 bg-[#E2ECE4] overflow-hidden rounded-t-2xl group">
                {selectedPlace.photoUrl ? (
                  <>
                    <img
                      src={selectedPlace.photoUrl}
                      alt={selectedPlace.name}
                      referrerPolicy="no-referrer"
                      onClick={() => setPlaceLightboxOpen(true)}
                      className="w-full h-full object-cover cursor-pointer transition-transform duration-300 group-hover:scale-[1.03]"
                      loading="lazy"
                    />
                    <button
                      type="button"
                      onClick={() => setPlaceLightboxOpen(true)}
                      className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#18261E]/78 hover:bg-[#18261E] text-[#F8FAF1] text-[10px] font-medium cursor-pointer"
                      aria-label="View larger photograph"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>Enlarge</span>
                    </button>
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[#556B5B] px-4 text-center">
                    {loadingDetailsFor === selectedPlace.id ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin text-[#315C3B]" />
                        <span className="text-[11px]">Checking verified photographs...</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-5 h-5 opacity-60" />
                        <span className="text-[11px]">Verified photograph unavailable</span>
                      </>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedPlaceId(null)}
                  className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-[#18261E]/75 hover:bg-[#18261E] text-[#F8FAF1] flex items-center justify-center cursor-pointer"
                  aria-label="Close place preview"
                >
                  <X className="w-4 h-4" />
                </button>

                <span
                  className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg text-[10px] font-semibold text-[#F8FAF1] shadow-sm inline-flex items-center gap-1"
                  style={{
                    backgroundColor: (CATEGORY_MAP[selectedPlace.category] || CATEGORY_MAP.attractions).color,
                  }}
                >
                  <CategoryIcon id={selectedPlace.category} className="w-3 h-3" />
                  {selectedPlace.subCategory || CATEGORY_MAP[selectedPlace.category]?.shortLabel}
                </span>
              </div>

              <div className="p-4 space-y-2.5">
                <div>
                  <h3 className="font-display font-semibold text-base leading-snug text-[#18261E]">
                    {selectedPlace.name}
                  </h3>
                  <p className="text-[11px] text-[#556B5B] mt-0.5">
                    {selectedPlace.address ||
                      [selectedPlace.city, selectedPlace.state, selectedPlace.country]
                        .filter(Boolean)
                        .join(', ') ||
                      `${selectedPlace.lat.toFixed(4)}, ${selectedPlace.lng.toFixed(4)}`}
                  </p>
                </div>

                {selectedPlace.photoAttribution && (
                  <p className="text-[10px] text-[#6B7E70]">
                    Photo: {selectedPlace.photoAttribution}
                  </p>
                )}

                {selectedPlace.description && (
                  <p className="text-xs text-[#314437] leading-relaxed line-clamp-3">
                    {selectedPlace.description}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-[#F1F4E9] px-2.5 py-1.5 border border-[#DCE4D5]">
                    <span className="text-[#6B7E70] block">Rating</span>
                    <span className="font-medium text-[#18261E]">
                      {selectedPlace.rating !== null
                        ? `${selectedPlace.rating.toFixed(1)} ★`
                        : 'Not listed'}
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#F1F4E9] px-2.5 py-1.5 border border-[#DCE4D5]">
                    <span className="text-[#6B7E70] block">Price / Entry</span>
                    <span className="font-medium text-[#18261E] truncate block">
                      {selectedPlace.priceNote || selectedPlace.priceLevel || 'Check live site'}
                    </span>
                  </div>
                  {selectedPlace.openingHours && (
                    <div className="col-span-2 rounded-lg bg-[#F1F4E9] px-2.5 py-1.5 border border-[#DCE4D5]">
                      <span className="text-[#6B7E70] block">Hours</span>
                      <span className="font-medium text-[#18261E]">{selectedPlace.openingHours}</span>
                    </div>
                  )}
                  {selectedPlace.stars && (
                    <div className="col-span-2 rounded-lg bg-[#F5E8C4] px-2.5 py-1.5 border border-[#E5D29A]">
                      <span className="font-medium text-[#5A4315]">
                        Official hotel class: {selectedPlace.stars}-star
                      </span>
                    </div>
                  )}
                </div>

                {selectedPlace.facilities.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selectedPlace.facilities.slice(0, 8).map((f) => (
                      <span
                        key={f}
                        className="px-2 py-0.5 rounded-md bg-[#D8EEE5] text-[#264A30] text-[10px] font-medium"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}

                {selectedPlace.roomsNote && (
                  <p className="text-[11px] text-[#4F6555]">{selectedPlace.roomsNote}</p>
                )}

                {/* Authentic 360° status / trigger */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {selectedPlace.panoramaUrl ? (
                    <button
                      type="button"
                      onClick={() => setPanoramaPlace(selectedPlace)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D9B978] hover:bg-[#CBA860] text-[#18261E] text-xs font-semibold cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>Open 360° View</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDF2ED] text-[#5B7061] text-[11px] border border-[#DCE4D5]">
                      360° panorama unavailable
                    </span>
                  )}

                  {(selectedPlace.bookingUrl || selectedPlace.website) && (
                    <a
                      href={selectedPlace.bookingUrl || selectedPlace.website || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B9DDEB]/70 hover:bg-[#B9DDEB] text-[#1E3F52] text-xs font-medium"
                    >
                      <span>Website</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {/* Action buttons */}
                <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#DCE4D5]">
                  <button
                    type="button"
                    onClick={() => handleToggleSavePlace(selectedPlace)}
                    className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium cursor-pointer border ${
                      savedIdSet.has(selectedPlace.id)
                        ? 'bg-[#D9B978] text-[#18261E] border-[#C5A25A]'
                        : 'bg-[#F1F4E9] hover:bg-[#D8EEE5] text-[#315C3B] border-[#C6D6BF]'
                    }`}
                  >
                    {savedIdSet.has(selectedPlace.id) ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Saved
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3.5 h-3.5" /> Save
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAddToRoute(selectedPlace)}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#F1F4E9] hover:bg-[#D8EEE5] text-[#315C3B] border border-[#C6D6BF] text-xs font-medium cursor-pointer"
                  >
                    <Route className="w-3.5 h-3.5" /> Add to Route
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      fetchPlacesAround(
                        selectedPlace.lat,
                        selectedPlace.lng,
                        selectedCategories,
                        radiusKm,
                        `Near ${selectedPlace.name}`
                      );
                      setSideTab('nearby');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#F1F4E9] hover:bg-[#B9DDEB]/60 text-[#264E63] border border-[#C6D6BF] text-xs font-medium cursor-pointer"
                  >
                    <Navigation className="w-3.5 h-3.5" /> Nearby
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      syncDestinationLocation({
                        name: selectedPlace.city || selectedPlace.name,
                        country: selectedPlace.country || '',
                        lat: selectedPlace.lat,
                        lng: selectedPlace.lng,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#F1F4E9] hover:bg-[#F5E8C4] text-[#5B481F] border border-[#C6D6BF] text-xs font-medium cursor-pointer"
                  >
                    <Sun className="w-3.5 h-3.5" /> Sync Sky
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onAddToTrip({
                        destination: selectedPlace.city || selectedPlace.name,
                        city: selectedPlace.city || selectedPlace.name,
                        state: selectedPlace.state,
                        country: selectedPlace.country,
                        note: `Include ${selectedPlace.name} (${selectedPlace.subCategory || selectedPlace.category}).`,
                      })
                    }
                    className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#315C3B] hover:bg-[#24452C] text-[#F8FAF1] text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#D9B978]" />
                    <span>Add to Trip Itinerary</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Side Panel: Discover / Nearby / Route / Saved */}
        <aside
          className={`lg:col-span-4 rounded-2xl border tm-shadow flex flex-col max-h-[760px] h-[68vh] min-h-[480px] overflow-hidden ${surfacePanel} ${
            mobilePanelOpen ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Tabs */}
          <div className={`grid grid-cols-4 border-b text-xs font-medium ${isDarkTheme ? 'border-white/14' : 'border-[#DCE4D5]'}`}>
            {(
              [
                { id: 'discover', label: `Places` },
                { id: 'nearby', label: 'Nearby' },
                { id: 'route', label: `Route${waypoints.length ? ` (${waypoints.length})` : ''}` },
                { id: 'saved', label: `Saved` },
              ] as Array<{ id: typeof sideTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSideTab(t.id)}
                className={`py-3 text-center cursor-pointer transition-colors border-b-2 ${
                  sideTab === t.id
                    ? isDarkTheme
                      ? 'border-[#9AD0B3] text-[#F8FAF1] bg-white/8'
                      : 'border-[#315C3B] text-[#315C3B] bg-[#D8EEE5]/50'
                    : `border-transparent ${mutedText} hover:opacity-100`
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
            {sideTab === 'discover' && (
              <>
                <input
                  type="text"
                  value={listFilterText}
                  onChange={(e) => setListFilterText(e.target.value)}
                  placeholder="Filter loaded places by name..."
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAF1] text-[#18261E] border border-[#C6D6BF] text-xs focus:outline-none focus:ring-2 focus:ring-[#78966B]"
                />
                {selectedDestination?.name && (
                  <DestinationPhotoGallery
                    destinationName={selectedDestination.name}
                    locationContext={selectedDestination.label}
                    limit={4}
                    variant="panel"
                    darkTheme={isDarkTheme}
                  />
                )}
                {isLoadingPlaces && (
                  <div className="py-8 flex flex-col items-center gap-2 text-xs">
                    <Loader2 className="w-5 h-5 animate-spin text-[#315C3B]" />
                    <span className={mutedText}>Loading verified places...</span>
                  </div>
                )}
                {!isLoadingPlaces && filteredListPlaces.length === 0 && (
                  <div className={`rounded-xl border p-5 text-center space-y-2 ${subtleCard}`}>
                    <Compass className="w-7 h-7 mx-auto text-[#78966B]" />
                    <p className="text-sm font-medium">Ready to explore</p>
                    <p className={`text-xs ${mutedText}`}>
                      Search any destination above (like Pondicherry, Tirupati, Goa, or Eiffel Tower) or zoom into a region and click Search This Area.
                    </p>
                  </div>
                )}
                {filteredListPlaces.map((place) => {
                  const cat = CATEGORY_MAP[place.category] || CATEGORY_MAP.attractions;
                  const active = selectedPlaceId === place.id;
                  return (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => {
                        loadPlaceDetails(place);
                        mapRef.current?.flyTo({
                          center: [place.lng, place.lat],
                          zoom: Math.max(mapRef.current.getZoom(), 14),
                          duration: 700,
                        });
                      }}
                      className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#D8EEE5]/85 border-[#315C3B] text-[#18261E]'
                          : `${subtleCard} hover:border-[#78966B]`
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-sm truncate">{place.name}</p>
                          <p className={`text-[11px] truncate ${active ? 'text-[#315C3B]' : mutedText}`}>
                            {place.subCategory || cat.label}
                            {place.distanceKm !== undefined ? ` · ${place.distanceKm.toFixed(1)} km` : ''}
                          </p>
                        </div>
                        <span
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[#F8FAF1] shrink-0"
                          style={{ backgroundColor: cat.color }}
                        >
                          <CategoryIcon id={place.category} className="w-3.5 h-3.5" />
                        </span>
                      </div>
                      {place.facilities.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {place.facilities.slice(0, 3).map((f) => (
                            <span
                              key={f}
                              className="px-1.5 py-0.5 rounded bg-[#EDF2ED] text-[#315C3B] text-[10px]"
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </>
            )}

            {sideTab === 'nearby' && (
              <div className="space-y-4">
                <div className={`rounded-xl border p-3.5 space-y-2.5 ${subtleCard}`}>
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span>Search radius</span>
                    <span className="font-mono text-[#315C3B] bg-[#D8EEE5] px-2 py-0.5 rounded-md">
                      {radiusKm} km
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={25}
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    className="w-full accent-[#315C3B]"
                  />
                  <button
                    type="button"
                    onClick={handleSearchThisArea}
                    className="w-full py-2 rounded-xl bg-[#315C3B] hover:bg-[#24452C] text-[#F8FAF1] text-xs font-medium cursor-pointer"
                  >
                    Refresh Nearby Places
                  </button>
                </div>

                <div className={`rounded-xl border p-3.5 space-y-2 ${subtleCard}`}>
                  <p className="text-xs font-semibold">Facilities filter</p>
                  <div className="flex flex-wrap gap-1.5">
                    {FACILITY_FILTERS.map((fac) => {
                      const on = facilityFilter.includes(fac);
                      return (
                        <button
                          key={fac}
                          type="button"
                          onClick={() =>
                            setFacilityFilter((prev) =>
                              on ? prev.filter((x) => x !== fac) : [...prev, fac]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                            on
                              ? 'bg-[#315C3B] text-[#F8FAF1] border-[#315C3B]'
                              : 'bg-[#F8FAF1] text-[#315C3B] border-[#C6D6BF]'
                          }`}
                        >
                          {fac}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={`rounded-xl border p-3.5 space-y-2 ${subtleCard}`}>
                  <p className="text-xs font-semibold">Entry / Price filter</p>
                  <div className="flex gap-2">
                    {(['all', 'free'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriceFilter(p)}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                          priceFilter === p
                            ? 'bg-[#315C3B] text-[#F8FAF1] border-[#315C3B]'
                            : 'bg-[#F8FAF1] text-[#315C3B] border-[#C6D6BF]'
                        }`}
                      >
                        {p === 'all' ? 'All Places' : 'Free Entry Only'}
                      </button>
                    ))}
                  </div>
                  <p className={`text-[11px] ${mutedText}`}>
                    Showing {visiblePlaces.length} matching real places. Ratings are shown only when verified.
                  </p>
                </div>
              </div>
            )}

            {sideTab === 'route' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5">
                  {(['driving', 'walking', 'cycling'] as ExplorerRouteMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setRouteMode(m);
                        setRouteResult(null);
                      }}
                      className={`py-2 rounded-xl text-xs font-medium capitalize border cursor-pointer ${
                        routeMode === m
                          ? 'bg-[#315C3B] text-[#F8FAF1] border-[#315C3B]'
                          : 'bg-[#F8FAF1] text-[#315C3B] border-[#C6D6BF]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                {waypoints.length === 0 ? (
                  <div className={`rounded-xl border p-5 text-center space-y-1.5 ${subtleCard}`}>
                    <Route className="w-7 h-7 mx-auto text-[#78966B]" />
                    <p className="text-sm font-medium">Build a multi-stop route</p>
                    <p className={`text-xs ${mutedText}`}>
                      Click any marker on the map and press Add to Route to measure real road, walking, or cycling distance.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {waypoints.map((wp, idx) => (
                      <div
                        key={`${wp.id}-${idx}`}
                        className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${subtleCard}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-[#D9B978] text-[#18261E] text-[10px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-medium truncate">{wp.name}</span>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveWaypoint(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 disabled:opacity-30 cursor-pointer"
                            aria-label="Move up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveWaypoint(idx, 1)}
                            disabled={idx === waypoints.length - 1}
                            className="p-1 disabled:opacity-30 cursor-pointer"
                            aria-label="Move down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setWaypoints((prev) => prev.filter((_, i) => i !== idx));
                              setRouteResult(null);
                            }}
                            className="p-1 text-[#A65D46] cursor-pointer"
                            aria-label="Remove stop"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleComputeRoute}
                    disabled={waypoints.length < 2 || isComputingRoute}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#315C3B] hover:bg-[#24452C] disabled:opacity-50 text-[#F8FAF1] text-xs font-semibold cursor-pointer"
                  >
                    {isComputingRoute ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Route className="w-3.5 h-3.5" />
                    )}
                    <span>Compute Route</span>
                  </button>
                  {waypoints.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setWaypoints([]);
                        setRouteResult(null);
                        setRouteError(null);
                      }}
                      className="px-3 py-2.5 rounded-xl border border-[#C6D6BF] bg-[#F8FAF1] text-[#315C3B] text-xs font-medium cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {routeError && (
                  <p className="text-xs text-[#A65D46] bg-[#F2C6B5]/35 border border-[#E5B3A0] rounded-xl p-2.5">
                    {routeError}
                  </p>
                )}

                {routeResult && (
                  <div className="rounded-xl bg-[#D8EEE5]/90 border border-[#78966B] p-3.5 space-y-2.5 text-[#18261E]">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-[#4F6555]">
                          Real Distance
                        </span>
                        <p className="font-display font-bold text-lg">
                          {routeResult.distanceKm} km
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-[#4F6555]">
                          Est. Duration
                        </span>
                        <p className="font-display font-bold text-lg">
                          {routeResult.durationMin >= 60
                            ? `${Math.floor(routeResult.durationMin / 60)}h ${routeResult.durationMin % 60}m`
                            : `${routeResult.durationMin} min`}
                        </p>
                      </div>
                    </div>
                    <p className="text-[10px] text-[#3F5746]">{routeResult.sourceLabel}</p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={routeSaveName}
                        onChange={(e) => setRouteSaveName(e.target.value)}
                        placeholder="Route name (optional)"
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#F8FAF1] border border-[#9BB696] text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleSaveRoute}
                        className="px-3 py-1.5 rounded-lg bg-[#315C3B] text-[#F8FAF1] text-xs font-medium cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {sideTab === 'saved' && (
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold mb-2">
                    Saved Locations ({savedState.places.length})
                  </p>
                  {savedState.places.length === 0 ? (
                    <p className={`text-xs ${mutedText}`}>
                      Bookmark any place from the map to keep it here across visits.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {savedState.places.map((sp) => (
                        <div
                          key={sp.id}
                          className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${subtleCard}`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              loadPlaceDetails(sp);
                              mapRef.current?.flyTo({ center: [sp.lng, sp.lat], zoom: 14, duration: 800 });
                            }}
                            className="text-left min-w-0 flex-1 cursor-pointer"
                          >
                            <p className="text-xs font-semibold truncate">{sp.name}</p>
                            <p className={`text-[10px] truncate ${mutedText}`}>
                              {sp.city || sp.country || sp.subCategory}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              persistSaved({
                                ...savedState,
                                places: savedState.places.filter((x) => x.id !== sp.id),
                              })
                            }
                            className="p-1.5 text-[#A65D46] cursor-pointer"
                            aria-label="Remove saved place"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-[#DCE4D5]/60">
                  <p className="text-xs font-semibold mb-2">
                    Saved Routes ({savedState.routes.length})
                  </p>
                  {savedState.routes.length === 0 ? (
                    <p className={`text-xs ${mutedText}`}>No saved routes yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {savedState.routes.map((sr) => (
                        <div
                          key={sr.id}
                          className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${subtleCard}`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setWaypoints(sr.route.waypoints);
                              setRouteMode(sr.route.mode);
                              setRouteResult(sr.route);
                              setSideTab('route');
                              if (mapRef.current && sr.route.coordinates.length > 1) {
                                const b = new maplibregl.LngLatBounds();
                                sr.route.coordinates.forEach((c) => b.extend(c));
                                mapRef.current.fitBounds(b, { padding: 70, duration: 800 });
                              }
                            }}
                            className="text-left min-w-0 flex-1 cursor-pointer"
                          >
                            <p className="text-xs font-semibold truncate">{sr.name}</p>
                            <p className={`text-[10px] ${mutedText}`}>
                              {sr.route.distanceKm} km · {sr.route.durationMin} min · {sr.route.mode}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              persistSaved({
                                ...savedState,
                                routes: savedState.routes.filter((x) => x.id !== sr.id),
                              })
                            }
                            className="p-1.5 text-[#A65D46] cursor-pointer"
                            aria-label="Remove saved route"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Authentic Equirectangular 360° Panorama Viewer */}
      <Panorama360Modal
        open={Boolean(panoramaPlace?.panoramaUrl)}
        placeName={panoramaPlace?.name || ''}
        panoramaUrl={panoramaPlace?.panoramaUrl || null}
        panoramaTitle={panoramaPlace?.panoramaTitle}
        attribution={panoramaPlace?.panoramaAttribution}
        onClose={() => setPanoramaPlace(null)}
      />

      {placeLightboxOpen && selectedPlace?.photoUrl && (
        <PhotoLightboxModal
          photos={[
            {
              id: `place-${selectedPlace.id}`,
              title: selectedPlace.name,
              caption: selectedPlace.description || selectedPlace.name,
              imageUrl: selectedPlace.photoUrl,
              thumbUrl: selectedPlace.photoUrl,
              provider: 'wikimedia',
              attribution: selectedPlace.photoAttribution || 'Wikimedia Commons',
              sourceUrl: selectedPlace.photoSourceUrl || selectedPlace.photoUrl,
              matchedPlace: selectedPlace.name,
            },
          ]}
          activeIndex={0}
          destinationLabel={selectedPlace.name}
          onClose={() => setPlaceLightboxOpen(false)}
          onNavigate={() => {}}
        />
      )}
    </section>
  );
};
