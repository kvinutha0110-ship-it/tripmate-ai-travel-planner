import React from 'react';
import { Compass, Eye, MapPin, Palette, SlidersHorizontal } from 'lucide-react';
import { useLivingSky } from '../contexts/LivingSkyContext';
import { useTheme } from '../contexts/ThemeContext';

export type NavTab = 'planner' | 'explorer' | 'history' | 'architecture' | 'guide';

interface HeaderProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onNewTrip: () => void;
  skyViewOnly: boolean;
  onToggleSkyView: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'planner', label: 'Planner' },
  { id: 'explorer', label: 'World Explorer' },
  { id: 'history', label: 'Saved Trips' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'guide', label: '4-Day Guide' },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  onNewTrip,
  skyViewOnly,
  onToggleSkyView,
}) => {
  const { location, snapshot, mode, isDarkTheme: skyDark, isSkyActive, setSettingsOpen } = useLivingSky();
  const {
    isPastelActive,
    isPastelDark,
    mode: themeMode,
    activePastelTheme,
    setCustomizerOpen,
  } = useTheme();

  const isDarkTheme = isPastelActive ? isPastelDark : skyDark;
  const showSkyControls = !isPastelActive && isSkyActive;
  const shortLoc = location.name.split(',')[0];

  const headerBg = isPastelActive
    ? ''
    : !isSkyActive
      ? 'bg-[#FBF9F4]/95 border-[#DFE5DD]'
      : isDarkTheme
        ? 'bg-[#0C1814]/48 border-white/14'
        : 'bg-[#FBF9F4]/58 border-white/50';

  const brandText = isDarkTheme ? 'text-[#F4F5F0]' : 'text-[#18261E]';
  const navMuted = isDarkTheme
    ? 'text-[#D0DDD4] hover:text-[#F4F5F0]'
    : 'text-[#2D4035] hover:text-[#18261E]';
  const navActive = isDarkTheme
    ? 'text-[#F4F5F0] border-[#B6A8EE]'
    : 'text-[#18261E] border-[#1E3F32]';
  const chipClass = isDarkTheme
    ? 'bg-[#132620]/58 hover:bg-[#1A332B]/72 text-[#EEF3EE] border-white/18'
    : 'bg-[#FBF9F4]/68 hover:bg-[#EDF2ED]/82 text-[#18261E] border-white/55';

  return (
    <header className={`sticky top-0 z-30 border-b transition-colors duration-300 ${headerBg}`}>
      <div className="max-w-[1260px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('planner')}
          className={`flex items-center gap-2.5 font-display font-semibold text-xl tracking-tight whitespace-nowrap shrink-0 cursor-pointer rounded-md ${brandText}`}
        >
          <Compass
            className={`w-5 h-5 shrink-0 ${isDarkTheme ? 'text-[#8FBFA6]' : 'text-[#1E3F32]'}`}
            strokeWidth={1.75}
          />
          <span>TripMate AI</span>
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (skyViewOnly) onToggleSkyView();
                  onSelectTab(item.id);
                }}
                className={`py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors border-b-[1.5px] ${
                  active ? navActive : `border-transparent ${navMuted}`
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme, Sky controls & Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          {!isPastelActive && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${chipClass}`}
              title="Change sky location or time mode"
            >
              <MapPin
                className={`w-3.5 h-3.5 shrink-0 ${isDarkTheme ? 'text-[#9ECAE3]' : 'text-[#5584A0]'}`}
                strokeWidth={1.75}
              />
              <span className="max-w-[110px] truncate">{shortLoc}</span>
              <span className="opacity-40">·</span>
              <span className="font-mono tabular-nums">{snapshot.localTimeFormatted}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCustomizerOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${chipClass}`}
            aria-label="Customize pastel background theme"
            title={
              themeMode === 'living-sky'
                ? 'Switch backdrop theme (3D Living Sky active)'
                : `Active theme: ${activePastelTheme?.name || 'Pastel'}`
            }
          >
            <Palette className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span className="hidden md:inline max-w-[96px] truncate">
              {themeMode === 'living-sky'
                ? 'Themes'
                : themeMode === 'auto-pastel'
                  ? 'Auto Pastel'
                  : activePastelTheme?.name || 'Theme'}
            </span>
          </button>

          {showSkyControls && (
            <button
              type="button"
              onClick={onToggleSkyView}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
                skyViewOnly
                  ? 'bg-[#1E3F32] text-[#FBF9F4] border-[#1E3F32]'
                  : chipClass
              }`}
              title={skyViewOnly ? 'Show planner workspace' : 'Enjoy full Living Sky view'}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden sm:inline">{skyViewOnly ? 'Workspace' : 'Sky'}</span>
            </button>
          )}

          {!isPastelActive && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${chipClass}`}
              aria-label="Open Living Sky settings"
              title={`Living Sky: ${mode}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden md:inline capitalize">
                {mode === 'default' ? 'Default' : mode === 'manual' ? snapshot.period : 'Auto'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (skyViewOnly) onToggleSkyView();
              onNewTrip();
            }}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-[#FBF9F4] bg-[#1E3F32] hover:bg-[#163026] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Trip
          </button>
        </div>
      </div>

      {/* Compact mobile nav bar */}
      <nav
        aria-label="Mobile navigation"
        className={`flex lg:hidden items-center justify-between px-4 border-t overflow-x-auto ${
          isDarkTheme ? 'border-white/10' : 'border-[#DFE5DD]'
        }`}
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (skyViewOnly) onToggleSkyView();
                onSelectTab(item.id);
              }}
              className={`py-2.5 px-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-[1.5px] transition-colors ${
                active ? navActive : `border-transparent ${navMuted}`
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
