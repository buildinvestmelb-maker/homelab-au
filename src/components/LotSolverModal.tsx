import { CheckCircle2, Compass, Layers, SlidersHorizontal, X } from 'lucide-react';
import type { GenerativeLotOption } from '../engines/cad/generativeLotSolver';
import type { EstateGuidelineProfile, LotGeometry } from '../types/homeDesign';

interface LotSolverModalProps {
  lot: LotGeometry;
  estate: EstateGuidelineProfile;
  options: GenerativeLotOption[];
  onApplyOption: (opt: GenerativeLotOption) => void;
  onClose: () => void;
}

function MiniPlanPreview({
  lot,
  opt,
}: {
  lot: LotGeometry;
  opt: GenerativeLotOption;
}) {
  const vbW = 190;
  const vbH = 140;
  const pad = 12;
  const scale = Math.min((vbW - pad * 2) / lot.widthM, (vbH - pad * 2) / lot.depthM);
  const lw = lot.widthM * scale;
  const lh = lot.depthM * scale;
  const ox = (vbW - lw) / 2;
  const oy = (vbH - lh) / 2;

  const gWalls = opt.scene.walls.filter((w) => w.level === 1);
  const gSpaces = opt.scene.spaces.filter((s) => s.level === 1);

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      className="w-full h-36 rounded-none border border-[var(--studio-border)] bg-[var(--studio-bg)] drafting-paper-grid"
      role="img"
      aria-label={`Floor plan schematic for Option ${opt.optionLetter}`}
    >
      {/* Lot polygon */}
      <rect
        x={ox}
        y={oy}
        width={lw}
        height={lh}
        fill="var(--studio-surface)"
        stroke="var(--studio-ink)"
        strokeWidth={1}
      />
      {/* Governing Setback Cage */}
      <rect
        x={ox + opt.report.governingSideSetbackM * scale}
        y={oy + opt.report.governingRearSetbackM * scale}
        width={Math.max(4, (lot.widthM - opt.report.governingSideSetbackM * 2) * scale)}
        height={Math.max(
          4,
          (lot.depthM - opt.report.governingFrontSetbackM - opt.report.governingRearSetbackM) * scale,
        )}
        fill="none"
        stroke="var(--studio-accent)"
        strokeWidth={0.75}
        strokeDasharray="3 2"
      />
      {/* Room Zones */}
      {gSpaces.map((sp) => (
        <rect
          key={sp.id}
          x={ox + sp.x * scale}
          y={oy + sp.y * scale}
          width={sp.widthM * scale}
          height={sp.depthM * scale}
          fill={
            sp.floorFinish === 'deck'
              ? 'rgba(245,165,36,0.14)'
              : sp.category === 'living' || sp.category === 'kitchen'
                ? 'rgba(161,161,170,0.16)'
                : sp.category === 'garage'
                  ? 'rgba(113,113,122,0.18)'
                  : 'rgba(161,161,170,0.10)'
          }
        />
      ))}
      {/* Drawn Walls */}
      {gWalls.map((w) => (
        <line
          key={w.id}
          x1={ox + w.x1 * scale}
          y1={oy + w.y1 * scale}
          x2={ox + w.x2 * scale}
          y2={oy + w.y2 * scale}
          stroke={w.wallType === 'party-fire-frl60' ? 'var(--studio-err)' : 'var(--studio-ink)'}
          strokeWidth={w.wallType === 'internal-stud' ? 0.9 : 1.7}
          strokeLinecap="square"
        />
      ))}
    </svg>
  );
}

export function LotSolverModal({
  lot,
  estate,
  options,
  onApplyOption,
  onClose,
}: LotSolverModalProps) {
  return (
    <div
      className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Generative 3-Option Lot & Feasibility Solver"
    >
      <div className="w-full max-w-5xl rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[var(--studio-border)] bg-[var(--studio-surface-2)]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-none bg-[var(--studio-ink)] text-[var(--studio-bg)] flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[var(--studio-ink)]">
                Generative Lot Solver · 3 Code-Screened Architectural Options
              </h2>
              <p className="text-xs text-[var(--studio-ink-muted)] font-mono">
                {estate.estateName} ({lot.state}) · {lot.widthM.toFixed(1)} m × {lot.depthM.toFixed(1)} m (
                {Math.round(lot.widthM * lot.depthM)} m²) · {lot.balRating} · Carved inside ResCode B17 + DAP
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lot solver"
            className="p-2 rounded-none border border-[var(--studio-border)] text-[var(--studio-ink)] hover:bg-[var(--studio-surface)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Architectural Options Grid */}
        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          {options.map((opt) => (
            <div
              key={opt.id}
              className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 flex flex-col justify-between gap-3 hover:border-[var(--studio-accent)] transition"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none bg-[var(--studio-surface-2)] border border-[var(--studio-border)] font-mono text-[10px] font-bold text-[var(--studio-accent)]">
                      OPTION {opt.optionLetter} · {opt.strategyBadge.toUpperCase()}
                    </span>
                    <h3 className="font-display text-sm font-bold text-[var(--studio-ink)] mt-1.5">
                      {opt.title}
                    </h3>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-none border text-[10px] font-mono font-semibold ${
                      opt.report.readyForSubmission
                        ? 'border-[var(--studio-ok)] bg-[var(--studio-ok-bg)] text-[var(--studio-ok)]'
                        : 'border-[var(--studio-warn)] bg-[var(--studio-warn-bg)] text-[var(--studio-warn)]'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {opt.report.readyForSubmission
                      ? '100% PASS'
                      : `${opt.report.gate1FailCount + opt.report.gate2FailCount} ALERT`}
                  </span>
                </div>

                {/* Live SVG Vector Schematic of Actual Generated Walls */}
                <MiniPlanPreview lot={lot} opt={opt} />

                <p className="text-xs text-[var(--studio-ink-muted)] leading-relaxed">
                  {opt.summary}
                </p>

                {/* Key Architectural & Feasibility Metrics */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--studio-border)] text-[11px] font-mono">
                  <div>
                    <span className="text-[var(--studio-ink-muted)] block text-[10px]">GFA / SQUARES</span>
                    <span className="font-semibold text-[var(--studio-ink)]">
                      {opt.metrics.totalGfaSqm} m² ({opt.metrics.australianSquares} sq)
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--studio-ink-muted)] block text-[10px]">SITE COVERAGE</span>
                    <span className="font-semibold text-[var(--studio-ink)]">
                      {opt.report.siteCoveragePct}% / {opt.report.governingMaxCoveragePct}%
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--studio-ink-muted)] block text-[10px]">ELEMENTAL QS BUILD</span>
                    <span className="font-semibold text-[var(--studio-ink)]">
                      ${opt.report.estimatedBuildCostAud.toLocaleString('en-AU')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--studio-ink-muted)] block text-[10px]">EST. GRV / MARGIN</span>
                    <span
                      className={`font-semibold ${
                        opt.estDevelopmentMarginPct >= 15
                          ? 'text-[var(--studio-ok)]'
                          : 'text-[var(--studio-ink)]'
                      }`}
                    >
                      ${(opt.estGrossRealisationAud / 1_000_000).toFixed(2)}M ({opt.estDevelopmentMarginPct}%)
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--studio-ink-muted)] bg-[var(--studio-surface-2)] rounded-none px-2.5 py-1.5">
                  <span className="inline-flex items-center gap-1">
                    <Compass className="w-3 h-3 text-[var(--studio-accent)]" />
                    {opt.solarScoreLabel}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Layers className="w-3 h-3" />
                    {opt.scene.dwellingCount} dwelling{opt.scene.dwellingCount > 1 ? 's' : ''}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onApplyOption(opt)}
                className="w-full py-2.5 px-3 rounded-none bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] text-[var(--studio-accent-ink)] text-xs font-semibold transition cursor-pointer"
              >
                Load Option {opt.optionLetter} into 2D/3D Studio
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
