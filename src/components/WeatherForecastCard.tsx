import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  Loader2,
  Sun,
  Wind,
} from 'lucide-react';

interface WeatherDay {
  date: string;
  maxC: number;
  minC: number;
  rainChance: number;
  condition: string;
  kind: 'sun' | 'cloud' | 'rain' | 'storm' | 'snow' | 'fog';
}

interface WeatherResponse {
  available: boolean;
  source?: string;
  timezone?: string;
  reason?: string;
  current?: {
    tempC: number;
    humidity: number;
    windKmh: number;
    condition: string;
    kind: 'sun' | 'cloud' | 'rain' | 'storm' | 'snow' | 'fog';
  };
  forecast?: WeatherDay[];
}

interface WeatherForecastCardProps {
  destinationName: string;
  lat?: number;
  lng?: number;
}

function WeatherIcon({ kind, className }: { kind: WeatherDay['kind']; className?: string }) {
  const cls = className || 'w-4 h-4';
  switch (kind) {
    case 'sun':
      return <Sun className={`${cls} text-[#B57B24]`} strokeWidth={1.75} />;
    case 'rain':
      return <CloudRain className={`${cls} text-[#4C7B99]`} strokeWidth={1.75} />;
    case 'storm':
      return <CloudLightning className={`${cls} text-[#6B5A94]`} strokeWidth={1.75} />;
    case 'snow':
      return <CloudSnow className={`${cls} text-[#5B8AA8]`} strokeWidth={1.75} />;
    case 'fog':
      return <CloudFog className={`${cls} text-[#6E7E78]`} strokeWidth={1.75} />;
    default:
      return <Cloud className={`${cls} text-[#5E7C84]`} strokeWidth={1.75} />;
  }
}

function formatShortDay(dateStr: string): string {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export const WeatherForecastCard: React.FC<WeatherForecastCardProps> = ({
  destinationName,
  lat,
  lng,
}) => {
  const [data, setData] = useState<WeatherResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setData(null);
      return;
    }
    let active = true;
    setLoading(true);
    fetch(`/api/weather?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`)
      .then((res) => (res.ok ? res.json() : { available: false }))
      .then((payload: WeatherResponse) => {
        if (active) setData(payload);
      })
      .catch(() => {
        if (active) setData({ available: false, reason: 'Live weather forecast is temporarily unavailable.' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lat, lng]);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  return (
    <div className="bg-white border border-[#DFE5DD] rounded-2xl tm-shadow p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EDF2ED]">
        <div>
          <h3 className="font-display text-lg font-medium text-[#18261E]">
            Live Weather · {destinationName}
          </h3>
          <p className="text-xs text-[#687A70]">
            {data?.available
              ? `${data.source} (${data.timezone})`
              : 'Real-time conditions & 5-day outlook'}
          </p>
        </div>
        {data?.available && data.current && (
          <div className="flex items-center gap-3">
            <WeatherIcon kind={data.current.kind} className="w-6 h-6" />
            <div className="text-right">
              <p className="font-mono text-xl font-semibold text-[#18261E] tabular-nums">
                {data.current.tempC}°C
              </p>
              <p className="text-[11px] text-[#687A70]">{data.current.condition}</p>
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-[#687A70] py-3">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Fetching live weather forecast...</span>
        </div>
      ) : data?.available && data.current && data.forecast ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-5 text-xs text-[#44574C]">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Droplets className="w-3.5 h-3.5 text-[#5584A0]" strokeWidth={1.75} />
              <span>Humidity {data.current.humidity}%</span>
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Wind className="w-3.5 h-3.5 text-[#5E836D]" strokeWidth={1.75} />
              <span>Wind {data.current.windKmh} km/h</span>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {data.forecast.map((day) => (
              <div
                key={day.date}
                className="rounded-xl border border-[#DFE5DD] bg-[#FBF9F4] p-3 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-[#44574C] truncate">
                    {formatShortDay(day.date)}
                  </span>
                  <WeatherIcon kind={day.kind} className="w-4 h-4 shrink-0" />
                </div>
                <div>
                  <p className="font-mono text-xs font-semibold text-[#18261E] tabular-nums">
                    {day.maxC}° / <span className="text-[#687A70] font-normal">{day.minC}°</span>
                  </p>
                  <p className="text-[10px] text-[#687A70] mt-0.5 truncate" title={day.condition}>
                    {day.condition} · {day.rainChance}% rain
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#687A70] py-2">
          {data?.reason || 'Live weather unavailable for these coordinates right now. Check local forecasts closer to departure.'}
        </p>
      )}
    </div>
  );
};
