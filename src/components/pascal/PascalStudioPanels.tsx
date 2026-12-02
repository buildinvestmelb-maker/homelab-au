'use client';

import {
  BuildPanelRoomsSection,
  BuildPanelSection,
  DaylightMenu,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  EdgesToggleItem,
  ItemsPanel,
  MaterialPaintPanel,
  QualityMenu,
  armMaterialPaint,
  selectWallDrawVariant,
  useEditor,
  useWallDrawVariant,
} from '@pascal-app/editor';
import { useViewer } from '@pascal-app/viewer';
import {
  Box,
  BrickWall,
  Camera,
  Columns3,
  DoorOpen,
  Fence,
  Footprints,
  Home,
  Layers,
  LayoutGrid,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  StairsArrowUpRight,
  Waves,
} from 'lucide-react';
import { createContext, useContext, useEffect } from 'react';
import type { AustralianState } from '../../bridge/types';
import { AUSTRALIAN_STATES } from '../../bridge/types';
import {
  TYPOLOGY_PRESETS,
} from '../../engines/cad/architecturalPresets';
import { ComplianceAndCopilotRail } from '../ComplianceAndCopilotRail';
import type {
  ArchitecturalScene,
  LifecycleStage,
  SceneMetricsSummary,
  TypologyPresetId,
} from '../../types/architecture';
import type {
  AiChatMessage,
  BushfireAttackLevel,
  ComplianceReport,
  EstateGuidelineProfile,
  FacadePaletteId,
  HomeDesignModel,
  LotFrontageType,
  LotGeometry,
  RoofColour,
  RoofType,
} from '../../types/homeDesign';

export interface HomeLabStudioContextValue {
  lot: LotGeometry;
  estate: EstateGuidelineProfile;
  design: HomeDesignModel;
  scene: ArchitecturalScene;
  metrics: SceneMetricsSummary;
  report: ComplianceReport;
  overlookingAlerts: number;
  lifecycleStage: LifecycleStage;
  lotValidationError: string | null;
  messages: AiChatMessage[];
  aiBusy: boolean;
  aiError: string | null;
  aiNotice: string | null;
  archVizBusy: boolean;
  showB17Prism: boolean;
  setShowB17Prism: (v: boolean) => void;
  onSelectPreset: (id: TypologyPresetId) => void;
  onLotChange: (patch: Partial<LotGeometry>) => void;
  onStateChange: (state: AustralianState) => void;
  onDesignPatch: (patch: Partial<HomeDesignModel>) => void;
  onSceneStylePatch: (patch: Partial<ArchitecturalScene>) => void;
  onOpenEstatesTab: () => void;
  onOpenSolverModal: () => void;
  onCaptureArchVizPlate: () => void;
  onSendPrompt: (prompt: string) => void;
  onApplyProposedPatch: (messageId: string, patch: Partial<HomeDesignModel>) => void;
  onAutoFixAll: () => void;
}

export const HomeLabStudioContext = createContext<HomeLabStudioContextValue | null>(null);

export function useHomeLabStudio(): HomeLabStudioContextValue {
  const ctx = useContext(HomeLabStudioContext);
  if (!ctx) {
    throw new Error('HomeLabStudioContext is unavailable outside HomeLabPascalStudio.');
  }
  return ctx;
}

const PASCAL_BUILD_TOOLS = [
  { kind: 'wall', label: 'Wall', icon: BrickWall, hint: 'W' },
  { kind: 'door', label: 'Door', icon: DoorOpen, hint: 'D' },
  { kind: 'window', label: 'Window', icon: LayoutGrid, hint: 'N' },
  { kind: 'slab', label: 'Floor Slab', icon: Square, hint: 'S' },
  { kind: 'ceiling', label: 'Ceiling', icon: Layers, hint: '' },
  { kind: 'roof', label: 'Roof', icon: Home, hint: 'R' },
  { kind: 'stair', label: 'Stair', icon: StairsArrowUpRight, hint: '' },
  { kind: 'column', label: 'Column', icon: Columns3, hint: '' },
  { kind: 'zone', label: 'Room Zone', icon: Box, hint: 'Z' },
  { kind: 'fence', label: 'Boundary Fence', icon: Fence, hint: '' },
] as const;

function activatePascalBuildTool(kind: string): void {
  const ed = useEditor.getState();
  ed.setPhase('building');
  ed.setMode('build');
  ed.setTool(kind as Parameters<typeof ed.setTool>[0]);
}

/**
 * Native Pascal 3D + 2D Build Tool Palette hosted inside Pascal Editor v2 sidebar.
 */
export function PascalBuildToolsPanel() {
  const activeTool = useEditor((s) => s.tool);
  const mode = useEditor((s) => s.mode);
  const wallVariant = useWallDrawVariant();

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-3 text-xs">
      <div className="rounded-none border border-border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
        Native <strong>@pascal-app/editor</strong> parametric BIM tools. Every wall, door,
        window, slab, or roof edit syncs live into Gate 1 Estate DAP &amp; Gate 2 NCC 2022 checks.
      </div>

      <BuildPanelRoomsSection
        activeVariant={mode === 'build' && activeTool === 'wall' ? wallVariant : null}
        onSelect={(variant) => {
          const ed = useEditor.getState();
          ed.setPhase('building');
          ed.setMode('build');
          selectWallDrawVariant(variant);
        }}
      />

      <BuildPanelSection
        hint="Boolean CSG cutouts & parametric joints"
        id="homelab-pascal-primitives"
        title="Architectural Elements"
      >
        <div className="grid grid-cols-2 gap-1.5">
          {PASCAL_BUILD_TOOLS.map(({ kind, label, icon: Icon, hint }) => {
            const active = mode === 'build' && activeTool === kind;
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={active}
                onClick={() => activatePascalBuildTool(kind)}
                className={`flex items-center justify-between gap-2 rounded-none border px-2.5 py-2 text-left text-xs font-medium cursor-pointer ${
                  active
                    ? 'border-[var(--studio-accent)] bg-[var(--studio-warn-bg)] text-[var(--studio-ink)]'
                    : 'border-[var(--studio-border)] bg-[var(--studio-surface-2)] hover:bg-[var(--studio-surface)] text-[var(--studio-ink)]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--studio-accent)]" />
                  <span className="truncate">{label}</span>
                </span>
                {hint && (
                  <span className="font-mono text-[10px] text-muted-foreground">{hint}</span>
                )}
              </button>
            );
          })}
        </div>
      </BuildPanelSection>
    </div>
  );
}

/**
 * Native Pascal PBR Material Painting Panel.
 */
export function PascalPaintToolsPanel() {
  useEffect(() => {
    armMaterialPaint();
    return () => {
      const ed = useEditor.getState();
      if (ed.mode === 'material-paint') ed.setMode('select');
    };
  }, []);

  return (
    <div className="flex h-full flex-col overflow-y-auto p-3">
      <MaterialPaintPanel />
    </div>
  );
}

/**
 * Native Pascal 3D Furniture, Kitchen & Bath Catalog.
 */
export function PascalItemsCatalogPanel() {
  return <ItemsPanel showSourceFilter={false} showTagFilters={false} />;
}

/**
 * Home.lab Australian Brief, Typology Presets, Active Trading Estate & Lot Panel.
 */
export function HomeLabBriefTabPanel() {
  const {
    lot,
    estate,
    design,
    scene,
    lotValidationError,
    onSelectPreset,
    onLotChange,
    onStateChange,
    onDesignPatch,
    onSceneStylePatch,
    onOpenEstatesTab,
    onOpenSolverModal,
  } = useHomeLabStudio();

  const balOptions: BushfireAttackLevel[] = [
    'BAL-LOW',
    'BAL-12.5',
    'BAL-19',
    'BAL-29',
    'BAL-40',
    'BAL-FZ',
  ];
  const frontageOptions: Array<{ value: LotFrontageType; label: string }> = [
    { value: 'standard', label: 'Standard' },
    { value: 'corner', label: 'Corner Lot' },
    { value: 'zero-lot', label: 'Zero-Lot' },
  ];
  const roofOptions: Array<{ value: RoofType; label: string }> = [
    { value: 'hip', label: 'Hip Roof' },
    { value: 'gable', label: 'Gable Roof' },
    { value: 'skillion', label: 'Skillion' },
    { value: 'flat-parapet', label: 'Flat Parapet' },
  ];
  const roofColourOptions: RoofColour[] = [
    'Surfmist (Light)',
    'Shale Grey (Medium-Light)',
    'Woodland Grey (Medium-Dark)',
    'Monument (Dark)',
  ];
  const paletteOptions: Array<{ value: FacadePaletteId; label: string }> = [
    { value: 'melbourne-brick', label: 'Melbourne Kiln Brick & Spotted Gum' },
    { value: 'coastal-render', label: 'Coastal Render & Blackbutt' },
    { value: 'sandstone-cedar', label: 'Sydney Sandstone & Cedar' },
    { value: 'contemporary-charcoal', label: 'Contemporary Charcoal & Concrete' },
  ];

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
      <button
        type="button"
        onClick={onOpenSolverModal}
        className="w-full inline-flex items-center justify-center gap-1.5 rounded-none bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] px-3 py-2 text-xs font-semibold text-[var(--studio-accent-ink)] cursor-pointer"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
        Solve Lot (3 Code-Screened Options)
      </button>

      {/* Typology & Presets */}
      <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-2.5 space-y-1.5">
        <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--studio-ink-soft)]">
          Australian Typologies
        </div>
        {TYPOLOGY_PRESETS.map((p) => {
          const active = scene.typology === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPreset(p.id)}
              className={`w-full rounded-none border px-2.5 py-1.5 text-left transition cursor-pointer ${
                active
                  ? 'border-[var(--studio-accent)] bg-[var(--studio-surface-2)]'
                  : 'border-transparent hover:border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)]/60'
              }`}
            >
              <div className="text-[11px] font-semibold text-[var(--studio-ink)]">{p.title}</div>
              <div className="text-[10px] text-[var(--studio-ink-muted)] truncate">{p.subtitle}</div>
            </button>
          );
        })}
      </div>

      {/* Active Trading Estate & Lot Controls */}
      <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--studio-accent)]">
            Active Trading Project
          </span>
          <button
            type="button"
            onClick={onOpenEstatesTab}
            className="text-[10px] font-mono underline text-[var(--studio-ink)] cursor-pointer"
          >
            Browse All
          </button>
        </div>
        <div>
          <div className="text-xs font-semibold text-[var(--studio-ink)]">{estate.estateName}</div>
          <div className="text-[10px] text-[var(--studio-ink-muted)]">
            {estate.suburb}, {estate.state} · {estate.developer}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">State</span>
            <select
              aria-label="Australian State"
              value={lot.state}
              onChange={(e) => onStateChange(e.target.value as AustralianState)}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] text-[var(--studio-ink)]"
            >
              {AUSTRALIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">Width (m)</span>
            <input
              aria-label="Lot Width (m)"
              type="number"
              step="0.5"
              value={lot.widthM}
              onChange={(e) => onLotChange({ widthM: Number(e.target.value) })}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] font-mono text-[var(--studio-ink)]"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">Depth (m)</span>
            <input
              aria-label="Lot Depth (m)"
              type="number"
              step="0.5"
              value={lot.depthM}
              onChange={(e) => onLotChange({ depthM: Number(e.target.value) })}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] font-mono text-[var(--studio-ink)]"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">Lot Type</span>
            <select
              aria-label="Lot Type"
              value={lot.frontageType}
              onChange={(e) => onLotChange({ frontageType: e.target.value as LotFrontageType })}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] text-[var(--studio-ink)]"
            >
              {frontageOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">AS 3959 BAL</span>
            <select
              aria-label="Bushfire Attack Level"
              value={lot.balRating}
              onChange={(e) => onLotChange({ balRating: e.target.value as BushfireAttackLevel })}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] text-[var(--studio-ink)]"
            >
              {balOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
        </div>

        {lotValidationError && (
          <div
            role="alert"
            className="rounded-none border px-2 py-1.5 text-[11px]"
            style={{
              borderColor: 'var(--studio-err)',
              backgroundColor: 'var(--studio-err-bg)',
              color: 'var(--studio-err)',
            }}
          >
            {lotValidationError}
          </div>
        )}
      </div>

      {/* Materiality, Roof & Statutory Clearances */}
      <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-2.5 space-y-2">
        <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--studio-ink-soft)]">
          Envelope, Roof &amp; Clearances
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">Roof Form</span>
            <select
              aria-label="Roof Form"
              value={scene.roofType}
              onChange={(e) => {
                const rt = e.target.value as RoofType;
                onSceneStylePatch({ roofType: rt });
                onDesignPatch({ roofType: rt });
              }}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] text-[var(--studio-ink)]"
            >
              {roofOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">Colorbond</span>
            <select
              aria-label="Roof Colour"
              value={scene.roofColour}
              onChange={(e) => {
                const rc = e.target.value as RoofColour;
                onSceneStylePatch({ roofColour: rc });
                onDesignPatch({ roofColour: rc });
              }}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] text-[var(--studio-ink)]"
            >
              {roofColourOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block space-y-0.5">
          <span className="text-[10px] text-[var(--studio-ink-muted)]">Architectural Palette</span>
          <select
            aria-label="Architectural Palette"
            value={scene.facadePalette}
            onChange={(e) => {
              const fp = e.target.value as FacadePaletteId;
              onSceneStylePatch({ facadePalette: fp });
              onDesignPatch({ facadePalette: fp });
            }}
            className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] text-[var(--studio-ink)]"
          >
            {paletteOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">Front Setback (m)</span>
            <input
              aria-label="Front Setback (m)"
              type="number"
              step="0.1"
              value={design.frontSetbackM}
              onChange={(e) => onDesignPatch({ frontSetbackM: Number(e.target.value) })}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] font-mono text-[var(--studio-ink)]"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">Garage W (m)</span>
            <input
              aria-label="Garage Width (m)"
              type="number"
              step="0.1"
              value={design.garageWidthM}
              onChange={(e) => onDesignPatch({ garageWidthM: Number(e.target.value) })}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] font-mono text-[var(--studio-ink)]"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">Corridor (mm)</span>
            <input
              aria-label="Corridor Width (mm)"
              type="number"
              step="10"
              value={design.entryCorridorWidthMm}
              onChange={(e) => onDesignPatch({ entryCorridorWidthMm: Number(e.target.value) })}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] font-mono text-[var(--studio-ink)]"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[var(--studio-ink-muted)]">Entry Door (mm)</span>
            <input
              aria-label="Entry Door Clear Width (mm)"
              type="number"
              step="10"
              value={design.entryDoorClearWidthMm}
              onChange={(e) => onDesignPatch({ entryDoorClearWidthMm: Number(e.target.value) })}
              className="w-full rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-[11px] font-mono text-[var(--studio-ink)]"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

/**
 * Home.lab Dual-Gate Compliance Audit + AI Studio Partner docked inside Pascal's v2 column.
 */
export function HomeLabAuditTabPanel() {
  const {
    lot,
    estate,
    report,
    overlookingAlerts,
    messages,
    aiBusy,
    aiError,
    aiNotice,
    onSendPrompt,
    onApplyProposedPatch,
    onAutoFixAll,
  } = useHomeLabStudio();

  return (
    <div className="flex h-full flex-col overflow-y-auto p-2.5">
      <ComplianceAndCopilotRail
        aiBusy={aiBusy}
        aiError={aiError}
        aiNotice={aiNotice}
        estate={estate}
        lot={lot}
        messages={messages}
        onApplyProposedPatch={onApplyProposedPatch}
        onAutoFixAll={onAutoFixAll}
        onSendPrompt={onSendPrompt}
        overlookingAlerts={overlookingAlerts}
        report={report}
      />
    </div>
  );
}

function togglePascalWalkthrough(): void {
  const v = useViewer.getState();
  v.setWalkthroughMode(!v.walkthroughMode);
}

/**
 * Left floating viewer toolbar over Pascal's 3D/2D viewport:
 * ResCode B17 3D Envelope toggle + 1-Click First-Person Walkthrough + Display Modes.
 */
export function PascalViewerToolbarLeft() {
  const { showB17Prism, setShowB17Prism, report } = useHomeLabStudio();
  const isWalkthrough = useViewer((s) => s.walkthroughMode);
  const levelMode = useViewer((s) => s.levelMode);
  const wallMode = useViewer((s) => s.wallMode);

  const cycleLevelMode = () => {
    const order = ['stacked', 'exploded', 'solo'] as const;
    const idx = order.indexOf(levelMode as (typeof order)[number]);
    const next = order[(idx + 1) % order.length];
    useViewer.getState().setLevelMode(next);
  };

  const cycleWallMode = () => {
    const order = ['up', 'cutaway', 'down'] as const;
    const idx = order.indexOf(wallMode as (typeof order)[number]);
    const next = order[(idx + 1) % order.length];
    useViewer.getState().setWallMode(next);
  };

  const b17Active = showB17Prism || !report.readyForSubmission;

  return (
    <div className="inline-flex h-8 flex-nowrap items-center overflow-hidden rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface)]/95 px-0.5 sm:px-1 backdrop-blur-md gap-0.5 whitespace-nowrap">
      <button
        type="button"
        onClick={togglePascalWalkthrough}
        title="First-Person 1.6m Eye-Level Walkthrough inside Pascal 3D"
        className={`inline-flex h-6 items-center gap-1 rounded-none px-1.5 sm:px-2 text-[11px] font-medium cursor-pointer ${
          isWalkthrough
            ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-ink)]'
            : 'text-[var(--studio-ink)] hover:bg-[var(--studio-surface-2)]'
        }`}
      >
        <Footprints className="h-3.5 w-3.5 shrink-0" />
        <span>{isWalkthrough ? 'Exit' : 'Walk'}</span>
      </button>

      <button
        type="button"
        onClick={() => setShowB17Prism(!showB17Prism)}
        title="Toggle 3D ResCode B17 / Estate Daylight Envelope Prism"
        className="inline-flex h-6 items-center gap-1 rounded-none px-1.5 sm:px-2 text-[11px] font-mono font-medium cursor-pointer"
        style={
          b17Active
            ? {
                backgroundColor: report.readyForSubmission
                  ? 'var(--studio-warn-bg)'
                  : 'var(--studio-err-bg)',
                color: report.readyForSubmission ? 'var(--studio-warn)' : 'var(--studio-err)',
              }
            : { color: 'var(--studio-ink)' }
        }
      >
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
        <span>B17</span>
      </button>

      <button
        type="button"
        onClick={cycleWallMode}
        title="Cycle Wall Display (Full / Cutaway / Low)"
        className="hidden sm:inline-flex h-6 items-center gap-1 rounded-none px-1.5 text-[11px] text-[var(--studio-ink)] hover:bg-[var(--studio-surface-2)] cursor-pointer"
      >
        <Waves className="h-3.5 w-3.5 shrink-0" />
        <span className="capitalize hidden lg:inline">{wallMode}</span>
      </button>

      <button
        type="button"
        onClick={cycleLevelMode}
        title="Cycle Storey Mode (Stacked / Exploded / Solo)"
        className="hidden xl:inline-flex h-6 items-center gap-1 rounded-none px-1.5 text-[11px] text-[var(--studio-ink)] hover:bg-[var(--studio-surface-2)] cursor-pointer"
      >
        <Layers className="h-3.5 w-3.5 shrink-0" />
        <span className="capitalize">{levelMode}</span>
      </button>
    </div>
  );
}

/**
 * Right floating viewer toolbar over Pascal's 3D/2D viewport:
 * Native Pascal DaylightMenu, QualityMenu, Edges toggle + 1-Click ArchViz Presentation Plate.
 */
export function PascalViewerToolbarRight() {
  const { archVizBusy, onCaptureArchVizPlate } = useHomeLabStudio();

  return (
    <div className="inline-flex h-8 items-center gap-0.5 sm:gap-1 rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface)]/95 px-1 sm:px-1.5 backdrop-blur-md">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title="Daylight, Quality & Technical Edges"
            className="inline-flex h-6 items-center gap-1 rounded-none px-1.5 sm:px-2 text-[11px] font-medium text-[var(--studio-ink)] hover:bg-[var(--studio-surface-2)] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Display</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48 rounded-none">
          <DaylightMenu />
          <QualityMenu />
          <EdgesToggleItem />
        </DropdownMenuContent>
      </DropdownMenu>

      <button
        type="button"
        disabled={archVizBusy}
        aria-label="Capture High-Resolution ArchViz Presentation Plate"
        onClick={onCaptureArchVizPlate}
        title="Capture High-Resolution ArchViz Presentation Plate (.PNG)"
        className="inline-flex h-6 items-center gap-1 rounded-none bg-[var(--studio-ink)] px-1.5 sm:px-2 text-[11px] font-semibold text-[var(--studio-bg)] hover:opacity-90 disabled:opacity-60 cursor-pointer"
      >
        <Camera className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{archVizBusy ? 'Capturing…' : 'ArchViz Plate'}</span>
      </button>
    </div>
  );
}
