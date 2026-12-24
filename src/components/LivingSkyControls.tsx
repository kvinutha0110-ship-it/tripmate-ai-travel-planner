import React, { useEffect, useState } from 'react';
import {
  Clock,
  Compass,
  Loader2,
  MapPin,
  Moon,
  Navigation,
  RotateCcw,
  Search,
  Sun,
  Sunrise,
  Sunset,
  X,
} from 'lucide-react';
import { useLivingSky } from '../contexts/LivingSkyContext';
import {
  GLOBAL_CITY_PRESETS,
  inferTimeZoneForLocation,
  type SkyMode,
} from '../lib/astronomy';

interface GeoSearchItem {
  displayName: string;
  name: string;
  country: string;
  lat: number;
  lng: number;
}

function formatHourLabel(hourFloat: number): string {
  const normalized = ((hourFloat % 24) + 24) % 24;
  const h = Math.floor(normalized) % 24;
  const m = Math.round((normalized - Math.floor(normalized)) * 60) % 60;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export const LivingSkyControls: React.FC = () => {
  const {
    mode,
    previewHour,
    previewDate,
    location,
    snapshot,
    presets,
    isDarkTheme,
    settingsOpen,
    gpsLoading,
    gpsError,
    setMode,
    selectAstronomicalPreset,
    setPreviewHour,
    setPreviewDate,
    setLocation,
    setSettingsOpen,
    requestGpsLocation,
    resetToLiveNow,
  } = useLivingSky();

  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeoSearchItem[]>([]);
  const [searchingCities, setSearchingCities] = useState(false);

  useEffect(() => {
    const q = cityQuery.trim();
    if (q.length < 2) {
      setCityResults([]);
      return;
    }
    let active = true;
    setSearchingCities(true);
    const timer = window.setTimeout(() => {
      fetch(`/api/geo/search?q=${encodeURIComponent(q)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && Array.isArray(data?.results)) {
            setCityResults(
              data.results.filter(
                (r: GeoSearchItem) => typeof r.lat === 'number' && typeof r.lng === 'number'
              )
            );
          }
        })
        .catch(() => {
          if (active) setCityResults([]);
        })
        .finally(() => {
          if (active) setSearchingCities(false);
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [cityQuery]);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, setSettingsOpen]);

  if (!settingsOpen) return null;

  const activeSliderHour = previewHour ?? snapshot.localHourFloat;

  const panelClass = isDarkTheme
    ? 'bg-[#101A16]/96 border border-white/14 text-[#F4F5F0]'
    : 'bg-[#FBF9F4]/98 border border-[#DFE5DD] text-[#18261E]';
  const subTextClass = isDarkTheme ? 'text-[#B8C7BD]' : 'text-[#44574C]';
  const hairlineClass = isDarkTheme ? 'border-white/12' : 'border-[#DFE5DD]';
  const softBgClass = isDarkTheme ? 'bg-[#1A2923]/90' : 'bg-[#EDF2ED]';
  const inputClass = isDarkTheme
    ? 'bg-[#14221C] border-white/16 text-[#F4F5F0] placeholder:text-[#8DA296]'
    : 'bg-white border-[#C7D2C6] text-[#18261E] placeholder:text-[#8A9A90]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end p-0 sm:p-4 bg-[#101A16]/40 no-print"
      onClick={() => setSettingsOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Living Sky Settings"
    >
      <div
        className={`w-full sm:w-[440px] max-h-screen sm:max-h-[92vh] overflow-y-auto sm:rounded-2xl shadow-xl ${panelClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`px-6 py-5 border-b flex items-center justify-between ${hairlineClass}`}>
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight">
              Atmosphere &amp; Sky Settings
            </h2>
            <p className={`text-xs mt-0.5 ${subTextClass}`}>
              Real-time astronomical 3D sky &amp; location controls
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className={`p-2 rounded-xl cursor-pointer transition-colors ${softBgClass}`}
            aria-label="Close settings"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* 1. Theme Mode Selector */}
          <div className="space-y-2.5">
            <p className={`text-xs font-medium ${subTextClass}`}>
              Environment mode
            </p>
            <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl ${softBgClass}`}>
              {(
                [
                  { id: 'automatic', label: 'Automatic' },
                  { id: 'manual', label: 'Manual' },
                  { id: 'default', label: 'Default' },
                ] as Array<{ id: SkyMode; label: string }>
              ).map((opt) => {
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E3F32] text-[#FBF9F4]'
                        : isDarkTheme
                          ? 'text-[#B8C7BD] hover:text-[#F4F5F0]'
                          : 'text-[#44574C] hover:text-[#18261E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className={`text-xs leading-relaxed ${subTextClass}`}>
              {mode === 'automatic'
                ? 'Sky tracks your real local solar and lunar position continuously.'
                : mode === 'manual'
                  ? 'Previewing lighting safely without modifying your device clock.'
                  : 'Using the calm warm ivory & sage TripMate AI workspace background.'}
            </p>
          </div>

          {/* 2. Manual Environment Preview & Time Scrubber */}
          {mode !== 'default' && (
            <div className={`space-y-3 pt-5 border-t ${hairlineClass}`}>
              <div className="flex items-center justify-between">
                <p className={`text-xs font-medium ${subTextClass}`}>
                  Astronomical time preview
                </p>
                {mode === 'manual' && (
                  <button
                    type="button"
                    onClick={resetToLiveNow}
                    className={`inline-flex items-center gap-1 text-xs font-medium hover:underline cursor-pointer ${
                      isDarkTheme ? 'text-[#9ECAE3]' : 'text-[#5584A0]'
                    }`}
                  >
                    <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
                    <span>Return to live</span>
                  </button>
                )}
              </div>

              {/* Dynamic SunCalc astronomical presets */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {presets.map((preset) => {
                  const isSelected =
                    mode === 'manual' && Math.abs((previewHour ?? -99) - preset.hourFloat) < 0.25;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => selectAstronomicalPreset(preset.id)}
                      className={`text-left px-3 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#1E3F32] bg-[#1E3F32] text-[#FBF9F4]'
                          : isDarkTheme
                            ? 'border-white/12 hover:border-white/28 bg-white/4'
                            : 'border-[#DFE5DD] hover:border-[#5E836D] bg-white'
                      }`}
                    >
                      <p className="font-semibold leading-tight">{preset.label}</p>
                      <p
                        className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                          isSelected ? 'text-[#DCE7E0]' : subTextClass
                        }`}
                      >
                        {preset.formattedTime}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Continuous 24h time slider */}
              <div className={`rounded-xl p-4 space-y-3 ${softBgClass}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Clock
                      className={`w-3.5 h-3.5 ${isDarkTheme ? 'text-[#9ECAE3]' : 'text-[#5584A0]'}`}
                      strokeWidth={1.75}
                    />
                    <span>Solar position clock</span>
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatHourLabel(activeSliderHour)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={23.95}
                  step={0.05}
                  value={activeSliderHour}
                  onChange={(e) => setPreviewHour(Number(e.target.value))}
                  className="w-full accent-[#1E3F32] cursor-pointer"
                  aria-label="Preview time of day"
                />
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="sky-preview-date" className={`text-xs ${subTextClass}`}>
                    Simulation date
                  </label>
                  <input
                    id="sky-preview-date"
                    type="date"
                    value={previewDate}
                    onChange={(e) => {
                      if (e.target.value) setPreviewDate(e.target.value);
                    }}
                    className={`h-8 rounded-lg border px-2.5 text-xs font-mono tabular-nums ${inputClass}`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 3. Live Astronomical Snapshot */}
          <div className={`space-y-3 pt-5 border-t ${hairlineClass}`}>
            <p className={`text-xs font-medium ${subTextClass}`}>
              Astronomical snapshot · {snapshot.localDateFormatted}
            </p>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className={`rounded-xl p-3 ${softBgClass}`}>
                <p className={`inline-flex items-center gap-1 text-[11px] ${subTextClass}`}>
                  <Sunrise className="w-3 h-3" strokeWidth={1.75} /> Sunrise
                </p>
                <p className="font-mono font-semibold mt-1 tabular-nums">{snapshot.sunriseLabel}</p>
              </div>
              <div className={`rounded-xl p-3 ${softBgClass}`}>
                <p className={`inline-flex items-center gap-1 text-[11px] ${subTextClass}`}>
                  <Sun className="w-3 h-3" strokeWidth={1.75} /> Noon
                </p>
                <p className="font-mono font-semibold mt-1 tabular-nums">{snapshot.solarNoonLabel}</p>
              </div>
              <div className={`rounded-xl p-3 ${softBgClass}`}>
                <p className={`inline-flex items-center gap-1 text-[11px] ${subTextClass}`}>
                  <Sunset className="w-3 h-3" strokeWidth={1.75} /> Sunset
                </p>
                <p className="font-mono font-semibold mt-1 tabular-nums">{snapshot.sunsetLabel}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className={`rounded-xl p-3 ${softBgClass}`}>
                <p className={`inline-flex items-center gap-1 text-[11px] ${subTextClass}`}>
                  <Compass className="w-3 h-3" strokeWidth={1.75} /> Sun position
                </p>
                <p className="font-mono font-semibold mt-1 tabular-nums">
                  Alt {snapshot.sunAltitudeDeg.toFixed(1)}° · Az {snapshot.sunAzimuthDeg.toFixed(0)}°
                </p>
                <p className={`text-[11px] mt-0.5 ${subTextClass}`}>
                  {snapshot.sunVisible ? 'Above horizon' : `Twilight ${snapshot.twilightLabel}`}
                </p>
              </div>
              <div className={`rounded-xl p-3 ${softBgClass}`}>
                <p className={`inline-flex items-center gap-1 text-[11px] ${subTextClass}`}>
                  <Moon className="w-3 h-3" strokeWidth={1.75} /> {snapshot.moonPhaseName}
                </p>
                <p className="font-mono font-semibold mt-1 tabular-nums">
                  Alt {snapshot.moonAltitudeDeg.toFixed(1)}° · {Math.round(snapshot.moonFraction * 100)}% lit
                </p>
                <p className={`text-[11px] mt-0.5 tabular-nums ${subTextClass}`}>
                  {snapshot.moonVisible
                    ? `Above horizon · Set ${snapshot.moonSetLabel}`
                    : `Below horizon · Rise ${snapshot.moonRiseLabel}`}
                </p>
              </div>
            </div>
          </div>

          {/* 4. Location Selector */}
          <div className={`space-y-3 pt-5 border-t ${hairlineClass}`}>
            <div className="flex items-center justify-between gap-2">
              <p className={`text-xs font-medium ${subTextClass}`}>
                Sky location
              </p>
              <button
                type="button"
                onClick={requestGpsLocation}
                disabled={gpsLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#1E3F32] hover:bg-[#163026] text-[#FBF9F4] cursor-pointer disabled:opacity-60"
              >
                {gpsLoading ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Navigation className="w-3 h-3" strokeWidth={1.75} />
                )}
                <span>Use GPS</span>
              </button>
            </div>

            <div className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${softBgClass}`}>
              <MapPin
                className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${isDarkTheme ? 'text-[#9ECAE3]' : 'text-[#5584A0]'}`}
                strokeWidth={1.75}
              />
              <div className="min-w-0">
                <p className="font-semibold truncate">{location.name}</p>
                <p className={`font-mono text-[11px] tabular-nums ${subTextClass}`}>
                  {location.lat.toFixed(2)}°, {location.lng.toFixed(2)}° · {location.timeZone}
                </p>
                {location.source === 'destination' && (
                  <p className={`text-[11px] mt-0.5 ${isDarkTheme ? 'text-[#9ECAE3]' : 'text-[#5E836D]'}`}>
                    Synced to selected travel destination
                  </p>
                )}
              </div>
            </div>

            {gpsError && <p className="text-xs text-[#9A6324]">{gpsError}</p>}

            {/* Global city search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 opacity-60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
              <input
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="Search any city worldwide..."
                className={`w-full h-10 rounded-xl border pl-9 pr-9 text-xs outline-none ${inputClass}`}
              />
              {searchingCities && (
                <Loader2 className="w-3.5 h-3.5 animate-spin opacity-70 absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
              {cityResults.length > 0 && (
                <ul
                  className={`mt-1.5 rounded-xl border max-h-44 overflow-y-auto divide-y ${
                    isDarkTheme
                      ? 'bg-[#14221C] border-white/14 divide-white/10'
                      : 'bg-white border-[#C7D2C6] divide-[#EDF2ED]'
                  }`}
                >
                  {cityResults.map((item, idx) => (
                    <li key={`${item.displayName}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => {
                          const inferredTz = inferTimeZoneForLocation(
                            item.name || item.displayName,
                            item.country || '',
                            item.lng
                          );
                          setLocation({
                            name: item.name || item.displayName.split(',')[0],
                            lat: item.lat,
                            lng: item.lng,
                            timeZone: inferredTz,
                            source: 'custom',
                          });
                          setCityQuery('');
                          setCityResults([]);
                        }}
                        className="w-full text-left px-3.5 py-2.5 text-xs hover:bg-[#5E836D]/12 cursor-pointer"
                      >
                        <p className="font-medium truncate">{item.name}</p>
                        <p className={`text-[11px] truncate ${subTextClass}`}>
                          {item.displayName}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Quick global city presets */}
            <div>
              <p className={`text-[11px] mb-2 ${subTextClass}`}>Global presets</p>
              <div className="flex flex-wrap gap-1.5">
                {GLOBAL_CITY_PRESETS.map((city) => {
                  const active = location.name === city.name;
                  return (
                    <button
                      key={city.name}
                      type="button"
                      onClick={() =>
                        setLocation({
                          ...city,
                          source: 'custom',
                        })
                      }
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#1E3F32] text-[#FBF9F4]'
                          : isDarkTheme
                            ? 'bg-white/8 text-[#E2ECE4] hover:bg-white/15'
                            : 'bg-[#EDF2ED] text-[#44574C] hover:bg-[#E2ECE4] hover:text-[#18261E]'
                      }`}
                    >
                      {city.name.split(',')[0]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
