'use client';

import type { ArchitecturalScene } from '../../types/architecture';
import type { ComplianceReport, LotGeometry } from '../../types/homeDesign';

interface PascalLotOverlay2DProps {
  lot: LotGeometry;
  report: ComplianceReport;
  sceneData: ArchitecturalScene;
}

/**
 * Mounted inside `@pascal-app/editor`'s `floorplanSceneSlot` (transformed 2D SVG plan).
 * Draws Australian cadastral title boundary, governing setback cage, rear drainage
 * easement, and Section A-A' cut line directly onto Pascal's live 2D floorplan.
 */
export function PascalLotOverlay2D({
  lot,
  report,
  sceneData,
}: PascalLotOverlay2DProps) {
  const halfW = lot.widthM / 2;
  const halfD = lot.depthM / 2;
  const sideS = report.governingSideSetbackM;
  const frontS = report.governingFrontSetbackM;
  const rearS = report.governingRearSetbackM;
  const hasViolation = report.gate1FailCount > 0 || report.gate2FailCount > 0;
  const cutZ = sceneData.sectionCut.yM - halfD;

  return (
    <g className="pointer-events-none select-none" data-homelab-floorplan-overlay="true">
      {/* Lot Title Boundary */}
      <rect
        fill="none"
        height={lot.depthM}
        stroke="var(--studio-ink)"
        strokeWidth={0.07}
        width={lot.widthM}
        x={-halfW}
        y={-halfD}
      />

      {/* Rear Drainage / Sewer Easement */}
      {lot.rearEasementM > 0 && (
        <rect
          fill="var(--studio-warn)"
          fillOpacity={0.14}
          height={lot.rearEasementM}
          stroke="var(--studio-warn)"
          strokeDasharray="0.25 0.18"
          strokeWidth={0.04}
          width={lot.widthM}
          x={-halfW}
          y={-halfD}
        />
      )}

      {/* Governing Setback Cage */}
      <rect
        fill="none"
        height={Math.max(2, lot.depthM - frontS - rearS)}
        stroke={hasViolation ? 'var(--studio-err)' : 'var(--studio-warn)'}
        strokeDasharray="0.32 0.22"
        strokeWidth={0.05}
        width={Math.max(2, lot.widthM - sideS * 2)}
        x={-halfW + sideS}
        y={-halfD + rearS}
      />

      {/* Section A-A' Cut Reference Line */}
      <line
        stroke="var(--studio-warn)"
        strokeDasharray="0.45 0.2 0.1 0.2"
        strokeWidth={0.045}
        x1={-halfW - 0.6}
        x2={halfW + 0.6}
        y1={cutZ}
        y2={cutZ}
      />
      <circle cx={-halfW - 0.85} cy={cutZ} fill="var(--studio-warn)" r={0.34} />
      <circle cx={halfW + 0.85} cy={cutZ} fill="var(--studio-warn)" r={0.34} />
      <text
        dominantBaseline="central"
        fill="var(--studio-accent-ink)"
        fontFamily="monospace"
        fontSize={0.38}
        fontWeight={700}
        textAnchor="middle"
        x={-halfW - 0.85}
        y={cutZ}
      >
        A
      </text>
      <text
        dominantBaseline="central"
        fill="var(--studio-accent-ink)"
        fontFamily="monospace"
        fontSize={0.34}
        fontWeight={700}
        textAnchor="middle"
        x={halfW + 0.85}
        y={cutZ}
      >
        A&apos;
      </text>
    </g>
  );
}
