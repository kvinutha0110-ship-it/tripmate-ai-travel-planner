import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Compass,
  Globe2,
  Loader2,
  MapPin,
  Moon,
  Palette,
  Search,
  SlidersHorizontal,
  Sun,
  Train,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';
import { useLivingSky } from '../contexts/LivingSkyContext';
import { useTheme } from '../contexts/ThemeContext';
import { DestinationPhotoGallery } from './DestinationPhotoGallery';
import type { TravelFormInput, TravelMode } from '../types/travel';

interface PlannerFormProps {
  form: TravelFormInput;
  onChange: (updated: TravelFormInput) => void;
  onSubmit: () => void;
  isLoading: boolean;
  errorMessage: string | null;
}

interface GeoCountry {
  name: string;
  code: string;
  region: string;
}

interface GeoSearchResult {
  displayName: string;
  name: string;
  city: string;
  state: string;
  country: string;
  type: string;
  lat?: number;
  lng?: number;
}

const PREFERENCE_OPTIONS = [
  'Family-Friendly',
  'Beaches',
  'Mountains & Nature',
  'Heritage & Culture',
  'Local Cuisine',
  'Adventure',
  'Peaceful Places',
  'Shopping',
];

const QUICK_PROMPTS: Array<{ label: string; preset: Partial<TravelFormInput> }> = [
  {
    label: 'Goa family trip · 5d · ₹30,000',
    preset: {
      naturalLanguagePrompt:
        'I want to travel from Hyderabad to Goa for 5 days with a budget of ₹30,000 for 4 travelers. I prefer beaches, family-friendly places and local cuisine.',
      origin: 'Hyderabad',
      destination: 'Goa',
      country: 'India',
      state: 'Goa',
      city: 'Panaji',
      durationDays: 5,
      travelers: 4,
      budgetAmount: 30000,
      currency: 'INR',
      preferredTravelMode: 'any',
      accommodationPreference: 'Budget family room / guesthouse',
      foodPreference: 'Local coastal & vegetarian options',
      tripStyle: 'budget',
      preferences: ['Family-Friendly', 'Beaches', 'Local Cuisine'],
    },
  },
  {
    label: 'Kerala escape · 4d · ₹20,000',
    preset: {
      naturalLanguagePrompt:
        'Plan a 4-day budget trip from Hyderabad to Kerala for 2 travelers with a hard maximum budget of ₹20,000. We like nature, peaceful places and local food.',
      origin: 'Hyderabad',
      destination: 'Kochi',
      country: 'India',
      state: 'Kerala',
      city: 'Kochi',
      durationDays: 4,
      travelers: 2,
      budgetAmount: 20000,
      currency: 'INR',
      preferredTravelMode: 'any',
      accommodationPreference: 'Homestay or budget lodge',
      foodPreference: 'Kerala vegetarian & seafood',
      tripStyle: 'budget',
      preferences: ['Mountains & Nature', 'Peaceful Places', 'Local Cuisine'],
    },
  },
  {
    label: 'Singapore · 5d · ₹50,000',
    preset: {
      naturalLanguagePrompt:
        'Plan a 5-day trip from India (Chennai) to Singapore for 2 travelers with a maximum budget of ₹50,000. Include cultural sites, food and family attractions.',
      origin: 'Chennai',
      destination: 'Singapore',
      country: 'Singapore',
      state: '',
      city: 'Singapore',
      durationDays: 5,
      travelers: 2,
      budgetAmount: 50000,
      currency: 'INR',
      preferredTravelMode: 'flight',
      accommodationPreference: 'Budget capsule / hostel / 3-star',
      foodPreference: 'Hawker centres & vegetarian-friendly',
      tripStyle: 'budget',
      preferences: ['Family-Friendly', 'Heritage & Culture', 'Local Cuisine'],
    },
  },
  {
    label: 'Jaipur heritage · 3d · ₹18,000',
    preset: {
      naturalLanguagePrompt:
        'Plan a 3-day cultural heritage and food trip from Delhi to Jaipur for 2 travelers under ₹18,000.',
      origin: 'Delhi',
      destination: 'Jaipur',
      country: 'India',
      state: 'Rajasthan',
      city: 'Jaipur',
      durationDays: 3,
      travelers: 2,
      budgetAmount: 18000,
      currency: 'INR',
      preferredTravelMode: 'train',
      accommodationPreference: 'Budget heritage guesthouse',
      foodPreference: 'Rajasthani vegetarian',
      tripStyle: 'balanced',
      preferences: ['Heritage & Culture', 'Local Cuisine', 'Shopping'],
    },
  },
];

const CURATED_DESTINATIONS: Array<{
  title: string;
  region: string;
  meta: string;
  description: string;
  image: string;
  alt: string;
  preset: Partial<TravelFormInput>;
}> = [
  {
    title: 'Munnar & Kerala Highlands',
    region: 'India · Nature & Calm',
    meta: '4 days · From ₹20,000',
    description: 'Misty tea terraces, tranquil lakes, homestays, and slow coastal cuisine.',
    image: '/src/assets/images/dest_highland_tea_1798007007199.jpg',
    alt: 'Misty sage-green tea plantations and calm valley lake in Munnar Kerala',
    preset: {
      naturalLanguagePrompt:
        'Plan a calm 4-day trip from Hyderabad to Munnar, Kerala for 2 travelers under ₹20,000 focusing on nature, tea estates, and peaceful viewpoints.',
      origin: 'Hyderabad',
      destination: 'Munnar',
      country: 'India',
      state: 'Kerala',
      city: 'Munnar',
      durationDays: 4,
      travelers: 2,
      budgetAmount: 20000,
      currency: 'INR',
      preferredTravelMode: 'any',
      accommodationPreference: 'Nature homestay or quiet guesthouse',
      foodPreference: 'Kerala vegetarian & local dishes',
      tripStyle: 'budget',
      preferences: ['Mountains & Nature', 'Peaceful Places', 'Local Cuisine'],
    },
  },
  {
    title: 'Kyoto Garden Quarter',
    region: 'Japan · Heritage & Craft',
    meta: '5 days · From $1,400',
    description: 'Cedar pavilions, mossy stone courtyards, morning bamboo trails, and teahouses.',
    image: '/src/assets/images/dest_kyoto_garden_1798007005535.jpg',
    alt: 'Serene traditional Japanese cedar temple overlooking a moss garden in Kyoto',
    preset: {
      naturalLanguagePrompt:
        'Plan a 5-day cultural and heritage itinerary in Kyoto, Japan for 2 travelers with a budget of $1,400 focusing on temples, moss gardens, and local cuisine.',
      origin: 'Tokyo',
      destination: 'Kyoto',
      country: 'Japan',
      state: 'Kyoto',
      city: 'Kyoto',
      durationDays: 5,
      travelers: 2,
      budgetAmount: 1400,
      currency: 'USD',
      preferredTravelMode: 'train',
      accommodationPreference: 'Minimalist business hotel or machiya inn',
      foodPreference: 'Traditional Japanese & vegetarian options',
      tripStyle: 'balanced',
      preferences: ['Heritage & Culture', 'Peaceful Places', 'Local Cuisine'],
    },
  },
  {
    title: 'Mediterranean Coastal Terrace',
    region: 'Italy · Coast & Slow Travel',
    meta: '5 days · From €1,250',
    description: 'Limestone cliffs, olive groves, calm sea vistas, and relaxed seaside towns.',
    image: '/src/assets/images/dest_coastal_terrace_1798007007268.jpg',
    alt: 'Mediterranean limestone cliffside terrace with olive trees overlooking a calm sea',
    preset: {
      naturalLanguagePrompt:
        'Plan a 5-day coastal getaway to Sorrento and the Amalfi Coast, Italy for 2 travelers within €1,250 focusing on coastal views, peaceful towns, and local dining.',
      origin: 'Rome',
      destination: 'Sorrento',
      country: 'Italy',
      state: 'Campania',
      city: 'Sorrento',
      durationDays: 5,
      travelers: 2,
      budgetAmount: 1250,
      currency: 'EUR',
      preferredTravelMode: 'train',
      accommodationPreference: 'Boutique guesthouse or coastal B&B',
      foodPreference: 'Mediterranean & fresh seasonal produce',
      tripStyle: 'balanced',
      preferences: ['Beaches', 'Peaceful Places', 'Local Cuisine'],
    },
  },
];

export const PlannerForm: React.FC<PlannerFormProps> = ({
  form,
  onChange,
  onSubmit,
  isLoading,
  errorMessage,
}) => {
  const {
    location,
    snapshot,
    isSkyActive: rawSkyActive,
    isDarkTheme: skyDark,
    syncDestinationLocation,
    setSettingsOpen,
  } = useLivingSky();
  const {
    isPastelActive,
    isPastelDark,
    activePastelTheme,
    setCustomizerOpen,
  } = useTheme();
  const isSkyActive = !isPastelActive && rawSkyActive;
  const isDarkTheme = isPastelActive ? isPastelDark : skyDark;
  const [failedDestImgs, setFailedDestImgs] = useState<Record<string, boolean>>({});
  const formRef = useRef<HTMLFormElement | null>(null);

  // Identify missing essential planning fields to guide users instead of guessing
  const missingEssentials: Array<{ id: string; label: string }> = [];
  if (!form.origin.trim()) {
    missingEssentials.push({ id: 'origin', label: 'Starting city' });
  }
  if (!form.destination.trim() && !form.naturalLanguagePrompt.trim()) {
    missingEssentials.push({ id: 'destination', label: 'Destination' });
  }
  if (!form.startDate.trim()) {
    missingEssentials.push({ id: 'startDate', label: 'Departure date (optional for exact weather)' });
  }
  if (!form.budgetAmount || form.budgetAmount <= 0) {
    missingEssentials.push({ id: 'budgetAmount', label: 'Total budget' });
  }

  const focusField = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
    }
  };

  // Global geo dropdown states
  const [countries, setCountries] = useState<GeoCountry[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [loadingStates, setLoadingStates] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);

  // Global destination search autocomplete
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeoSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/geo/countries')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.countries && Array.isArray(data.countries)) {
          setCountries(data.countries);
        }
      })
      .catch(() => {
        // Silent fallback — user can still type destination directly
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!form.country) {
      setStates([]);
      return;
    }
    let active = true;
    setLoadingStates(true);
    fetch(`/api/geo/states?country=${encodeURIComponent(form.country)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active) {
          setStates(Array.isArray(data?.states) ? data.states : []);
        }
      })
      .catch(() => {
        if (active) setStates([]);
      })
      .finally(() => {
        if (active) setLoadingStates(false);
      });
    return () => {
      active = false;
    };
  }, [form.country]);

  useEffect(() => {
    if (!form.country) {
      setCities([]);
      return;
    }
    let active = true;
    setLoadingCities(true);
    const params = new URLSearchParams({ country: form.country });
    if (form.state) params.set('state', form.state);

    fetch(`/api/geo/cities?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active) {
          setCities(Array.isArray(data?.cities) ? data.cities : []);
        }
      })
      .catch(() => {
        if (active) setCities([]);
      })
      .finally(() => {
        if (active) setLoadingCities(false);
      });
    return () => {
      active = false;
    };
  }, [form.country, form.state]);

  // Debounced global Nominatim search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      fetch(`/api/geo/search?q=${encodeURIComponent(trimmed)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active) {
            setSearchResults(Array.isArray(data?.results) ? data.results : []);
            setShowDropdown(true);
          }
        })
        .catch(() => {
          if (active) setSearchResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  // Close autocomplete on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const togglePreference = (pref: string) => {
    const exists = form.preferences.includes(pref);
    const next = exists
      ? form.preferences.filter((p) => p !== pref)
      : [...form.preferences, pref];
    onChange({ ...form, preferences: next });
  };

  const applyPreset = (preset: Partial<TravelFormInput>, scrollToForm = false) => {
    onChange({
      ...form,
      ...preset,
    });
    const destName = preset.city || preset.destination || '';
    const presetCoordsMap: Record<string, { lat: number; lng: number }> = {
      Panaji: { lat: 15.4909, lng: 73.8278 },
      Goa: { lat: 15.2993, lng: 74.124 },
      Kochi: { lat: 9.9312, lng: 76.2673 },
      Munnar: { lat: 10.0889, lng: 77.0595 },
      Singapore: { lat: 1.3521, lng: 103.8198 },
      Jaipur: { lat: 26.9124, lng: 75.7873 },
      Kyoto: { lat: 35.0116, lng: 135.7681 },
      Sorrento: { lat: 40.6263, lng: 14.3758 },
      Pondicherry: { lat: 11.9416, lng: 79.8083 },
      Paris: { lat: 48.8566, lng: 2.3522 },
    };
    const match = presetCoordsMap[destName];
    if (match) {
      syncDestinationLocation({
        name: destName,
        country: preset.country || '',
        lat: match.lat,
        lng: match.lng,
      });
    }
    setSearchQuery('');
    setShowDropdown(false);
    if (scrollToForm) {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const selectSearchResult = (item: GeoSearchResult) => {
    const destinationLabel = item.city || item.name || item.state || item.country;
    onChange({
      ...form,
      country: item.country || form.country,
      state: item.state || '',
      city: item.city || '',
      destination: destinationLabel,
    });
    if (typeof item.lat === 'number' && typeof item.lng === 'number') {
      syncDestinationLocation({
        name: destinationLabel,
        country: item.country || '',
        lat: item.lat,
        lng: item.lng,
      });
    }
    setSearchQuery(item.displayName);
    setShowDropdown(false);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  const inputBase =
    'w-full h-11 rounded-xl border border-[#C7D2C6] bg-white px-3.5 text-sm text-[#18261E] placeholder:text-[#8A9A90] focus:border-[#1E3F32] focus:ring-2 focus:ring-[#1E3F32]/12 outline-none transition-colors';

  return (
    <div className="space-y-12">
      {/* Open Full-Screen Living Sky Hero (no static hero image blocking the 3D sun, moon & clouds!) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end min-h-[420px] sm:min-h-[470px] pt-4 sm:pt-8 pb-2">
        <div
          className={`lg:col-span-7 flex flex-col justify-between ${
            isSkyActive || isPastelActive
              ? 'p-2 sm:p-4'
              : 'bg-white border border-[#DFE5DD] rounded-2xl p-8 sm:p-10 tm-shadow'
          }`}
        >
          <div className={isSkyActive ? (isDarkTheme ? 'sky-hero-scrim-dark' : 'sky-hero-scrim-light') : ''}>
            <p
              className={`text-xs font-semibold tracking-wide mb-3.5 ${
                isDarkTheme ? 'text-[#B4DCC4]' : 'text-[#1E3F32]'
              }`}
            >
              Global Multi-Agent Travel Workspace
            </p>
            <h1
              className={`font-display text-4xl sm:text-5xl lg:text-[54px] font-medium tracking-tight leading-[1.08] max-w-xl [text-wrap:balance] ${
                isDarkTheme ? 'text-[#F8FAF6]' : 'text-[#132119]'
              }`}
            >
              Thoughtful journeys, planned within your true budget.
            </h1>
            <p
              className={`mt-5 text-[15px] sm:text-base leading-relaxed max-w-lg ${
                isDarkTheme ? 'text-[#E3ECE6]' : 'text-[#24362B]'
              }`}
            >
              Explore any country, region, or city worldwide. TripMate AI coordinates seven specialized agents across destination research, transport, stays, daily pacing, and hard-limit budget optimization.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-[#FBF9F4] bg-[#1E3F32] hover:bg-[#163026] rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-sm"
              >
                <span>Plan a Journey</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
              <span
                className={`text-xs font-medium tabular-nums ${
                  isDarkTheme ? 'text-[#D0DFD6]' : 'text-[#2D4035]'
                }`}
              >
                7 agents · Hard-cap verified
              </span>
            </div>
          </div>

          <div
            className={`mt-8 pt-5 border-t ${
              isDarkTheme ? 'border-white/18' : 'border-[#1E3F32]/15'
            }`}
          >
            <p
              className={`text-xs font-medium mb-3 ${
                isDarkTheme ? 'text-[#D0DFD6]' : 'text-[#2D4035]'
              }`}
            >
              Quick starting scenarios
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => applyPreset(sample.preset, true)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer text-left tabular-nums ${
                    isDarkTheme
                      ? 'bg-[#12241E]/62 hover:bg-[#1C362D]/78 text-[#F2F6F3] border-white/18'
                      : 'bg-[#FBF9F4]/68 hover:bg-[#FBF9F4]/86 text-[#18261E] border-white/60'
                  }`}
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Open sky window on desktop with compact floating astronomical or pastel theme card */}
        <div className="lg:col-span-5 flex flex-col justify-end items-start lg:items-end">
          {isPastelActive && activePastelTheme ? (
            <div
              className={`w-full max-w-sm rounded-2xl border p-5 tm-shadow tm-fade-in ${
                isDarkTheme
                  ? 'bg-[#1A1E3E]/72 border-white/18 text-[#F3F1FC]'
                  : 'bg-white/80 border-white/60 text-[#18261E]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium flex items-center gap-1.5 opacity-80">
                    <Palette className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>Active Atmosphere</span>
                  </p>
                  <p className="font-display text-lg font-medium mt-1 truncate">
                    {activePastelTheme.name}
                  </p>
                  <p className="text-xs opacity-75 mt-1 leading-relaxed">
                    {activePastelTheme.tagline}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomizerOpen(true)}
                  className="p-2 rounded-xl border border-current/15 hover:bg-current/5 transition-colors cursor-pointer shrink-0"
                  aria-label="Change pastel theme"
                  title="Change pastel theme"
                >
                  <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
              <div className="mt-4 pt-3.5 border-t border-current/12 flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {activePastelTheme.swatchColors.map((hex, i) => (
                    <span
                      key={i}
                      className="w-6 h-6 rounded-full border border-black/10 shadow-xs"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCustomizerOpen(true)}
                  className="text-xs font-medium underline underline-offset-4 opacity-85 hover:opacity-100 cursor-pointer"
                >
                  Customize theme
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`w-full max-w-sm rounded-2xl border p-5 tm-shadow ${
                isDarkTheme
                  ? 'bg-[#0E1E19]/58 border-white/18 text-[#F4F6F1]'
                  : 'bg-[#FBF9F4]/64 border-white/60 text-[#18261E]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p
                    className={`text-[11px] font-medium flex items-center gap-1.5 ${
                      isDarkTheme ? 'text-[#A8D1EA]' : 'text-[#3B6882]'
                    }`}
                  >
                    {snapshot.sunVisible ? (
                      <Sun className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    ) : (
                      <Moon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    )}
                    <span>{snapshot.periodLabel} · Live Sky</span>
                  </p>
                  <p className="font-display text-lg font-medium mt-1 truncate">
                    {location.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className={`p-2 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                    isDarkTheme
                      ? 'bg-white/8 hover:bg-white/16 border-white/16 text-[#EEF3EE]'
                      : 'bg-[#EDF2ED]/75 hover:bg-[#E2ECE4]/90 border-white/60 text-[#18261E]'
                  }`}
                  aria-label="Adjust sky location and time preview"
                  title="Adjust sky location & time preview"
                >
                  <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <div
                className={`mt-4 pt-3.5 border-t grid grid-cols-2 gap-x-4 gap-y-2 text-xs tabular-nums ${
                  isDarkTheme ? 'border-white/14' : 'border-[#1E3F32]/12'
                }`}
              >
                <div>
                  <span className={isDarkTheme ? 'text-[#B0C3B7]' : 'text-[#44574C]'}>Local time</span>
                  <p className="font-mono font-semibold mt-0.5">{snapshot.localTimeFormatted}</p>
                </div>
                <div>
                  <span className={isDarkTheme ? 'text-[#B0C3B7]' : 'text-[#44574C]'}>Sun arc</span>
                  <p className="font-mono font-semibold mt-0.5">
                    Alt {snapshot.sunAltitudeDeg.toFixed(1)}° · Az {snapshot.sunAzimuthDeg.toFixed(0)}°
                  </p>
                </div>
                <div>
                  <span className={isDarkTheme ? 'text-[#B0C3B7]' : 'text-[#44574C]'}>Sunrise / Set</span>
                  <p className="font-mono font-medium mt-0.5">
                    {snapshot.sunriseLabel} / {snapshot.sunsetLabel}
                  </p>
                </div>
                <div>
                  <span className={isDarkTheme ? 'text-[#B0C3B7]' : 'text-[#44574C]'}>
                    {snapshot.moonPhaseName}
                  </span>
                  <p className="font-mono font-medium mt-0.5">
                    {snapshot.moonVisible
                      ? `Alt ${snapshot.moonAltitudeDeg.toFixed(0)}°`
                      : `Rise ${snapshot.moonRiseLabel}`}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Curated International Destination Inspiration */}
      <section className="space-y-4">
        <div
          className={`flex flex-col sm:flex-row sm:items-end justify-between gap-2 px-1 ${
            isSkyActive ? (isDarkTheme ? 'sky-hero-scrim-dark' : 'sky-hero-scrim-light') : ''
          }`}
        >
          <div>
            <h2
              className={`font-display text-2xl font-medium tracking-tight ${
                isDarkTheme ? 'text-[#F8FAF6]' : 'text-[#132119]'
              }`}
            >
              Curated Journeys
            </h2>
            <p
              className={`text-sm mt-0.5 ${
                isDarkTheme ? 'text-[#DAE4DD]' : 'text-[#2D4035]'
              }`}
            >
              Select a destination below to prefill your itinerary and sync the sky to its location.
            </p>
          </div>
          <p
            className={`text-xs font-medium ${
              isDarkTheme ? 'text-[#C8D8CE]' : 'text-[#2D4035]'
            }`}
          >
            Real coordinates · Budget-first planning
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {CURATED_DESTINATIONS.map((dest) => {
            const imgFailed = failedDestImgs[dest.title];
            return (
              <button
                key={dest.title}
                type="button"
                onClick={() => applyPreset(dest.preset, true)}
                className="group text-left bg-white border border-[#DFE5DD] rounded-2xl overflow-hidden tm-shadow tm-shadow-hover cursor-pointer flex flex-col"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-[#5E836D] to-[#1E3F32] relative">
                  {imgFailed ? (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#EDF2ED] p-4">
                      <Compass className="w-7 h-7 mb-2 opacity-80" strokeWidth={1.5} />
                      <span className="text-xs font-medium">{dest.title}</span>
                    </div>
                  ) : (
                    <img
                      src={dest.image}
                      alt={dest.alt}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedDestImgs((prev) => ({ ...prev, [dest.title]: true }))
                      }
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    />
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-xs text-[#5E836D] font-medium">
                      {dest.region}
                    </p>
                    <h3 className="font-display text-lg font-medium text-[#18261E] mt-1">
                      {dest.title}
                    </h3>
                    <p className="text-sm text-[#44574C] mt-1.5 leading-relaxed">
                      {dest.description}
                    </p>
                  </div>
                  <div className="mt-4 pt-3.5 border-t border-[#EDF2ED] flex items-center justify-between text-xs">
                    <span className="font-mono text-[#687A70] tabular-nums">{dest.meta}</span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#1E3F32] group-hover:translate-x-0.5 transition-transform">
                      <span>Load plan</span>
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Travel Request Form */}
      <form
        ref={formRef}
        onSubmit={handleFormSubmit}
        className="bg-white border border-[#DFE5DD] rounded-2xl p-6 sm:p-9 space-y-8 tm-shadow scroll-mt-24"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-5 border-b border-[#DFE5DD]">
          <div>
            <h2 className="font-display text-2xl font-medium text-[#18261E] tracking-tight">
              Configure Your Trip
            </h2>
            <p className="text-sm text-[#687A70] mt-1">
              Search globally, select a country, region, or city, or describe your trip in natural language.
            </p>
          </div>
          <p className="text-xs text-[#5E836D] font-medium tabular-nums">
            7 agents · Hard maximum budget
          </p>
        </div>

        {/* Natural-language prompt */}
        <div>
          <label
            htmlFor="travel-prompt"
            className="block text-sm font-medium text-[#18261E] mb-2"
          >
            Describe your ideal journey
          </label>
          <textarea
            id="travel-prompt"
            rows={3}
            value={form.naturalLanguagePrompt}
            onChange={(e) => onChange({ ...form, naturalLanguagePrompt: e.target.value })}
            placeholder="Example: I want to travel from Hyderabad to Goa for 5 days with a budget of ₹30,000. I prefer beaches, adventure activities and peaceful places."
            className="w-full rounded-xl border border-[#C7D2C6] bg-white px-4 py-3.5 text-sm text-[#18261E] placeholder:text-[#8A9A90] focus:border-[#1E3F32] focus:ring-2 focus:ring-[#1E3F32]/12 outline-none transition-colors resize-y leading-relaxed"
          />
        </div>

        {/* Global destination autocomplete & cascading dropdowns */}
        <div className="p-5 sm:p-6 rounded-2xl bg-[#FBF9F4] border border-[#DFE5DD] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#18261E]">
              <Globe2 className="w-4 h-4 text-[#5E836D]" strokeWidth={1.75} />
              <span>Global Destination Explorer</span>
            </div>
            <p className="text-[11px] text-[#687A70]">
              CountriesNow · OpenStreetMap Nominatim
            </p>
          </div>

          <div ref={searchWrapRef} className="relative">
            <label
              htmlFor="global-search"
              className="block text-xs font-medium text-[#44574C] mb-1.5"
            >
              Search any country, state, city, or landmark
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#687A70] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                id="global-search"
                type="text"
                value={searchQuery}
                onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type e.g. Singapore, Kyoto, Santorini, Munnar, Paris..."
                className="w-full h-11 rounded-full border border-[#C7D2C6] bg-white pl-10 pr-10 text-sm text-[#18261E] placeholder:text-[#8A9A90] focus:border-[#1E3F32] focus:ring-2 focus:ring-[#1E3F32]/12 outline-none transition-colors"
              />
              {searching && (
                <Loader2 className="w-4 h-4 text-[#1E3F32] animate-spin absolute right-4 top-1/2 -translate-y-1/2" />
              )}
            </div>

            {showDropdown && searchResults.length > 0 && (
              <ul
                role="listbox"
                className="absolute z-20 left-0 right-0 mt-2 bg-white border border-[#C7D2C6] rounded-xl max-h-60 overflow-y-auto divide-y divide-[#EDF2ED] tm-shadow"
              >
                {searchResults.map((res, idx) => (
                  <li key={`${res.displayName}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => selectSearchResult(res)}
                      className="w-full text-left px-4 py-3 hover:bg-[#EDF2ED] transition-colors cursor-pointer"
                    >
                      <p className="text-sm font-medium text-[#18261E] truncate">
                        {res.name || res.city || res.country}
                      </p>
                      <p className="text-xs text-[#687A70] truncate">
                        {res.displayName}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="geo-country"
                className="block text-xs font-medium text-[#44574C] mb-1.5"
              >
                Country
              </label>
              <select
                id="geo-country"
                value={form.country || ''}
                onChange={(e) => {
                  const nextCountry = e.target.value;
                  onChange({
                    ...form,
                    country: nextCountry,
                    state: '',
                    city: '',
                    destination: nextCountry || form.destination,
                  });
                }}
                className={inputBase}
              >
                <option value="">Any / Auto-detect</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="geo-state"
                className="block text-xs font-medium text-[#44574C] mb-1.5"
              >
                State / Province {loadingStates ? '(loading...)' : ''}
              </label>
              {states.length > 0 ? (
                <select
                  id="geo-state"
                  value={form.state || ''}
                  onChange={(e) => {
                    const nextState = e.target.value;
                    onChange({
                      ...form,
                      state: nextState,
                      city: '',
                      destination: nextState || form.country || form.destination,
                    });
                  }}
                  className={inputBase}
                >
                  <option value="">All states / provinces</option>
                  {states.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="geo-state"
                  type="text"
                  value={form.state || ''}
                  onChange={(e) => onChange({ ...form, state: e.target.value })}
                  placeholder={form.country ? 'Optional state / region' : 'Select country first'}
                  className={inputBase}
                />
              )}
            </div>

            <div>
              <label
                htmlFor="geo-city"
                className="block text-xs font-medium text-[#44574C] mb-1.5"
              >
                City / Town {loadingCities ? '(loading...)' : ''}
              </label>
              {cities.length > 0 ? (
                <select
                  id="geo-city"
                  value={form.city || ''}
                  onChange={(e) => {
                    const nextCity = e.target.value;
                    onChange({
                      ...form,
                      city: nextCity,
                      destination: nextCity || form.state || form.country || form.destination,
                    });
                  }}
                  className={inputBase}
                >
                  <option value="">Select city / town</option>
                  {cities.slice(0, 250).map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="geo-city"
                  type="text"
                  value={form.city || ''}
                  onChange={(e) => {
                    const nextCity = e.target.value;
                    onChange({
                      ...form,
                      city: nextCity,
                      destination: nextCity || form.destination,
                    });
                  }}
                  placeholder="Optional city / town"
                  className={inputBase}
                />
              )}
            </div>
          </div>

          <DestinationPhotoGallery
            variant="compact"
            destinationName={(form.destination || form.city || form.state || form.country || '').trim()}
            locationContext={[form.state, form.country].filter(Boolean).join(', ')}
            limit={4}
            debounceMs={450}
          />
        </div>

        {/* Structured input grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div>
            <label
              htmlFor="origin"
              className="flex items-center gap-1.5 text-xs font-medium text-[#44574C] mb-1.5"
            >
              <MapPin className="w-3.5 h-3.5 text-[#687A70]" strokeWidth={1.75} />
              <span>Starting location</span>
            </label>
            <input
              id="origin"
              type="text"
              value={form.origin}
              onChange={(e) => onChange({ ...form, origin: e.target.value })}
              placeholder="e.g., Hyderabad"
              className={inputBase}
            />
          </div>

          <div>
            <label
              htmlFor="destination"
              className="flex items-center gap-1.5 text-xs font-medium text-[#44574C] mb-1.5"
            >
              <MapPin className="w-3.5 h-3.5 text-[#1E3F32]" strokeWidth={1.75} />
              <span>Destination</span>
            </label>
            <input
              id="destination"
              type="text"
              value={form.destination}
              onChange={(e) => onChange({ ...form, destination: e.target.value })}
              placeholder="e.g., Goa, Kerala, Singapore"
              className={inputBase}
            />
          </div>

          <div>
            <label
              htmlFor="startDate"
              className="flex items-center gap-1.5 text-xs font-medium text-[#44574C] mb-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-[#687A70]" strokeWidth={1.75} />
              <span>Departure date (optional)</span>
            </label>
            <input
              id="startDate"
              type="date"
              value={form.startDate}
              onChange={(e) => onChange({ ...form, startDate: e.target.value })}
              className={`${inputBase} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="durationDays"
              className="flex items-center gap-1.5 text-xs font-medium text-[#44574C] mb-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-[#687A70]" strokeWidth={1.75} />
              <span>Duration (days)</span>
            </label>
            <input
              id="durationDays"
              type="number"
              min={1}
              max={14}
              value={form.durationDays}
              onChange={(e) =>
                onChange({
                  ...form,
                  durationDays: Math.max(1, Math.min(14, Number(e.target.value) || 1)),
                })
              }
              className={`${inputBase} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="travelers"
              className="flex items-center gap-1.5 text-xs font-medium text-[#44574C] mb-1.5"
            >
              <Users className="w-3.5 h-3.5 text-[#687A70]" strokeWidth={1.75} />
              <span>Travelers</span>
            </label>
            <input
              id="travelers"
              type="number"
              min={1}
              max={12}
              value={form.travelers}
              onChange={(e) =>
                onChange({
                  ...form,
                  travelers: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                })
              }
              className={`${inputBase} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="budgetAmount"
              className="flex items-center gap-1.5 text-xs font-medium text-[#44574C] mb-1.5"
            >
              <Wallet className="w-3.5 h-3.5 text-[#1E3F32]" strokeWidth={1.75} />
              <span>Hard maximum budget</span>
            </label>
            <input
              id="budgetAmount"
              type="number"
              min={1000}
              step={500}
              value={form.budgetAmount}
              onChange={(e) =>
                onChange({ ...form, budgetAmount: Math.max(0, Number(e.target.value) || 0) })
              }
              className={`${inputBase} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="currency"
              className="block text-xs font-medium text-[#44574C] mb-1.5"
            >
              Currency
            </label>
            <select
              id="currency"
              value={form.currency}
              onChange={(e) =>
                onChange({ ...form, currency: e.target.value as TravelFormInput['currency'] })
              }
              className={inputBase}
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="travelMode"
              className="flex items-center gap-1.5 text-xs font-medium text-[#44574C] mb-1.5"
            >
              <Train className="w-3.5 h-3.5 text-[#687A70]" strokeWidth={1.75} />
              <span>Preferred travel mode</span>
            </label>
            <select
              id="travelMode"
              value={form.preferredTravelMode || 'any'}
              onChange={(e) =>
                onChange({ ...form, preferredTravelMode: e.target.value as TravelMode })
              }
              className={inputBase}
            >
              <option value="any">Auto (best fit for budget)</option>
              <option value="flight">Flight</option>
              <option value="train">Train</option>
              <option value="bus">Sleeper / AC Bus</option>
              <option value="drive">Road Trip / Drive</option>
            </select>
          </div>
        </div>

        {/* Extra preferences row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div>
            <label
              htmlFor="accommodationPref"
              className="block text-xs font-medium text-[#44574C] mb-1.5"
            >
              Accommodation preference
            </label>
            <input
              id="accommodationPref"
              type="text"
              value={form.accommodationPreference || ''}
              onChange={(e) => onChange({ ...form, accommodationPreference: e.target.value })}
              placeholder="e.g., Homestay, hostel, family hotel"
              className={inputBase}
            />
          </div>

          <div>
            <label
              htmlFor="foodPref"
              className="flex items-center gap-1.5 text-xs font-medium text-[#44574C] mb-1.5"
            >
              <Utensils className="w-3.5 h-3.5 text-[#687A70]" strokeWidth={1.75} />
              <span>Food preference</span>
            </label>
            <input
              id="foodPref"
              type="text"
              value={form.foodPreference || ''}
              onChange={(e) => onChange({ ...form, foodPreference: e.target.value })}
              placeholder="e.g., Vegetarian, local street food, seafood"
              className={inputBase}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#44574C] mb-1.5">
              Travel pace &amp; style
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#EDF2ED] rounded-xl h-11">
              {(['budget', 'balanced', 'comfort'] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => onChange({ ...form, tripStyle: style })}
                  className={`text-xs font-medium rounded-lg capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    form.tripStyle === style
                      ? 'bg-white text-[#18261E] border border-[#DFE5DD] shadow-xs'
                      : 'text-[#44574C] hover:text-[#18261E]'
                  }`}
                >
                  {style}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Preferences selector */}
        <div>
          <span className="block text-xs font-medium text-[#44574C] mb-2.5">
            Interests &amp; activities
          </span>
          <div className="flex flex-wrap gap-2">
            {PREFERENCE_OPTIONS.map((pref) => {
              const selected = form.preferences.includes(pref);
              return (
                <button
                  key={pref}
                  type="button"
                  onClick={() => togglePreference(pref)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'bg-[#1E3F32] text-[#FBF9F4] border-[#1E3F32]'
                      : 'bg-white text-[#44574C] border-[#C7D2C6] hover:border-[#1E3F32] hover:text-[#18261E]'
                  }`}
                >
                  {pref}
                </button>
              );
            })}
          </div>
        </div>

        {missingEssentials.length > 0 && (
          <div className="rounded-xl border border-[#E8D5B5] bg-[#FBF5E8] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-[#6E4618]">
              <AlertCircle className="w-4 h-4 text-[#9A6324] mt-0.5 shrink-0" strokeWidth={1.75} />
              <div>
                <p className="font-semibold text-[#9A6324]">
                  For the most accurate plan, consider filling in:
                </p>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {missingEssentials.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => focusField(item.id)}
                      className="px-2.5 py-1 rounded-lg bg-white/80 border border-[#E8D5B5] text-[11px] font-medium text-[#6E4618] hover:bg-white cursor-pointer transition-colors"
                    >
                      + {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-[#E5C6C3] bg-[#FAF0EF] px-4 py-3 text-sm text-[#9F3530]"
          >
            {errorMessage}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-5 border-t border-[#DFE5DD]">
          <p className="text-xs text-[#687A70] max-w-xl leading-relaxed">
            Your budget is enforced as a hard maximum across all 7 categories—if a trip exceeds it, TripMate reports the exact gap honestly rather than understating prices.
          </p>
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 px-7 py-3 text-sm font-medium text-[#FBF9F4] bg-[#1E3F32] hover:bg-[#163026] disabled:bg-[#8A9A90] rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isLoading ? 'Coordinating 7 Agents...' : 'Generate Global Plan'}</span>
            {!isLoading && <ArrowRight className="w-4 h-4" strokeWidth={1.75} />}
          </button>
        </div>
      </form>
    </div>
  );
};
