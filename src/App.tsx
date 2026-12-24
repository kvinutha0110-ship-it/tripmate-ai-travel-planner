import { useCallback, useEffect, useState } from 'react';
import { Eye, SlidersHorizontal } from 'lucide-react';
import { Header, type NavTab } from './components/Header';
import { PlannerForm } from './components/PlannerForm';
import { AgentPipeline, type AgentProgressItem } from './components/AgentPipeline';
import { ResultsDashboard } from './components/ResultsDashboard';
import { SavedTripsView } from './components/SavedTripsView';
import { ArchitectureView } from './components/ArchitectureView';
import { GuideView } from './components/GuideView';
import {
  WorldExplorer,
  type AddToTripPayload,
  type ExplorerFocusTarget,
} from './components/WorldExplorer';
import { LivingSkyCanvas } from './components/LivingSkyCanvas';
import { LivingSkyControls } from './components/LivingSkyControls';
import { ThemeBackdropLayer } from './components/ThemeBackdropLayer';
import { ThemeCustomizerModal } from './components/ThemeCustomizerModal';
import { LivingSkyProvider, useLivingSky } from './contexts/LivingSkyContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import type { AstronomicalPresetId } from './lib/astronomy';
import type {
  CompleteTravelPlan,
  RegenerableSection,
  StreamEvent,
  TravelFormInput,
} from './types/travel';

const STORAGE_KEY = 'tripmate_ai_saved_trips_v1';

const DEFAULT_FORM: TravelFormInput = {
  naturalLanguagePrompt: '',
  origin: 'Hyderabad',
  destination: 'Goa',
  country: 'India',
  state: 'Goa',
  city: 'Panaji',
  startDate: '',
  endDate: '',
  durationDays: 5,
  travelers: 4,
  budgetAmount: 30000,
  currency: 'INR',
  preferredTravelMode: 'any',
  accommodationPreference: '',
  foodPreference: '',
  preferences: ['Family-Friendly', 'Beaches', 'Local Cuisine'],
  tripStyle: 'budget',
};

const INITIAL_PIPELINE: AgentProgressItem[] = [
  {
    id: 'request',
    name: 'Travel Request Agent',
    role: 'Parses origin, global destination, dates, prefs & hard budget',
    status: 'idle',
  },
  {
    id: 'destination',
    name: 'Global Destination Agent',
    role: 'Researches real attractions, coordinates & seasonal notes',
    status: 'idle',
  },
  {
    id: 'flights',
    name: 'Flight & Transport Agent',
    role: 'Checks AviationStack & domestic train/bus alternatives',
    status: 'idle',
  },
  {
    id: 'hotels',
    name: 'Hotel Research Agent',
    role: 'Finds budget-targeted stays via Tavily or grounded search',
    status: 'idle',
  },
  {
    id: 'itinerary',
    name: 'Itinerary Planning Agent',
    role: 'Groups attractions by zone with transit & free-vs-paid split',
    status: 'idle',
  },
  {
    id: 'budget',
    name: 'Budget Optimizer Agent',
    role: 'Enforces hard max cap across all 7 expense categories',
    status: 'idle',
  },
  {
    id: 'synthesis',
    name: 'Final Recommendation Agent',
    role: 'Synthesizes the budget-validated travel plan',
    status: 'idle',
  },
];

function loadSavedTrips(): CompleteTravelPlan[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CompleteTravelPlan =>
        Boolean(item && item.sessionId && item.request && item.budget && item.itinerary)
    );
  } catch {
    return [];
  }
}

const DOCK_PRESET_IDS: AstronomicalPresetId[] = [
  'sunrise',
  'morning',
  'solar_noon',
  'afternoon',
  'sunset',
  'twilight',
  'midnight',
];

const SkyHudDock: React.FC<{ onExitSkyView: () => void }> = ({ onExitSkyView }) => {
  const {
    mode,
    location,
    snapshot,
    presets,
    previewHour,
    isDarkTheme,
    resetToLiveNow,
    selectAstronomicalPreset,
    setSettingsOpen,
  } = useLivingSky();

  const dockClass = isDarkTheme
    ? 'bg-[#101A16]/86 border-white/15 text-[#F4F5F0]'
    : 'bg-[#FBF9F4]/92 border-[#DFE5DD] text-[#18261E] tm-shadow';
  const mutedClass = isDarkTheme ? 'text-[#B8C7BD]' : 'text-[#44574C]';

  const visiblePresets = presets.filter((p) => DOCK_PRESET_IDS.includes(p.id));

  return (
    <div
      className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-30 w-[min(1040px,95vw)] rounded-2xl border px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print ${dockClass}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="min-w-0">
          <p className="font-display text-sm font-semibold truncate">
            {snapshot.periodLabel} · {location.name.split(',')[0]}
          </p>
          <p className={`text-[11px] font-mono tabular-nums truncate ${mutedClass}`}>
            {snapshot.localTimeFormatted} · Sun {snapshot.sunAltitudeDeg.toFixed(1)}° / Az {snapshot.sunAzimuthDeg.toFixed(0)}° · Moon {snapshot.moonVisible ? `${snapshot.moonAltitudeDeg.toFixed(0)}°` : 'below horizon'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={resetToLiveNow}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
            mode === 'automatic'
              ? 'bg-[#1E3F32] text-[#FBF9F4]'
              : isDarkTheme
                ? 'bg-white/10 hover:bg-white/18 text-[#E2ECE4]'
                : 'bg-[#EDF2ED] hover:bg-[#E2ECE4] text-[#18261E]'
          }`}
        >
          Live
        </button>
        {visiblePresets.map((p) => {
          const isSelected =
            mode === 'manual' && Math.abs((previewHour ?? -99) - p.hourFloat) < 0.25;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => selectAstronomicalPreset(p.id)}
              title={`${p.label} (${p.formattedTime})`}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                isSelected
                  ? 'bg-[#1E3F32] text-[#FBF9F4]'
                  : isDarkTheme
                    ? 'bg-white/10 hover:bg-white/18 text-[#E2ECE4]'
                    : 'bg-[#EDF2ED] hover:bg-[#E2ECE4] text-[#18261E]'
              }`}
            >
              {p.label === 'Solar noon' ? 'Noon' : p.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
            isDarkTheme ? 'bg-white/10 hover:bg-white/18' : 'bg-[#EDF2ED] hover:bg-[#E2ECE4]'
          }`}
          aria-label="Sky settings"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onExitSkyView}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1E3F32] hover:bg-[#163026] text-[#FBF9F4] cursor-pointer whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Planner</span>
        </button>
      </div>
    </div>
  );
};

function TripMateAppContent() {
  const { isSkyActive, isDarkTheme: skyDark, syncDestinationLocation } = useLivingSky();
  const { isPastelActive, isPastelDark } = useTheme();
  const isDarkTheme = isPastelActive ? isPastelDark : skyDark;

  const [activeTab, setActiveTab] = useState<NavTab>('planner');
  const [skyViewOnly, setSkyViewOnly] = useState(false);
  const [form, setForm] = useState<TravelFormInput>(DEFAULT_FORM);
  const [pipeline, setPipeline] = useState<AgentProgressItem[]>(INITIAL_PIPELINE);
  const [isRunning, setIsRunning] = useState(false);
  const [hasStartedRun, setHasStartedRun] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activePlan, setActivePlan] = useState<CompleteTravelPlan | null>(null);
  const [savedTrips, setSavedTrips] = useState<CompleteTravelPlan[]>([]);
  const [explorerFocus, setExplorerFocus] = useState<ExplorerFocusTarget | null>(null);
  const [regeneratingSection, setRegeneratingSection] = useState<RegenerableSection | null>(null);

  useEffect(() => {
    setSavedTrips(loadSavedTrips());
  }, []);

  // Automatically leave Sky View if user disables Living Sky
  useEffect(() => {
    if (!isSkyActive && skyViewOnly) {
      setSkyViewOnly(false);
    }
  }, [isSkyActive, skyViewOnly]);

  const persistTrips = useCallback((next: CompleteTravelPlan[]) => {
    setSavedTrips(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(0, 20)));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, []);

  const resetToForm = () => {
    setActivePlan(null);
    setHasStartedRun(false);
    setPipeline(INITIAL_PIPELINE);
    setErrorMessage(null);
    setActiveTab('planner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGeneratePlan = async () => {
    if (!form.naturalLanguagePrompt.trim() && !form.destination.trim()) {
      setErrorMessage('Please enter a travel request or specify a destination.');
      return;
    }

    setErrorMessage(null);
    setActivePlan(null);
    setIsRunning(true);
    setHasStartedRun(true);
    setPipeline(
      INITIAL_PIPELINE.map((item) => ({
        ...item,
        status: 'idle',
        durationMs: undefined,
        sourceNote: undefined,
      }))
    );
    setActiveTab('planner');

    try {
      const response = await fetch('/api/plan/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      if (!response.ok) {
        const errPayload = await response
          .json()
          .catch(() => ({ error: 'Unable to generate travel plan.' }));
        throw new Error(errPayload.error || `Server error (${response.status})`);
      }

      if (!response.body) {
        throw new Error('Streaming response is not available in this browser.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const processLine = (block: string) => {
        const dataLines = block
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim());
        if (dataLines.length === 0) return;

        let event: StreamEvent;
        try {
          event = JSON.parse(dataLines.join('\n')) as StreamEvent;
        } catch {
          return;
        }

        if (event.type === 'agent_start') {
          setPipeline((prev) =>
            prev.map((step) =>
              step.id === event.agentId ? { ...step, status: 'running' } : step
            )
          );
        } else if (event.type === 'agent_complete') {
          setPipeline((prev) =>
            prev.map((step) =>
              step.id === event.agentId
                ? {
                    ...step,
                    status: event.status,
                    durationMs: event.durationMs,
                    sourceNote: event.sourceNote,
                  }
                : step
            )
          );
        } else if (event.type === 'agent_error') {
          setPipeline((prev) =>
            prev.map((step) =>
              step.id === event.agentId
                ? { ...step, status: 'error', sourceNote: event.error }
                : step
            )
          );
        } else if (event.type === 'complete') {
          setActivePlan(event.plan);
          const coords =
            event.plan.destinationResearch?.destinationCoords ||
            event.plan.request?.destinationCoords;
          if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
            syncDestinationLocation({
              name:
                event.plan.request.city ||
                event.plan.request.destination ||
                event.plan.destinationResearch?.city ||
                'Destination',
              country:
                event.plan.request.country ||
                event.plan.destinationResearch?.country ||
                '',
              lat: coords.lat,
              lng: coords.lng,
            });
          }
          setSavedTrips((prev) => {
            const next = [
              event.plan,
              ...prev.filter((t) => t.sessionId !== event.plan.sessionId),
            ].slice(0, 20);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
            } catch {
              // Ignore storage quota errors gracefully
            }
            return next;
          });
          setIsRunning(false);
        } else if (event.type === 'error') {
          setErrorMessage(event.message);
          setIsRunning(false);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const part of parts) {
          processLine(part);
        }
      }

      if (buffer.trim()) {
        processLine(buffer);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Network error while running the travel planning workflow.'
      );
      setIsRunning(false);
    } finally {
      setIsRunning(false);
    }
  };

  const handleOpenSavedTrip = (plan: CompleteTravelPlan) => {
    setActivePlan(plan);
    setForm(plan.originalInput);
    const coords =
      plan.destinationResearch?.destinationCoords || plan.request?.destinationCoords;
    if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
      syncDestinationLocation({
        name:
          plan.request.city ||
          plan.request.destination ||
          plan.destinationResearch?.city ||
          'Destination',
        country:
          plan.request.country || plan.destinationResearch?.country || '',
        lat: coords.lat,
        lng: coords.lng,
      });
    }
    setHasStartedRun(true);
    setPipeline(
      INITIAL_PIPELINE.map((item) => {
        const log = plan.agentLogs.find((l) => l.id === item.id);
        return log
          ? {
              ...item,
              status: log.status,
              durationMs: log.durationMs,
              sourceNote: log.sourceNote,
            }
          : item;
      })
    );
    setSkyViewOnly(false);
    setActiveTab('planner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteSavedTrip = (sessionId: string) => {
    const next = savedTrips.filter((t) => t.sessionId !== sessionId);
    persistTrips(next);
    if (activePlan?.sessionId === sessionId) {
      setActivePlan(null);
      setHasStartedRun(false);
    }
  };

  const handleAddToTripFromExplorer = useCallback((payload: AddToTripPayload) => {
    setForm((prev) => ({
      ...prev,
      destination: payload.destination || prev.destination,
      city: payload.city ?? prev.city,
      state: payload.state ?? prev.state,
      country: payload.country ?? prev.country,
      durationDays: payload.tripDays ?? prev.durationDays,
      tripStyle:
        payload.budgetHint === 'budget'
          ? 'budget'
          : payload.budgetHint === 'comfort'
            ? 'comfort'
            : prev.tripStyle,
      naturalLanguagePrompt: prev.naturalLanguagePrompt
        ? `${prev.naturalLanguagePrompt.trim()} ${payload.note}`.slice(0, 1150)
        : payload.note,
    }));
    setActivePlan(null);
    setHasStartedRun(false);
    setActiveTab('planner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleRegenerateSection = useCallback(
    async (
      section: RegenerableSection,
      overrides: {
        budgetAmount?: number;
        accommodationPreference?: string;
        foodPreference?: string;
      }
    ) => {
      if (!activePlan) return;
      setRegeneratingSection(section);
      setErrorMessage(null);
      try {
        const res = await fetch('/api/plan/regenerate-section', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan: activePlan, section, overrides }),
        });
        const data = (await res.json().catch(() => null)) as
          | { plan?: CompleteTravelPlan; error?: string }
          | null;
        if (!res.ok || !data?.plan) {
          throw new Error(data?.error || 'Could not regenerate that section.');
        }
        setActivePlan(data.plan);
        setForm(data.plan.originalInput);
        setPipeline(
          INITIAL_PIPELINE.map((item) => {
            const log = data.plan!.agentLogs.find((l) => l.id === item.id);
            return log
              ? {
                  ...item,
                  status: log.status,
                  durationMs: log.durationMs,
                  sourceNote: log.sourceNote,
                }
              : item;
          })
        );
        setSavedTrips((prev) => {
          const next = [
            data.plan!,
            ...prev.filter((t) => t.sessionId !== data.plan!.sessionId),
          ].slice(0, 20);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage quota errors gracefully
          }
          return next;
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to regenerate section right now.'
        );
      } finally {
        setRegeneratingSection(null);
      }
    },
    [activePlan]
  );

  const shellBgClass = isPastelActive
    ? 'tm-theme-shell bg-transparent'
    : isSkyActive
      ? 'sky-shell bg-transparent'
      : 'bg-[#F7F6F1] text-[#18261E]';

  return (
    <>
      {isPastelActive ? <ThemeBackdropLayer /> : <LivingSkyCanvas />}

      <div className={`relative z-10 min-h-screen flex flex-col transition-colors duration-500 ${shellBgClass}`}>
        <Header
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onNewTrip={resetToForm}
          skyViewOnly={skyViewOnly}
          onToggleSkyView={() => setSkyViewOnly((prev) => !prev)}
        />

        {skyViewOnly && isSkyActive && !isPastelActive ? (
          <div className="flex-1">
            <SkyHudDock onExitSkyView={() => setSkyViewOnly(false)} />
          </div>
        ) : (
          <>
            <main className="flex-1 w-full max-w-[1260px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
              {activeTab === 'planner' && (
                <>
                  {hasStartedRun && (
                    <AgentPipeline steps={pipeline} isRunning={isRunning} />
                  )}

                  {activePlan ? (
                    <ResultsDashboard
                      plan={activePlan}
                      onEditRequest={() => {
                        setActivePlan(null);
                        setHasStartedRun(false);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      onRegenerateSection={handleRegenerateSection}
                      regeneratingSection={regeneratingSection}
                      onOpenInExplorer={() => {
                        const coords =
                          activePlan.destinationResearch?.destinationCoords ||
                          activePlan.request?.destinationCoords;
                        if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
                          setExplorerFocus({
                            name:
                              activePlan.request.city ||
                              activePlan.request.destination ||
                              'Destination',
                            country: activePlan.request.country,
                            state: activePlan.request.state,
                            lat: coords.lat,
                            lng: coords.lng,
                            zoom: 12,
                            categories: ['attractions', 'hotels', 'restaurants'],
                          });
                        }
                        setActiveTab('explorer');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    />
                  ) : (
                    <PlannerForm
                      form={form}
                      onChange={setForm}
                      onSubmit={handleGeneratePlan}
                      isLoading={isRunning}
                      errorMessage={errorMessage}
                    />
                  )}
                </>
              )}

              {activeTab === 'explorer' && (
                <WorldExplorer
                  initialFocus={explorerFocus}
                  onAddToTrip={handleAddToTripFromExplorer}
                />
              )}

              {activeTab === 'history' && (
                <SavedTripsView
                  trips={savedTrips}
                  onOpenTrip={handleOpenSavedTrip}
                  onDeleteTrip={handleDeleteSavedTrip}
                  onStartNew={resetToForm}
                />
              )}

              {activeTab === 'architecture' && <ArchitectureView />}

              {activeTab === 'guide' && <GuideView />}
            </main>

            <footer
              className={`border-t mt-14 no-print ${
                isDarkTheme
                  ? 'border-white/12 text-[#B8C7BD]'
                  : 'border-[#DFE5DD] bg-[#FBF9F4] text-[#687A70]'
              }`}
            >
              <div className="max-w-[1260px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
                <p className="font-medium">TripMate AI · Multi-Agent Global Travel Planning</p>
                <p>Verify live ticket availability and accommodation rates before booking.</p>
              </div>
            </footer>
          </>
        )}
      </div>

      <LivingSkyControls />
      <ThemeCustomizerModal />
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LivingSkyProvider>
        <TripMateAppContent />
      </LivingSkyProvider>
    </ThemeProvider>
  );
}
