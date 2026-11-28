import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Send,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type {
  AiChatMessage,
  ComplianceCheckItem,
  ComplianceReport,
  EstateGuidelineProfile,
  HomeDesignModel,
  LotGeometry,
} from '../types/homeDesign';

interface ComplianceAndCopilotRailProps {
  lot: LotGeometry;
  estate: EstateGuidelineProfile;
  report: ComplianceReport;
  messages: AiChatMessage[];
  aiBusy: boolean;
  aiError: string | null;
  onAutoFixAll: () => void;
  onSendPrompt: (prompt: string) => void;
  onApplyProposedPatch: (messageId: string, patch: Partial<HomeDesignModel>) => void;
}

function CheckRow({ item }: { item: ComplianceCheckItem }) {
  const isPass = item.status === 'pass';
  const isAdv = item.status === 'advisory';
  return (
    <li className="rounded-lg border border-slate-800 bg-[#0b0f17] p-2.5 space-y-1 text-xs">
      <div className="flex items-start justify-between gap-2">
        <span className="font-medium text-slate-100 leading-snug">{item.title}</span>
        <span
          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold shrink-0 ${
            isPass
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : isAdv
                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                : 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
          }`}
        >
          {isPass ? 'PASS' : isAdv ? 'ADVISORY' : 'FAIL'}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-400">
        <span>Actual: {item.measured}</span>
        <span>Rule: {item.required}</span>
      </div>
      <div className="text-[11px] text-sky-400/90 font-mono">{item.clauseRef}</div>
      {!isPass && (
        <div className="text-[11px] text-amber-200/90 pt-0.5">{item.remediationHint}</div>
      )}
    </li>
  );
}

export function ComplianceAndCopilotRail({
  lot,
  estate,
  report,
  messages,
  aiBusy,
  aiError,
  onAutoFixAll,
  onSendPrompt,
  onApplyProposedPatch,
}: ComplianceAndCopilotRailProps) {
  const [prompt, setPrompt] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const totalFailures = report.gate1FailCount + report.gate2FailCount;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (aiBusy) return;
    const trimmed = prompt.trim();
    if (!trimmed) {
      setInputError('Enter a plain-English instruction for the AI Co-Pilot.');
      return;
    }
    if (!/[a-zA-Z0-9]/.test(trimmed)) {
      setInputError('Please include letters or numbers in your design instruction.');
      return;
    }
    setInputError(null);
    onSendPrompt(trimmed);
    setPrompt('');
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Dual-Gate Compliance HUD */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Dual-Gate Compliance Engine
            </h2>
            <p className="text-[11px] text-slate-400">
              Deterministic rules · {estate.estateName} + {lot.state}
            </p>
          </div>
          <span
            className={`px-2 py-1 rounded-full text-xs font-mono font-semibold ${
              report.readyForSubmission
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
            }`}
          >
            {report.readyForSubmission ? '100% PASS' : `${totalFailures} ALERT${totalFailures === 1 ? '' : 'S'}`}
          </span>
        </div>

        {totalFailures > 0 && (
          <button
            type="button"
            onClick={onAutoFixAll}
            className="w-full min-h-[42px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Wrench className="w-4 h-4" />
            AI Auto-Fix All {totalFailures} Code Violation{totalFailures === 1 ? '' : 's'}
          </button>
        )}

        {/* Gate 1: Estate Developer / DAP */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-white">
              {report.gate1FailCount === 0 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-400" />
              )}
              Gate 1 · Estate DAP Guidelines
            </span>
            <span
              className={`font-mono ${
                report.gate1FailCount === 0 ? 'text-emerald-400' : 'text-rose-300'
              }`}
            >
              {report.gate1PassCount}/{report.gate1Checks.length}
            </span>
          </div>
          <ul className="space-y-1.5 max-h-[210px] overflow-y-auto pr-0.5">
            {report.gate1Checks.map((item) => (
              <CheckRow key={item.id} item={item} />
            ))}
          </ul>
        </div>

        {/* Gate 2: Statutory NCC 2022 + 8-State Siting */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-white">
              {report.gate2FailCount === 0 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400" />
              )}
              Gate 2 · NCC 2022 + {lot.state} Code
            </span>
            <span
              className={`font-mono ${
                report.gate2FailCount === 0 ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {report.gate2PassCount}/{report.gate2Checks.length}
            </span>
          </div>
          <ul className="space-y-1.5 max-h-[220px] overflow-y-auto pr-0.5">
            {report.gate2Checks.map((item) => (
              <CheckRow key={item.id} item={item} />
            ))}
          </ul>
        </div>
      </div>

      {/* AI Design & Restriction Co-Pilot */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-sky-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
              AI Design Co-Pilot
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-400">Code-Grounded</span>
        </div>

        <div className="space-y-2 max-h-[210px] overflow-y-auto pr-0.5">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg p-2.5 text-xs leading-relaxed whitespace-pre-line ${
                m.role === 'user'
                  ? 'bg-sky-500/15 border border-sky-500/30 text-sky-100 ml-4'
                  : 'bg-[#0b0f17] border border-slate-800 text-slate-200'
              }`}
            >
              <div>{m.content}</div>
              {m.proposedPatch && m.proposedActionLabel && (
                <button
                  type="button"
                  disabled={m.applied}
                  onClick={() => onApplyProposedPatch(m.id, m.proposedPatch!)}
                  className="mt-2 px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 disabled:bg-emerald-900/40 disabled:text-emerald-300 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  {m.applied ? 'Applied to Design' : m.proposedActionLabel}
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Quick Grounded Prompt Chips */}
        <div className="flex flex-wrap gap-1.5">
          {[
            'Explain estate restrictions',
            'Design a 4-bed single-storey home',
            'Convert to compliant 2-storey',
            'Fix all compliance issues',
          ].map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={aiBusy}
              onClick={() => onSendPrompt(chip)}
              className="px-2 py-1 rounded-md bg-[#0b0f17] border border-slate-800 hover:border-sky-500/50 text-[11px] text-slate-300 hover:text-sky-300 cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>

        {(inputError || aiError) && (
          <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-2 text-xs text-rose-200">
            {inputError || aiError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex gap-1.5">
          <input
            type="text"
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              if (inputError) setInputError(null);
            }}
            placeholder="Ask about estate rules or design layout..."
            aria-label="AI Design Co-Pilot prompt"
            className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={aiBusy}
            aria-label="Send prompt to AI Co-Pilot"
            className="min-w-[44px] min-h-[40px] rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 flex items-center justify-center cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
