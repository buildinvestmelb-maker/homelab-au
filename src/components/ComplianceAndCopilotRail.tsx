import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Send,
  ShieldAlert,
  Terminal,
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
  overlookingAlerts: number;
  messages: AiChatMessage[];
  aiBusy: boolean;
  aiError: string | null;
  aiNotice?: string | null;
  onAutoFixAll: () => void;
  onSendPrompt: (prompt: string) => void;
  onApplyProposedPatch: (messageId: string, patch: Partial<HomeDesignModel>) => void;
}

function CheckRow({ item }: { item: ComplianceCheckItem }) {
  const isPass = item.status === 'pass';
  const isAdv = item.status === 'advisory';
  const colorVar = isPass ? 'var(--studio-ok)' : isAdv ? 'var(--studio-warn)' : 'var(--studio-err)';
  const bgVar = isPass ? 'var(--studio-ok-bg)' : isAdv ? 'var(--studio-warn-bg)' : 'var(--studio-err-bg)';

  return (
    <li className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-canvas)] p-2.5 space-y-1 text-xs">
      <div className="flex items-start justify-between gap-2">
        <span className="font-medium text-[var(--studio-ink)] leading-snug">{item.title}</span>
        <span
          className="px-1.5 py-0.5 rounded-none border font-mono text-[10px] font-semibold shrink-0"
          style={{ color: colorVar, backgroundColor: bgVar, borderColor: colorVar }}
        >
          {isPass ? 'PASS' : isAdv ? 'ADVISORY' : 'FAIL'}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[11px] text-[var(--studio-ink-muted)]">
        <span>Actual: {item.measured}</span>
        <span>Rule: {item.required}</span>
      </div>
      <div className="text-[11px] font-mono text-[var(--studio-accent)]">{item.clauseRef}</div>
      {!isPass && (
        <div className="text-[11px] text-[var(--studio-ink-muted)] pt-0.5">{item.remediationHint}</div>
      )}
    </li>
  );
}

export function ComplianceAndCopilotRail({
  lot,
  estate,
  report,
  overlookingAlerts,
  messages,
  aiBusy,
  aiError,
  aiNotice,
  onAutoFixAll,
  onSendPrompt,
  onApplyProposedPatch,
}: ComplianceAndCopilotRailProps) {
  const [prompt, setPrompt] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const totalFailures = report.gate1FailCount + report.gate2FailCount + overlookingAlerts;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (aiBusy) return;
    const trimmed = prompt.trim();
    if (!trimmed) {
      setInputError('Enter a plain-English architectural brief or code question.');
      return;
    }
    if (!/[a-zA-Z0-9]/.test(trimmed)) {
      setInputError('Please include letters or numbers in your instruction.');
      return;
    }
    setInputError(null);
    onSendPrompt(trimmed);
    setPrompt('');
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Dual-Gate Compliance Panel */}
      <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--studio-ink)]">
              Dual-Gate Compliance
            </h2>
            <p className="text-[11px] text-[var(--studio-ink-muted)]">
              {estate.estateName} + {lot.state} Statutory Code
            </p>
          </div>
          <span
            className="px-2 py-0.5 rounded-none border text-[10px] font-mono font-semibold"
            style={{
              color: totalFailures === 0 ? 'var(--studio-ok)' : 'var(--studio-err)',
              backgroundColor: totalFailures === 0 ? 'var(--studio-ok-bg)' : 'var(--studio-err-bg)',
              borderColor: totalFailures === 0 ? 'var(--studio-ok)' : 'var(--studio-err)',
            }}
          >
            {totalFailures === 0 ? '100% PASS' : `${totalFailures} ALERT${totalFailures === 1 ? '' : 'S'}`}
          </span>
        </div>

        {overlookingAlerts > 0 && (
          <div
            className="rounded-none border px-2.5 py-2 text-[11px]"
            style={{
              borderColor: 'var(--studio-warn)',
              backgroundColor: 'var(--studio-warn-bg)',
              color: 'var(--studio-ink)',
            }}
          >
            <strong>ResCode Cl.54/55 Overlooking Alert:</strong> {overlookingAlerts} upper-floor
            window(s) within 9 m of side/rear title have sill &lt; 1,700 mm. Raise sill to 1,700 mm
            or click AI Auto-Fix.
          </div>
        )}

        {totalFailures > 0 && (
          <button
            type="button"
            onClick={onAutoFixAll}
            className="w-full min-h-[40px] rounded-none bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] text-[var(--studio-accent-ink)] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            AI Auto-Fix {totalFailures} Compliance Issue{totalFailures === 1 ? '' : 's'}
          </button>
        )}

        {/* Gate 1: Estate Developer / DAP */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-[var(--studio-ink)]">
              {report.gate1FailCount === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--studio-ok)]" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-[var(--studio-err)]" />
              )}
              Gate 1 · Estate DAP
            </span>
            <span
              className="font-mono"
              style={{ color: report.gate1FailCount === 0 ? 'var(--studio-ok)' : 'var(--studio-err)' }}
            >
              {report.gate1PassCount}/{report.gate1Checks.length}
            </span>
          </div>
          <ul className="space-y-1.5 max-h-[190px] overflow-y-auto pr-0.5">
            {report.gate1Checks.map((item) => (
              <CheckRow key={item.id} item={item} />
            ))}
          </ul>
        </div>

        {/* Gate 2: NCC 2022 + State Code */}
        <div className="space-y-1.5 pt-2 border-t border-[var(--studio-border)]">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-[var(--studio-ink)]">
              {report.gate2FailCount === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--studio-ok)]" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--studio-warn)]" />
              )}
              Gate 2 · NCC 2022 + {lot.state}
            </span>
            <span
              className="font-mono"
              style={{ color: report.gate2FailCount === 0 ? 'var(--studio-ok)' : 'var(--studio-warn)' }}
            >
              {report.gate2PassCount}/{report.gate2Checks.length}
            </span>
          </div>
          <ul className="space-y-1.5 max-h-[200px] overflow-y-auto pr-0.5">
            {report.gate2Checks.map((item) => (
              <CheckRow key={item.id} item={item} />
            ))}
          </ul>
        </div>
      </div>

      {/* Architectural AI Partner */}
      <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-[var(--studio-accent)]" />
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--studio-ink)]">
              AI Studio Partner
            </h3>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-[0.04em] text-[var(--studio-ink-soft)]">
            Code-Grounded
          </span>
        </div>

        <div className="space-y-2 max-h-[190px] overflow-y-auto pr-0.5">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-none p-2.5 text-xs leading-relaxed whitespace-pre-line ${
                m.role === 'user'
                  ? 'bg-[var(--studio-surface-2)] border border-[var(--studio-border-strong)] text-[var(--studio-ink)] ml-4'
                  : 'bg-[var(--studio-canvas)] border border-[var(--studio-border)] text-[var(--studio-ink)]'
              }`}
            >
              <div>{m.content}</div>
              {m.proposedPatch && m.proposedActionLabel && (
                <button
                  type="button"
                  disabled={m.applied}
                  onClick={() => onApplyProposedPatch(m.id, m.proposedPatch!)}
                  className="mt-2 px-3 py-1 rounded-none bg-[var(--studio-accent)] disabled:opacity-60 text-[var(--studio-accent-ink)] font-semibold text-xs cursor-pointer"
                >
                  {m.applied ? 'Applied to Scene' : m.proposedActionLabel}
                </button>
              )}
            </div>
          ))}
        </div>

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
              className="px-2 py-1 rounded-none bg-[var(--studio-surface-2)] border border-[var(--studio-border)] hover:border-[var(--studio-accent)] text-[11px] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>

        {aiNotice && (
          <div
            role="status"
            className="rounded-none border px-2.5 py-2 text-xs"
            style={{
              borderColor: 'var(--studio-warn)',
              backgroundColor: 'var(--studio-warn-bg)',
              color: 'var(--studio-ink)',
            }}
          >
            {aiNotice}
          </div>
        )}

        {(inputError || aiError) && (
          <div
            role="alert"
            className="rounded-none border px-2.5 py-2 text-xs"
            style={{ borderColor: 'var(--studio-err)', backgroundColor: 'var(--studio-err-bg)', color: 'var(--studio-err)' }}
          >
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
            placeholder="Ask about estate covenants, setbacks, or layouts..."
            aria-label="AI Design Co-Pilot prompt"
            className="flex-1 min-w-0 rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2 text-xs text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-soft)] focus:border-[var(--studio-accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={aiBusy}
            aria-label="Send prompt to AI Co-Pilot"
            className="min-w-[42px] min-h-[38px] rounded-none bg-[var(--studio-ink)] hover:opacity-90 disabled:opacity-60 text-[var(--studio-bg)] flex items-center justify-center cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
