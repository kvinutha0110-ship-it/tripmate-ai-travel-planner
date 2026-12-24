import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  buildDateAtLocalHour,
  computeAtmospherePalette,
  computeSkySnapshot,
  detectTimezoneFallbackLocation,
  getAstronomicalPresets,
  getDefaultHourForPeriod,
  getLocalTimeParts,
  inferTimeZoneForLocation,
  type AstronomicalPreset,
  type AstronomicalPresetId,
  type AtmospherePalette,
  type SkyLocation,
  type SkyMode,
  type SkyPeriod,
  type SkySnapshot,
} from '../lib/astronomy';

const STORAGE_KEY = 'tripmate_living_sky_v2';

interface StoredSkyPrefs {
  mode: SkyMode;
  manualPeriod: SkyPeriod;
  previewHour: number | null;
  previewDate: string;
  location: SkyLocation;
}

function getTodayIsoInTimeZone(timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function loadPrefs(): StoredSkyPrefs {
  const fallbackLoc = detectTimezoneFallbackLocation();
  const fallbackDate = getTodayIsoInTimeZone(fallbackLoc.timeZone);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        mode: 'automatic',
        manualPeriod: 'afternoon',
        previewHour: null,
        previewDate: fallbackDate,
        location: fallbackLoc,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredSkyPrefs>;
    const validMode: SkyMode =
      parsed.mode === 'automatic' || parsed.mode === 'manual' || parsed.mode === 'default'
        ? parsed.mode
        : 'automatic';
    const validPeriod: SkyPeriod =
      parsed.manualPeriod === 'morning' ||
      parsed.manualPeriod === 'afternoon' ||
      parsed.manualPeriod === 'evening' ||
      parsed.manualPeriod === 'night'
        ? parsed.manualPeriod
        : 'afternoon';
    const validLoc: SkyLocation =
      parsed.location &&
      typeof parsed.location.lat === 'number' &&
      typeof parsed.location.lng === 'number' &&
      parsed.location.name &&
      parsed.location.timeZone
        ? parsed.location
        : fallbackLoc;
    return {
      mode: validMode,
      manualPeriod: validPeriod,
      previewHour:
        typeof parsed.previewHour === 'number' &&
        parsed.previewHour >= 0 &&
        parsed.previewHour <= 24
          ? parsed.previewHour
          : null,
      previewDate:
        typeof parsed.previewDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.previewDate)
          ? parsed.previewDate
          : fallbackDate,
      location: validLoc,
    };
  } catch {
    return {
      mode: 'automatic',
      manualPeriod: 'afternoon',
      previewHour: null,
      previewDate: fallbackDate,
      location: fallbackLoc,
    };
  }
}

interface LivingSkyContextValue {
  mode: SkyMode;
  manualPeriod: SkyPeriod;
  previewHour: number | null;
  previewDate: string;
  location: SkyLocation;
  snapshot: SkySnapshot;
  palette: AtmospherePalette;
  presets: AstronomicalPreset[];
  isDarkTheme: boolean;
  isSkyActive: boolean;
  settingsOpen: boolean;
  gpsLoading: boolean;
  gpsError: string | null;
  setMode: (mode: SkyMode) => void;
  selectManualPeriod: (period: SkyPeriod) => void;
  selectAstronomicalPreset: (presetId: AstronomicalPresetId) => void;
  setPreviewHour: (hour: number | null) => void;
  setPreviewDate: (dateIso: string) => void;
  setLocation: (location: SkyLocation) => void;
  syncDestinationLocation: (params: {
    name: string;
    country?: string;
    lat: number;
    lng: number;
  }) => void;
  setSettingsOpen: (open: boolean) => void;
  requestGpsLocation: () => void;
  resetToLiveNow: () => void;
}

const LivingSkyContext = createContext<LivingSkyContextValue | null>(null);

export const LivingSkyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<StoredSkyPrefs>(() => loadPrefs());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Persist user preferences
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [prefs]);

  // Slow UI clock tick (Three.js canvas computes continuous per-frame astronomy independently!)
  useEffect(() => {
    const updateClock = () => setNowMs(Date.now());
    const interval = window.setInterval(updateClock, 20000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        updateClock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', updateClock);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', updateClock);
    };
  }, []);

  const presets = useMemo<AstronomicalPreset[]>(() => {
    const activeDate =
      prefs.mode === 'manual' ? prefs.previewDate : getTodayIsoInTimeZone(prefs.location.timeZone);
    return getAstronomicalPresets(activeDate, prefs.location);
  }, [prefs.mode, prefs.previewDate, prefs.location]);

  const snapshot = useMemo<SkySnapshot>(() => {
    if (prefs.mode === 'manual') {
      const targetHour = prefs.previewHour ?? getDefaultHourForPeriod(prefs.manualPeriod);
      const instant = buildDateAtLocalHour(prefs.previewDate, targetHour, prefs.location.timeZone);
      return computeSkySnapshot(
        instant,
        prefs.location,
        prefs.previewHour !== null ? undefined : prefs.manualPeriod
      );
    }
    return computeSkySnapshot(new Date(nowMs), prefs.location);
  }, [prefs.mode, prefs.manualPeriod, prefs.previewHour, prefs.previewDate, prefs.location, nowMs]);

  const palette = useMemo<AtmospherePalette>(() => {
    const isMorningHalf = snapshot.sunAzimuthDeg <= 180;
    return computeAtmospherePalette(snapshot.sunAltitudeDeg, isMorningHalf);
  }, [snapshot.sunAltitudeDeg, snapshot.sunAzimuthDeg]);

  const isSkyActive = prefs.mode !== 'default';
  const isDarkTheme = isSkyActive && palette.isDarkSurface;

  // Apply theme attribute to document root so all TripMate AI panels adapt cleanly
  useEffect(() => {
    const root = document.documentElement;
    if (!isSkyActive) {
      root.setAttribute('data-living-sky', 'default');
    } else if (isDarkTheme) {
      root.setAttribute('data-living-sky', 'dark');
    } else {
      root.setAttribute('data-living-sky', 'light');
    }
  }, [isSkyActive, isDarkTheme]);

  const setMode = useCallback((mode: SkyMode) => {
    setPrefs((prev) => ({
      ...prev,
      mode,
      ...(mode === 'automatic' ? { previewHour: null } : {}),
    }));
    if (mode === 'automatic') {
      setNowMs(Date.now());
    }
  }, []);

  const selectManualPeriod = useCallback((period: SkyPeriod) => {
    setPrefs((prev) => ({
      ...prev,
      mode: 'manual',
      manualPeriod: period,
      previewHour: getDefaultHourForPeriod(period),
    }));
  }, []);

  const selectAstronomicalPreset = useCallback(
    (presetId: AstronomicalPresetId) => {
      const target = presets.find((p) => p.id === presetId);
      if (!target) return;
      setPrefs((prev) => ({
        ...prev,
        mode: 'manual',
        previewHour: target.hourFloat,
        manualPeriod:
          presetId === 'sunrise' || presetId === 'morning'
            ? 'morning'
            : presetId === 'solar_noon' || presetId === 'afternoon'
              ? 'afternoon'
              : presetId === 'sunset'
                ? 'evening'
                : 'night',
      }));
    },
    [presets]
  );

  const setPreviewHour = useCallback((hour: number | null) => {
    setPrefs((prev) => ({
      ...prev,
      mode: hour !== null ? 'manual' : prev.mode,
      previewHour: hour,
      manualPeriod:
        hour === null
          ? prev.manualPeriod
          : hour >= 5 && hour < 11
            ? 'morning'
            : hour >= 11 && hour < 16
              ? 'afternoon'
              : hour >= 16 && hour < 19.5
                ? 'evening'
                : 'night',
    }));
  }, []);

  const setPreviewDate = useCallback((previewDate: string) => {
    setPrefs((prev) => ({
      ...prev,
      previewDate,
    }));
  }, []);

  const setLocation = useCallback((location: SkyLocation) => {
    setGpsError(null);
    setPrefs((prev) => ({
      ...prev,
      location,
    }));
    setNowMs(Date.now());
  }, []);

  const syncDestinationLocation = useCallback(
    ({
      name,
      country = '',
      lat,
      lng,
    }: {
      name: string;
      country?: string;
      lat: number;
      lng: number;
    }) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const cleanName = name.trim();
      if (!cleanName) return;
      const displayLabel =
        country && !cleanName.toLowerCase().includes(country.toLowerCase())
          ? `${cleanName}, ${country}`
          : cleanName;
      const timeZone = inferTimeZoneForLocation(cleanName, country, lng);

      setGpsError(null);
      setPrefs((prev) => {
        if (
          Math.abs(prev.location.lat - lat) < 0.02 &&
          Math.abs(prev.location.lng - lng) < 0.02 &&
          prev.location.name === displayLabel
        ) {
          return prev;
        }
        return {
          ...prev,
          location: {
            name: displayLabel,
            lat,
            lng,
            timeZone,
            source: 'destination',
          },
          previewDate:
            prev.mode === 'automatic' ? getTodayIsoInTimeZone(timeZone) : prev.previewDate,
        };
      });
      setNowMs(Date.now());
    },
    []
  );

  const resetToLiveNow = useCallback(() => {
    setGpsError(null);
    setPrefs((prev) => ({
      ...prev,
      mode: 'automatic',
      previewHour: null,
      previewDate: getTodayIsoInTimeZone(prev.location.timeZone),
    }));
    setNowMs(Date.now());
  }, []);

  const requestGpsLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported in this browser.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        let timeZone = prefs.location.timeZone;
        try {
          timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || timeZone;
        } catch {
          // Keep current timezone
        }

        const localLabel = `${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`;
        setPrefs((prev) => ({
          ...prev,
          location: {
            name: `GPS (${localLabel})`,
            lat: latitude,
            lng: longitude,
            timeZone,
            source: 'gps',
          },
        }));
        setNowMs(Date.now());
        setGpsLoading(false);

        const localParts = getLocalTimeParts(new Date(), timeZone);
        if (localParts.formattedTime) {
          setGpsError(null);
        }
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Location permission denied. Using timezone fallback or pick a city below.');
        } else {
          setGpsError('Unable to fetch GPS location. Select any city below instead.');
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }
    );
  }, [prefs.location.timeZone]);

  const value = useMemo<LivingSkyContextValue>(
    () => ({
      mode: prefs.mode,
      manualPeriod: prefs.manualPeriod,
      previewHour: prefs.previewHour,
      previewDate: prefs.previewDate,
      location: prefs.location,
      snapshot,
      palette,
      presets,
      isDarkTheme,
      isSkyActive,
      settingsOpen,
      gpsLoading,
      gpsError,
      setMode,
      selectManualPeriod,
      selectAstronomicalPreset,
      setPreviewHour,
      setPreviewDate,
      setLocation,
      syncDestinationLocation,
      setSettingsOpen,
      requestGpsLocation,
      resetToLiveNow,
    }),
    [
      prefs,
      snapshot,
      palette,
      presets,
      isDarkTheme,
      isSkyActive,
      settingsOpen,
      gpsLoading,
      gpsError,
      setMode,
      selectManualPeriod,
      selectAstronomicalPreset,
      setPreviewHour,
      setPreviewDate,
      setLocation,
      syncDestinationLocation,
      requestGpsLocation,
      resetToLiveNow,
    ]
  );

  return <LivingSkyContext.Provider value={value}>{children}</LivingSkyContext.Provider>;
};

export function useLivingSky(): LivingSkyContextValue {
  const ctx = useContext(LivingSkyContext);
  if (!ctx) {
    throw new Error('useLivingSky must be used inside LivingSkyProvider');
  }
  return ctx;
}
