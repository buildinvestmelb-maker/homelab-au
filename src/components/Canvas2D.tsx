import { useState } from 'react';
import { Eye, EyeOff, Layers, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  ComplianceReport,
  HomeDesignModel,
  ImportedAssetSummary,
  LotGeometry,
  RoomNode,
} from '../types/homeDesign';

interface Canvas2DProps {
  lot: LotGeometry;
  design: HomeDesignModel;
  report: ComplianceReport;
  importedAsset: ImportedAssetSummary | null;
  activeLevel: 1 | 2;
  onChangeLevel: (level: 1 | 2) => void;
  onToggleImportVisible?: () => void;
  onChangeImportOpacity?: (opacity: number) => void;
}

export function Canvas2D({
  lot,
  design,
  report,
  importedAsset,
  activeLevel,
  onChangeLevel,
  onToggleImportVisible,
  onChangeImportOpacity,
}: Canvas2DProps) {
  const [zoom, setZoom] = useState(1);
  const [selectedRoom, setSelectedRoom] = useState<RoomNode | null>(null);

  const vbW = 460;
  const vbH = 520;
  const padX = 56;
  const padY = 48;
  const drawW = vbW - padX * 2;
  const drawH = vbH - padY * 2;

  const scale = Math.min(drawW / Math.max(6, lot.widthM), drawH / Math.max(12, lot.depthM));
  const lotPxW = lot.widthM * scale;
  const lotPxH = lot.depthM * scale;
  const lotX = (vbW - lotPxW) / 2;
  const lotY = (vbH - lotPxH) / 2;

  // Governing envelope coordinates (top = rear yard, bottom = street frontage)
  const envLeft = lotX + report.governingSideSetbackM * scale;
  const envTop = lotY + report.governingRearSetbackM * scale;
  const envW = Math.max(20, lotPxW - report.governingSideSetbackM * 2 * scale);
  const envH = Math.max(
    40,
    lotPxH - (report.governingFrontSetbackM + report.governingRearSetbackM) * scale,
  );

  // Dwelling footprint
  const fpX = lotX + design.sideLeftSetbackM * scale;
  const fpY = lotY + design.rearSetbackM * scale;
  const fpW = Math.max(24, (lot.widthM - design.sideLeftSetbackM - design.sideRightSetbackM) * scale);
  const fpH = Math.max(36, (lot.depthM - design.frontSetbackM - design.rearSetbackM) * scale);

  const frontFailed = report.gate1Checks.some((c) => c.id === 'g1-front-setback' && c.status === 'fail');
  const garFailed = report.gate1Checks.some((c) => c.id === 'g1-garage-dominance' && c.status === 'fail');
  const corrFailed = report.gate2Checks.some((c) => c.id === 'g2-ncc-corridor' && c.status !== 'pass');
  const sitingFailed = report.gate2Checks.some((c) => c.id === 'g2-state-siting' && c.status === 'fail');

  const envelopeColor = frontFailed || sitingFailed ? '#f43f5e' : '#38bdf8';
  const visibleRooms = design.rooms.filter((r) => r.level === activeLevel);

  const roomFill = (cat: RoomNode['category']) => {
    switch (cat) {
      case 'garage':
        return garFailed ? 'rgba(244, 63, 94, 0.22)' : 'rgba(30, 41, 59, 0.85)';
      case 'alfresco':
        return 'rgba(16, 185, 129, 0.14)';
      case 'corridor':
        return corrFailed ? 'rgba(245, 158, 11, 0.25)' : 'rgba(16, 185, 129, 0.16)';
      case 'bathroom':
      case 'wc':
        return 'rgba(56, 189, 248, 0.14)';
      default:
        return 'rgba(15, 23, 42, 0.92)';
    }
  };

  return (
    <div className="flex flex-col h-full rounded-xl border border-slate-800 bg-[#07101d] overflow-hidden">
      {/* Top CAD Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/90 bg-[#0e1523] text-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-sky-400">2D PLAN</span>
          <span className="text-slate-400 font-mono">1:100 Metric</span>
          {design.storeys === 2 && (
            <div className="flex items-center rounded-md border border-slate-700 overflow-hidden ml-1">
              <button
                type="button"
                onClick={() => onChangeLevel(1)}
                className={`px-2 py-0.5 cursor-pointer ${
                  activeLevel === 1 ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                Ground
              </button>
              <button
                type="button"
                onClick={() => onChangeLevel(2)}
                className={`px-2 py-0.5 cursor-pointer ${
                  activeLevel === 2 ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                Upper
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {importedAsset && (
            <div className="flex items-center gap-1.5 pr-2 border-r border-slate-700">
              <button
                type="button"
                onClick={onToggleImportVisible}
                title="Toggle imported underlay"
                className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                {importedAsset.visible ? <Eye className="w-3.5 h-3.5 text-sky-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-500" />}
                <span className="hidden sm:inline max-w-[90px] truncate">{importedAsset.format.toUpperCase()}</span>
              </button>
              {onChangeImportOpacity && importedAsset.visible && (
                <input
                  type="range"
                  min={0.15}
                  max={0.95}
                  step={0.05}
                  value={importedAsset.opacity}
                  onChange={(e) => onChangeImportOpacity(parseFloat(e.target.value))}
                  aria-label="Underlay opacity"
                  className="w-14 accent-sky-400"
                />
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out 2D plan"
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-slate-400 w-10 text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in 2D plan"
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Blueprint Area */}
      <div className="relative flex-1 min-h-[340px] cad-blueprint-grid overflow-auto flex items-center justify-center p-2">
        <svg
          viewBox={`0 0 ${vbW} ${vbH}`}
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          className="w-full h-full max-h-[470px] transition-transform duration-150 select-none"
          role="img"
          aria-label={`2D metric floor plan for ${lot.widthM}m by ${lot.depthM}m lot`}
        >
          {/* Lot Boundary */}
          <rect
            x={lotX}
            y={lotY}
            width={lotPxW}
            height={lotPxH}
            fill="rgba(15, 23, 42, 0.35)"
            stroke="#94a3b8"
            strokeWidth={1.6}
          />

          {/* Imported Image Underlay (PDF/PNG/JPG) */}
          {importedAsset?.visible && importedAsset.underlayDataUrl && (
            <image
              href={importedAsset.underlayDataUrl}
              x={lotX + 4}
              y={lotY + 4}
              width={lotPxW - 8}
              height={lotPxH - 8}
              preserveAspectRatio="xMidYMid meet"
              opacity={importedAsset.opacity}
            />
          )}

          {/* Imported DXF CAD Vector Overlay */}
          {importedAsset?.visible && importedAsset.vectors && importedAsset.vectors.length > 0 && (
            <g opacity={importedAsset.opacity}>
              {importedAsset.vectors.map((seg, i) => (
                <line
                  key={i}
                  x1={lotX + seg.x1 * scale}
                  y1={lotY + seg.y1 * scale}
                  x2={lotX + seg.x2 * scale}
                  y2={lotY + seg.y2 * scale}
                  stroke="#38bdf8"
                  strokeWidth={1}
                />
              ))}
            </g>
          )}

          {/* Rear Easement Zone */}
          {lot.rearEasementM > 0 && (
            <g>
              <rect
                x={lotX}
                y={lotY}
                width={lotPxW}
                height={lot.rearEasementM * scale}
                fill="rgba(245, 158, 11, 0.14)"
                stroke="#f59e0b"
                strokeWidth={1}
                strokeDasharray="4 3"
              />
              <text
                x={lotX + lotPxW / 2}
                y={lotY + Math.max(11, (lot.rearEasementM * scale) / 2 + 3)}
                textAnchor="middle"
                fill="#fbbf24"
                fontSize={9}
                fontFamily="monospace"
              >
                EASEMENT {lot.rearEasementM.toFixed(1)}m
              </text>
            </g>
          )}

          {/* Rear Private Open Space Highlight */}
          <rect
            x={lotX + 3}
            y={lotY + lot.rearEasementM * scale + 2}
            width={lotPxW - 6}
            height={Math.max(10, (design.rearSetbackM - lot.rearEasementM) * scale - 4)}
            fill="rgba(16, 185, 129, 0.10)"
            rx={3}
          />
          <text
            x={lotX + lotPxW / 2}
            y={lotY + (design.rearSetbackM * scale) / 2 + 6}
            textAnchor="middle"
            fill="#6ee7b7"
            fontSize={9.5}
            fontFamily="monospace"
          >
            POS {report.privateOpenSpaceSqm.toFixed(0)} m²
          </text>

          {/* Governing Legal Setback Cage */}
          <rect
            x={envLeft}
            y={envTop}
            width={envW}
            height={envH}
            fill="none"
            stroke={envelopeColor}
            strokeWidth={1.6}
            strokeDasharray="6 4"
          />

          {/* Driveway & Street Crossover */}
          <rect
            x={fpX + fpW - design.drivewayWidthM * scale}
            y={fpY + fpH}
            width={Math.min(fpW, design.drivewayWidthM * scale)}
            height={Math.max(6, design.frontSetbackM * scale)}
            fill="rgba(148, 163, 184, 0.18)"
            stroke="#64748b"
            strokeWidth={1}
          />

          {/* Dwelling Exterior Perimeter Wall */}
          <rect
            x={fpX}
            y={fpY}
            width={fpW}
            height={fpH}
            fill={activeLevel === 1 ? '#0f172a' : 'rgba(15, 23, 42, 0.45)'}
            stroke="#f8fafc"
            strokeWidth={2.4}
          />

          {/* Individual Parametric Rooms */}
          {visibleRooms.map((room) => {
            const rx = fpX + room.xM * scale;
            const ry = fpY + room.yM * scale;
            const rw = Math.max(12, room.widthM * scale);
            const rh = Math.max(14, room.depthM * scale);
            const isSelected = selectedRoom?.id === room.id;
            const isGarage = room.category === 'garage';
            const isCorridor = room.category === 'corridor';
            const roomStroke = isSelected
              ? '#38bdf8'
              : isGarage && garFailed
                ? '#f43f5e'
                : isCorridor && corrFailed
                  ? '#f59e0b'
                  : '#cbd5e1';

            return (
              <g
                key={room.id}
                onClick={() => setSelectedRoom(room)}
                className="cursor-pointer"
              >
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={roomFill(room.category)}
                  stroke={roomStroke}
                  strokeWidth={isSelected ? 2.2 : 1.3}
                  strokeDasharray={room.category === 'alfresco' ? '4 3' : undefined}
                />
                {rw >= 28 && rh >= 22 && (
                  <>
                    <text
                      x={rx + rw / 2}
                      y={ry + rh / 2 - 2}
                      textAnchor="middle"
                      fill="#f8fafc"
                      fontSize={rw < 52 ? 7 : rw < 72 ? 8 : 9}
                      fontWeight={600}
                    >
                      {room.name.length > 14 && rw < 72 ? room.name.slice(0, 12) : room.name}
                    </text>
                    <text
                      x={rx + rw / 2}
                      y={ry + rh / 2 + 9}
                      textAnchor="middle"
                      fill={
                        isCorridor && corrFailed
                          ? '#fbbf24'
                          : isGarage && garFailed
                            ? '#fda4af'
                            : '#94a3b8'
                      }
                      fontSize={7.5}
                      fontFamily="monospace"
                    >
                      {isCorridor
                        ? `${design.entryCorridorWidthMm}mm`
                        : `${(room.widthM * room.depthM).toFixed(1)}m²`}
                    </text>
                  </>
                )}
              </g>
            );
          })}

          {/* Corner Lot Secondary Street Articulation Marker */}
          {lot.frontageType === 'corner' && (
            <g>
              <line
                x1={lotX - 10}
                y1={lotY}
                x2={lotX - 10}
                y2={lotY + lotPxH}
                stroke={design.cornerArticulationEnabled ? '#34d399' : '#f43f5e'}
                strokeWidth={2}
                strokeDasharray="4 3"
              />
              <text
                x={lotX - 18}
                y={lotY + lotPxH / 2}
                textAnchor="middle"
                fill={design.cornerArticulationEnabled ? '#34d399' : '#fda4af'}
                fontSize={9}
                fontFamily="monospace"
                transform={`rotate(-90 ${lotX - 18} ${lotY + lotPxH / 2})`}
              >
                SECONDARY STREET ({design.sideLeftSetbackM.toFixed(1)}m)
              </text>
            </g>
          )}

          {/* Metric Dimension Strings */}
          {/* Top Lot Width */}
          <line x1={lotX} y1={lotY - 14} x2={lotX + lotPxW} y2={lotY - 14} stroke="#64748b" strokeWidth={1} />
          <text x={lotX + lotPxW / 2} y={lotY - 20} textAnchor="middle" fill="#cbd5e1" fontSize={10.5} fontFamily="monospace">
            LOT {lot.widthM.toFixed(1)} m × {lot.depthM.toFixed(1)} m ({report.lotAreaSqm} m²)
          </text>

          {/* Right Lot Depth */}
          <line x1={lotX + lotPxW + 14} y1={lotY} x2={lotX + lotPxW + 14} y2={lotY + lotPxH} stroke="#64748b" strokeWidth={1} />
          <text
            x={lotX + lotPxW + 24}
            y={lotY + lotPxH / 2}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize={10}
            fontFamily="monospace"
            transform={`rotate(90 ${lotX + lotPxW + 24} ${lotY + lotPxH / 2})`}
          >
            {lot.depthM.toFixed(1)} m DEPTH
          </text>

          {/* Front Setback Dimension Callout */}
          <line
            x1={lotX + 18}
            y1={fpY + fpH}
            x2={lotX + 18}
            y2={lotY + lotPxH}
            stroke={envelopeColor}
            strokeWidth={1.6}
          />
          <text
            x={lotX + 24}
            y={(fpY + fpH + lotY + lotPxH) / 2 + 3}
            fill={envelopeColor}
            fontSize={9.5}
            fontFamily="monospace"
            fontWeight={600}
          >
            FRONT {design.frontSetbackM.toFixed(1)}m {frontFailed ? '(!)' : 'OK'}
          </text>

          {/* Street Frontage Label */}
          <text x={lotX + lotPxW / 2} y={lotY + lotPxH + 22} textAnchor="middle" fill="#94a3b8" fontSize={10} fontFamily="monospace">
            PRIMARY STREET FRONTAGE · ENTRY DOOR {design.entryDoorClearWidthMm}mm
          </text>

          {/* North Arrow */}
          <g transform={`translate(${vbW - 34}, ${vbH - 42})`}>
            <circle cx={0} cy={0} r={14} fill="#0f172a" stroke="#475569" strokeWidth={1.2} />
            <g transform={`rotate(${lot.orientationDeg})`}>
              <polygon points="0,-10 4,5 0,2 -4,5" fill="#38bdf8" />
            </g>
            <text x={0} y={24} textAnchor="middle" fill="#94a3b8" fontSize={9} fontFamily="monospace">
              N
            </text>
          </g>
        </svg>
      </div>

      {/* Bottom Selected Room & Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-slate-800/90 bg-[#0e1523] text-xs text-slate-300">
        {selectedRoom ? (
          <div className="flex items-center gap-2 font-mono">
            <Layers className="w-3.5 h-3.5 text-sky-400" />
            <span className="text-slate-100 font-semibold">{selectedRoom.name}</span>
            <span className="text-slate-400">
              {selectedRoom.widthM.toFixed(2)}m × {selectedRoom.depthM.toFixed(2)}m (
              {(selectedRoom.widthM * selectedRoom.depthM).toFixed(1)} m²) · Ceiling{' '}
              {selectedRoom.ceilingMm}mm
            </span>
          </div>
        ) : (
          <span className="text-slate-400">
            Click any room to inspect dimensions · Dashed line shows governing legal setback envelope
          </span>
        )}
        <span className="font-mono text-sky-400 tabular-nums">
          GFA {report.totalGfaSqm} m² ({report.australianSquares} sq)
        </span>
      </div>
    </div>
  );
}
