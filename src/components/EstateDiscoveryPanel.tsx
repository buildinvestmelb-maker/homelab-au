import { useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  FileUp,
  MapPin,
  Search,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
} from 'lucide-react';
import { AUSTRALIAN_STATES, type AustralianState } from '../bridge/types';
import { ACTIVE_TRADING_ESTATES } from '../data/tradingEstates';
import { validatePositiveDimension } from '../engines/compliance/dualGateEngine';
import { parseEstateGuidelineText } from '../engines/guidelines/guidelineParser';
import { processCommercialFileImport } from '../engines/import/importEngine';
import type { EstateGuidelineProfile, LotGeometry } from '../types/homeDesign';

interface EstateDiscoveryPanelProps {
  lot: LotGeometry;
  activeEstate: EstateGuidelineProfile;
  onSelectEstate: (estate: EstateGuidelineProfile) => void;
  onUpdateEstateRules: (estate: EstateGuidelineProfile) => void;
  onChangeState: (state: AustralianState) => void;
}

export function EstateDiscoveryPanel({
  lot,
  activeEstate,
  onSelectEstate,
  onUpdateEstateRules,
  onChangeState,
}: EstateDiscoveryPanelProps) {
  const [filterState, setFilterState] = useState<AustralianState | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [showCustomParser, setShowCustomParser] = useState(false);
  const [customEstateName, setCustomEstateName] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [parseBusy, setParseBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = ACTIVE_TRADING_ESTATES.filter((e) => {
    if (filterState !== 'ALL' && e.state !== filterState) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      e.estateName.toLowerCase().includes(q) ||
      e.suburb.toLowerCase().includes(q) ||
      e.developer.toLowerCase().includes(q) ||
      e.lga.toLowerCase().includes(q) ||
      e.state.toLowerCase().includes(q)
    );
  });

  const handleUploadGuidelinePdf = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || parseBusy) return;
    setFeedback(null);
    setParseBusy(true);
    try {
      const res = await processCommercialFileImport(file, lot, 'guideline-pdf');
      if (res.extractedGuideline) {
        onSelectEstate(res.extractedGuideline);
        setFeedback({ type: 'ok', text: res.plainEnglishSummary });
      } else {
        setFeedback({
          type: 'err',
          text: 'Could not extract structured setback/covenant clauses from that file. Try pasting key guideline clauses below.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to parse that guideline PDF.',
      });
    } finally {
      setParseBusy(false);
    }
  };

  const handleParsePastedText = () => {
    setFeedback(null);
    if (!pastedText.trim() || !/[a-zA-Z0-9]/.test(pastedText)) {
      setFeedback({
        type: 'err',
        text: 'Please paste text containing estate setback, garage, site coverage, or roof rules before extracting.',
      });
      return;
    }
    const parsed = parseEstateGuidelineText(pastedText, {
      estateName: customEstateName.trim() || `${lot.state} Custom Trading Estate`,
      state: lot.state,
      sourceDocTitle: 'Pasted Estate Design Guidelines Extract',
      provenance: 'User-Edited Custom Rules',
    });
    onSelectEstate(parsed);
    setFeedback({
      type: 'ok',
      text: `Extracted ${parsed.rules.clauses.length} structured restrictions for "${parsed.estateName}" and bound them directly to the AI Co-Pilot and Dual-Gate checker.`,
    });
    setShowCustomParser(false);
  };

  const updateNumericRule = (
    field:
      | 'minFrontSetbackM'
      | 'maxGarageFrontagePct'
      | 'maxSiteCoveragePct'
      | 'minPrivateOpenSpaceSqm'
      | 'maxBuildingHeightM',
    raw: string,
    label: string,
    min: number,
    max: number,
    unit: string,
  ) => {
    const val = Number.parseFloat(raw);
    const err = validatePositiveDimension(val, label, min, max, unit);
    if (err) {
      setRuleError(err);
      return;
    }
    setRuleError(null);
    onUpdateEstateRules({
      ...activeEstate,
      provenance: 'User-Edited Custom Rules',
      rules: {
        ...activeEstate.rules,
        [field]: val,
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[var(--studio-ink)]">
            Active Trading Projects &amp; Estate Design Guidelines (All 8 States)
          </h2>
          <p className="text-xs text-[var(--studio-ink-muted)]">
            Select an actively trading Australian estate or upload an official DAP Guideline PDF to
            feed every covenant restriction straight into the drafting envelope &amp; AI partner.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={pdfInputRef}
            type="file"
            accept=".pdf"
            onChange={handleUploadGuidelinePdf}
            className="hidden"
            aria-label="Upload Official Estate Guideline PDF"
          />
          <button
            type="button"
            disabled={parseBusy}
            onClick={() => pdfInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-none bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] disabled:opacity-60 text-[var(--studio-accent-ink)] font-semibold text-xs cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
            {parseBusy ? 'Extracting PDF...' : 'Upload Estate Guideline PDF'}
          </button>
          <button
            type="button"
            onClick={() => setShowCustomParser((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] hover:bg-[var(--studio-surface-2)] text-[var(--studio-ink)] text-xs font-medium cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-[var(--studio-accent)]" />
            Paste Covenant Clauses
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className="rounded-none border px-3 py-2.5 text-xs"
          style={{
            borderColor: feedback.type === 'err' ? 'var(--studio-err)' : 'var(--studio-ok)',
            backgroundColor: feedback.type === 'err' ? 'var(--studio-err-bg)' : 'var(--studio-ok-bg)',
            color: feedback.type === 'err' ? 'var(--studio-err)' : 'var(--studio-ok)',
          }}
        >
          {feedback.text}
        </div>
      )}

      {showCustomParser && (
        <div className="rounded-none border border-[var(--studio-accent)] bg-[var(--studio-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[var(--studio-ink)]">
              Extract Design Restrictions from Covenant / DAP Text
            </h3>
            <span className="text-xs font-mono text-[var(--studio-accent)]">Rulebook Parser</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={customEstateName}
              onChange={(e) => setCustomEstateName(e.target.value)}
              placeholder="Estate / Project Name (e.g. Minta Berwick VIC)"
              className="rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2 text-xs text-[var(--studio-ink)]"
            />
            <select
              value={lot.state}
              onChange={(e) => onChangeState(e.target.value as AustralianState)}
              aria-label="Jurisdiction State for Custom Guidelines"
              className="rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2 text-xs text-[var(--studio-ink)]"
            >
              {AUSTRALIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st} Statutory Siting Regime
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={4}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder="Paste estate rules here, e.g.: Minimum 4.5 m front setback, 1.0 m side setback, garage max 40% of lot frontage and set back 900 mm behind front facade, site coverage max 55%, private open space 45 m2, dark roofs prohibited..."
            className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2 text-xs text-[var(--studio-ink)]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomParser(false)}
              className="px-3 py-1.5 rounded-none border border-[var(--studio-border)] text-xs text-[var(--studio-ink-muted)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleParsePastedText}
              className="px-4 py-1.5 rounded-none bg-[var(--studio-accent)] text-[var(--studio-accent-ink)] font-semibold text-xs cursor-pointer"
            >
              Extract &amp; Bind to AI Model
            </button>
          </div>
        </div>
      )}

      {/* Search & 8-State Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[var(--studio-ink-soft)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search trading estates by name, suburb, developer, or LGA..."
            className="w-full pl-9 pr-3 py-2 rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-xs text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-soft)] focus:border-[var(--studio-accent)] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {(['ALL', ...AUSTRALIAN_STATES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterState(st)}
              className={`px-2.5 py-1.5 rounded-none text-xs font-mono cursor-pointer border ${
                filterState === st
                  ? 'border-[var(--studio-ink)] bg-[var(--studio-ink)] text-[var(--studio-bg)] font-semibold'
                  : 'bg-[var(--studio-surface)] border-[var(--studio-border)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Trading Estate Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map((est) => {
          const selected = est.id === activeEstate.id;
          return (
            <div
              key={est.id}
              className={`rounded-none border p-4 flex flex-col justify-between gap-3 ${
                selected
                  ? 'border-[var(--studio-accent)] bg-[var(--studio-surface)]'
                  : 'border-[var(--studio-border)] bg-[var(--studio-surface)]'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface-2)] text-[var(--studio-ink)] font-mono text-[11px] font-semibold">
                    {est.state}
                  </span>
                  <span className="text-[11px] font-mono" style={{ color: 'var(--studio-ok)' }}>
                    {est.tradingStatus}
                  </span>
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold text-[var(--studio-ink)]">{est.estateName}</h3>
                  <p className="text-xs text-[var(--studio-ink-muted)] flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3 shrink-0" />
                    {est.suburb} · {est.developer}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono text-[var(--studio-ink-muted)] pt-1">
                  <div className="px-2 py-1 rounded-none bg-[var(--studio-surface-2)]">
                    Front &gt;= {est.rules.minFrontSetbackM.toFixed(1)} m
                  </div>
                  <div className="px-2 py-1 rounded-none bg-[var(--studio-surface-2)]">
                    Garage &lt;= {est.rules.maxGarageFrontagePct}%
                  </div>
                  <div className="px-2 py-1 rounded-none bg-[var(--studio-surface-2)]">
                    Cover &lt;= {est.rules.maxSiteCoveragePct}%
                  </div>
                  <div className="px-2 py-1 rounded-none bg-[var(--studio-surface-2)]">
                    {est.rules.prohibitDarkRoof ? 'Light Roof Only' : `Pitch >= ${est.rules.minRoofPitchDeg}°`}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectEstate(est)}
                className={`w-full min-h-[40px] rounded-none text-xs font-semibold cursor-pointer ${
                  selected
                    ? 'border border-[var(--studio-ok)] text-[var(--studio-ok)] bg-[var(--studio-ok-bg)]'
                    : 'bg-[var(--studio-ink)] hover:opacity-90 text-[var(--studio-bg)]'
                }`}
              >
                {selected ? 'Active in Studio & AI Model' : 'Load Guidelines into Studio'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Active Estate Rulebook & Validated Overrides */}
      <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--studio-border)] pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[var(--studio-accent)]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[var(--studio-ink)]">
                Active Rulebook: {activeEstate.estateName} ({activeEstate.state})
              </h3>
              <p className="text-xs text-[var(--studio-ink-muted)]">
                Provenance: <span className="font-medium text-[var(--studio-ink)]">{activeEstate.provenance}</span> ·{' '}
                {activeEstate.sourceDocTitle} (Verified {activeEstate.lastVerified})
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-mono" style={{ color: 'var(--studio-ok)' }}>
            <ShieldCheck className="w-4 h-4" />
            Bound to AI Partner
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[var(--studio-ink-muted)]">Min Front Setback (m)</span>
            <input
              type="number"
              step={0.1}
              min={1.5}
              max={15}
              value={activeEstate.rules.minFrontSetbackM}
              onChange={(e) =>
                updateNumericRule('minFrontSetbackM', e.target.value, 'Min front setback', 1.5, 15, 'm')
              }
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-2.5 py-2 text-[var(--studio-ink)] font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--studio-ink-muted)]">Max Garage Frontage (%)</span>
            <input
              type="number"
              step={1}
              min={25}
              max={65}
              value={activeEstate.rules.maxGarageFrontagePct}
              onChange={(e) =>
                updateNumericRule('maxGarageFrontagePct', e.target.value, 'Max garage frontage', 25, 65, '%')
              }
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-2.5 py-2 text-[var(--studio-ink)] font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--studio-ink-muted)]">Max Site Coverage (%)</span>
            <input
              type="number"
              step={1}
              min={30}
              max={85}
              value={activeEstate.rules.maxSiteCoveragePct}
              onChange={(e) =>
                updateNumericRule('maxSiteCoveragePct', e.target.value, 'Max site coverage', 30, 85, '%')
              }
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-2.5 py-2 text-[var(--studio-ink)] font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--studio-ink-muted)]">Min Private Open Space (m²)</span>
            <input
              type="number"
              step={1}
              min={15}
              max={200}
              value={activeEstate.rules.minPrivateOpenSpaceSqm}
              onChange={(e) =>
                updateNumericRule('minPrivateOpenSpaceSqm', e.target.value, 'Min Private Open Space', 15, 200, 'm²')
              }
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-2.5 py-2 text-[var(--studio-ink)] font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--studio-ink-muted)]">Max Height Limit (m)</span>
            <input
              type="number"
              step={0.5}
              min={5}
              max={12}
              value={activeEstate.rules.maxBuildingHeightM}
              onChange={(e) =>
                updateNumericRule('maxBuildingHeightM', e.target.value, 'Max building height', 5, 12, 'm')
              }
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-2.5 py-2 text-[var(--studio-ink)] font-mono"
            />
          </label>
        </div>

        {ruleError && (
          <div
            role="alert"
            className="rounded-none border px-3 py-2 text-xs"
            style={{ borderColor: 'var(--studio-err)', backgroundColor: 'var(--studio-err-bg)', color: 'var(--studio-err)' }}
          >
            {ruleError}
          </div>
        )}

        <div className="space-y-2">
          <div className="font-mono text-[11px] uppercase tracking-[0.06em] font-semibold text-[var(--studio-ink)]">
            Cited Estate DAP Clauses
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {activeEstate.rules.clauses.map((c) => (
              <div
                key={c.code}
                className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface-2)] p-2.5 text-xs space-y-0.5"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--studio-accent)] shrink-0" />
                  <span className="font-mono text-[var(--studio-accent)] font-semibold">{c.code}</span>
                  <span className="font-semibold text-[var(--studio-ink)]">{c.title}</span>
                </div>
                <p className="text-[var(--studio-ink-muted)] pl-5">{c.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
