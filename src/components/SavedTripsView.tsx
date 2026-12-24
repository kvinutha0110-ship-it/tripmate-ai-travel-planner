import React from 'react';
import { ArrowRight, Trash2 } from 'lucide-react';
import type { CompleteTravelPlan } from '../types/travel';

interface SavedTripsViewProps {
  trips: CompleteTravelPlan[];
  onOpenTrip: (plan: CompleteTravelPlan) => void;
  onDeleteTrip: (sessionId: string) => void;
  onStartNew: () => void;
}

export const SavedTripsView: React.FC<SavedTripsViewProps> = ({
  trips,
  onOpenTrip,
  onDeleteTrip,
  onStartNew,
}) => {
  return (
    <section className="space-y-6">
      <div className="bg-white border border-[#DFE5DD] rounded-2xl p-7 sm:p-9 tm-shadow">
        <p className="text-xs font-medium text-[#5E836D] mb-2">Trip Archive</p>
        <h1 className="font-display text-2xl sm:text-3xl font-medium text-[#18261E] tracking-tight">
          Saved Travel Sessions
        </h1>
        <p className="text-sm text-[#44574C] mt-1.5 max-w-2xl leading-relaxed">
          Plans generated in this browser are stored locally for quick comparison. In the Python &amp; FastAPI deployment blueprint, sessions persist in PostgreSQL.
        </p>
      </div>

      {trips.length === 0 ? (
        <div className="bg-white border border-[#DFE5DD] rounded-2xl p-12 text-center tm-shadow">
          <h2 className="font-display text-xl font-medium text-[#18261E]">
            No saved trips yet
          </h2>
          <p className="text-sm text-[#687A70] mt-2 max-w-md mx-auto leading-relaxed">
            Generate your first multi-agent travel plan to review routes, stays, daily schedules, and budgets anytime.
          </p>
          <button
            type="button"
            onClick={onStartNew}
            className="mt-6 px-6 py-2.5 text-sm font-medium text-[#FBF9F4] bg-[#1E3F32] hover:bg-[#163026] rounded-xl transition-colors cursor-pointer"
          >
            Create First Trip
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#DFE5DD] rounded-2xl divide-y divide-[#EDF2ED] overflow-hidden tm-shadow">
          {trips.map((trip) => {
            const sym = trip.request.currencySymbol;
            return (
              <div
                key={trip.sessionId}
                className="p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FBF9F4] transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs text-[#687A70] tabular-nums">
                    {trip.request.origin} → {trip.request.destination} · {trip.request.durationDays} days · {trip.request.travelers} pax · Saved {new Date(trip.createdAt).toLocaleDateString()}
                  </p>
                  <h2 className="font-display text-lg font-medium text-[#18261E] mt-1 truncate">
                    {trip.finalRecommendation.headline}
                  </h2>
                  <p className="text-xs font-mono text-[#44574C] mt-1.5 tabular-nums">
                    Budget {sym}{trip.budget.userBudget.toLocaleString('en-IN')} · Est. {sym}{trip.budget.estimatedTotal.toLocaleString('en-IN')} · {trip.budget.statusLabel}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenTrip(trip)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#FBF9F4] bg-[#1E3F32] hover:bg-[#163026] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <span>Open Plan</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTrip(trip.sessionId)}
                    aria-label={`Delete plan for ${trip.request.destination}`}
                    className="p-2 text-[#687A70] hover:text-[#9F3530] hover:bg-[#FAF0EF] rounded-xl cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
