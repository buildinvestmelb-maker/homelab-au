import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Armchair,
  DoorOpen,
  Eraser,
  Grid3X3,
  Layers,
  MousePointer2,
  PenTool,
  Ruler,
  Scan,
  Scissors,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { openingWorldCoords, wallLengthM } from '../engines/cad/geometryQueries';
import { syncSpacesFromDrawnWalls } from '../engines/cad/spatialBimEngine';
import type {
  ArchitecturalScene,
  CadLayerVisibility,
  CadTool,
  FurnitureKind,
  FurnitureNode,
  OpeningKind,
  OpeningNode,
  StudioTheme,
  WallConstructionType,
  WallNode,
} from '../types/architecture';
import type { ComplianceReport, ImportedAssetSummary, LotGeometry } from '../types/homeDesign';

interface FreeDesignCanvas2DProps {
  lot: LotGeometry;
  scene: ArchitecturalScene;
  report: ComplianceReport;
  theme: StudioTheme;
  activeLevel: 1 | 2;
  activeTool: CadTool;
  wallDrawType: WallConstructionType;
  doorDrawKind: OpeningKind;
  windowDrawKind: OpeningKind;
  furnitureDrawKind: FurnitureKind;
  layers: CadLayerVisibility;
  importedAsset: ImportedAssetSummary | null;
  onChangeTool: (tool: CadTool) => void;
  onChangeLevel: (level: 1 | 2) => void;
  onChangeWallType: (t: WallConstructionType) => void;
  onChangeDoorKind: (k: OpeningKind) => void;
  onChangeWindowKind: (k: OpeningKind) => void;
  onChangeFurnitureKind: (k: FurnitureKind) => void;
  onToggleLayer: (key: keyof CadLayerVisibility) => void;
  onUpdateScene: (updater: (prev: ArchitecturalScene) => ArchitecturalScene) => void;
}

const FURNITURE_DEFAULTS: Record<FurnitureKind, { w: number; d: number; label: string }> = {
  'kitchen-island': { w: 2.8, d: 0.95, label: 'Kitchen Island' },
  'bed-king': { w: 1.9, d: 2.1, label: 'King Bed' },
  'bed-queen': { w: 1.6, d: 2.0, label: 'Queen Bed' },
  sofa: { w: 2.6, d: 0.95, label: 'Lounge Sofa' },
  dining: { w: 2.1, d: 1.0, label: 'Dining Table' },
  'alfresco-table': { w: 2.4, d: 1.1, label: 'Alfresco Outdoor Table' },
  bath: { w: 1.7, d: 0.8, label: 'Freestanding Bath' },
  'shower-hobless': { w: 1.0, d: 1.2, label: 'Hobless Shower (NCC)' },
  'wc-ncc': { w: 1.2, d: 1.6, label: 'NCC WC + 1200 Clear' },
  vanity: { w: 1.5, d: 0.55, label: 'Double Vanity' },
  wardrobe: { w: 1.9, d: 0.6, label: 'BIR / WIR Joinery' },
  'laundry-tub': { w: 2.1, d: 0.62, label: 'Laundry Bench & Tub' },
  stair: { w: 1.1, d: 3.4, label: 'Timber Stair' },
  car: { w: 1.95, d: 4.7, label: 'Car (B85)' },
  tree: { w: 2.6, d: 2.6, label: 'Canopy Tree' },
};

function snapVal(v: number, step = 0.1): number {
  return Number((Math.round(v / step) * step).toFixed(2));
}

function projectPointToSegment(
  px: number,
  py: number,
  w: WallNode,
): { dist: number; t: number; x: number; y: number } {
  const dx = w.x2 - w.x1;
  const dy = w.y2 - w.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return { dist: Math.hypot(px - w.x1, py - w.y1), t: 0.5, x: w.x1, y: w.y1 };
  const t = Math.max(0.12, Math.min(0.88, ((px - w.x1) * dx + (py - w.y1) * dy) / lenSq));
  const x = w.x1 + dx * t;
  const y = w.y1 + dy * t;
  return { dist: Math.hypot(px - x, py - y), t, x, y };
}

export function FreeDesignCanvas2D({
  lot,
  scene,
  report,
  theme,
  activeLevel,
  activeTool,
  wallDrawType,
  doorDrawKind,
  windowDrawKind,
  furnitureDrawKind,
  layers,
  importedAsset,
  onChangeTool,
  onChangeLevel,
  onChangeWallType,
  onChangeDoorKind,
  onChangeWindowKind,
  onChangeFurnitureKind,
  onToggleLayer,
  onUpdateScene,
}: FreeDesignCanvas2DProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [orthoSnap, setOrthoSnap] = useState(true);
  const [showLayerMenu, setShowLayerMenu] = useState(false);

  // Interactive free-design state
  const [selectedWallId, setSelectedWallId] = useState<string | null>(null);
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(null);
  const [selectedFurnitureId, setSelectedFurnitureId] = useState<string | null>(null);
  const [wallStartPt, setWallStartPt] = useState<{ x: number; y: number } | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [measurePts, setMeasurePts] = useState<Array<{ x: number; y: number }>>([]);
  const [dragState, setDragState] = useState<
    | null
    | { type: 'wall-end'; wallId: string; end: '1' | '2' }
    | { type: 'furniture'; id: string; offX: number; offY: number }
    | { type: 'section' }
  >(null);

  const isPaper = theme === 'paper';
  const inkPrimary = isPaper ? '#18181b' : '#f4f3ef';
  const inkMuted = isPaper ? '#57534e' : '#a8a6a1';
  const accent = isPaper ? '#c2512d' : '#d96b43';
  const wallFill = isPaper ? '#22211f' : '#e7e5df';
  const wallInternalStroke = isPaper ? '#3f3f46' : '#a8a6a1';
  const paperSurface = isPaper ? '#ffffff' : '#1e2024';

  const vbW = 560;
  const vbH = 600;
  const padX = 56;
  const padY = 42;
  const scale = Math.min(
    (vbW - padX * 2) / Math.max(6, lot.widthM),
    (vbH - padY * 2) / Math.max(12, lot.depthM),
  );
  const lotPxW = lot.widthM * scale;
  const lotPxH = lot.depthM * scale;
  const lotX = (vbW - lotPxW) / 2;
  const lotY = (vbH - lotPxH) / 2;

  const toPxX = (mx: number) => lotX + mx * scale;
  const toPxY = (my: number) => lotY + my * scale;

  const clientToWorld = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const vx = ((clientX - rect.left) / rect.width) * vbW;
    const vy = ((clientY - rect.top) / rect.height) * vbH;
    const rawX = (vx - lotX) / scale;
    const rawY = (vy - lotY) / scale;
    const clampedX = Math.max(0, Math.min(lot.widthM, snapVal(rawX, 0.1)));
    const clampedY = Math.max(0, Math.min(lot.depthM, snapVal(rawY, 0.1)));
    return { x: clampedX, y: clampedY };
  };

  const levelWalls = scene.walls.filter((w) => w.level === activeLevel);
  const levelOpenings = scene.openings.filter((o) => o.level === activeLevel);
  const levelSpaces = scene.spaces.filter((s) => s.level === activeLevel);
  const levelFurniture = scene.furniture.filter((f) => f.level === activeLevel);

  // Snap cursor to existing wall endpoints for tight CAD corners
  const snapToVertices = (pt: { x: number; y: number }): { x: number; y: number } => {
    for (const w of levelWalls) {
      if (Math.hypot(pt.x - w.x1, pt.y - w.y1) < 0.38) return { x: w.x1, y: w.y1 };
      if (Math.hypot(pt.x - w.x2, pt.y - w.y2) < 0.38) return { x: w.x2, y: w.y2 };
    }
    return pt;
  };

  const applyOrtho = (
    start: { x: number; y: number },
    end: { x: number; y: number },
  ): { x: number; y: number } => {
    if (!orthoSnap) return end;
    const dx = Math.abs(end.x - start.x);
    const dy = Math.abs(end.y - start.y);
    if (dx > dy * 2.2) return { x: end.x, y: start.y };
    if (dy > dx * 2.2) return { x: start.x, y: end.y };
    return end;
  };

  const findNearestWall = (pt: { x: number; y: number }) => {
    let best: { wall: WallNode; t: number; dist: number; x: number; y: number } | null = null;
    for (const w of levelWalls) {
      const proj = projectPointToSegment(pt.x, pt.y, w);
      if (proj.dist < 0.75 && (!best || proj.dist < best.dist)) {
        best = { wall: w, ...proj };
      }
    }
    return best;
  };

  const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const raw = snapToVertices(clientToWorld(e.clientX, e.clientY));
    const snapped = wallStartPt ? applyOrtho(wallStartPt, raw) : raw;
    setCursorWorld(snapped);

    if (!dragState) return;
    if (dragState.type === 'wall-end') {
      onUpdateScene((prev) => ({
        ...prev,
        walls: prev.walls.map((w) => {
          if (w.id !== dragState.wallId) return w;
          const anchor = dragState.end === '1' ? { x: w.x2, y: w.y2 } : { x: w.x1, y: w.y1 };
          const target = applyOrtho(anchor, raw);
          return dragState.end === '1'
            ? { ...w, x1: target.x, y1: target.y }
            : { ...w, x2: target.x, y2: target.y };
        }),
      }));
    } else if (dragState.type === 'furniture') {
      onUpdateScene((prev) => ({
        ...prev,
        furniture: prev.furniture.map((f) =>
          f.id === dragState.id
            ? {
                ...f,
                x: Math.max(0.3, Math.min(lot.widthM - 0.3, snapVal(raw.x - dragState.offX, 0.1))),
                y: Math.max(0.3, Math.min(lot.depthM - 0.3, snapVal(raw.y - dragState.offY, 0.1))),
              }
            : f,
        ),
      }));
    } else if (dragState.type === 'section') {
      onUpdateScene((prev) => ({
        ...prev,
        sectionCut: {
          ...prev.sectionCut,
          yM: Math.max(1.5, Math.min(lot.depthM - 1.5, snapVal(raw.y, 0.2))),
        },
      }));
    }
  };

  const handleSvgPointerUp = () => {
    if (dragState?.type === 'wall-end') {
      onUpdateScene((prev) => ({
        ...prev,
        spaces: syncSpacesFromDrawnWalls(prev.walls, prev.spaces, activeLevel),
      }));
    }
    if (dragState) setDragState(null);
  };

  const handleSvgClick = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragState) return;
    const pt = snapToVertices(clientToWorld(e.clientX, e.clientY));

    if (activeTool === 'select') {
      setSelectedWallId(null);
      setSelectedOpeningId(null);
      setSelectedFurnitureId(null);
      return;
    }

    if (activeTool === 'wall') {
      if (!wallStartPt) {
        setWallStartPt(pt);
      } else {
        const end = applyOrtho(wallStartPt, pt);
        if (Math.hypot(end.x - wallStartPt.x, end.y - wallStartPt.y) >= 0.35) {
          const thicknessMm =
            wallDrawType === 'internal-stud'
              ? 110
              : wallDrawType === 'party-fire-frl60'
                ? 190
                : wallDrawType === 'external-timber'
                  ? 180
                  : 240;
          const newWall: WallNode = {
            id: `w-${Date.now()}`,
            level: activeLevel,
            x1: wallStartPt.x,
            y1: wallStartPt.y,
            x2: end.x,
            y2: end.y,
            thicknessMm,
            heightMm: activeLevel === 1 ? 2740 : 2550,
            wallType: wallDrawType,
          };
          onUpdateScene((prev) => ({
            ...prev,
            storeys: activeLevel === 2 ? 2 : prev.storeys,
            walls: [...prev.walls, newWall],
          }));
          setWallStartPt(end);
        }
      }
      return;
    }

    if (activeTool === 'door' || activeTool === 'window') {
      const hit = findNearestWall(pt);
      if (!hit) return;
      const kind = activeTool === 'door' ? doorDrawKind : windowDrawKind;
      const widthMm =
        kind === 'garage-door'
          ? 4800
          : kind === 'alfresco-stacker'
            ? 3600
            : kind === 'entry-door'
              ? 920
              : kind === 'internal-door' || kind === 'cavity-slider'
                ? 870
                : kind === 'full-height-window'
                  ? 2200
                  : 1800;
      const clearOpeningMm =
        kind === 'entry-door'
          ? 870
          : kind === 'internal-door' || kind === 'cavity-slider'
            ? 820
            : Math.round(widthMm * 0.5);
      const heightMm =
        kind === 'high-sill-window'
          ? 650
          : kind === 'window'
            ? 1500
            : kind === 'full-height-window'
              ? 2100
              : 2100;
      const sillMm =
        kind === 'high-sill-window' ? 1700 : kind === 'window' ? 850 : kind === 'full-height-window' ? 300 : 0;

      const countOfType = scene.openings.filter((o) =>
        activeTool === 'door' ? o.sillMm === 0 : o.sillMm > 0,
      ).length;
      const newOp: OpeningNode = {
        id: `op-${Date.now()}`,
        wallId: hit.wall.id,
        level: activeLevel,
        kind,
        offsetRatio: Number(hit.t.toFixed(3)),
        widthMm,
        heightMm,
        sillMm,
        clearOpeningMm,
        openablePct: activeTool === 'door' ? 100 : 50,
        swingDir: 1,
        tag: `${activeTool === 'door' ? 'D' : 'W'}${String(countOfType + 1).padStart(2, '0')}`,
      };
      onUpdateScene((prev) => ({ ...prev, openings: [...prev.openings, newOp] }));
      setSelectedOpeningId(newOp.id);
      return;
    }

    if (activeTool === 'furniture') {
      const spec = FURNITURE_DEFAULTS[furnitureDrawKind];
      const item: FurnitureNode = {
        id: `furn-${Date.now()}`,
        level: activeLevel,
        kind: furnitureDrawKind,
        x: pt.x,
        y: pt.y,
        widthM: spec.w,
        depthM: spec.d,
        rotationDeg: 0,
      };
      onUpdateScene((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
      setSelectedFurnitureId(item.id);
      return;
    }

    if (activeTool === 'measure') {
      setMeasurePts((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
      return;
    }

    if (activeTool === 'section') {
      onUpdateScene((prev) => ({
        ...prev,
        sectionCut: { ...prev.sectionCut, yM: Math.max(1.5, Math.min(lot.depthM - 1.5, pt.y)) },
      }));
    }
  };

  const deleteSelected = () => {
    if (selectedWallId) {
      onUpdateScene((prev) => ({
        ...prev,
        walls: prev.walls.filter((w) => w.id !== selectedWallId),
        openings: prev.openings.filter((o) => o.wallId !== selectedWallId),
      }));
      setSelectedWallId(null);
    } else if (selectedOpeningId) {
      onUpdateScene((prev) => ({
        ...prev,
        openings: prev.openings.filter((o) => o.id !== selectedOpeningId),
      }));
      setSelectedOpeningId(null);
    } else if (selectedFurnitureId) {
      onUpdateScene((prev) => ({
        ...prev,
        furniture: prev.furniture.filter((f) => f.id !== selectedFurnitureId),
      }));
      setSelectedFurnitureId(null);
    }
  };

  const selectedWall = scene.walls.find((w) => w.id === selectedWallId) ?? null;
  const selectedOpening = scene.openings.find((o) => o.id === selectedOpeningId) ?? null;
  const selectedFurniture = scene.furniture.find((f) => f.id === selectedFurnitureId) ?? null;

  // Hover snap preview for door/window tool
  const hoverWallHit =
    cursorWorld && (activeTool === 'door' || activeTool === 'window')
      ? findNearestWall(cursorWorld)
      : null;

  const envBreached = report.gate1FailCount > 0 || report.gate2FailCount > 0;
  const wallMap = new Map(levelWalls.map((w) => [w.id, w]));

  const renderFurnitureSvg = (f: FurnitureNode) => {
    const cx = toPxX(f.x);
    const cy = toPxY(f.y);
    const fw = f.widthM * scale;
    const fd = f.depthM * scale;
    const isSel = selectedFurnitureId === f.id;
    const strokeCol = isSel ? accent : inkMuted;

    return (
      <g
        key={f.id}
        transform={`translate(${cx}, ${cy}) rotate(${f.rotationDeg})`}
        onPointerDown={(ev) => {
          ev.stopPropagation();
          if (activeTool === 'erase') {
            onUpdateScene((prev) => ({
              ...prev,
              furniture: prev.furniture.filter((x) => x.id !== f.id),
            }));
            return;
          }
          setSelectedFurnitureId(f.id);
          setSelectedWallId(null);
          setSelectedOpeningId(null);
          if (activeTool === 'select') {
            const wPt = clientToWorld(ev.clientX, ev.clientY);
            setDragState({ type: 'furniture', id: f.id, offX: wPt.x - f.x, offY: wPt.y - f.y });
          }
        }}
        className={activeTool === 'erase' ? 'cursor-crosshair' : 'cursor-move'}
      >
        {f.kind === 'tree' ? (
          <g opacity={0.78}>
            <circle cx={0} cy={0} r={fw / 2} fill={isPaper ? 'rgba(34,139,34,0.12)' : 'rgba(52,211,153,0.12)'} stroke={isPaper ? '#3f6212' : '#34d399'} strokeWidth={1.1} />
            <circle cx={0} cy={0} r={fw * 0.24} fill="none" stroke={isPaper ? '#3f6212' : '#34d399'} strokeWidth={0.7} strokeDasharray="3 2" />
            <circle cx={0} cy={0} r={2} fill={isPaper ? '#3f6212' : '#34d399'} />
          </g>
        ) : f.kind === 'kitchen-island' ? (
          <g>
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} fill={paperSurface} stroke={strokeCol} strokeWidth={1.2} />
            {/* Sink & Cooktop architectural CAD detail */}
            <rect x={-fw * 0.34} y={-fd * 0.3} width={fw * 0.24} height={fd * 0.6} rx={2} fill="none" stroke={strokeCol} strokeWidth={0.85} />
            <circle cx={fw * 0.22} cy={-fd * 0.16} r={2.5} fill="none" stroke={strokeCol} strokeWidth={0.8} />
            <circle cx={fw * 0.34} cy={-fd * 0.16} r={2.5} fill="none" stroke={strokeCol} strokeWidth={0.8} />
            <circle cx={fw * 0.22} cy={fd * 0.16} r={2.5} fill="none" stroke={strokeCol} strokeWidth={0.8} />
            <circle cx={fw * 0.34} cy={fd * 0.16} r={2.5} fill="none" stroke={strokeCol} strokeWidth={0.8} />
          </g>
        ) : f.kind === 'bed-king' || f.kind === 'bed-queen' ? (
          <g>
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx={2} fill={paperSurface} stroke={strokeCol} strokeWidth={1.1} />
            <rect x={-fw * 0.42} y={-fd * 0.42} width={fw * 0.36} height={fd * 0.2} rx={1.5} fill="none" stroke={strokeCol} strokeWidth={0.8} />
            <rect x={fw * 0.06} y={-fd * 0.42} width={fw * 0.36} height={fd * 0.2} rx={1.5} fill="none" stroke={strokeCol} strokeWidth={0.8} />
            <line x1={-fw / 2} y1={-fd * 0.08} x2={fw / 2} y2={-fd * 0.08} stroke={strokeCol} strokeWidth={0.8} />
          </g>
        ) : f.kind === 'stair' ? (
          <g>
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} fill={paperSurface} stroke={strokeCol} strokeWidth={1.2} />
            {Array.from({ length: 11 }).map((_, idx) => {
              const ty = -fd / 2 + ((idx + 1) * fd) / 12;
              return <line key={idx} x1={-fw / 2} y1={ty} x2={fw / 2} y2={ty} stroke={strokeCol} strokeWidth={0.75} />;
            })}
            <line x1={0} y1={fd * 0.35} x2={0} y2={-fd * 0.35} stroke={accent} strokeWidth={1.1} />
            <polygon points={`0,${-fd * 0.42} -3,${-fd * 0.28} 3,${-fd * 0.28}`} fill={accent} />
          </g>
        ) : f.kind === 'wc-ncc' ? (
          <g>
            {/* Dashed 1200mm NCC Part H8 clear circulation box */}
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} fill="rgba(21,128,61,0.08)" stroke="var(--studio-ok)" strokeWidth={0.9} strokeDasharray="3 2" />
            <rect x={-fw * 0.22} y={-fd * 0.45} width={fw * 0.44} height={fd * 0.16} fill={paperSurface} stroke={strokeCol} strokeWidth={1} />
            <ellipse cx={0} cy={-fd * 0.14} rx={fw * 0.18} ry={fd * 0.18} fill={paperSurface} stroke={strokeCol} strokeWidth={1} />
          </g>
        ) : f.kind === 'shower-hobless' ? (
          <g>
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} fill="rgba(56,189,248,0.06)" stroke={strokeCol} strokeWidth={1} />
            <line x1={-fw / 2} y1={-fd / 2} x2={fw / 2} y2={fd / 2} stroke={strokeCol} strokeWidth={0.6} strokeDasharray="2 2" />
            <line x1={fw / 2} y1={-fd / 2} x2={-fw / 2} y2={fd / 2} stroke={strokeCol} strokeWidth={0.6} strokeDasharray="2 2" />
            <circle cx={0} cy={0} r={2} fill={strokeCol} />
          </g>
        ) : f.kind === 'wardrobe' ? (
          <g>
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} fill={paperSurface} stroke={strokeCol} strokeWidth={1} />
            <line x1={-fw / 2} y1={0} x2={fw / 2} y2={0} stroke={strokeCol} strokeWidth={0.75} strokeDasharray="3 2" />
            <line x1={-fw / 2} y1={-fd / 2} x2={fw / 2} y2={fd / 2} stroke={strokeCol} strokeWidth={0.55} opacity={0.65} />
            <line x1={fw / 2} y1={-fd / 2} x2={-fw / 2} y2={fd / 2} stroke={strokeCol} strokeWidth={0.55} opacity={0.65} />
          </g>
        ) : f.kind === 'laundry-tub' ? (
          <g>
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} fill={paperSurface} stroke={strokeCol} strokeWidth={1} />
            <rect x={-fw * 0.42} y={-fd * 0.34} width={fw * 0.28} height={fd * 0.68} rx={1.5} fill="none" stroke={strokeCol} strokeWidth={0.8} />
            <circle cx={fw * 0.14} cy={0} r={Math.min(fw * 0.14, fd * 0.34)} fill="none" stroke={strokeCol} strokeWidth={0.8} />
            <text x={fw * 0.14} y={2} textAnchor="middle" fill={strokeCol} fontSize={4.8} fontFamily="monospace">WM</text>
          </g>
        ) : f.kind === 'vanity' ? (
          <g>
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} fill={paperSurface} stroke={strokeCol} strokeWidth={1} />
            <ellipse cx={-fw * 0.24} cy={0} rx={fw * 0.16} ry={fd * 0.32} fill="none" stroke={strokeCol} strokeWidth={0.8} />
            <ellipse cx={fw * 0.24} cy={0} rx={fw * 0.16} ry={fd * 0.32} fill="none" stroke={strokeCol} strokeWidth={0.8} />
          </g>
        ) : f.kind === 'alfresco-table' || f.kind === 'dining' ? (
          <g>
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx={2} fill={paperSurface} stroke={strokeCol} strokeWidth={1.1} />
            {[-0.32, 0, 0.32].map((r) => (
              <g key={r}>
                <rect x={fw * r - 3.5} y={-fd / 2 - 4} width={7} height={3.5} rx={1} fill="none" stroke={strokeCol} strokeWidth={0.7} />
                <rect x={fw * r - 3.5} y={fd / 2 + 0.5} width={7} height={3.5} rx={1} fill="none" stroke={strokeCol} strokeWidth={0.7} />
              </g>
            ))}
          </g>
        ) : f.kind === 'car' ? (
          <g opacity={0.65}>
            <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx={6} fill="none" stroke={strokeCol} strokeWidth={1.1} strokeDasharray="4 2" />
            <rect x={-fw * 0.36} y={-fd * 0.22} width={fw * 0.72} height={fd * 0.44} rx={3} fill="none" stroke={strokeCol} strokeWidth={0.8} />
          </g>
        ) : (
          <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx={2} fill={paperSurface} stroke={strokeCol} strokeWidth={1.1} />
        )}
      </g>
    );
  };

  return (
    <div className="relative flex flex-col h-full rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] overflow-hidden">
      {/* Top Minimal Architectural CAD Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--studio-border)] bg-[var(--studio-surface)] text-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold tracking-tight text-[var(--studio-ink)]">
            FLOOR PLAN · 1:100
          </span>
          <div className="flex items-center rounded-md border border-[var(--studio-border)] bg-[var(--studio-surface-2)] p-0.5">
            <button
              type="button"
              onClick={() => onChangeLevel(1)}
              className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                activeLevel === 1
                  ? 'bg-[var(--studio-surface)] text-[var(--studio-ink)] shadow-xs'
                  : 'text-[var(--studio-ink-muted)]'
              }`}
            >
              Ground (L1)
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeLevel(2);
                if (scene.storeys === 1) {
                  onUpdateScene((prev) => ({ ...prev, storeys: 2 }));
                }
              }}
              className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                activeLevel === 2
                  ? 'bg-[var(--studio-surface)] text-[var(--studio-ink)] shadow-xs'
                  : 'text-[var(--studio-ink-muted)]'
              }`}
            >
              Upper (L2)
            </button>
          </div>
          {wallStartPt && activeTool === 'wall' && (
            <button
              type="button"
              onClick={() => setWallStartPt(null)}
              className="px-2 py-0.5 rounded bg-[var(--studio-accent)] text-[var(--studio-accent-ink)] text-[11px] font-medium cursor-pointer"
            >
              Finish Wall Chain (Esc)
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            title="Auto-detect closed room polygons and live areas from drawn walls"
            onClick={() =>
              onUpdateScene((prev) => ({
                ...prev,
                spaces: syncSpacesFromDrawnWalls(prev.walls, prev.spaces, activeLevel),
              }))
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[11px] font-mono text-[var(--studio-ink)] cursor-pointer"
          >
            <Scan className="w-3 h-3 text-[var(--studio-accent)]" />
            Rooms
          </button>

          <button
            type="button"
            onClick={() => setOrthoSnap((o) => !o)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${
              orthoSnap
                ? 'border-[var(--studio-accent)] text-[var(--studio-accent)] bg-[var(--studio-surface-2)]'
                : 'border-[var(--studio-border)] text-[var(--studio-ink-muted)]'
            }`}
          >
            <Grid3X3 className="w-3 h-3" />
            ORTHO {orthoSnap ? '90°' : 'FREE'}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowLayerMenu((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[11px] text-[var(--studio-ink)] cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              Layers
            </button>
            {showLayerMenu && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-surface)] shadow-lg p-2 z-20 space-y-1 text-xs">
                {(
                  [
                    ['walls', 'A-WALL (Poché Walls)'],
                    ['openings', 'A-OPEN (Doors & Windows)'],
                    ['furniture', 'A-FURN (Joinery & Blocks)'],
                    ['dimensions', 'A-DIM (Metric Chains)'],
                    ['setbacks', 'S-ENV (Setback Envelope)'],
                    ['easements', 'S-EASE (Easements)'],
                    ['overlookingArcs', 'S-OVL (9m Overlooking)'],
                    ['underlay', 'X-REF (CAD / PDF Underlay)'],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-[var(--studio-surface-2)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={layers[k]}
                      onChange={() => onToggleLayer(k)}
                      className="accent-[var(--studio-accent)]"
                    />
                    <span className="text-[11px] font-mono text-[var(--studio-ink)]">{lbl}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out"
            className="p-1 rounded border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[var(--studio-ink)] cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] text-[var(--studio-ink-muted)] w-9 text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in"
            className="p-1 rounded border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[var(--studio-ink)] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mobile Horizontal Tool Strip (< sm) + Desktop Floating Dock */}
      <div className="relative flex-1 min-h-[430px] drafting-paper-grid overflow-auto flex flex-col sm:flex-row items-center justify-center">
        {/* Architectural Tool Palette (Horizontal strip on phones, floating vertical dock on desktop) */}
        <div className="w-full sm:w-auto sm:absolute sm:left-3 sm:top-3 z-10 flex flex-row sm:flex-col justify-center sm:justify-start gap-1 p-1.5 border-b sm:border sm:rounded-xl border-[var(--studio-border)] bg-[var(--studio-surface)]/95 backdrop-blur sm:shadow-sm shrink-0">
          {(
            [
              ['select', MousePointer2, 'Select & Drag (V)'],
              ['wall', PenTool, 'Free Draw Wall (W)'],
              ['door', DoorOpen, 'Place Door on Wall (D)'],
              ['window', Grid3X3, 'Place Window on Wall (G)'],
              ['furniture', Armchair, 'Place Joinery / Block (F)'],
              ['measure', Ruler, 'Measure Tape (M)'],
              ['section', Scissors, 'Move Section A–A’ (X)'],
              ['erase', Eraser, 'Erase Element (E)'],
            ] as const
          ).map(([toolKey, Icon, label]) => (
            <button
              key={toolKey}
              type="button"
              title={label}
              aria-label={label}
              onClick={() => {
                onChangeTool(toolKey);
                setWallStartPt(null);
                setMeasurePts([]);
              }}
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer ${
                activeTool === toolKey
                  ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-ink)]'
                  : 'text-[var(--studio-ink-muted)] hover:bg-[var(--studio-surface-2)] hover:text-[var(--studio-ink)]'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          ))}
        </div>

        {/* Contextual Sub-Tool Options Bar (Top Center Pill when Drawing) */}
        {activeTool !== 'select' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-full border border-[var(--studio-border)] bg-[var(--studio-surface)]/95 backdrop-blur shadow-sm text-xs">
            {activeTool === 'wall' && (
              <>
                <span className="font-mono text-[11px] text-[var(--studio-ink-muted)]">Wall:</span>
                <select
                  value={wallDrawType}
                  onChange={(e) => onChangeWallType(e.target.value as WallConstructionType)}
                  className="bg-transparent text-xs font-medium text-[var(--studio-ink)] focus:outline-none"
                >
                  <option value="external-brick">240mm Brick Veneer</option>
                  <option value="external-render">220mm Rendered Hebel</option>
                  <option value="external-timber">180mm Timber Cladding</option>
                  <option value="internal-stud">110mm Internal Stud</option>
                  <option value="party-fire-frl60">190mm FRL 60/60/60 Party Wall</option>
                </select>
              </>
            )}
            {activeTool === 'door' && (
              <>
                <span className="font-mono text-[11px] text-[var(--studio-ink-muted)]">Click any wall:</span>
                <select
                  value={doorDrawKind}
                  onChange={(e) => onChangeDoorKind(e.target.value as OpeningKind)}
                  className="bg-transparent text-xs font-medium text-[var(--studio-ink)] focus:outline-none"
                >
                  <option value="entry-door">920mm Entry Door (870 Clear)</option>
                  <option value="internal-door">870mm Internal Door (820 Clear)</option>
                  <option value="cavity-slider">870mm Cavity Slider</option>
                  <option value="alfresco-stacker">3600mm Alfresco Stacker</option>
                  <option value="garage-door">4800mm Sectional Garage</option>
                </select>
              </>
            )}
            {activeTool === 'window' && (
              <>
                <span className="font-mono text-[11px] text-[var(--studio-ink-muted)]">Click any wall:</span>
                <select
                  value={windowDrawKind}
                  onChange={(e) => onChangeWindowKind(e.target.value as OpeningKind)}
                  className="bg-transparent text-xs font-medium text-[var(--studio-ink)] focus:outline-none"
                >
                  <option value="window">1800×1500 Standard Window</option>
                  <option value="full-height-window">2200×2100 Full-Height Glazing</option>
                  <option value="high-sill-window">1800×650 Privacy Sill (1700mm)</option>
                </select>
              </>
            )}
            {activeTool === 'furniture' && (
              <>
                <span className="font-mono text-[11px] text-[var(--studio-ink-muted)]">Drop block:</span>
                <select
                  value={furnitureDrawKind}
                  onChange={(e) => onChangeFurnitureKind(e.target.value as FurnitureKind)}
                  className="bg-transparent text-xs font-medium text-[var(--studio-ink)] focus:outline-none"
                >
                  {Object.entries(FURNITURE_DEFAULTS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </>
            )}
            {activeTool === 'measure' && (
              <span className="font-mono text-[11px] text-[var(--studio-ink)]">
                {measurePts.length === 2
                  ? `Measured: ${Math.round(Math.hypot(measurePts[1].x - measurePts[0].x, measurePts[1].y - measurePts[0].y) * 1000).toLocaleString('en-AU')} mm`
                  : 'Click two points on plan to measure'}
              </span>
            )}
            {activeTool === 'section' && (
              <span className="font-mono text-[11px] text-[var(--studio-ink)]">
                Click or drag Section Line A–A’ across plan
              </span>
            )}
            {activeTool === 'erase' && (
              <span className="font-mono text-[11px] text-[var(--studio-err)]">
                Click any wall, opening, or furniture item to delete
              </span>
            )}
          </div>
        )}

        {/* Selected Element Floating Inspector Pill */}
        {(selectedWall || selectedOpening || selectedFurniture) && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-xl border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] shadow-md text-xs">
            {selectedWall && (
              <>
                <span className="font-mono font-semibold text-[var(--studio-ink)]">
                  Wall {Math.round(wallLengthM(selectedWall) * 1000).toLocaleString('en-AU')} mm
                </span>
                <select
                  value={selectedWall.wallType}
                  onChange={(e) => {
                    const wt = e.target.value as WallConstructionType;
                    onUpdateScene((prev) => ({
                      ...prev,
                      walls: prev.walls.map((w) =>
                        w.id === selectedWall.id
                          ? {
                              ...w,
                              wallType: wt,
                              thicknessMm: wt === 'internal-stud' ? 110 : wt === 'party-fire-frl60' ? 190 : 240,
                            }
                          : w,
                      ),
                    }));
                  }}
                  className="rounded border border-[var(--studio-border)] bg-[var(--studio-surface-2)] px-1.5 py-0.5 text-[11px]"
                >
                  <option value="external-brick">Brick Veneer 240</option>
                  <option value="external-render">Rendered Masonry 220</option>
                  <option value="external-timber">Timber Batten 180</option>
                  <option value="internal-stud">Internal Stud 110</option>
                  <option value="party-fire-frl60">Party Fire FRL 60/60/60</option>
                </select>
              </>
            )}
            {selectedOpening && (
              <>
                <span className="font-mono font-semibold text-[var(--studio-ink)]">
                  {selectedOpening.tag} · {selectedOpening.widthMm}×{selectedOpening.heightMm}mm
                </span>
                <label className="flex items-center gap-1 text-[11px] text-[var(--studio-ink-muted)]">
                  Width
                  <input
                    type="number"
                    step={50}
                    min={650}
                    max={6000}
                    value={selectedOpening.widthMm}
                    onChange={(e) => {
                      const nw = Number.parseInt(e.target.value, 10);
                      if (!Number.isFinite(nw) || nw < 600) return;
                      onUpdateScene((prev) => ({
                        ...prev,
                        openings: prev.openings.map((o) =>
                          o.id === selectedOpening.id
                            ? {
                                ...o,
                                widthMm: nw,
                                clearOpeningMm: o.sillMm === 0 ? Math.max(600, nw - 50) : Math.round(nw * 0.5),
                              }
                            : o,
                        ),
                      }));
                    }}
                    className="w-16 rounded border border-[var(--studio-border)] bg-[var(--studio-surface-2)] px-1 py-0.5 font-mono text-[var(--studio-ink)]"
                  />
                </label>
                {selectedOpening.sillMm > 0 && (
                  <label className="flex items-center gap-1 text-[11px] text-[var(--studio-ink-muted)]">
                    Sill
                    <input
                      type="number"
                      step={100}
                      min={0}
                      max={2100}
                      value={selectedOpening.sillMm}
                      onChange={(e) => {
                        const ns = Number.parseInt(e.target.value, 10);
                        if (!Number.isFinite(ns) || ns < 0) return;
                        onUpdateScene((prev) => ({
                          ...prev,
                          openings: prev.openings.map((o) =>
                            o.id === selectedOpening.id ? { ...o, sillMm: ns } : o,
                          ),
                        }));
                      }}
                      className="w-14 rounded border border-[var(--studio-border)] bg-[var(--studio-surface-2)] px-1 py-0.5 font-mono text-[var(--studio-ink)]"
                    />
                  </label>
                )}
              </>
            )}
            {selectedFurniture && (
              <>
                <span className="font-mono font-semibold text-[var(--studio-ink)]">
                  {FURNITURE_DEFAULTS[selectedFurniture.kind].label}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateScene((prev) => ({
                      ...prev,
                      furniture: prev.furniture.map((f) =>
                        f.id === selectedFurniture.id
                          ? { ...f, rotationDeg: (f.rotationDeg + 90) % 360 }
                          : f,
                      ),
                    }))
                  }
                  className="px-2 py-0.5 rounded border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[11px] cursor-pointer"
                >
                  Rotate 90°
                </button>
              </>
            )}
            <button
              type="button"
              onClick={deleteSelected}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-[var(--studio-err)] hover:bg-[var(--studio-err-bg)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        )}

        {/* Interactive Architectural Working Drawing SVG */}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${vbW} ${vbH}`}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerDown={handleSvgClick}
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          className={`w-full h-full max-h-[600px] select-none ${
            activeTool === 'select' ? 'cursor-default' : 'cursor-crosshair'
          }`}
          role="img"
          aria-label={`Interactive 2D architectural plan on ${lot.widthM}m by ${lot.depthM}m lot`}
        >
          <defs>
            {/* 1:100 Architectural Wet-Area Ceramic Tile Grid */}
            <pattern id="cad-tile-grid" width="7" height="7" patternUnits="userSpaceOnUse">
              <rect width="7" height="7" fill={isPaper ? 'rgba(148, 163, 184, 0.13)' : 'rgba(148, 163, 184, 0.08)'} />
              <path d="M 7 0 L 0 0 0 7" fill="none" stroke={inkMuted} strokeWidth="0.32" opacity="0.45" />
            </pattern>
            {/* 1:100 Architectural Merbau Timber Deck Plank Hatch */}
            <pattern id="cad-deck-planks" width="12" height="4.5" patternUnits="userSpaceOnUse">
              <rect width="12" height="4.5" fill={isPaper ? 'rgba(180, 120, 72, 0.15)' : 'rgba(180, 120, 72, 0.11)'} />
              <line x1="0" y1="0" x2="12" y2="0" stroke={isPaper ? '#8c5330' : '#c08457'} strokeWidth="0.45" opacity="0.55" />
            </pattern>
          </defs>

          {/* Title Site Lot Polygon */}
          <rect
            x={lotX}
            y={lotY}
            width={lotPxW}
            height={lotPxH}
            fill={isPaper ? 'rgba(255,255,255,0.65)' : 'rgba(28,30,35,0.55)'}
            stroke={inkPrimary}
            strokeWidth={1.6}
          />

          {/* Imported Underlay (Raster or DXF Vectors) */}
          {layers.underlay && importedAsset?.visible && importedAsset.underlayDataUrl && (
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
          {layers.underlay && importedAsset?.visible && importedAsset.vectors && (
            <g opacity={importedAsset.opacity}>
              {importedAsset.vectors.map((seg, i) => (
                <line
                  key={i}
                  x1={toPxX(seg.x1)}
                  y1={toPxY(seg.y1)}
                  x2={toPxX(seg.x2)}
                  y2={toPxY(seg.y2)}
                  stroke={accent}
                  strokeWidth={0.9}
                />
              ))}
            </g>
          )}

          {/* Rear Easement Layer */}
          {layers.easements && lot.rearEasementM > 0 && (
            <g>
              <rect
                x={lotX}
                y={lotY}
                width={lotPxW}
                height={lot.rearEasementM * scale}
                fill="rgba(180, 83, 9, 0.09)"
                stroke="var(--studio-warn)"
                strokeWidth={0.9}
                strokeDasharray="4 3"
              />
              <text
                x={lotX + lotPxW / 2}
                y={lotY + Math.max(10, (lot.rearEasementM * scale) / 2 + 3)}
                textAnchor="middle"
                fill="var(--studio-warn)"
                fontSize={9}
                fontFamily="monospace"
              >
                DRAINAGE / SEWER EASEMENT ({lot.rearEasementM.toFixed(1)}m)
              </text>
            </g>
          )}

          {/* Legal Setback Envelope Layer */}
          {layers.setbacks && (
            <rect
              x={toPxX(report.governingSideSetbackM)}
              y={toPxY(report.governingRearSetbackM)}
              width={Math.max(10, (lot.widthM - report.governingSideSetbackM * 2) * scale)}
              height={Math.max(
                10,
                (lot.depthM - report.governingFrontSetbackM - report.governingRearSetbackM) * scale,
              )}
              fill="none"
              stroke={envBreached ? 'var(--studio-err)' : accent}
              strokeWidth={1.25}
              strokeDasharray="6 4"
            />
          )}

          {/* Floor Finish Architectural Hatches & Subtle Tints */}
          {levelSpaces.map((sp) => (
            <g key={sp.id}>
              <rect
                x={toPxX(sp.x)}
                y={toPxY(sp.y)}
                width={sp.widthM * scale}
                height={sp.depthM * scale}
                fill={
                  sp.floorFinish === 'deck'
                    ? 'url(#cad-deck-planks)'
                    : sp.floorFinish === 'tile'
                      ? 'url(#cad-tile-grid)'
                      : sp.floorFinish === 'oak'
                        ? isPaper
                          ? 'rgba(194, 155, 108, 0.13)'
                          : 'rgba(194, 155, 108, 0.08)'
                        : sp.floorFinish === 'concrete'
                          ? isPaper
                            ? 'rgba(120, 113, 108, 0.11)'
                            : 'rgba(120, 113, 108, 0.12)'
                          : 'transparent'
                }
              />
            </g>
          ))}

          {/* Furniture & Architectural Joinery Blocks */}
          {layers.furniture && levelFurniture.map((f) => renderFurnitureSvg(f))}

          {/* Ground Floor Ghost Reference when editing Level 2 */}
          {activeLevel === 2 && (
            <g opacity={0.22}>
              {scene.walls
                .filter((w) => w.level === 1)
                .map((w) => (
                  <line
                    key={`ghost-${w.id}`}
                    x1={toPxX(w.x1)}
                    y1={toPxY(w.y1)}
                    x2={toPxX(w.x2)}
                    y2={toPxY(w.y2)}
                    stroke={inkMuted}
                    strokeWidth={2}
                    strokeDasharray="4 3"
                  />
                ))}
            </g>
          )}

          {/* Architectural Poché Walls */}
          {layers.walls &&
            levelWalls.map((w) => {
              const isSel = selectedWallId === w.id;
              const isParty = w.wallType === 'party-fire-frl60';
              const isInternal = w.wallType === 'internal-stud';
              const sw = Math.max(2.2, (w.thicknessMm / 1000) * scale);
              return (
                <g
                  key={w.id}
                  onPointerDown={(ev) => {
                    if (activeTool === 'door' || activeTool === 'window' || activeTool === 'wall') return;
                    ev.stopPropagation();
                    if (activeTool === 'erase') {
                      onUpdateScene((prev) => ({
                        ...prev,
                        walls: prev.walls.filter((x) => x.id !== w.id),
                        openings: prev.openings.filter((o) => o.wallId !== w.id),
                      }));
                      return;
                    }
                    setSelectedWallId(w.id);
                    setSelectedOpeningId(null);
                    setSelectedFurnitureId(null);
                  }}
                  className={activeTool === 'select' ? 'cursor-pointer' : undefined}
                >
                  <line
                    x1={toPxX(w.x1)}
                    y1={toPxY(w.y1)}
                    x2={toPxX(w.x2)}
                    y2={toPxY(w.y2)}
                    stroke={isSel ? accent : isParty ? '#b91c1c' : isInternal ? wallInternalStroke : wallFill}
                    strokeWidth={sw}
                    strokeLinecap="square"
                  />
                  {isParty && (
                    <line
                      x1={toPxX(w.x1)}
                      y1={toPxY(w.y1)}
                      x2={toPxX(w.x2)}
                      y2={toPxY(w.y2)}
                      stroke={paperSurface}
                      strokeWidth={1.1}
                      strokeDasharray="4 3"
                    />
                  )}
                </g>
              );
            })}

          {/* Selected Wall Endpoint Drag Handles */}
          {selectedWall && activeTool === 'select' && (
            <g>
              {(
                [
                  ['1', selectedWall.x1, selectedWall.y1],
                  ['2', selectedWall.x2, selectedWall.y2],
                ] as const
              ).map(([end, ex, ey]) => (
                <circle
                  key={end}
                  cx={toPxX(ex)}
                  cy={toPxY(ey)}
                  r={6}
                  fill={accent}
                  stroke={paperSurface}
                  strokeWidth={2}
                  className="cursor-grab"
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    setDragState({ type: 'wall-end', wallId: selectedWall.id, end });
                  }}
                />
              ))}
            </g>
          )}

          {/* Cut Doors, Windows & Clause 55 Overlooking 9m Arcs */}
          {layers.openings &&
            levelOpenings.map((op) => {
              const wall = wallMap.get(op.wallId);
              if (!wall) return null;
              const { cx, cy, angleRad } = openingWorldCoords(op, wall);
              const px = toPxX(cx);
              const py = toPxY(cy);
              const ow = (op.widthMm / 1000) * scale;
              const deg = (angleRad * 180) / Math.PI;
              const isSel = selectedOpeningId === op.id;
              const isWindow = op.sillMm > 0 || op.kind === 'alfresco-stacker';
              const isGarage = op.kind === 'garage-door';
              const nccDoorFail = op.level === 1 && op.sillMm === 0 && !isGarage && op.clearOpeningMm < 820;
              const overlookAlert = op.level === 2 && isWindow && op.sillMm < 1700;

              return (
                <g
                  key={op.id}
                  transform={`translate(${px}, ${py}) rotate(${deg})`}
                  onPointerDown={(ev) => {
                    if (activeTool === 'wall') return;
                    ev.stopPropagation();
                    if (activeTool === 'erase') {
                      onUpdateScene((prev) => ({
                        ...prev,
                        openings: prev.openings.filter((x) => x.id !== op.id),
                      }));
                      return;
                    }
                    setSelectedOpeningId(op.id);
                    setSelectedWallId(null);
                    setSelectedFurnitureId(null);
                  }}
                  className="cursor-pointer"
                >
                  {/* Clean Wall Break Mask */}
                  <rect
                    x={-ow / 2}
                    y={-4.5}
                    width={ow}
                    height={9}
                    fill={paperSurface}
                  />

                  {isGarage ? (
                    <g>
                      <line x1={-ow / 2} y1={0} x2={ow / 2} y2={0} stroke={isSel ? accent : inkPrimary} strokeWidth={2.2} strokeDasharray="5 3" />
                    </g>
                  ) : isWindow ? (
                    <g>
                      <rect
                        x={-ow / 2}
                        y={-2.5}
                        width={ow}
                        height={5}
                        fill={isPaper ? '#e0f2fe' : '#1e3a5f'}
                        stroke={isSel ? accent : overlookAlert ? 'var(--studio-err)' : inkPrimary}
                        strokeWidth={1.1}
                      />
                      <line x1={-ow / 2} y1={0} x2={ow / 2} y2={0} stroke={inkPrimary} strokeWidth={0.7} />
                      {layers.overlookingArcs && op.level === 2 && op.sillMm < 1700 && (
                        <path
                          d={`M ${-ow / 2},0 A ${9 * scale},${9 * scale} 0 0,1 ${ow / 2},0`}
                          fill="rgba(185,28,28,0.06)"
                          stroke="var(--studio-err)"
                          strokeWidth={0.8}
                          strokeDasharray="4 3"
                        />
                      )}
                    </g>
                  ) : (
                    /* Architectural Hinged Door Swing Arc */
                    <g>
                      <line
                        x1={-ow / 2}
                        y1={0}
                        x2={-ow / 2}
                        y2={ow * op.swingDir}
                        stroke={isSel ? accent : nccDoorFail ? 'var(--studio-err)' : inkPrimary}
                        strokeWidth={1.6}
                      />
                      <path
                        d={`M ${-ow / 2},${ow * op.swingDir} A ${ow},${ow} 0 0,${op.swingDir > 0 ? 0 : 1} ${ow / 2},0`}
                        fill="none"
                        stroke={isSel ? accent : nccDoorFail ? 'var(--studio-err)' : inkMuted}
                        strokeWidth={0.9}
                        strokeDasharray="3 2"
                      />
                    </g>
                  )}

                  {/* Opening Schedule Tag Bubble (D01 / W01) */}
                  <text
                    x={0}
                    y={-6}
                    textAnchor="middle"
                    fill={isSel ? accent : inkMuted}
                    fontSize={7.5}
                    fontFamily="monospace"
                  >
                    {op.tag}
                  </text>
                </g>
              );
            })}

          {/* Room Architectural Typography Stamps (Zero Overlap Guaranteed) */}
          {levelSpaces.map((sp) => {
            const boxW = sp.widthM * scale;
            const boxH = sp.depthM * scale;
            const cx = toPxX(sp.x + sp.widthM / 2);
            const cy = toPxY(sp.y + sp.depthM / 2);
            const areaTxt = `${(sp.widthM * sp.depthM).toFixed(0)}m²`;

            // Narrow corridors (e.g. Entry Gallery / Hall): rotate vertically so text never collides horizontally!
            if (boxW < 36) {
              if (boxH < 36) return null;
              return (
                <g key={`lbl-${sp.id}`} className="pointer-events-none">
                  <text
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={inkMuted}
                    fontSize={6.8}
                    fontFamily="monospace"
                    fontWeight={600}
                    transform={`rotate(-90 ${cx} ${cy})`}
                  >
                    HALL
                  </text>
                </g>
              );
            }

            // Smart concise architectural labels guaranteed to fit inside boxW & boxH
            const shortMap: Record<string, string> = {
              'Master Suite': 'Master',
              'Double Garage': 'Garage',
              'Main Bath & WC': 'Bath & WC',
              'Bath & WC': 'Bath',
              'Kitchen & Butler’s': 'Kitchen',
              'North Living & Dining': 'Living',
              'Bedroom 3 / Study': 'Bed 3',
              'Bedroom 3': 'Bed 3',
              'Bedroom 2': 'Bed 2',
              'Living / Dining / Kitchen': 'Living',
              'Guest Bath & Laundry': 'Bath / Ldy',
              'UMR Alfresco': 'Alfresco',
              Ensuite: 'Ens',
              Laundry: 'Ldy',
            };
            const maxChars = Math.max(3, Math.floor((boxW - 6) / 4.8));
            let label = (boxW < 92 || boxH < 34) && shortMap[sp.name] ? shortMap[sp.name] : sp.name;
            if (label.length > maxChars) {
              label = label.slice(0, maxChars).trim();
            }
            const compactRow = boxH < 28;
            const fontSize = compactRow ? 6.6 : boxW < 64 ? 7.0 : boxW < 92 ? 7.8 : 8.6;
            const pillW = Math.min(boxW - 3, Math.max(label.length * (fontSize * 0.62) + 8, 28));
            const pillH = compactRow ? 13 : 20;

            return (
              <g key={`lbl-${sp.id}`} className="pointer-events-none">
                <rect
                  x={cx - pillW / 2}
                  y={cy - pillH / 2}
                  width={pillW}
                  height={pillH}
                  rx={3}
                  fill={paperSurface}
                  fillOpacity={0.88}
                />
                <text
                  x={cx}
                  y={compactRow ? cy + 2.2 : cy - 1.5}
                  textAnchor="middle"
                  fill={inkPrimary}
                  fontSize={fontSize}
                  fontWeight={600}
                >
                  {compactRow ? `${label} ${areaTxt}` : label}
                </text>
                {!compactRow && (
                  <text
                    x={cx}
                    y={cy + 7.5}
                    textAnchor="middle"
                    fill={inkMuted}
                    fontSize={6.8}
                    fontFamily="monospace"
                  >
                    {areaTxt}
                  </text>
                )}
              </g>
            );
          })}

          {/* Live Section Cut Line A — A' (Cleanly Separated from Right Depth Dimension) */}
          <g
            onPointerDown={(ev) => {
              if (activeTool === 'select' || activeTool === 'section') {
                ev.stopPropagation();
                setDragState({ type: 'section' });
              }
            }}
            className="cursor-ns-resize"
          >
            <line
              x1={lotX - 16}
              y1={toPxY(scene.sectionCut.yM)}
              x2={lotX + lotPxW + 16}
              y2={toPxY(scene.sectionCut.yM)}
              stroke={accent}
              strokeWidth={1.1}
              strokeDasharray="10 4 2 4"
            />
            <circle cx={lotX - 20} cy={toPxY(scene.sectionCut.yM)} r={8.5} fill={accent} />
            <text x={lotX - 20} y={toPxY(scene.sectionCut.yM) + 3} textAnchor="middle" fill="#fff" fontSize={8.5} fontWeight={700}>
              A
            </text>
            <circle cx={lotX + lotPxW + 20} cy={toPxY(scene.sectionCut.yM)} r={8.5} fill={accent} />
            <text x={lotX + lotPxW + 20} y={toPxY(scene.sectionCut.yM) + 3} textAnchor="middle" fill="#fff" fontSize={8.5} fontWeight={700}>
              A’
            </text>
          </g>

          {/* Rubber-band Wall Drawing Preview */}
          {activeTool === 'wall' && wallStartPt && cursorWorld && (
            <g className="pointer-events-none">
              <line
                x1={toPxX(wallStartPt.x)}
                y1={toPxY(wallStartPt.y)}
                x2={toPxX(cursorWorld.x)}
                y2={toPxY(cursorWorld.y)}
                stroke={accent}
                strokeWidth={3.5}
                strokeDasharray="5 3"
              />
              <rect
                x={(toPxX(wallStartPt.x) + toPxX(cursorWorld.x)) / 2 - 30}
                y={(toPxY(wallStartPt.y) + toPxY(cursorWorld.y)) / 2 - 18}
                width={60}
                height={16}
                rx={4}
                fill={accent}
              />
              <text
                x={(toPxX(wallStartPt.x) + toPxX(cursorWorld.x)) / 2}
                y={(toPxY(wallStartPt.y) + toPxY(cursorWorld.y)) / 2 - 7}
                textAnchor="middle"
                fill="#fff"
                fontSize={9}
                fontFamily="monospace"
                fontWeight={600}
              >
                {Math.round(Math.hypot(cursorWorld.x - wallStartPt.x, cursorWorld.y - wallStartPt.y) * 1000)} mm
              </text>
            </g>
          )}

          {/* Hover Preview for Placing Doors/Windows */}
          {hoverWallHit && (
            <circle
              cx={toPxX(hoverWallHit.x)}
              cy={toPxY(hoverWallHit.y)}
              r={6}
              fill={accent}
              opacity={0.85}
              className="pointer-events-none"
            />
          )}

          {/* Measure Tape Overlay */}
          {measurePts.length === 2 && (
            <g className="pointer-events-none">
              <line
                x1={toPxX(measurePts[0].x)}
                y1={toPxY(measurePts[0].y)}
                x2={toPxX(measurePts[1].x)}
                y2={toPxY(measurePts[1].y)}
                stroke={accent}
                strokeWidth={1.6}
              />
              <circle cx={toPxX(measurePts[0].x)} cy={toPxY(measurePts[0].y)} r={3.5} fill={accent} />
              <circle cx={toPxX(measurePts[1].x)} cy={toPxY(measurePts[1].y)} r={3.5} fill={accent} />
            </g>
          )}

          {/* External Architectural Dimension Chains */}
          {layers.dimensions && (
            <g className="pointer-events-none" fontFamily="monospace" fontSize={9} fill={inkMuted}>
              {/* Top Lot Width Chain */}
              <line x1={lotX} y1={lotY - 18} x2={lotX + lotPxW} y2={lotY - 18} stroke={inkMuted} strokeWidth={0.9} />
              <line x1={lotX} y1={lotY - 23} x2={lotX} y2={lotY - 13} stroke={inkMuted} strokeWidth={0.9} />
              <line x1={lotX + lotPxW} y1={lotY - 23} x2={lotX + lotPxW} y2={lotY - 13} stroke={inkMuted} strokeWidth={0.9} />
              <text x={lotX + lotPxW / 2} y={lotY - 24} textAnchor="middle" fill={inkPrimary} fontWeight={600}>
                {Math.round(lot.widthM * 1000).toLocaleString('en-AU')} mm ({lot.widthM.toFixed(1)}m · {report.lotAreaSqm} m²)
              </text>

              {/* Right Lot Depth Chain (Offset well clear of Section A' bubble) */}
              <line x1={lotX + lotPxW + 36} y1={lotY} x2={lotX + lotPxW + 36} y2={lotY + lotPxH} stroke={inkMuted} strokeWidth={0.9} />
              <text
                x={lotX + lotPxW + 47}
                y={lotY + lotPxH / 2}
                textAnchor="middle"
                transform={`rotate(90 ${lotX + lotPxW + 47} ${lotY + lotPxH / 2})`}
              >
                {Math.round(lot.depthM * 1000).toLocaleString('en-AU')} mm DEPTH
              </text>

              {/* Street Label & North Symbol */}
              <text x={lotX + lotPxW / 2} y={lotY + lotPxH + 22} textAnchor="middle">
                STREET FRONTAGE · FRONT SETBACK {report.governingFrontSetbackM.toFixed(1)}m MIN
              </text>
              <g transform={`translate(${vbW - 40}, ${vbH - 42})`}>
                <circle cx={0} cy={0} r={14} fill={paperSurface} stroke={inkPrimary} strokeWidth={1.1} />
                <g transform={`rotate(${lot.orientationDeg})`}>
                  <polygon points="0,-10 3.5,5 0,2 -3.5,5" fill={inkPrimary} />
                </g>
                <text x={0} y={24} textAnchor="middle" fontSize={8.5} fill={inkPrimary} fontWeight={700}>
                  N
                </text>
              </g>
            </g>
          )}
        </svg>
      </div>

      {/* Bottom Precision Architectural Status Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-t border-[var(--studio-border)] bg-[var(--studio-surface)] text-[11px] font-mono text-[var(--studio-ink-muted)]">
        <span>
          {scene.walls.length} walls · {scene.openings.length} openings · {scene.dwellingCount}{' '}
          dwelling{scene.dwellingCount > 1 ? 's' : ''}
        </span>
        <span>
          {cursorWorld
            ? `X ${(cursorWorld.x * 1000).toFixed(0)} · Y ${(cursorWorld.y * 1000).toFixed(0)} mm`
            : 'Click & drag endpoints or select Wall (W) to free design'}
        </span>
      </div>
    </div>
  );
}
