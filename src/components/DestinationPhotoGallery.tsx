import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  MapPin,
  X,
} from 'lucide-react';
import type { DestinationPhoto, DestinationPhotoCollection } from '../types/photos';

interface DestinationPhotoGalleryProps {
  destinationName: string;
  locationContext?: string;
  attractionHints?: string[];
  initialPhotos?: DestinationPhoto[];
  title?: string;
  subtitle?: string;
  limit?: number;
  debounceMs?: number;
  variant?: 'section' | 'compact' | 'spotlight' | 'panel';
  darkTheme?: boolean;
  fallbackImage?: string;
}

const clientPhotoCache = new Map<string, DestinationPhotoCollection>();

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export const PhotoLightboxModal: React.FC<{
  photos: DestinationPhoto[];
  activeIndex: number;
  destinationLabel: string;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}> = ({ photos, activeIndex, destinationLabel, onClose, onNavigate }) => {
  const current = photos[activeIndex] || photos[0];
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [current?.id]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && photos.length > 1) {
        onNavigate((activeIndex + 1) % photos.length);
      }
      if (e.key === 'ArrowLeft' && photos.length > 1) {
        onNavigate((activeIndex - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, onClose, onNavigate, photos.length]);

  if (!current) return null;
  const sourceHref = safeExternalUrl(current.sourceUrl);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0D1712]/88 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Larger photograph of ${destinationLabel}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl rounded-2xl overflow-hidden bg-[#14231C] border border-white/15 shadow-2xl flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-4 py-3 sm:px-5 border-b border-white/12 flex items-center justify-between gap-3 text-[#F4F5F0]">
          <div className="min-w-0">
            <p className="font-display text-sm sm:text-base font-semibold truncate">
              {current.matchedPlace || destinationLabel}
            </p>
            <p className="text-[11px] text-[#B8C7BD] truncate">
              Photo {activeIndex + 1} of {photos.length} · {current.attribution}
              {current.license ? ` (${current.license})` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {sourceHref && (
              <a
                href={sourceHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-[#F4F5F0] transition-colors"
              >
                <span>Source</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/12 hover:bg-white/22 text-[#F4F5F0] flex items-center justify-center cursor-pointer"
              aria-label="Close photograph viewer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main photograph */}
        <div className="relative flex-1 bg-[#0B1410] flex items-center justify-center min-h-[260px] overflow-hidden">
          {imgFailed ? (
            <div className="flex flex-col items-center gap-2 text-[#B8C7BD] p-8 text-center">
              <Camera className="w-8 h-8 opacity-65" />
              <p className="text-sm">This photograph could not be loaded at full resolution.</p>
            </div>
          ) : (
            <img
              src={current.imageUrl}
              alt={current.caption || `${destinationLabel} photograph`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="max-h-[66vh] w-auto max-w-full object-contain select-none"
            />
          )}

          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => onNavigate((activeIndex - 1 + photos.length) % photos.length)}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#101C16]/80 hover:bg-[#101C16] text-white border border-white/20 flex items-center justify-center cursor-pointer"
                aria-label="Previous photograph"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate((activeIndex + 1) % photos.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#101C16]/80 hover:bg-[#101C16] text-white border border-white/20 flex items-center justify-center cursor-pointer"
                aria-label="Next photograph"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {/* Caption & Thumbnail strip */}
        <div className="px-4 py-3 sm:px-5 border-t border-white/12 bg-[#14231C] space-y-2.5">
          {current.caption && (
            <p className="text-xs sm:text-sm text-[#E2ECE4] leading-relaxed line-clamp-2">
              {current.caption}
            </p>
          )}
          {photos.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {photos.map((photo, idx) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => onNavigate(idx)}
                  className={`relative w-16 h-11 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                    idx === activeIndex
                      ? 'border-[#D9B978] opacity-100 scale-[1.03]'
                      : 'border-transparent opacity-60 hover:opacity-95'
                  }`}
                  aria-label={`View photo ${idx + 1}`}
                >
                  <img
                    src={photo.thumbUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const DestinationPhotoGallery: React.FC<DestinationPhotoGalleryProps> = ({
  destinationName,
  locationContext = '',
  attractionHints = [],
  initialPhotos = [],
  title,
  subtitle,
  limit = 6,
  debounceMs = 0,
  variant = 'section',
  darkTheme = false,
  fallbackImage,
}) => {
  const cleanName = destinationName.trim();
  const hintsKey = useMemo(
    () => attractionHints.map((h) => h.trim()).filter(Boolean).slice(0, 3).join(','),
    [attractionHints]
  );

  const [collection, setCollection] = useState<DestinationPhotoCollection | null>(null);
  const [loading, setLoading] = useState(false);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    setBrokenIds({});
    setLightboxIndex(null);

    if (!cleanName || cleanName.length < 2) {
      setCollection(null);
      setLoading(false);
      return;
    }

    const cacheKey = `${cleanName.toLowerCase()}|${locationContext.trim().toLowerCase()}|${hintsKey.toLowerCase()}|${limit}`;
    const cached = clientPhotoCache.get(cacheKey);
    if (cached) {
      setCollection(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          q: cleanName,
          limit: String(limit),
        });
        if (locationContext.trim()) params.set('context', locationContext.trim());
        if (hintsKey) params.set('hints', hintsKey);

        const res = await fetch(`/api/photos/destination?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Photo fetch failed');
        const data = (await res.json()) as DestinationPhotoCollection;
        if (!active) return;
        clientPhotoCache.set(cacheKey, data);
        setCollection(data);
      } catch {
        if (active && !controller.signal.aborted) {
          setCollection({
            query: cleanName,
            matchedPlaceTitle: cleanName,
            photos: [],
            providersUsed: [],
            cached: false,
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }, debounceMs);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [cleanName, debounceMs, hintsKey, limit, locationContext]);

  const photos = useMemo(() => {
    const fetched = collection?.photos || [];
    const merged = [...initialPhotos];
    const seenUrls = new Set(merged.map((p) => p.imageUrl));
    for (const item of fetched) {
      if (!seenUrls.has(item.imageUrl)) {
        merged.push(item);
        seenUrls.add(item.imageUrl);
      }
    }
    return merged.filter((p) => !brokenIds[p.id]).slice(0, limit);
  }, [brokenIds, collection?.photos, initialPhotos, limit]);

  const handleImageError = useCallback((id: string) => {
    setBrokenIds((prev) => ({ ...prev, [id]: true }));
  }, []);

  if (!cleanName || cleanName.length < 2) {
    return null;
  }

  // Spotlight variant for Attractions left feature card
  if (variant === 'spotlight') {
    const hero = photos[0];
    const thumbs = photos.slice(1, 5);
    return (
      <div className="space-y-3">
        <div className="aspect-[4/3] bg-gradient-to-br from-[#3B5E50] to-[#18261E] relative overflow-hidden group">
          {loading && !hero ? (
            <div className="w-full h-full animate-pulse bg-[#DCE4D5]/40 flex flex-col items-center justify-center gap-2 text-[#EDF2ED]">
              <Camera className="w-6 h-6 opacity-70" />
              <span className="text-xs">Loading real photographs of {cleanName}...</span>
            </div>
          ) : hero ? (
            <>
              <img
                src={hero.thumbUrl}
                alt={hero.caption || `${cleanName} photograph`}
                referrerPolicy="no-referrer"
                onError={() => handleImageError(hero.id)}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03] cursor-pointer"
                onClick={() => setLightboxIndex(0)}
              />
              <button
                type="button"
                onClick={() => setLightboxIndex(0)}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#14231C]/80 hover:bg-[#14231C] text-[#F8FAF1] text-[11px] font-medium backdrop-blur-xs cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                <span>View gallery ({photos.length})</span>
              </button>
              <span className="absolute bottom-3 left-3 max-w-[65%] truncate px-2.5 py-1 rounded-lg bg-[#14231C]/75 text-[#F8FAF1] text-[10px]">
                {hero.attribution}
              </span>
            </>
          ) : fallbackImage ? (
            <img
              src={fallbackImage}
              alt={`${cleanName} destination view`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-[#EDF2ED] p-4 text-center">
              <Camera className="w-6 h-6 opacity-75 mb-1.5" />
              <span className="text-xs">{cleanName}</span>
            </div>
          )}
        </div>

        {thumbs.length > 0 && (
          <div className="px-5 pt-1 grid grid-cols-4 gap-2">
            {thumbs.map((photo, idx) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => setLightboxIndex(idx + 1)}
                className="aspect-[4/3] rounded-xl overflow-hidden border border-[#DFE5DD] hover:border-[#1E3F32] transition-all cursor-pointer group"
                title={photo.caption}
              >
                <img
                  src={photo.thumbUrl}
                  alt={photo.caption || cleanName}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onError={() => handleImageError(photo.id)}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </button>
            ))}
          </div>
        )}

        {lightboxIndex !== null && photos.length > 0 && (
          <PhotoLightboxModal
            photos={photos}
            activeIndex={lightboxIndex}
            destinationLabel={collection?.matchedPlaceTitle || cleanName}
            onClose={() => setLightboxIndex(null)}
            onNavigate={setLightboxIndex}
          />
        )}
      </div>
    );
  }

  // Compact variant (PlannerForm destination preview strip)
  if (variant === 'compact') {
    if (!loading && photos.length === 0) return null;
    return (
      <div className="pt-4 border-t border-[#DFE5DD] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#18261E]">
            <Camera className="w-3.5 h-3.5 text-[#5E836D]" strokeWidth={1.75} />
            <span>
              Real Photographs · {collection?.matchedPlaceTitle || cleanName}
            </span>
          </div>
          {photos.length > 0 && (
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className="text-[11px] font-medium text-[#1E3F32] hover:underline cursor-pointer"
            >
              View larger ({photos.length})
            </button>
          )}
        </div>

        {loading && photos.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[4/3] rounded-xl bg-[#E4ECE4] animate-pulse border border-[#DFE5DD]"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {photos.map((photo, idx) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-[#DFE5DD] bg-[#EDF2ED] text-left cursor-pointer"
              >
                <img
                  src={photo.thumbUrl}
                  alt={photo.caption || cleanName}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onError={() => handleImageError(photo.id)}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0D1712]/80 via-[#0D1712]/35 to-transparent px-2 py-1.5">
                  <p className="text-[10px] text-[#F8FAF1] font-medium truncate">
                    {photo.caption || cleanName}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {lightboxIndex !== null && photos.length > 0 && (
          <PhotoLightboxModal
            photos={photos}
            activeIndex={lightboxIndex}
            destinationLabel={collection?.matchedPlaceTitle || cleanName}
            onClose={() => setLightboxIndex(null)}
            onNavigate={setLightboxIndex}
          />
        )}
      </div>
    );
  }

  // Panel variant (World Explorer sidebar strip)
  if (variant === 'panel') {
    if (!loading && photos.length === 0) return null;
    const panelCard = darkTheme
      ? 'bg-white/8 border-white/14 text-[#F4F5F0]'
      : 'bg-[#F8FAF1] border-[#DCE4D5] text-[#18261E]';
    const muted = darkTheme ? 'text-[#B8C7BD]' : 'text-[#556B5B]';

    return (
      <div className={`rounded-xl border p-3 space-y-2 ${panelCard}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Camera className="w-3.5 h-3.5 text-[#78966B] shrink-0" />
            <span className="text-xs font-semibold truncate">
              {collection?.matchedPlaceTitle || cleanName} Photos
            </span>
          </div>
          {photos.length > 0 && (
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className="text-[11px] font-medium text-[#315C3B] bg-[#D8EEE5] hover:bg-[#C6E5D8] px-2 py-0.5 rounded-md cursor-pointer shrink-0"
            >
              Gallery
            </button>
          )}
        </div>

        {loading && photos.length === 0 ? (
          <div className="grid grid-cols-2 gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[16/10] rounded-lg bg-[#DCE4D5]/50 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {photos.slice(0, 4).map((photo, idx) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="group relative aspect-[16/10] rounded-lg overflow-hidden border border-black/10 text-left cursor-pointer"
                title={photo.caption}
              >
                <img
                  src={photo.thumbUrl}
                  alt={photo.caption || cleanName}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onError={() => handleImageError(photo.id)}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <span className="sr-only">Enlarge photograph</span>
              </button>
            ))}
          </div>
        )}

        <p className={`text-[10px] truncate ${muted}`}>
          Click any photo to view full size · Verified real-place photography
        </p>

        {lightboxIndex !== null && photos.length > 0 && (
          <PhotoLightboxModal
            photos={photos}
            activeIndex={lightboxIndex}
            destinationLabel={collection?.matchedPlaceTitle || cleanName}
            onClose={() => setLightboxIndex(null)}
            onNavigate={setLightboxIndex}
          />
        )}
      </div>
    );
  }

  // Default Section variant (ResultsDashboard Overview gallery)
  return (
    <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EDF2ED]">
        <div>
          <h2 className="font-display text-lg font-medium text-[#18261E] flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#5E836D] shrink-0" strokeWidth={1.75} />
            <span>{title || `Real Photographs of ${cleanName}`}</span>
          </h2>
          <p className="text-xs text-[#687A70] mt-0.5">
            {subtitle ||
              `Genuine destination photographs matched to ${collection?.matchedPlaceTitle || cleanName}. Click any photograph to enlarge.`}
          </p>
        </div>
        {photos.length > 0 && (
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EDF2ED] hover:bg-[#E2ECE4] text-[#18261E] text-xs font-medium cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Open Gallery ({photos.length})</span>
          </button>
        )}
      </div>

      {loading && photos.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: Math.min(limit, 6) }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-[#DFE5DD] bg-[#FBF9F4] overflow-hidden"
            >
              <div className="aspect-[16/10] bg-[#E4ECE4] animate-pulse" />
              <div className="p-3 space-y-1.5">
                <div className="h-3.5 w-3/4 rounded bg-[#E4ECE4] animate-pulse" />
                <div className="h-2.5 w-1/2 rounded bg-[#EDF2ED] animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : photos.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {photos.map((photo, idx) => (
            <div
              key={photo.id}
              className="group rounded-xl border border-[#DFE5DD] bg-[#FBF9F4] overflow-hidden flex flex-col justify-between transition-shadow hover:shadow-md"
            >
              <button
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="relative aspect-[16/10] w-full overflow-hidden bg-[#DCE4D5] cursor-pointer text-left"
              >
                <img
                  src={photo.thumbUrl}
                  alt={photo.caption || `${cleanName} photograph`}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onError={() => handleImageError(photo.id)}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
                <span className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-[#14231C]/70 text-[#F8FAF1] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Maximize2 className="w-3.5 h-3.5" />
                </span>
                <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#14231C]/75 text-[#F8FAF1] text-[10px] font-medium max-w-[85%] truncate">
                  <MapPin className="w-2.5 h-2.5 shrink-0 text-[#D9B978]" />
                  <span className="truncate">{photo.matchedPlace || cleanName}</span>
                </span>
              </button>

              <div className="p-3 space-y-1">
                <p className="text-xs font-medium text-[#18261E] line-clamp-2 leading-snug">
                  {photo.caption || `${cleanName} landmark view`}
                </p>
                <div className="flex items-center justify-between gap-2 text-[10px] text-[#687A70]">
                  <span className="truncate">{photo.attribution}</span>
                  {safeExternalUrl(photo.sourceUrl) && (
                    <a
                      href={safeExternalUrl(photo.sourceUrl)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-[#1E3F32] hover:underline shrink-0"
                    >
                      <span>Credit</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-[#DFE5DD] bg-[#FBF9F4] p-5 flex items-center gap-3 text-xs text-[#687A70]">
          <Camera className="w-5 h-5 text-[#78966B] shrink-0" />
          <span>
            Verified photographs for {cleanName} are temporarily unavailable right now.
          </span>
        </div>
      )}

      {lightboxIndex !== null && photos.length > 0 && (
        <PhotoLightboxModal
          photos={photos}
          activeIndex={lightboxIndex}
          destinationLabel={collection?.matchedPlaceTitle || cleanName}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
        />
      )}
    </div>
  );
};
