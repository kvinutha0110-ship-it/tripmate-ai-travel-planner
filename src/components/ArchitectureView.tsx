import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  ENV_EXAMPLE_PYTHON,
  FASTAPI_MAIN_CODE,
  LANGGRAPH_WORKFLOW_CODE,
  PYTHON_FOLDER_STRUCTURE,
  REQUIREMENTS_TXT,
} from '../data/blueprint';

const CODE_TABS = [
  { id: 'tree', label: 'Folder Structure', content: PYTHON_FOLDER_STRUCTURE },
  { id: 'workflow', label: 'graph/workflow.py', content: LANGGRAPH_WORKFLOW_CODE },
  { id: 'main', label: 'app/main.py', content: FASTAPI_MAIN_CODE },
  { id: 'req', label: 'requirements.txt', content: REQUIREMENTS_TXT },
  { id: 'env', label: '.env.example', content: ENV_EXAMPLE_PYTHON },
] as const;

export const ArchitectureView: React.FC = () => {
  const [selectedCode, setSelectedCode] = useState<(typeof CODE_TABS)[number]['id']>('tree');
  const [copied, setCopied] = useState(false);

  const activeSnippet = CODE_TABS.find((t) => t.id === selectedCode) ?? CODE_TABS[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="bg-white border border-[#DFE5DD] rounded-2xl p-7 sm:p-9 tm-shadow">
        <p className="text-xs font-medium text-[#5E836D] mb-2">System Blueprint</p>
        <h1 className="font-display text-2xl sm:text-3xl font-medium text-[#18261E] tracking-tight">
          Multi-Agent System Architecture
        </h1>
        <p className="text-sm leading-relaxed text-[#44574C] mt-2 max-w-3xl">
          TripMate AI uses a shared-state workflow inspired by LangGraph. The live web app orchestrates seven specialized agents—adding global geographic discovery (REST Countries, CountriesNow, OpenStreetMap Nominatim), pre-budget allocation, and a hard-maximum budget optimizer before final synthesis. Below is the updated diagram and reference Python/FastAPI/LangGraph starter blueprint.
        </p>

        {/* Clean SVG System Architecture Diagram (Sage, Forest, Ivory, Sky Blue, Muted Ochre) */}
        <div className="mt-7 overflow-x-auto pb-2">
          <svg
            viewBox="0 0 1040 330"
            className="w-full min-w-[760px] h-auto"
            role="img"
            aria-label="TripMate AI 7-agent global architecture diagram"
          >
            <defs>
              <marker
                id="arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#687A70" />
              </marker>
            </defs>

            {/* User Input */}
            <rect x="14" y="124" width="122" height="72" rx="12" fill="#FBF9F4" stroke="#C7D2C6" />
            <text x="75" y="154" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#18261E">Global Form</text>
            <text x="75" y="172" textAnchor="middle" fontSize="9.5" fill="#687A70">Geo Search + Cap</text>

            {/* Agent 1 */}
            <rect x="166" y="124" width="136" height="72" rx="12" fill="#E9F1EB" stroke="#1E3F32" />
            <text x="234" y="148" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#1E3F32">Agent 1</text>
            <text x="234" y="166" textAnchor="middle" fontSize="11" fontWeight="600" fill="#18261E">Travel Request</text>
            <text x="234" y="182" textAnchor="middle" fontSize="9" fill="#44574C">Parse + Pre-Budget</text>

            {/* Agent 2 (Top) */}
            <rect x="342" y="20" width="154" height="74" rx="12" fill="#FFFFFF" stroke="#C7D2C6" />
            <text x="419" y="44" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#5584A0">Agent 2</text>
            <text x="419" y="62" textAnchor="middle" fontSize="11" fontWeight="600" fill="#18261E">Global Destination</text>
            <text x="419" y="78" textAnchor="middle" fontSize="9" fill="#687A70">Attractions + Coords</text>

            {/* Agent 3 (Middle) */}
            <rect x="342" y="123" width="154" height="74" rx="12" fill="#FFFFFF" stroke="#C7D2C6" />
            <text x="419" y="147" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#5584A0">Agent 3</text>
            <text x="419" y="165" textAnchor="middle" fontSize="11" fontWeight="600" fill="#18261E">Flight &amp; Transport</text>
            <text x="419" y="181" textAnchor="middle" fontSize="9" fill="#687A70">AviationStack + Ground</text>

            {/* Agent 4 (Bottom) */}
            <rect x="342" y="226" width="154" height="74" rx="12" fill="#FFFFFF" stroke="#C7D2C6" />
            <text x="419" y="250" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#5584A0">Agent 4</text>
            <text x="419" y="268" textAnchor="middle" fontSize="11" fontWeight="600" fill="#18261E">Hotel Research</text>
            <text x="419" y="284" textAnchor="middle" fontSize="9" fill="#687A70">Tavily + Budget Floor</text>

            {/* Agent 5 */}
            <rect x="536" y="123" width="136" height="74" rx="12" fill="#FFFFFF" stroke="#C7D2C6" />
            <text x="604" y="147" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#5E836D">Agent 5</text>
            <text x="604" y="165" textAnchor="middle" fontSize="11" fontWeight="600" fill="#18261E">Itinerary Planner</text>
            <text x="604" y="181" textAnchor="middle" fontSize="9" fill="#687A70">Zones + Free vs Paid</text>

            {/* Agent 6 */}
            <rect x="704" y="123" width="138" height="74" rx="12" fill="#FBF5E8" stroke="#9A6324" />
            <text x="773" y="147" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#9A6324">Agent 6</text>
            <text x="773" y="165" textAnchor="middle" fontSize="11" fontWeight="600" fill="#18261E">Budget Optimizer</text>
            <text x="773" y="181" textAnchor="middle" fontSize="9" fill="#6E4618">Hard-Cap Enforcer</text>

            {/* Agent 7 */}
            <rect x="876" y="123" width="144" height="74" rx="12" fill="#1E3F32" stroke="#1E3F32" />
            <text x="948" y="147" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#CFE2D5">Agent 7</text>
            <text x="948" y="165" textAnchor="middle" fontSize="11" fontWeight="600" fill="#FBF9F4">Final Synthesis</text>
            <text x="948" y="181" textAnchor="middle" fontSize="9" fill="#E2ECE4">Validated Plan + Map</text>

            {/* Connectors */}
            <line x1="136" y1="160" x2="164" y2="160" stroke="#687A70" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <path d="M 302 146 L 322 146 L 322 57 L 340 57" fill="none" stroke="#687A70" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <line x1="302" y1="160" x2="340" y2="160" stroke="#687A70" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <path d="M 302 174 L 322 174 L 322 263 L 340 263" fill="none" stroke="#687A70" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <path d="M 496 57 L 516 57 L 516 146 L 534 146" fill="none" stroke="#687A70" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <line x1="496" y1="160" x2="534" y2="160" stroke="#687A70" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <path d="M 496 263 L 516 263 L 516 174 L 534 174" fill="none" stroke="#687A70" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <line x1="672" y1="160" x2="702" y2="160" stroke="#687A70" strokeWidth="1.5" markerEnd="url(#arrow)" />
            <line x1="842" y1="160" x2="874" y2="160" stroke="#687A70" strokeWidth="1.5" markerEnd="url(#arrow)" />
          </svg>
        </div>

        {/* Shared state overview row */}
        <div className="mt-7 pt-6 border-t border-[#DFE5DD] grid grid-cols-1 sm:grid-cols-3 gap-7 text-sm">
          <div>
            <p className="font-semibold text-[#18261E]">Global Orchestration</p>
            <p className="text-xs text-[#687A70] mt-1.5 leading-relaxed">
              Agent 1 geocodes origin &amp; destination and pre-allocates 7 budget categories. Agents 2, 3 &amp; 4 run concurrently, feeding Agent 5 (Itinerary), Agent 6 (Hard-Cap Optimizer), and Agent 7 synthesis.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#18261E]">Hard-Budget Integrity</p>
            <p className="text-xs text-[#687A70] mt-1.5 leading-relaxed">
              The optimizer swaps domestic flights to train/bus, consolidates rooms, and trims optional paid activities realistically. When costs still exceed the cap, it flags infeasibility honestly.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#18261E]">Security Boundaries</p>
            <p className="text-xs text-[#687A70] mt-1.5 leading-relaxed">
              API credentials remain exclusively on the backend in environment variables. Input bounds and external source URLs are validated before rendering.
            </p>
          </div>
        </div>
      </section>

      {/* Copyable Python Starter Files */}
      <section className="bg-white border border-[#DFE5DD] rounded-2xl overflow-hidden tm-shadow">
        <div className="px-6 py-4 border-b border-[#DFE5DD] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#EDF2ED] rounded-xl overflow-x-auto">
            {CODE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedCode(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                  selectedCode === tab.id
                    ? 'bg-white text-[#18261E] border border-[#DFE5DD]'
                    : 'text-[#44574C] hover:text-[#18261E]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#18261E] bg-[#EDF2ED] hover:bg-[#E2ECE4] rounded-xl cursor-pointer shrink-0 self-start sm:self-auto transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#1E6041]" strokeWidth={1.75} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <pre className="p-6 text-xs sm:text-[13px] font-mono leading-relaxed text-[#18261E] bg-[#FBF9F4] overflow-x-auto">
          <code>{activeSnippet.content}</code>
        </pre>
      </section>
    </div>
  );
};
