import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Compass, ExternalLink, MapPin, Navigation } from 'lucide-react';
import type {
  Coordinates,
  DestinationAttraction,
  HotelRecommendation,
} from '../types/travel';

interface DestinationMapProps {
  originName: string;
  destinationName: string;
  originCoords?: Coordinates;
  destinationCoords?: Coordinates;
  distanceKm?: number;
  attractions: DestinationAttraction[];
  hotels: HotelRecommendation[];
  currencySymbol: string;
}

type LayerFilter = 'all' | 'attractions' | 'hotels';

function formatSafeMoney(symbol: string, value: number): string {
  return `${symbol}${Math.round(value).toLocaleString('en-IN')}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

export const DestinationMap: React.FC<DestinationMapProps> = ({
  originName,
  destinationName,
  originCoords,
  destinationCoords,
  distanceKm,
  attractions,
  hotels,
  currencySymbol,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markerLookupRef = useRef<Map<string, L.Layer>>(new Map());

  const [layerFilter, setLayerFilter] = useState<LayerFilter>('all');
  const [tileError, setTileError] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const mappedAttractions = useMemo(
    () =>
      attractions.filter(
        (a): a is DestinationAttraction & { lat: number; lng: number } =>
          typeof a.lat === 'number' &&
          Number.isFinite(a.lat) &&
          typeof a.lng === 'number' &&
          Number.isFinite(a.lng)
      ),
    [attractions]
  );

  const mappedHotels = useMemo(
    () =>
      hotels.filter(
        (h): h is HotelRecommendation & { lat: number; lng: number } =>
          typeof h.lat === 'number' &&
          Number.isFinite(h.lat) &&
          typeof h.lng === 'number' &&
          Number.isFinite(h.lng)
      ),
    [hotels]
  );

  const hasAnyCoordinates = Boolean(
    destinationCoords || originCoords || mappedAttractions.length > 0 || mappedHotels.length > 0
  );

  // Initialize Leaflet map once when container is mounted
  useEffect(() => {
    if (!containerRef.current || !hasAnyCoordinates) return;
    if (mapRef.current) return;

    const initialCenter: [number, number] = destinationCoords
      ? [destinationCoords.lat, destinationCoords.lng]
      : originCoords
        ? [originCoords.lat, originCoords.lng]
        : mappedAttractions[0]
          ? [mappedAttractions[0].lat, mappedAttractions[0].lng]
          : [20.5937, 78.9629];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 11,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    });

    tileLayer.on('tileerror', () => {
      setTileError(true);
    });

    tileLayer.addTo(map);
    const layerGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markerLookupRef.current.clear();
    };
  }, [hasAnyCoordinates, destinationCoords, originCoords, mappedAttractions]);

  // Populate markers & route whenever data or filter changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    markerLookupRef.current.clear();

    const focusPoints: L.LatLngExpression[] = [];

    if (originCoords && destinationCoords && layerFilter === 'all') {
      const polyline = L.polyline(
        [
          [originCoords.lat, originCoords.lng],
          [destinationCoords.lat, destinationCoords.lng],
        ],
        {
          color: '#5584A0',
          weight: 2,
          dashArray: '6 6',
          opacity: 0.85,
        }
      );
      polyline.addTo(group);
    }

    if (originCoords && layerFilter === 'all') {
      const marker = L.circleMarker([originCoords.lat, originCoords.lng], {
        radius: 7,
        color: '#18261E',
        weight: 2,
        fillColor: '#FBF9F4',
        fillOpacity: 1,
      }).bindPopup(
        `<div style="font-family:'DM Sans',sans-serif;font-size:12px;">
          <strong style="color:#18261E;">Origin: ${escapeHtml(originName)}</strong><br/>
          <span style="color:#687A70;">${originCoords.lat.toFixed(4)}, ${originCoords.lng.toFixed(4)}</span>
        </div>`
      );
      marker.addTo(group);
      markerLookupRef.current.set('origin', marker);
    }

    if (destinationCoords) {
      const marker = L.circleMarker([destinationCoords.lat, destinationCoords.lng], {
        radius: 9,
        color: '#FBF9F4',
        weight: 2,
        fillColor: '#1E3F32',
        fillOpacity: 0.96,
      }).bindPopup(
        `<div style="font-family:'DM Sans',sans-serif;font-size:12px;">
          <strong style="color:#1E3F32;">Destination: ${escapeHtml(destinationName)}</strong><br/>
          <span style="color:#44574C;">${destinationCoords.lat.toFixed(4)}, ${destinationCoords.lng.toFixed(4)}</span>
          ${distanceKm ? `<br/><span style="color:#687A70;">~${Math.round(distanceKm).toLocaleString('en-IN')} km from origin</span>` : ''}
        </div>`
      );
      marker.addTo(group);
      markerLookupRef.current.set('destination', marker);
      focusPoints.push([destinationCoords.lat, destinationCoords.lng]);
    }

    if (layerFilter === 'all' || layerFilter === 'attractions') {
      mappedAttractions.forEach((spot, idx) => {
        const key = `attraction-${idx}`;
        const url = safeHref(spot.sourceUrl);
        const marker = L.circleMarker([spot.lat, spot.lng], {
          radius: 7,
          color: '#FBF9F4',
          weight: 2,
          fillColor: '#5E836D',
          fillOpacity: 0.94,
        }).bindPopup(
          `<div style="font-family:'DM Sans',sans-serif;font-size:12px;max-width:220px;">
            <div style="font-size:10px;text-transform:uppercase;color:#5E836D;font-weight:600;">${escapeHtml(spot.category)}</div>
            <strong style="color:#18261E;">${escapeHtml(spot.name)}</strong>
            <div style="color:#44574C;margin-top:2px;">${escapeHtml(spot.area || '')}</div>
            <div style="color:#687A70;margin-top:3px;">${escapeHtml(spot.entryFeeLabel)} · ${escapeHtml(spot.estimatedDuration)}</div>
            ${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:4px;color:#1E3F32;text-decoration:underline;">Source link</a>` : ''}
          </div>`
        );
        marker.addTo(group);
        markerLookupRef.current.set(key, marker);
        focusPoints.push([spot.lat, spot.lng]);
      });
    }

    if (layerFilter === 'all' || layerFilter === 'hotels') {
      mappedHotels.forEach((hotel, idx) => {
        const key = `hotel-${idx}`;
        const url = safeHref(hotel.sourceUrl);
        const marker = L.circleMarker([hotel.lat, hotel.lng], {
          radius: 7,
          color: '#FBF9F4',
          weight: 2,
          fillColor: '#9A6324',
          fillOpacity: 0.92,
        }).bindPopup(
          `<div style="font-family:'DM Sans',sans-serif;font-size:12px;max-width:220px;">
            <div style="font-size:10px;text-transform:uppercase;color:#9A6324;font-weight:600;">Stay · ${escapeHtml(hotel.tier)}</div>
            <strong style="color:#18261E;">${escapeHtml(hotel.name)}</strong>
            <div style="color:#44574C;margin-top:2px;">${escapeHtml(hotel.area)}</div>
            <div style="color:#18261E;font-weight:600;margin-top:3px;">${escapeHtml(formatSafeMoney(currencySymbol, hotel.pricePerNight))} / night est.</div>
            ${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:4px;color:#1E3F32;text-decoration:underline;">View source</a>` : ''}
          </div>`
        );
        marker.addTo(group);
        markerLookupRef.current.set(key, marker);
        focusPoints.push([hotel.lat, hotel.lng]);
      });
    }

    if (focusPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(focusPoints).pad(0.22), { maxZoom: 13 });
    } else if (focusPoints.length === 1) {
      map.setView(focusPoints[0], 12);
    } else if (originCoords) {
      map.setView([originCoords.lat, originCoords.lng], 8);
    }
  }, [
    originName,
    destinationName,
    originCoords,
    destinationCoords,
    distanceKm,
    mappedAttractions,
    mappedHotels,
    layerFilter,
    currencySymbol,
  ]);

  const handleFocusMarker = (key: string, lat: number, lng: number) => {
    setSelectedKey(key);
    const map = mapRef.current;
    if (!map) return;
    map.flyTo([lat, lng], Math.max(map.getZoom(), 13), { duration: 0.5 });
    const layer = markerLookupRef.current.get(key);
    if (layer && 'openPopup' in layer && typeof layer.openPopup === 'function') {
      layer.openPopup();
    }
  };

  const handleShowFullRoute = () => {
    const map = mapRef.current;
    if (!map || !originCoords || !destinationCoords) return;
    setLayerFilter('all');
    map.fitBounds(
      L.latLngBounds([
        [originCoords.lat, originCoords.lng],
        [destinationCoords.lat, destinationCoords.lng],
      ]).pad(0.22)
    );
  };

  if (!hasAnyCoordinates) {
    return (
      <section className="bg-white border border-[#DFE5DD] rounded-2xl p-10 text-center space-y-2 tm-shadow">
        <Compass className="w-7 h-7 text-[#687A70] mx-auto" strokeWidth={1.5} />
        <h3 className="font-display text-lg font-medium text-[#18261E]">
          Coordinates unavailable for this destination
        </h3>
        <p className="text-xs text-[#687A70] max-w-md mx-auto">
          The geocoding lookup did not return verified latitude and longitude values for {destinationName}. All itinerary and attraction details remain available in the other tabs.
        </p>
      </section>
    );
  }

  return (
    <section className="bg-white border border-[#DFE5DD] rounded-2xl overflow-hidden tm-shadow">
      <div className="p-6 border-b border-[#DFE5DD] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-medium text-[#18261E]">
            Interactive Destination &amp; Route Map
          </h2>
          <p className="text-xs text-[#687A70] mt-0.5 tabular-nums">
            {originName} → {destinationName}
            {distanceKm ? ` · ~${Math.round(distanceKm).toLocaleString('en-IN')} km great-circle distance` : ''}
            {' · '}
            {mappedAttractions.length} mapped attractions · {mappedHotels.length} mapped stays
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 no-print">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'attractions', label: 'Attractions' },
              { id: 'hotels', label: 'Hotels' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setLayerFilter(btn.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-xl cursor-pointer transition-colors ${
                layerFilter === btn.id
                  ? 'bg-[#1E3F32] text-[#FBF9F4]'
                  : 'bg-[#EDF2ED] text-[#44574C] hover:text-[#18261E]'
              }`}
            >
              {btn.label}
            </button>
          ))}
          {originCoords && destinationCoords && (
            <button
              type="button"
              onClick={handleShowFullRoute}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-xl bg-[#EDF2ED] text-[#18261E] hover:bg-[#E2ECE4] cursor-pointer transition-colors"
            >
              <Navigation className="w-3 h-3" strokeWidth={1.75} />
              <span>Full Route</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 relative">
          <div
            ref={containerRef}
            className="w-full h-[380px] sm:h-[440px] bg-[#EDF2ED] z-0"
            aria-label={`Interactive map showing ${destinationName}`}
          />
          {tileError && (
            <div className="px-4 py-2.5 bg-[#FBF5E8] border-t border-[#E8D5B5] text-xs text-[#9A6324]">
              Map background tiles could not load from OpenStreetMap. Markers and exact coordinates remain listed beside this panel.
            </div>
          )}
          <div className="px-5 py-3 border-t border-[#DFE5DD] bg-[#FBF9F4] flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#44574C]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FBF9F4] border-2 border-[#18261E]" />
              Origin
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1E3F32]" />
              Destination Hub
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#5E836D]" />
              Attraction ({mappedAttractions.length})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#9A6324]" />
              Stay ({mappedHotels.length})
            </span>
          </div>
        </div>

        <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[#DFE5DD] max-h-[480px] overflow-y-auto divide-y divide-[#EDF2ED]">
          {destinationCoords && (
            <button
              type="button"
              onClick={() =>
                handleFocusMarker('destination', destinationCoords.lat, destinationCoords.lng)
              }
              className={`w-full text-left px-5 py-3.5 hover:bg-[#FBF9F4] transition-colors cursor-pointer ${
                selectedKey === 'destination' ? 'bg-[#E9F1EB]' : ''
              }`}
            >
              <p className="text-[11px] font-medium text-[#1E3F32]">Destination Hub</p>
              <p className="text-sm font-semibold text-[#18261E]">{destinationName}</p>
              <p className="text-[11px] font-mono text-[#687A70] tabular-nums">
                {destinationCoords.lat.toFixed(4)}, {destinationCoords.lng.toFixed(4)}
              </p>
            </button>
          )}

          {(layerFilter === 'all' || layerFilter === 'attractions') &&
            mappedAttractions.map((spot, idx) => {
              const key = `attraction-${idx}`;
              const href = safeHref(spot.sourceUrl);
              return (
                <div
                  key={key}
                  className={`px-5 py-3.5 hover:bg-[#FBF9F4] transition-colors ${
                    selectedKey === key ? 'bg-[#E9F1EB]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleFocusMarker(key, spot.lat, spot.lng)}
                    className="w-full text-left cursor-pointer"
                  >
                    <p className="text-[11px] font-medium text-[#5E836D] flex items-center gap-1">
                      <MapPin className="w-3 h-3" strokeWidth={1.75} />
                      <span>{spot.category}</span>
                    </p>
                    <p className="text-sm font-medium text-[#18261E]">{spot.name}</p>
                    <p className="text-xs text-[#687A70] mt-0.5">
                      {spot.area} · {spot.entryFeeLabel}
                    </p>
                  </button>
                  {href && (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[#1E3F32] hover:underline mt-1"
                    >
                      <span>{spot.sourceTitle || 'Source'}</span>
                      <ExternalLink className="w-2.5 h-2.5" strokeWidth={1.75} />
                    </a>
                  )}
                </div>
              );
            })}

          {(layerFilter === 'all' || layerFilter === 'hotels') &&
            mappedHotels.map((hotel, idx) => {
              const key = `hotel-${idx}`;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleFocusMarker(key, hotel.lat, hotel.lng)}
                  className={`w-full text-left px-5 py-3.5 hover:bg-[#FBF9F4] transition-colors cursor-pointer ${
                    selectedKey === key ? 'bg-[#FBF5E8]' : ''
                  }`}
                >
                  <p className="text-[11px] font-medium text-[#9A6324]">Stay · {hotel.tier}</p>
                  <p className="text-sm font-medium text-[#18261E]">{hotel.name}</p>
                  <p className="text-xs text-[#687A70] mt-0.5 font-mono tabular-nums">
                    {formatSafeMoney(currencySymbol, hotel.pricePerNight)} / night est.
                  </p>
                </button>
              );
            })}

          {mappedAttractions.length === 0 && mappedHotels.length === 0 && (
            <div className="p-5 text-xs text-[#687A70]">
              Origin and destination hubs are mapped. Individual attraction and hotel coordinates were not verified for this run.
            </div>
          )}
        </aside>
      </div>
    </section>
  );
};
