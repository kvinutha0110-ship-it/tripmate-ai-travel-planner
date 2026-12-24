import React from 'react';
import { AlertTriangle, CheckCircle2, Circle, Loader2, Sparkles, XCircle } from 'lucide-react';
import type { AgentId, AgentStatus } from '../types/travel';

export interface AgentProgressItem {
  id: AgentId;
  name: string;
  role: string;
  status: AgentStatus;
  durationMs?: number;
  sourceNote?: string;
}

interface AgentPipelineProps {
  steps: AgentProgressItem[];
  isRunning: boolean;
}

function renderStatusIcon(status: AgentStatus) {
  switch (status) {
    case 'running':
      return <Loader2 className="w-4 h-4 text-[#5584A0] animate-spin shrink-0" strokeWidth={1.75} />;
    case 'completed':
      return <CheckCircle2 className="w-4 h-4 text-[#1E6041] shrink-0" strokeWidth={1.75} />;
    case 'fallback':
      return <AlertTriangle className="w-4 h-4 text-[#9A6324] shrink-0" strokeWidth={1.75} />;
    case 'error':
      return <XCircle className="w-4 h-4 text-[#9F3530] shrink-0" strokeWidth={1.75} />;
    default:
      return <Circle className="w-4 h-4 text-[#C7D2C6] shrink-0" strokeWidth={1.75} />;
  }
}

function statusText(status: AgentStatus): string {
  switch (status) {
    case 'running':
      return 'Running now';
    case 'completed':
      return 'Verified';
    case 'fallback':
      return 'Estimated fallback';
    case 'error':
      return 'Error';
    default:
      return 'Queued';
  }
}

export const AgentPipeline: React.FC<AgentPipelineProps> = ({ steps, isRunning }) => {
  const completedCount = steps.filter(
    (s) => s.status === 'completed' || s.status === 'fallback'
  ).length;
  const runningCount = steps.filter((s) => s.status === 'running').length;
  const rawPct =
    steps.length > 0
      ? Math.round(((completedCount + runningCount * 0.45) / steps.length) * 100)
      : 0;
  const progressPct = isRunning ? Math.min(96, Math.max(completedCount > 0 ? rawPct : 8, rawPct)) : completedCount === steps.length ? 100 : rawPct;

  return (
    <section
      aria-label="Multi-agent workflow progress"
      className="bg-white border border-[#DFE5DD] rounded-2xl p-6 sm:p-7 tm-shadow tm-fade-in space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#DFE5DD]">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles
              className={`w-4 h-4 text-[#5E836D] shrink-0 ${isRunning ? 'animate-pulse' : ''}`}
              strokeWidth={1.75}
            />
            <h2 className="font-display text-lg font-medium text-[#18261E]">
              Multi-Agent Execution Pipeline
            </h2>
          </div>
          <p className="text-xs text-[#687A70] mt-0.5">
            {isRunning
              ? 'Coordinating specialized agents across shared workflow state — Budget Optimizer validates every expense before final synthesis...'
              : 'All 7 specialized agent outputs recorded and budget-validated in shared workflow state.'}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono font-semibold text-[#1E3F32] tabular-nums">
            {progressPct}%
          </span>
          <p className="text-xs font-mono text-[#44574C] tabular-nums">
            {completedCount} / {steps.length} complete
          </p>
        </div>
      </div>

      {/* Animated live progress bar */}
      <div className="h-2 w-full rounded-full bg-[#EDF2ED] overflow-hidden">
        <div
          className={`h-full rounded-full bg-[#1E3F32] transition-all duration-500 ease-out ${
            isRunning ? 'animate-pulse' : ''
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {steps.map((step, index) => {
          const isActive = step.status === 'running';
          const isDone = step.status === 'completed';
          const isFallback = step.status === 'fallback';
          const isErr = step.status === 'error';

          return (
            <li
              key={step.id}
              className={`flex items-start gap-3 p-3 rounded-xl border transition-all duration-300 ${
                isActive
                  ? 'border-[#5584A0]/50 bg-[#EAF2F6]/60 shadow-xs'
                  : isDone
                    ? 'border-[#1E6041]/25 bg-[#E9F1EB]/45'
                    : isFallback
                      ? 'border-[#E8D5B5] bg-[#FBF5E8]/60'
                      : isErr
                        ? 'border-[#E5C6C3] bg-[#FAF0EF]/60'
                        : 'border-[#EDF2ED] bg-[#FBF9F4]/60'
              }`}
            >
              <div className="mt-0.5">{renderStatusIcon(step.status)}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-[#18261E] truncate">
                    {index + 1}. {step.name}
                  </p>
                  {step.durationMs !== undefined && (
                    <span className="text-[11px] font-mono text-[#687A70] tabular-nums shrink-0">
                      {(step.durationMs / 1000).toFixed(1)}s
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#687A70] mt-0.5 line-clamp-2">
                  {step.sourceNote || step.role}
                </p>
                <p
                  className={`text-[11px] font-medium mt-1 ${
                    isDone
                      ? 'text-[#1E6041]'
                      : isFallback
                        ? 'text-[#9A6324]'
                        : isErr
                          ? 'text-[#9F3530]'
                          : isActive
                            ? 'text-[#5584A0]'
                            : 'text-[#8A9A90]'
                  }`}
                >
                  {statusText(step.status)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
