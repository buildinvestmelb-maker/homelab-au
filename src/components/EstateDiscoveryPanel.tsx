import { useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  FileUp,
  MapPin,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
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
      {/* Header + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">
            Active Trading Projects &amp; Estate Design Guidelines (All 8 States)
          </h2>
          <p className="text-xs text-slate-400">
            Select a live Australian trading estate or upload an official DAP Guideline PDF to feed
            every covenant restriction directly into the AI model.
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
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
            {parseBusy ? 'Extracting PDF...' : 'Upload Estate Guideline PDF'}
          </button>
          <button
            type="button"
            onClick={() => setShowCustomParser((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-medium cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-sky-400" />
            Paste Covenant Clauses
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-lg border px-3 py-2.5 text-xs ${
            feedback.type === 'err'
              ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Optional Paste Covenant Extractor */}
      {showCustomParser && (
        <div className="rounded-xl border border-sky-500/40 bg-[#111827] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Extract Design Restrictions from Covenant / DAP Text
            </h3>
            <span className="text-xs font-mono text-sky-400">AI Rulebook Parser</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={customEstateName}
              onChange={(e) => setCustomEstateName(e.target.value)}
              placeholder="Estate / Project Name (e.g. Minta Berwick VIC)"
              className="rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <select
              value={lot.state}
              onChange={(e) => onChangeState(e.target.value as AustralianState)}
              aria-label="Jurisdiction State for Custom Guidelines"
              className="rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-xs text-white"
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
            placeholder="Paste estate rules here, e.g.: Minimum 4.5m front setback, 1.0m side setback, garage max 40% of lot frontage and set back 900mm behind front facade, site coverage max 55%, private open space 45 m2, dark roofs prohibited, min 22 degree roof pitch..."
            className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomParser(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleParsePastedText}
              className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Extract &amp; Bind to AI Model
            </button>
          </div>
        </div>
      )}

      {/* Search & 8-State Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search trading estates by name, suburb, developer, or LGA..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-800 bg-[#111827] text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {(['ALL', ...AUSTRALIAN_STATES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterState(st)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono cursor-pointer transition ${
                filterState === st
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'bg-[#111827] border border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Active Trading Estate Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map((est) => {
          const selected = est.id === activeEstate.id;
          return (
            <div
              key={est.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition ${
                selected
                  ? 'border-sky-500 bg-sky-950/20 shadow-md shadow-sky-950/30'
                  : 'border-slate-800 bg-[#111827] hover:border-slate-700'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-sky-300 font-mono text-[11px] font-semibold">
                    {est.state}
                  </span>
                  <span className="text-[11px] text-emerald-400 font-medium">
                    {est.tradingStatus}
                  </span>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">{est.estateName}</h3>
                  <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3 shrink-0" />
                    {est.suburb} · {est.developer}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono text-slate-300 pt-1">
                  <div className="px-2 py-1 rounded bg-[#0b0f17] border border-slate-800">
                    Front &gt;= {est.rules.minFrontSetbackM.toFixed(1)}m
                  </div>
                  <div className="px-2 py-1 rounded bg-[#0b0f17] border border-slate-800">
                    Garage &lt;= {est.rules.maxGarageFrontagePct}%
                  </div>
                  <div className="px-2 py-1 rounded bg-[#0b0f17] border border-slate-800">
                    Cover &lt;= {est.rules.maxSiteCoveragePct}%
                  </div>
                  <div className="px-2 py-1 rounded bg-[#0b0f17] border border-slate-800">
                    {est.rules.prohibitDarkRoof ? 'Light Roof Only' : `Pitch >= ${est.rules.minRoofPitchDeg}°`}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectEstate(est)}
                className={`w-full min-h-[40px] rounded-lg text-xs font-semibold transition cursor-pointer ${
                  selected
                    ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-300'
                    : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                }`}
              >
                {selected ? 'Active in Studio & AI Model' : 'Load Guidelines into Studio'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Active Estate Rulebook & Manual Override Editor */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-white">
                Active Rulebook: {activeEstate.estateName} ({activeEstate.state})
              </h3>
              <p className="text-xs text-slate-400">
                Provenance: <span className="text-sky-300">{activeEstate.provenance}</span> ·{' '}
                {activeEstate.sourceDocTitle} (Verified {activeEstate.lastVerified})
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-mono">
            <ShieldCheck className="w-4 h-4" />
            Bound to AI Co-Pilot
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-slate-400">Min Front Setback (m)</span>
            <input
              type="number"
              step={0.1}
              min={1.5}
              max={15}
              value={activeEstate.rules.minFrontSetbackM}
              onChange={(e) =>
                updateNumericRule('minFrontSetbackM', e.target.value, 'Min front setback', 1.5, 15, 'm')
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-2 text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Max Garage Frontage (%)</span>
            <input
              type="number"
              step={1}
              min={25}
              max={65}
              value={activeEstate.rules.maxGarageFrontagePct}
              onChange={(e) =>
                updateNumericRule('maxGarageFrontagePct', e.target.value, 'Max garage frontage', 25, 65, '%')
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-2 text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Max Site Coverage (%)</span>
            <input
              type="number"
              step={1}
              min={30}
              max={85}
              value={activeEstate.rules.maxSiteCoveragePct}
              onChange={(e) =>
                updateNumericRule('maxSiteCoveragePct', e.target.value, 'Max site coverage', 30, 85, '%')
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-2 text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Min Private Open Space (m²)</span>
            <input
              type="number"
              step={1}
              min={15}
              max={200}
              value={activeEstate.rules.minPrivateOpenSpaceSqm}
              onChange={(e) =>
                updateNumericRule('minPrivateOpenSpaceSqm', e.target.value, 'Min Private Open Space', 15, 200, 'm²')
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-2 text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Max Height Limit (m)</span>
            <input
              type="number"
              step={0.5}
              min={5}
              max={12}
              value={activeEstate.rules.maxBuildingHeightM}
              onChange={(e) =>
                updateNumericRule('maxBuildingHeightM', e.target.value, 'Max building height', 5, 12, 'm')
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-2 text-white font-mono"
            />
          </label>
        </div>

        {ruleError && (
          <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {ruleError}
          </div>
        )}

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-300">Cited Estate DAP Clauses</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {activeEstate.rules.clauses.map((c) => (
              <div
                key={c.code}
                className="rounded-lg border border-slate-800 bg-[#0b0f17] p-2.5 text-xs space-y-0.5"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="font-mono text-sky-300">{c.code}</span>
                  <span className="font-semibold text-white">{c.title}</span>
                </div>
                <p className="text-slate-400 pl-5">{c.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
