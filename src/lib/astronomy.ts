import * as SunCalc from 'suncalc';

export type SkyMode = 'automatic' | 'manual' | 'default';
export type SkyPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface SkyLocation {
  name: string;
  lat: number;
  lng: number;
  timeZone: string;
  source: 'gps' | 'timezone' | 'custom' | 'destination';
}

export type AstronomicalPresetId =
  | 'sunrise'
  | 'morning'
  | 'solar_noon'
  | 'afternoon'
  | 'sunset'
  | 'twilight'
  | 'midnight';

export interface AstronomicalPreset {
  id: AstronomicalPresetId;
  label: string;
  hourFloat: number;
  formattedTime: string;
}

export interface LiveCelestialState {
  timestampMs: number;
  sunAltitudeDeg: number;
  sunAltitudeRad: number;
  sunAzimuthDeg: number;
  sun3DDir: [number, number, number];
  moonAltitudeDeg: number;
  moonAzimuthDeg: number;
  moon3DDir: [number, number, number];
  moonFraction: number;
  moonPhase: number;
  isMorningHalf: boolean;
}

export interface SkySnapshot {
  period: SkyPeriod;
  periodLabel: string;
  timestampMs: number;
  localTimeFormatted: string;
  localDateFormatted: string;
  localHourFloat: number;
  sunAltitudeRad: number;
  sunAzimuthRad: number;
  sunAltitudeDeg: number;
  sunAzimuthDeg: number;
  sunVisible: boolean;
  sunNormalizedArc: number; // 0 = sunrise (east), 0.5 = solar noon, 1 = sunset (west)
  sun3DDir: [number, number, number];
  moonAltitudeRad: number;
  moonAzimuthRad: number;
  moonAltitudeDeg: number;
  moonAzimuthDeg: number;
  moonVisible: boolean;
  moonFraction: number;
  moonPhase: number;
  moonPhaseName: string;
  moon3DDir: [number, number, number];
  sunriseLabel: string;
  solarNoonLabel: string;
  sunsetLabel: string;
  twilightLabel: string;
  moonRiseLabel: string;
  moonSetLabel: string;
}

export interface AtmospherePalette {
  zenith: string;
  mid: string;
  horizon: string;
  sunGlow: string;
  sunColor: string;
  sunIntensity: number;
  moonColor: string;
  moonIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogColor: string;
  fogDensity: number;
  cloudLit: string;
  cloudShadow: string;
  cloudOpacity: number;
  mountainNear: string;
  mountainMid: string;
  mountainFar: string;
  waterBase: string;
  waterShallow: string;
  starOpacity: number;
  cityLightsOpacity: number;
  exposure: number;
  isDarkSurface: boolean;
}

// Broad global timezone -> representative coordinates fallback (never hardcoded to one country)
const TIMEZONE_FALLBACK_COORDS: Record<string, { name: string; lat: number; lng: number }> = {
  'America/Los_Angeles': { name: 'San Francisco, USA', lat: 37.7749, lng: -122.4194 },
  'America/Denver': { name: 'Denver, USA', lat: 39.7392, lng: -104.9903 },
  'America/Chicago': { name: 'Chicago, USA', lat: 41.8781, lng: -87.6298 },
  'America/New_York': { name: 'New York, USA', lat: 40.7128, lng: -74.006 },
  'America/Toronto': { name: 'Toronto, Canada', lat: 43.6532, lng: -79.3832 },
  'America/Vancouver': { name: 'Vancouver, Canada', lat: 49.2827, lng: -123.1207 },
  'America/Sao_Paulo': { name: 'São Paulo, Brazil', lat: -23.5505, lng: -46.6333 },
  'America/Mexico_City': { name: 'Mexico City, Mexico', lat: 19.4326, lng: -99.1332 },
  'Europe/London': { name: 'London, UK', lat: 51.5072, lng: -0.1276 },
  'Europe/Paris': { name: 'Paris, France', lat: 48.8566, lng: 2.3522 },
  'Europe/Berlin': { name: 'Berlin, Germany', lat: 52.52, lng: 13.405 },
  'Europe/Rome': { name: 'Rome, Italy', lat: 41.9028, lng: 12.4964 },
  'Europe/Madrid': { name: 'Madrid, Spain', lat: 40.4168, lng: -3.7038 },
  'Europe/Zurich': { name: 'Zurich, Switzerland', lat: 47.3769, lng: 8.5417 },
  'Europe/Amsterdam': { name: 'Amsterdam, Netherlands', lat: 52.3676, lng: 4.9041 },
  'Europe/Athens': { name: 'Athens, Greece', lat: 37.9838, lng: 23.7275 },
  'Europe/Istanbul': { name: 'Istanbul, Turkey', lat: 41.0082, lng: 28.9784 },
  'Atlantic/Reykjavik': { name: 'Reykjavik, Iceland', lat: 64.1466, lng: -21.9426 },
  'Africa/Cairo': { name: 'Cairo, Egypt', lat: 30.0444, lng: 31.2357 },
  'Africa/Johannesburg': { name: 'Johannesburg, South Africa', lat: -26.2041, lng: 28.0473 },
  'Africa/Nairobi': { name: 'Nairobi, Kenya', lat: -1.2921, lng: 36.8219 },
  'Asia/Dubai': { name: 'Dubai, UAE', lat: 25.2048, lng: 55.2708 },
  'Asia/Kolkata': { name: 'Pondicherry, India', lat: 11.9416, lng: 79.8083 },
  'Asia/Calcutta': { name: 'Mumbai, India', lat: 19.076, lng: 72.8777 },
  'Asia/Bangkok': { name: 'Bangkok, Thailand', lat: 13.7563, lng: 100.5018 },
  'Asia/Singapore': { name: 'Singapore', lat: 1.3521, lng: 103.8198 },
  'Asia/Kuala_Lumpur': { name: 'Kuala Lumpur, Malaysia', lat: 3.139, lng: 101.6869 },
  'Asia/Hong_Kong': { name: 'Hong Kong', lat: 22.3193, lng: 114.1694 },
  'Asia/Shanghai': { name: 'Shanghai, China', lat: 31.2304, lng: 121.4737 },
  'Asia/Tokyo': { name: 'Tokyo, Japan', lat: 35.6762, lng: 139.6503 },
  'Asia/Seoul': { name: 'Seoul, South Korea', lat: 37.5665, lng: 126.978 },
  'Australia/Sydney': { name: 'Sydney, Australia', lat: -33.8688, lng: 151.2093 },
  'Australia/Melbourne': { name: 'Melbourne, Australia', lat: -37.8136, lng: 144.9631 },
  'Pacific/Auckland': { name: 'Auckland, New Zealand', lat: -36.8485, lng: 174.7633 },
  'UTC': { name: 'London (UTC)', lat: 51.5072, lng: 0.0 },
};

export const GLOBAL_CITY_PRESETS: Array<{ name: string; lat: number; lng: number; timeZone: string }> = [
  { name: 'Pondicherry, India', lat: 11.9416, lng: 79.8083, timeZone: 'Asia/Kolkata' },
  { name: 'Paris, France', lat: 48.8566, lng: 2.3522, timeZone: 'Europe/Paris' },
  { name: 'Hyderabad, India', lat: 17.385, lng: 78.4867, timeZone: 'Asia/Kolkata' },
  { name: 'London, UK', lat: 51.5072, lng: -0.1276, timeZone: 'Europe/London' },
  { name: 'New York, USA', lat: 40.7128, lng: -74.006, timeZone: 'America/New_York' },
  { name: 'San Francisco, USA', lat: 37.7749, lng: -122.4194, timeZone: 'America/Los_Angeles' },
  { name: 'Reykjavik, Iceland', lat: 64.1466, lng: -21.9426, timeZone: 'Atlantic/Reykjavik' },
  { name: 'Dubai, UAE', lat: 25.2048, lng: 55.2708, timeZone: 'Asia/Dubai' },
  { name: 'Singapore', lat: 1.3521, lng: 103.8198, timeZone: 'Asia/Singapore' },
  { name: 'Tokyo, Japan', lat: 35.6762, lng: 139.6503, timeZone: 'Asia/Tokyo' },
  { name: 'Sydney, Australia', lat: -33.8688, lng: 151.2093, timeZone: 'Australia/Sydney' },
];

const COUNTRY_OR_CITY_TIMEZONES: Array<{ match: RegExp; tz: string }> = [
  { match: /\b(india|pondicherry|puducherry|goa|munnar|kochi|hyderabad|chennai|mumbai|delhi|jaipur|bengaluru|bangalore|kolkata|varanasi|udaipur|shimla|manali)\b/i, tz: 'Asia/Kolkata' },
  { match: /\b(france|paris|nice|lyon|marseille)\b/i, tz: 'Europe/Paris' },
  { match: /\b(italy|rome|venice|florence|milan|sorrento|amalfi|naples)\b/i, tz: 'Europe/Rome' },
  { match: /\b(spain|madrid|barcelona|seville|valencia)\b/i, tz: 'Europe/Madrid' },
  { match: /\b(germany|berlin|munich|hamburg|frankfurt)\b/i, tz: 'Europe/Berlin' },
  { match: /\b(switzerland|zurich|geneva|interlaken|zermatt|lucerne)\b/i, tz: 'Europe/Zurich' },
  { match: /\b(netherlands|amsterdam|rotterdam)\b/i, tz: 'Europe/Amsterdam' },
  { match: /\b(greece|athens|santorini|mykonos|crete)\b/i, tz: 'Europe/Athens' },
  { match: /\b(united kingdom|uk|britain|london|edinburgh|manchester|scotland)\b/i, tz: 'Europe/London' },
  { match: /\b(iceland|reykjavik)\b/i, tz: 'Atlantic/Reykjavik' },
  { match: /\b(turkey|istanbul|cappadocia|antalya)\b/i, tz: 'Europe/Istanbul' },
  { match: /\b(egypt|cairo|luxor)\b/i, tz: 'Africa/Cairo' },
  { match: /\b(south africa|cape town|johannesburg)\b/i, tz: 'Africa/Johannesburg' },
  { match: /\b(kenya|nairobi|mombasa)\b/i, tz: 'Africa/Nairobi' },
  { match: /\b(uae|united arab emirates|dubai|abu dhabi)\b/i, tz: 'Asia/Dubai' },
  { match: /\b(sri lanka|colombo|kandy|galle)\b/i, tz: 'Asia/Colombo' },
  { match: /\b(nepal|kathmandu|pokhara)\b/i, tz: 'Asia/Kathmandu' },
  { match: /\b(thailand|bangkok|phuket|chiang mai|krabi)\b/i, tz: 'Asia/Bangkok' },
  { match: /\b(vietnam|hanoi|ho chi minh|da nang|hoi an)\b/i, tz: 'Asia/Ho_Chi_Minh' },
  { match: /\b(malaysia|kuala lumpur|penang|langkawi)\b/i, tz: 'Asia/Kuala_Lumpur' },
  { match: /\b(singapore)\b/i, tz: 'Asia/Singapore' },
  { match: /\b(bali|denpasar|ubud)\b/i, tz: 'Asia/Makassar' },
  { match: /\b(indonesia|jakarta|yogyakarta)\b/i, tz: 'Asia/Jakarta' },
  { match: /\b(hong kong)\b/i, tz: 'Asia/Hong_Kong' },
  { match: /\b(china|beijing|shanghai|shenzhen|guangzhou)\b/i, tz: 'Asia/Shanghai' },
  { match: /\b(japan|tokyo|kyoto|osaka|sapporo|nara|hiroshima)\b/i, tz: 'Asia/Tokyo' },
  { match: /\b(south korea|korea|seoul|busan|jeju)\b/i, tz: 'Asia/Seoul' },
  { match: /\b(new zealand|auckland|queenstown|wellington)\b/i, tz: 'Pacific/Auckland' },
  { match: /\b(brazil|rio|sao paulo|são paulo)\b/i, tz: 'America/Sao_Paulo' },
  { match: /\b(mexico|mexico city|cancun)\b/i, tz: 'America/Mexico_City' },
];

/**
 * Infers an accurate IANA time zone for a searched or planned travel destination
 * (handling half-hour zones like India IST Asia/Kolkata), falling back to longitude offset.
 */
export function inferTimeZoneForLocation(
  name: string,
  country: string,
  lng: number
): string {
  const combined = `${name} ${country}`.trim();

  // Check exact presets first
  const preset = GLOBAL_CITY_PRESETS.find((c) => {
    const cityOnly = c.name.split(',')[0].toLowerCase();
    return combined.toLowerCase().includes(cityOnly);
  });
  if (preset) return preset.timeZone;

  // US / Canada longitude bands
  if (/\b(united states|usa|america|canada)\b/i.test(combined)) {
    if (lng < -140) return 'America/Anchorage';
    if (lng < -114) return 'America/Los_Angeles';
    if (lng < -100) return 'America/Denver';
    if (lng < -85) return 'America/Chicago';
    return 'America/New_York';
  }

  // Australia longitude bands
  if (/\b(australia)\b/i.test(combined)) {
    if (lng < 129) return 'Australia/Perth';
    if (lng < 141) return 'Australia/Adelaide';
    return 'Australia/Sydney';
  }

  for (const rule of COUNTRY_OR_CITY_TIMEZONES) {
    if (rule.match.test(combined)) return rule.tz;
  }

  const approxOffsetHours = Math.max(-12, Math.min(14, Math.round(lng / 15)));
  if (approxOffsetHours === 0) return 'UTC';
  return `Etc/GMT${approxOffsetHours > 0 ? '-' : '+'}${Math.abs(approxOffsetHours)}`;
}

export function detectTimezoneFallbackLocation(): SkyLocation {
  let timeZone = 'UTC';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    timeZone = 'UTC';
  }

  const exact = TIMEZONE_FALLBACK_COORDS[timeZone];
  if (exact) {
    return { ...exact, timeZone, source: 'timezone' };
  }

  // Approximate longitude from current UTC offset (15 deg per hour) when timezone isn't listed
  const offsetHours = -new Date().getTimezoneOffset() / 60;
  const approxLng = Math.max(-180, Math.min(180, Math.round(offsetHours * 15)));
  const cleanName = timeZone.split('/').pop()?.replace(/_/g, ' ') || 'Local Timezone';
  return {
    name: `${cleanName} (Timezone)`,
    lat: 28,
    lng: approxLng,
    timeZone,
    source: 'timezone',
  };
}

export function getPeriodLabel(period: SkyPeriod): string {
  switch (period) {
    case 'morning':
      return 'Morning';
    case 'afternoon':
      return 'Afternoon';
    case 'evening':
      return 'Evening';
    case 'night':
      return 'Night';
  }
}

export function classifyPeriodFromHour(hourFloat: number): SkyPeriod {
  if (hourFloat >= 5 && hourFloat < 11) return 'morning';
  if (hourFloat >= 11 && hourFloat < 16) return 'afternoon';
  if (hourFloat >= 16 && hourFloat < 19.5) return 'evening';
  return 'night';
}

export function classifyPeriodFromSunAltitude(sunAltitudeDeg: number, isMorningHalf: boolean): SkyPeriod {
  if (sunAltitudeDeg < -6) return 'night';
  if (sunAltitudeDeg < 12) return isMorningHalf ? 'morning' : 'evening';
  return isMorningHalf ? 'morning' : 'afternoon';
}

export function getDefaultHourForPeriod(period: SkyPeriod): number {
  switch (period) {
    case 'morning':
      return 7.0;
    case 'afternoon':
      return 13.0;
    case 'evening':
      return 17.5;
    case 'night':
      return 21.5;
  }
}

function getMoonPhaseName(phase: number): string {
  if (phase < 0.06 || phase >= 0.94) return 'New Moon';
  if (phase < 0.22) return 'Waxing Crescent';
  if (phase < 0.28) return 'First Quarter';
  if (phase < 0.44) return 'Waxing Gibbous';
  if (phase < 0.56) return 'Full Moon';
  if (phase < 0.72) return 'Waning Gibbous';
  if (phase < 0.78) return 'Last Quarter';
  return 'Waning Crescent';
}

/**
 * Returns local hour float (0..24) in a given IANA timeZone for a Date instant.
 */
export function getLocalTimeParts(date: Date, timeZone: string): {
  hour: number;
  minute: number;
  second: number;
  hourFloat: number;
  formattedTime: string;
  formattedDate: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(date);

    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const s = Number(parts.find((p) => p.type === 'second')?.value ?? '0');

    const formattedTime = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);

    const formattedDate = new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);

    return {
      hour: h,
      minute: m,
      second: s,
      hourFloat: h + m / 60 + s / 3600,
      formattedTime,
      formattedDate,
    };
  } catch {
    const h = date.getHours();
    const m = date.getMinutes();
    const s = date.getSeconds();
    return {
      hour: h,
      minute: m,
      second: s,
      hourFloat: h + m / 60 + s / 3600,
      formattedTime: date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      formattedDate: date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }),
    };
  }
}

/**
 * Constructs a real UTC Date instant that corresponds to `dateStr` (YYYY-MM-DD)
 * at `hourFloat` local time inside `timeZone`.
 */
export function buildDateAtLocalHour(
  dateStr: string,
  hourFloat: number,
  timeZone: string
): Date {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = (Number(mStr) || new Date().getMonth() + 1) - 1;
  const day = Number(dStr) || new Date().getDate();

  const hours = Math.floor(hourFloat);
  const remMin = (hourFloat - hours) * 60;
  const minutes = Math.floor(remMin);
  const seconds = Math.floor((remMin - minutes) * 60);

  // Initial UTC guess matching those clock components
  const guessUtc = Date.UTC(year, month, day, hours, minutes, seconds);
  const partsAtGuess = getLocalTimeParts(new Date(guessUtc), timeZone);
  let diffHours = partsAtGuess.hourFloat - hourFloat;
  if (diffHours > 12) diffHours -= 24;
  if (diffHours < -12) diffHours += 24;
  return new Date(guessUtc - diffHours * 3600 * 1000);
}

/**
 * Projects SunCalc v2 astronomical compass azimuth (degrees: 0=N, 90=E, 180=S, 270=W)
 * and altitude (degrees: -90..+90) onto our panoramic camera-facing sky dome:
 * East (90°) rises on the left (-X), Solar Noon glides high across center,
 * and West (270°) sets on the right (+X).
 * Uses a continuous C¹ vertical compression so horizon crossings never kink or jump.
 */
function celestialToSceneDirection(
  azimuthDeg: number,
  altitudeDeg: number,
  _hemisphereSouth: boolean
): [number, number, number] {
  const azRad = (azimuthDeg * Math.PI) / 180;
  const altRad = (altitudeDeg * Math.PI) / 180;

  // Smooth C¹ compression (0° -> 0°, 90° -> ~54°, -90° -> ~-54°)
  const framedAltRad = Math.atan2(Math.sin(altRad) * 0.72, Math.max(0.18, Math.cos(altRad)));
  const cosAlt = Math.cos(framedAltRad);
  const sinAlt = Math.sin(framedAltRad);

  // eastness = +1 at 90° (East -> left -X), -1 at 270° (West -> right +X)
  const eastness = Math.sin(azRad);
  const x = -eastness * cosAlt * 0.92;
  const y = sinAlt;
  const z = -Math.max(
    0.3,
    Math.sqrt(Math.max(0.01, 1 - Math.min(0.9, x * x + Math.max(0, y) * Math.max(0, y))))
  );

  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function formatClockOrDash(d: Date | null | undefined, timeZone: string): string {
  if (!d || Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
}

function formatHourShort(hourFloat: number): string {
  const normalized = ((hourFloat % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.round((normalized - h) * 60) % 60;
  const hh = (h + (m === 0 && Math.round((normalized - h) * 60) === 60 ? 1 : 0)) % 24;
  const ampm = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

/**
 * Lightweight, zero-Intl astronomical update designed to run directly inside
 * requestAnimationFrame for silky continuous real-time sun & moon movement.
 */
export function computeLiveCelestialState(
  timestampMs: number,
  location: SkyLocation
): LiveCelestialState {
  const instant = new Date(timestampMs);
  const { lat, lng } = location;

  const sunPos = SunCalc.getPosition(instant, lat, lng);
  const moonPos = SunCalc.getMoonPosition(instant, lat, lng);
  const moonIllum = SunCalc.getMoonIllumination(instant);

  const sunAltDeg = sunPos.altitude;
  const sunAzDeg = ((sunPos.azimuth % 360) + 360) % 360;
  const moonAltDeg = moonPos.altitude;
  const moonAzDeg = ((moonPos.azimuth % 360) + 360) % 360;
  const isSouthHemi = lat < 0;

  return {
    timestampMs,
    sunAltitudeDeg: sunAltDeg,
    sunAltitudeRad: (sunAltDeg * Math.PI) / 180,
    sunAzimuthDeg: sunAzDeg,
    sun3DDir: celestialToSceneDirection(sunAzDeg, sunAltDeg, isSouthHemi),
    moonAltitudeDeg: moonAltDeg,
    moonAzimuthDeg: moonAzDeg,
    moon3DDir: celestialToSceneDirection(moonAzDeg, moonAltDeg, isSouthHemi),
    moonFraction: moonIllum.fraction,
    moonPhase: moonIllum.phase,
    // In NH solar noon is south (180°), in SH north (0°); either way east azimuths are < 180°
    isMorningHalf: sunAzDeg <= 180,
  };
}

/**
 * Computes real SunCalc-based astronomical preview presets for a given date & location.
 */
export function getAstronomicalPresets(
  dateStr: string,
  location: SkyLocation
): AstronomicalPreset[] {
  const middayInstant = buildDateAtLocalHour(dateStr, 12, location.timeZone);
  const times = SunCalc.getTimes(middayInstant, location.lat, location.lng);

  const safeHour = (d: Date | null | undefined, fallback: number): number => {
    if (!d || Number.isNaN(d.getTime())) return fallback;
    const h = getLocalTimeParts(d, location.timeZone).hourFloat;
    return Math.max(0, Math.min(23.95, h));
  };

  const sunriseH = safeHour(times.sunrise, 6.2);
  const noonH = safeHour(times.solarNoon, 12.2);
  const sunsetH = safeHour(times.sunset, 18.2);
  const twilightH = safeHour(times.dusk, Math.min(23.5, sunsetH + 0.55));
  const morningH = Math.max(sunriseH + 0.5, Math.min(noonH - 0.5, (sunriseH + noonH) * 0.5));
  const afternoonH = Math.max(noonH + 0.5, Math.min(sunsetH - 0.5, (noonH + sunsetH) * 0.5));
  // Midnight around astronomical nadir (fallback 0:00 local)
  const nadirRaw = times.nadir && !Number.isNaN(times.nadir.getTime())
    ? getLocalTimeParts(times.nadir, location.timeZone).hourFloat
    : 0.0;
  const midnightH = nadirRaw > 21 || nadirRaw < 3 ? nadirRaw : 0.0;

  return [
    { id: 'sunrise', label: 'Sunrise', hourFloat: sunriseH, formattedTime: formatHourShort(sunriseH) },
    { id: 'morning', label: 'Morning', hourFloat: morningH, formattedTime: formatHourShort(morningH) },
    { id: 'solar_noon', label: 'Solar noon', hourFloat: noonH, formattedTime: formatHourShort(noonH) },
    { id: 'afternoon', label: 'Afternoon', hourFloat: afternoonH, formattedTime: formatHourShort(afternoonH) },
    { id: 'sunset', label: 'Sunset', hourFloat: sunsetH, formattedTime: formatHourShort(sunsetH) },
    { id: 'twilight', label: 'Twilight', hourFloat: twilightH, formattedTime: formatHourShort(twilightH) },
    { id: 'midnight', label: 'Midnight', hourFloat: midnightH, formattedTime: formatHourShort(midnightH) },
  ];
}

export function computeSkySnapshot(
  instant: Date,
  location: SkyLocation,
  overridePeriod?: SkyPeriod
): SkySnapshot {
  const { lat, lng, timeZone } = location;
  const localParts = getLocalTimeParts(instant, timeZone);

  const sunPos = SunCalc.getPosition(instant, lat, lng);
  const moonPos = SunCalc.getMoonPosition(instant, lat, lng);
  const moonIllum = SunCalc.getMoonIllumination(instant);
  const times = SunCalc.getTimes(instant, lat, lng);
  const moonTimes = SunCalc.getMoonTimes(instant, lat, lng);

  // SunCalc v2.x returns degrees directly (altitude: -90..90, azimuth: 0=N, 90=E, 180=S, 270=W)
  const sunAltDeg = sunPos.altitude;
  const sunAzDeg = ((sunPos.azimuth % 360) + 360) % 360;
  const moonAltDeg = moonPos.altitude;
  const moonAzDeg = ((moonPos.azimuth % 360) + 360) % 360;

  const sunAltRad = (sunAltDeg * Math.PI) / 180;
  const sunAzRad = (sunAzDeg * Math.PI) / 180;
  const moonAltRad = (moonAltDeg * Math.PI) / 180;
  const moonAzRad = (moonAzDeg * Math.PI) / 180;

  const sunriseMs = times.sunrise?.getTime();
  const sunsetMs = times.sunset?.getTime();
  let sunNormalizedArc = 0.5;
  if (sunriseMs && sunsetMs && sunsetMs > sunriseMs) {
    sunNormalizedArc = (instant.getTime() - sunriseMs) / (sunsetMs - sunriseMs);
  }

  const isMorningHalf = sunAzDeg <= 180;
  const period = overridePeriod ?? classifyPeriodFromSunAltitude(sunAltDeg, isMorningHalf);
  const isSouthHemi = lat < 0;

  const sun3DDir = celestialToSceneDirection(sunAzDeg, sunAltDeg, isSouthHemi);
  const moon3DDir = celestialToSceneDirection(moonAzDeg, moonAltDeg, isSouthHemi);

  const moonVisible = moonAltDeg > -1;
  const sunVisible = sunAltDeg > -1.5;

  const moonRiseLabel = moonTimes.alwaysUp
    ? 'All day'
    : moonTimes.alwaysDown
      ? 'Below all day'
      : formatClockOrDash(moonTimes.rise, timeZone);
  const moonSetLabel = moonTimes.alwaysUp
    ? 'All day'
    : moonTimes.alwaysDown
      ? '—'
      : formatClockOrDash(moonTimes.set, timeZone);

  return {
    period,
    periodLabel: getPeriodLabel(period),
    timestampMs: instant.getTime(),
    localTimeFormatted: localParts.formattedTime,
    localDateFormatted: localParts.formattedDate,
    localHourFloat: localParts.hourFloat,
    sunAltitudeRad: sunAltRad,
    sunAzimuthRad: sunAzRad,
    sunAltitudeDeg: sunAltDeg,
    sunAzimuthDeg: sunAzDeg,
    sunVisible,
    sunNormalizedArc,
    sun3DDir,
    moonAltitudeRad: moonAltRad,
    moonAzimuthRad: moonAzRad,
    moonAltitudeDeg: moonAltDeg,
    moonAzimuthDeg: moonAzDeg,
    moonVisible,
    moonFraction: moonIllum.fraction,
    moonPhase: moonIllum.phase,
    moonPhaseName: getMoonPhaseName(moonIllum.phase),
    moon3DDir,
    sunriseLabel: formatClockOrDash(times.sunrise, timeZone),
    solarNoonLabel: formatClockOrDash(times.solarNoon, timeZone),
    sunsetLabel: formatClockOrDash(times.sunset, timeZone),
    twilightLabel: formatClockOrDash(times.dusk, timeZone),
    moonRiseLabel,
    moonSetLabel,
  };
}

// --- Smooth color & scalar interpolation for atmospheric scattering ---
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    ((1 << 24) + (clamp(r) << 16) + (clamp(g) << 8) + clamp(b))
      .toString(16)
      .slice(1)
  );
}

function lerpColor(a: string, b: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * clamped, ag + (bg - ag) * clamped, ab + (bb - ab) * clamped);
}

function lerpNum(a: number, b: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return a + (b - a) * clamped;
}

const KEY_NIGHT: AtmospherePalette = {
  zenith: '#050C1C',
  mid: '#0B1832',
  horizon: '#16294A',
  sunGlow: '#2A4972',
  sunColor: '#9CC0F0',
  sunIntensity: 0.0,
  moonColor: '#DCE7F7',
  moonIntensity: 1.15,
  hemiSky: '#243B63',
  hemiGround: '#0A101D',
  hemiIntensity: 0.42,
  fogColor: '#12223D',
  fogDensity: 0.0021,
  cloudLit: '#3D547A',
  cloudShadow: '#0C1628',
  cloudOpacity: 0.42,
  mountainNear: '#0A1220',
  mountainMid: '#101D33',
  mountainFar: '#182946',
  waterBase: '#071426',
  waterShallow: '#142947',
  starOpacity: 0.96,
  cityLightsOpacity: 0.95,
  exposure: 1.0,
  isDarkSurface: true,
};

const KEY_TWILIGHT: AtmospherePalette = {
  zenith: '#0E2042',
  mid: '#233F6B',
  horizon: '#687191',
  sunGlow: '#B7847B',
  sunColor: '#E8A582',
  sunIntensity: 0.55,
  moonColor: '#CFDCEF',
  moonIntensity: 0.58,
  hemiSky: '#4B648E',
  hemiGround: '#1D2230',
  hemiIntensity: 0.56,
  fogColor: '#485470',
  fogDensity: 0.0022,
  cloudLit: '#8E8FA6',
  cloudShadow: '#232D46',
  cloudOpacity: 0.62,
  mountainNear: '#151D2D',
  mountainMid: '#232F45',
  mountainFar: '#3B4863',
  waterBase: '#0F1F38',
  waterShallow: '#394B6B',
  starOpacity: 0.46,
  cityLightsOpacity: 0.68,
  exposure: 1.04,
  isDarkSurface: true,
};

const KEY_DAWN_SOFT: AtmospherePalette = {
  zenith: '#214875',
  mid: '#6A8EB3',
  horizon: '#EBC19A',
  sunGlow: '#FFD9A8',
  sunColor: '#FFC98B',
  sunIntensity: 2.2,
  moonColor: '#D2DDEA',
  moonIntensity: 0.08,
  hemiSky: '#9DB8D6',
  hemiGround: '#4A423A',
  hemiIntensity: 0.78,
  fogColor: '#D8BFA8',
  fogDensity: 0.0021,
  cloudLit: '#FFE8CC',
  cloudShadow: '#6F7D94',
  cloudOpacity: 0.7,
  mountainNear: '#273847',
  mountainMid: '#465B70',
  mountainFar: '#86909E',
  waterBase: '#1C3F5E',
  waterShallow: '#8999AB',
  starOpacity: 0.06,
  cityLightsOpacity: 0.14,
  exposure: 1.09,
  isDarkSurface: false,
};

const KEY_SUNSET_WARM: AtmospherePalette = {
  zenith: '#1E3A63',
  mid: '#5D6682',
  horizon: '#E08752',
  sunGlow: '#F6AE66',
  sunColor: '#FFAC63',
  sunIntensity: 2.35,
  moonColor: '#CBD8EA',
  moonIntensity: 0.14,
  hemiSky: '#8FA2BF',
  hemiGround: '#422F25',
  hemiIntensity: 0.72,
  fogColor: '#C98A68',
  fogDensity: 0.0022,
  cloudLit: '#FFD0A0',
  cloudShadow: '#4A4D66',
  cloudOpacity: 0.74,
  mountainNear: '#242936',
  mountainMid: '#3E4152',
  mountainFar: '#786670',
  waterBase: '#182E49',
  waterShallow: '#A96B52',
  starOpacity: 0.14,
  cityLightsOpacity: 0.28,
  exposure: 1.08,
  isDarkSurface: true,
};

const KEY_MORNING_GOLDEN: AtmospherePalette = {
  zenith: '#2E629C',
  mid: '#78A3CA',
  horizon: '#DCE8EF',
  sunGlow: '#FFF0CE',
  sunColor: '#FFE2B3',
  sunIntensity: 2.85,
  moonColor: '#DCE7F7',
  moonIntensity: 0.0,
  hemiSky: '#BBD6F0',
  hemiGround: '#606B66',
  hemiIntensity: 0.96,
  fogColor: '#CADAE6',
  fogDensity: 0.0018,
  cloudLit: '#FFFBF2',
  cloudShadow: '#9EB2C5',
  cloudOpacity: 0.68,
  mountainNear: '#2B4250',
  mountainMid: '#4F6C7F',
  mountainFar: '#8FAAC0',
  waterBase: '#19507A',
  waterShallow: '#5C93B8',
  starOpacity: 0.0,
  cityLightsOpacity: 0.0,
  exposure: 1.12,
  isDarkSurface: false,
};

const KEY_AFTERNOON_WARM: AtmospherePalette = {
  zenith: '#295D94',
  mid: '#6D9DC8',
  horizon: '#ECD1B2',
  sunGlow: '#FFE6BE',
  sunColor: '#FFD69C',
  sunIntensity: 2.8,
  moonColor: '#DCE7F7',
  moonIntensity: 0.0,
  hemiSky: '#B7D0E8',
  hemiGround: '#6A5E50',
  hemiIntensity: 0.92,
  fogColor: '#D6C9B8',
  fogDensity: 0.0018,
  cloudLit: '#FFF5E8',
  cloudShadow: '#8FA2B6',
  cloudOpacity: 0.72,
  mountainNear: '#2C3D4C',
  mountainMid: '#4E6275',
  mountainFar: '#8E9EAD',
  waterBase: '#1A4B72',
  waterShallow: '#6E95B0',
  starOpacity: 0.0,
  cityLightsOpacity: 0.0,
  exposure: 1.11,
  isDarkSurface: false,
};

const KEY_DAY: AtmospherePalette = {
  zenith: '#1F5FA3',
  mid: '#5D9BD4',
  horizon: '#C6DEF2',
  sunGlow: '#FFF7DF',
  sunColor: '#FFF5E0',
  sunIntensity: 3.15,
  moonColor: '#DCE7F7',
  moonIntensity: 0.0,
  hemiSky: '#B8DAF7',
  hemiGround: '#5F6C72',
  hemiIntensity: 1.1,
  fogColor: '#BDD5EA',
  fogDensity: 0.0014,
  cloudLit: '#FFFFFF',
  cloudShadow: '#9EB3C8',
  cloudOpacity: 0.72,
  mountainNear: '#2F4858',
  mountainMid: '#527086',
  mountainFar: '#8BAAC4',
  waterBase: '#145385',
  waterShallow: '#4888B5',
  starOpacity: 0.0,
  cityLightsOpacity: 0.0,
  exposure: 1.12,
  isDarkSurface: false,
};

function interpolatePalette(a: AtmospherePalette, b: AtmospherePalette, t: number): AtmospherePalette {
  return {
    zenith: lerpColor(a.zenith, b.zenith, t),
    mid: lerpColor(a.mid, b.mid, t),
    horizon: lerpColor(a.horizon, b.horizon, t),
    sunGlow: lerpColor(a.sunGlow, b.sunGlow, t),
    sunColor: lerpColor(a.sunColor, b.sunColor, t),
    sunIntensity: lerpNum(a.sunIntensity, b.sunIntensity, t),
    moonColor: lerpColor(a.moonColor, b.moonColor, t),
    moonIntensity: lerpNum(a.moonIntensity, b.moonIntensity, t),
    hemiSky: lerpColor(a.hemiSky, b.hemiSky, t),
    hemiGround: lerpColor(a.hemiGround, b.hemiGround, t),
    hemiIntensity: lerpNum(a.hemiIntensity, b.hemiIntensity, t),
    fogColor: lerpColor(a.fogColor, b.fogColor, t),
    fogDensity: lerpNum(a.fogDensity, b.fogDensity, t),
    cloudLit: lerpColor(a.cloudLit, b.cloudLit, t),
    cloudShadow: lerpColor(a.cloudShadow, b.cloudShadow, t),
    cloudOpacity: lerpNum(a.cloudOpacity, b.cloudOpacity, t),
    mountainNear: lerpColor(a.mountainNear, b.mountainNear, t),
    mountainMid: lerpColor(a.mountainMid, b.mountainMid, t),
    mountainFar: lerpColor(a.mountainFar, b.mountainFar, t),
    waterBase: lerpColor(a.waterBase, b.waterBase, t),
    waterShallow: lerpColor(a.waterShallow, b.waterShallow, t),
    starOpacity: lerpNum(a.starOpacity, b.starOpacity, t),
    cityLightsOpacity: lerpNum(a.cityLightsOpacity, b.cityLightsOpacity, t),
    exposure: lerpNum(a.exposure, b.exposure, t),
    isDarkSurface: t < 0.5 ? a.isDarkSurface : b.isDarkSurface,
  };
}

/**
 * Computes continuous physically inspired atmospheric colors & lighting strictly
 * from the real solar altitude (degrees above horizon) and east/west half of the arc.
 */
export function computeAtmospherePalette(
  sunAltitudeDeg: number,
  isMorningHalf: boolean
): AtmospherePalette {
  if (sunAltitudeDeg <= -14) {
    return KEY_NIGHT;
  }
  if (sunAltitudeDeg < -6) {
    const t = (sunAltitudeDeg + 14) / 8; // -14° -> -6°
    return interpolatePalette(KEY_NIGHT, KEY_TWILIGHT, t);
  }
  const horizonKey = isMorningHalf ? KEY_DAWN_SOFT : KEY_SUNSET_WARM;
  if (sunAltitudeDeg < 0) {
    const t = (sunAltitudeDeg + 6) / 6; // -6° -> 0°
    return interpolatePalette(KEY_TWILIGHT, horizonKey, t);
  }
  const goldenKey = isMorningHalf ? KEY_MORNING_GOLDEN : KEY_AFTERNOON_WARM;
  if (sunAltitudeDeg < 14) {
    const t = sunAltitudeDeg / 14; // 0° -> 14°
    return interpolatePalette(horizonKey, goldenKey, t);
  }
  if (sunAltitudeDeg < 32) {
    const t = (sunAltitudeDeg - 14) / 18; // 14° -> 32°
    return interpolatePalette(goldenKey, KEY_DAY, t);
  }
  return KEY_DAY;
}
