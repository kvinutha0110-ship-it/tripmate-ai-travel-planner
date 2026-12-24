import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getAutoTimePeriodId,
  getThemeDefinition,
  PASTEL_THEMES,
  type PastelThemeDefinition,
  type PastelThemeId,
  type ThemeMode,
} from '../lib/themes';

const THEME_STORAGE_KEY = 'tripmate_theme_pref_v1';

interface PersistedThemePreference {
  mode: ThemeMode;
  selectedThemeId: PastelThemeId;
  manualOverride: boolean;
}

const DEFAULT_PREF: PersistedThemePreference = {
  mode: 'living-sky',
  selectedThemeId: 'dreamy-sky',
  manualOverride: false,
};

function loadThemePreference(): PersistedThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_PREF;
    const parsed = JSON.parse(raw) as Partial<PersistedThemePreference>;
    const validMode: ThemeMode =
      parsed.mode === 'living-sky' || parsed.mode === 'auto-pastel' || parsed.mode === 'pastel'
        ? parsed.mode
        : DEFAULT_PREF.mode;
    const validThemeId: PastelThemeId = PASTEL_THEMES.some((t) => t.id === parsed.selectedThemeId)
      ? (parsed.selectedThemeId as PastelThemeId)
      : DEFAULT_PREF.selectedThemeId;
    return {
      mode: validMode,
      selectedThemeId: validThemeId,
      manualOverride: Boolean(parsed.manualOverride),
    };
  } catch {
    return DEFAULT_PREF;
  }
}

interface ThemeContextValue {
  mode: ThemeMode;
  selectedThemeId: PastelThemeId;
  manualOverride: boolean;
  activePastelTheme: PastelThemeDefinition | null;
  isPastelActive: boolean;
  isPastelDark: boolean;
  customizerOpen: boolean;
  setCustomizerOpen: (open: boolean) => void;
  setMode: (mode: ThemeMode) => void;
  selectPastelTheme: (themeId: PastelThemeId) => void;
  setManualOverride: (override: boolean) => void;
  resetToDefault: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const CSS_VAR_MAP: Array<[keyof PastelThemeDefinition['vars'], string]> = [
  ['bgGradient', '--tm-bg-gradient'],
  ['card', '--tm-card'],
  ['cardSubtle', '--tm-card-subtle'],
  ['cardMuted', '--tm-card-muted'],
  ['cardBorder', '--tm-card-border'],
  ['cardBorderStrong', '--tm-card-border-strong'],
  ['ink', '--tm-ink'],
  ['inkMuted', '--tm-ink-muted'],
  ['inkSubtle', '--tm-ink-subtle'],
  ['accent', '--tm-accent'],
  ['accentHover', '--tm-accent-hover'],
  ['accentSoft', '--tm-accent-soft'],
  ['accentText', '--tm-accent-text'],
  ['btn', '--tm-btn'],
  ['btnHover', '--tm-btn-hover'],
  ['btnText', '--tm-btn-text'],
  ['headerBg', '--tm-header-bg'],
  ['headerBorder', '--tm-header-border'],
  ['inputBg', '--tm-input-bg'],
  ['inputBorder', '--tm-input-border'],
  ['footerBg', '--tm-footer-bg'],
];

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [pref, setPref] = useState<PersistedThemePreference>(loadThemePreference);
  const [autoPeriod, setAutoPeriod] = useState(() => getAutoTimePeriodId());
  const [customizerOpen, setCustomizerOpen] = useState(false);

  // Update time-of-day pastel theme periodically when in auto-pastel mode
  useEffect(() => {
    const interval = window.setInterval(() => {
      setAutoPeriod(getAutoTimePeriodId());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  // Persist preference in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(pref));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [pref]);

  const effectiveMode: ThemeMode = pref.manualOverride ? 'pastel' : pref.mode;

  const activePastelTheme = useMemo<PastelThemeDefinition | null>(() => {
    if (effectiveMode === 'living-sky') return null;
    if (effectiveMode === 'auto-pastel') return getThemeDefinition(autoPeriod);
    return getThemeDefinition(pref.selectedThemeId);
  }, [effectiveMode, autoPeriod, pref.selectedThemeId]);

  const isPastelActive = activePastelTheme !== null;
  const isPastelDark = Boolean(activePastelTheme?.isDark);

  // Sync document root dataset & CSS custom properties for global theme styling
  useEffect(() => {
    const root = document.documentElement;
    if (!activePastelTheme) {
      delete root.dataset.tmThemeMode;
      delete root.dataset.tmThemeDark;
      delete root.dataset.tmThemeId;
      for (const [, cssVar] of CSS_VAR_MAP) {
        root.style.removeProperty(cssVar);
      }
      return;
    }

    root.dataset.tmThemeMode = effectiveMode;
    root.dataset.tmThemeDark = activePastelTheme.isDark ? 'true' : 'false';
    root.dataset.tmThemeId = activePastelTheme.id;

    for (const [key, cssVar] of CSS_VAR_MAP) {
      root.style.setProperty(cssVar, activePastelTheme.vars[key]);
    }
  }, [activePastelTheme, effectiveMode]);

  const setMode = useCallback((mode: ThemeMode) => {
    setPref((prev) => ({
      ...prev,
      mode,
      manualOverride: mode === 'pastel',
    }));
  }, []);

  const selectPastelTheme = useCallback((themeId: PastelThemeId) => {
    setPref({
      mode: 'pastel',
      selectedThemeId: themeId,
      manualOverride: true,
    });
  }, []);

  const setManualOverride = useCallback((manualOverride: boolean) => {
    setPref((prev) => ({
      ...prev,
      manualOverride,
      mode: manualOverride ? 'pastel' : prev.mode === 'pastel' ? 'auto-pastel' : prev.mode,
    }));
  }, []);

  const resetToDefault = useCallback(() => {
    setPref(DEFAULT_PREF);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode: effectiveMode,
      selectedThemeId: pref.selectedThemeId,
      manualOverride: pref.manualOverride,
      activePastelTheme,
      isPastelActive,
      isPastelDark,
      customizerOpen,
      setCustomizerOpen,
      setMode,
      selectPastelTheme,
      setManualOverride,
      resetToDefault,
    }),
    [
      effectiveMode,
      pref.selectedThemeId,
      pref.manualOverride,
      activePastelTheme,
      isPastelActive,
      isPastelDark,
      customizerOpen,
      setMode,
      selectPastelTheme,
      setManualOverride,
      resetToDefault,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider.');
  }
  return ctx;
}
