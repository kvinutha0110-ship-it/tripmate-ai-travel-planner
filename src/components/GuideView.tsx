import React, { useState } from 'react';
import { FOUR_DAY_PLAN, TEST_CASES } from '../data/blueprint';

export const GuideView: React.FC = () => {
  const [activeDay, setActiveDay] = useState(0);
  const phase = FOUR_DAY_PLAN[activeDay];

  return (
    <div className="space-y-8">
      <section className="bg-white border border-[#DFE5DD] rounded-2xl p-7 sm:p-9 space-y-6 tm-shadow">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#DFE5DD]">
          <div>
            <p className="text-xs font-medium text-[#5E836D] mb-2">Implementation Guide</p>
            <h1 className="font-display text-2xl sm:text-3xl font-medium text-[#18261E] tracking-tight">
              4-Day Team Implementation Guide
            </h1>
            <p className="text-sm text-[#44574C] mt-1.5">
              Beginner-friendly MVP roadmap split across 5 team members for the Python, FastAPI, Groq, LangGraph &amp; PostgreSQL deliverable.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#EDF2ED] rounded-xl shrink-0">
            {FOUR_DAY_PLAN.map((d, idx) => (
              <button
                key={d.day}
                type="button"
                onClick={() => setActiveDay(idx)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                  activeDay === idx
                    ? 'bg-white text-[#18261E] border border-[#DFE5DD]'
                    : 'text-[#44574C] hover:text-[#18261E]'
                }`}
              >
                {d.day}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h2 className="font-display text-xl font-medium text-[#18261E]">
            {phase.day}: {phase.title}
          </h2>
          <p className="text-sm text-[#44574C] mt-1.5">{phase.goal}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DFE5DD] text-xs font-medium text-[#687A70]">
                <th className="py-3 pr-4">Team Role</th>
                <th className="py-3 px-4">Assigned Task</th>
                <th className="py-3 pl-4">Deliverable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2ED] text-sm">
              {phase.tasks.map((row) => (
                <tr key={row.owner} className="hover:bg-[#FBF9F4] transition-colors">
                  <td className="py-3.5 pr-4 font-medium text-[#18261E] whitespace-nowrap">
                    {row.owner}
                  </td>
                  <td className="py-3.5 px-4 text-[#44574C]">{row.task}</td>
                  <td className="py-3.5 pl-4 font-mono text-xs text-[#1E3F32] whitespace-nowrap">
                    {row.deliverable}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="pt-4 border-t border-[#DFE5DD]">
          <p className="text-xs font-semibold text-[#18261E] mb-2">
            Commands to run on {phase.day}
          </p>
          <pre className="rounded-xl bg-[#FBF9F4] border border-[#DFE5DD] p-4 text-xs font-mono text-[#18261E] overflow-x-auto leading-relaxed">
            <code>{phase.commands.join('\n')}</code>
          </pre>
        </div>
      </section>

      {/* Testing Matrix */}
      <section className="bg-white border border-[#DFE5DD] rounded-2xl p-7 sm:p-9 space-y-5 tm-shadow">
        <div>
          <h2 className="font-display text-xl font-medium text-[#18261E]">
            Verification &amp; Testing Matrix
          </h2>
          <p className="text-sm text-[#687A70] mt-1">
            Run these five scenarios on both this live web app and your Python MVP before the final demo.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DFE5DD] text-xs font-medium text-[#687A70]">
                <th className="py-3 pr-4">ID</th>
                <th className="py-3 px-4">Scenario</th>
                <th className="py-3 px-4">Test Input</th>
                <th className="py-3 pl-4">Expected Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2ED] text-sm">
              {TEST_CASES.map((tc) => (
                <tr key={tc.id} className="hover:bg-[#FBF9F4] transition-colors">
                  <td className="py-3.5 pr-4 font-mono text-xs font-semibold text-[#1E3F32] whitespace-nowrap">
                    {tc.id}
                  </td>
                  <td className="py-3.5 px-4 font-medium text-[#18261E]">{tc.scenario}</td>
                  <td className="py-3.5 px-4 text-xs text-[#44574C]">{tc.input}</td>
                  <td className="py-3.5 pl-4 text-xs text-[#44574C]">{tc.checks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
