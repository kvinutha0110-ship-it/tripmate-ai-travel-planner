import React from 'react';
import { Check, Clock, Palette, RotateCcw, SunMoon, X } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import {
  AUTO_TIME_THEMES,
  getAutoTimePeriodId,
  PASTEL_THEMES,
} from '../lib/themes';

export const ThemeCustomizerModal: React.FC = () => {
  const {
    mode,
    selectedThemeId,
    manualOverride,
    isPastelDark,
    customizerOpen,
    setCustomizerOpen,
    setMode,
    selectPastelTheme,
    setManualOverride,
    resetToDefault,
  } = useTheme();

  if (!customizerOpen) return null;

  const autoPeriod = getAutoTimePeriodId();
  const autoTheme = AUTO_TIME_THEMES[autoPeriod];

  const surface = isPastelDark
    ? 'bg-[#181C3A]/95 border-white/15 text-[#F3F1FC]'
    : 'bg-[#FFFEFC]/96 border-[#DFE5DD] text-[#18261E]';
  const muted = isPastelDark ? 'text-[#C6C1E2]' : 'text-[#5A6660]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-xs tm-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-customizer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCustomizerOpen(false);
      }}
    >
      <div
        className={`w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border shadow-2xl p-6 sm:p-7 space-y-6 ${surface}`}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-current/10">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold opacity-80 mb-1">
              <Palette className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Atmosphere &amp; Theme</span>
            </div>
            <h2 id="theme-customizer-title" className="font-display text-2xl font-medium">
              Personalize Your Backdrop
            </h2>
            <p className={`text-xs mt-1 ${muted}`}>
              Keep the real-time 3D Living Sky, switch to automatic time-of-day pastels, or choose any pastel palette below. Your preference is saved automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCustomizerOpen(false)}
            className="p-2 rounded-xl border border-current/15 hover:bg-current/5 transition-colors cursor-pointer shrink-0"
            aria-label="Close theme picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode selector: 3D Living Sky vs Auto Time-of-Day Pastel */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setMode('living-sky')}
            className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
              mode === 'living-sky'
                ? 'border-[#1E3F32] ring-2 ring-[#1E3F32]/20 bg-[#EDF2ED]/70 text-[#18261E]'
                : 'border-current/15 hover:border-current/35'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold">
                <SunMoon className="w-4 h-4" strokeWidth={1.75} />
                <span>3D Living Sky (Default)</span>
              </span>
              {mode === 'living-sky' && <Check className="w-4 h-4 text-[#1E6041]" />}
            </div>
            <p className="text-xs opacity-75 mt-1 leading-relaxed">
              Real-time astronomical sun, moon, drifting clouds &amp; coastal mountain silhouettes.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMode('auto-pastel')}
            className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
              mode === 'auto-pastel'
                ? 'border-[#6E569B] ring-2 ring-[#6E569B]/20'
                : 'border-current/15 hover:border-current/35'
            }`}
            style={
              mode === 'auto-pastel'
                ? {
                    background: autoTheme.vars.accentSoft,
                    color: isPastelDark ? '#F3F1FC' : autoTheme.vars.ink,
                  }
                : undefined
            }
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold">
                <Clock className="w-4 h-4" strokeWidth={1.75} />
                <span>Auto Time-of-Day Pastel</span>
              </span>
              {mode === 'auto-pastel' && <Check className="w-4 h-4" />}
            </div>
            <p className="text-xs opacity-75 mt-1 leading-relaxed">
              Now: <strong>{autoTheme.name}</strong>. Shifts seamlessly from sunrise blush to night stars.
            </p>
          </button>
        </div>

        {/* Manual Override toggle */}
        <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl border border-current/12 bg-current/[0.03]">
          <div className="min-w-0">
            <p className="text-xs font-semibold">Manual theme override</p>
            <p className={`text-[11px] ${muted}`}>
              Lock your chosen pastel theme even when automatic time-of-day switching is enabled.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={manualOverride}
            onClick={() => setManualOverride(!manualOverride)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
              manualOverride ? 'bg-[#1E3F32]' : 'bg-current/25'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                manualOverride ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* 10 Aesthetic Pastel Theme Swatches */}
        <div className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">10 Aesthetic Pastel Themes</h3>
            <span className={`text-[11px] ${muted}`}>Click any card for instant preview</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PASTEL_THEMES.map((theme) => {
              const isSelected = mode === 'pastel' && selectedThemeId === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => selectPastelTheme(theme.id)}
                  className={`group text-left p-3 rounded-xl border transition-all cursor-pointer flex items-center gap-3 ${
                    isSelected
                      ? 'border-current ring-2 ring-current/15 bg-current/[0.06]'
                      : 'border-current/12 hover:border-current/30 hover:bg-current/[0.03]'
                  }`}
                >
                  <div
                    className="w-12 h-12 rounded-lg shrink-0 border border-black/10 shadow-xs overflow-hidden flex flex-col"
                    style={{ background: theme.vars.bgGradient }}
                  >
                    <div className="flex-1 flex">
                      <span className="flex-1" style={{ background: theme.swatchColors[0] }} />
                      <span className="flex-1" style={{ background: theme.swatchColors[1] }} />
                    </div>
                    <span className="h-3 w-full" style={{ background: theme.swatchColors[2] }} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold truncate">{theme.name}</p>
                      {isSelected && <Check className="w-4 h-4 shrink-0" />}
                    </div>
                    <p className={`text-[11px] mt-0.5 line-clamp-1 ${muted}`}>
                      {theme.tagline}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-current/10">
          <button
            type="button"
            onClick={resetToDefault}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-current/15 hover:bg-current/5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to 3D Living Sky</span>
          </button>
          <button
            type="button"
            onClick={() => setCustomizerOpen(false)}
            className="px-5 py-2 text-xs sm:text-sm font-medium rounded-xl bg-[#1E3F32] hover:bg-[#163026] text-[#FBF9F4] cursor-pointer transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
