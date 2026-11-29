import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  Save,
  Sparkles,
  Sun,
  Undo2,
} from 'lucide-react';
import {
  AUSTRALIAN_STATES,
  getMga2020FromLng,
  type AustralianState,
  type SiteProject,
} from './bridge/types';
import { useOSBridge } from './bridge/useOSBridge';
import { ArchitecturalRenderer3D } from './components/ArchitecturalRenderer3D';
import { AuthWelcomeScreen } from './components/AuthWelcomeScreen';
import { ComplianceAndCopilotRail } from './components/ComplianceAndCopilotRail';
import { ElevationsAndSectionView } from './components/ElevationsAndSectionView';
import { EstateDiscoveryPanel } from './components/EstateDiscoveryPanel';
import { ExportsAndHistoryPanel } from './components/ExportsAndHistoryPanel';
import { FreeDesignCanvas2D } from './components/FreeDesignCanvas2D';
import { ImportHubPanel } from './components/ImportHubPanel';
import { LotSolverModal } from './components/LotSolverModal';
import { SchedulesAndQsPanel } from './components/SchedulesAndQsPanel';
import {
  deleteUserProject,
  getPrivateProjectById,
  listUserProjects,
  loadActiveSession,
  saveUserProjectIdempotent,
  signOutUser,
  type HomeLabUserSession,
} from './data/cloudHomeStore';
import {
  ACTIVE_TRADING_ESTATES,
  STATE_CAPITAL_DEFAULTS,
  getEstatesForState,
} from './data/tradingEstates';
import { queryAiDesignCopilot } from './engines/ai/copilotClient';
import {
  TYPOLOGY_PRESETS,
  buildArchitecturalPreset,
} from './engines/cad/architecturalPresets';
import {
  solveThreeArchitecturalOptions,
  type GenerativeLotOption,
} from './engines/cad/generativeLotSolver';
import {
  computeSceneMetrics,
  convertDxfVectorsToWalls,
  syncSceneToComplianceModel,
} from './engines/cad/geometryQueries';
import {
  createInitialDesignForEstate,
  evaluateDualGateCompliance,
  solveComplianceAutoFix,
  validateLotBounds,
  validatePositiveDimension,
  validateProjectNameInput,
} from './engines/compliance/dualGateEngine';
import type { ImportExecutionResult } from './engines/import/importEngine';
import type {
  ArchitecturalScene,
  CadLayerVisibility,
  CadTool,
  FurnitureKind,
  LifecycleStage,
  OpeningKind,
  RenderStyle,
  StudioTheme,
  TypologyPresetId,
  WallConstructionType,
} from './types/architecture';
import type {
  AiChatMessage,
  BushfireAttackLevel,
  EstateGuidelineProfile,
  FacadePaletteId,
  HomeDesignModel,
  ImportedAssetSummary,
  LotFrontageType,
  LotGeometry,
  RoofColour,
  RoofType,
  SavedHomeProject,
} from './types/homeDesign';

type WorkspaceTab = 'studio' | 'elevations' | 'schedules' | 'estates' | 'imports' | 'exports';
type ViewportSplitMode = 'split' | '2d' | '3d';

const LIFECYCLE_STAGES: Array<{
  id: LifecycleStage;
  label: string;
  badge: string;
  desc: string;
  defaultRender: RenderStyle;
}> = [
  {
    id: 'studio-y1',
    label: 'Concept',
    badge: 'Yr 1 Studio',
    desc: 'Uncluttered sketching, massing & white-card clay model',
    defaultRender: 'clay-model',
  },
  {
    id: 'design-dev',
    label: 'Design Dev',
    badge: 'Graduate CAD',
    desc: 'Free wall/opening CAD + active estate DAP guidelines',
    defaultRender: 'pbr-daylight',
  },
  {
    id: 'documentation',
    label: 'Documentation',
    badge: 'Architect',
    desc: 'Working drawings, Section A–A’, Door/Window schedules & NCC',
    defaultRender: 'pbr-daylight',
  },
  {
    id: 'principal',
    label: 'Principal',
    badge: '30-Yr Director',
    desc: 'Townhomes, FRL party walls, overlooking arcs, QS cost & dusk renders',
    defaultRender: 'golden-dusk',
  },
];

function createDefaultLot(estate: EstateGuidelineProfile): LotGeometry {
  return {
    widthM: estate.defaultLotW,
    depthM: estate.defaultLotD,
    frontageType: 'standard',
    orientationDeg: 180,
    state: estate.state,
    lga: estate.lga,
    address: `${estate.suburb}, ${estate.state}`,
    parcelId: 'Lot 4218 · Stage 42',
    lat: estate.lat,
    lng: estate.lng,
    slopePct: 1.5,
    balRating: 'BAL-LOW',
    rearEasementM: 2.0,
    sideEasementM: 0,
  };
}

function readTabFromUrl(): WorkspaceTab {
  if (typeof window === 'undefined') return 'studio';
  const t = new URLSearchParams(window.location.search).get('tab');
  if (
    t === 'studio' ||
    t === 'elevations' ||
    t === 'schedules' ||
    t === 'estates' ||
    t === 'imports' ||
    t === 'exports'
  ) {
    return t;
  }
  return 'studio';
}

function readProjectIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('project')?.trim() || null;
}

export default function App() {
  const defaultEstate = ACTIVE_TRADING_ESTATES[0];
  const initialLot = useMemo(() => createDefaultLot(defaultEstate), [defaultEstate]);
  const initialScene = useMemo(
    () => buildArchitecturalPreset('pavilion-4bed', initialLot, defaultEstate),
    [defaultEstate, initialLot],
  );
  const initialBaseDesign = useMemo(
    () => createInitialDesignForEstate(defaultEstate, initialLot),
    [defaultEstate, initialLot],
  );

  // Studio Theme (Default: Crisp Architectural Paper — toggleable to Warm Graphite)
  const [theme, setTheme] = useState<StudioTheme>('paper');
  const [lifecycle, setLifecycle] = useState<LifecycleStage>('design-dev');
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(true);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(true);

  const [session, setSession] = useState<HomeLabUserSession | null>(() => loadActiveSession());
  const [accessDeniedNotice, setAccessDeniedNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => readTabFromUrl());
  const [splitMode, setSplitMode] = useState<ViewportSplitMode>('split');
  const [activeLevel, setActiveLevel] = useState<1 | 2>(1);
  const [renderActive, setRenderActive] = useState(true);
  const [bridgeEmbedded, setBridgeEmbedded] = useState(false);
  const [solverOpen, setSolverOpen] = useState(false);

  // Active CAD Free-Design Tool State
  const [activeTool, setActiveTool] = useState<CadTool>('select');
  const [wallDrawType, setWallDrawType] = useState<WallConstructionType>('external-brick');
  const [doorDrawKind, setDoorDrawKind] = useState<OpeningKind>('internal-door');
  const [windowDrawKind, setWindowDrawKind] = useState<OpeningKind>('window');
  const [furnitureDrawKind, setFurnitureDrawKind] = useState<FurnitureKind>('kitchen-island');
  const [layers, setLayers] = useState<CadLayerVisibility>({
    walls: true,
    openings: true,
    furniture: true,
    dimensions: true,
    setbacks: true,
    easements: true,
    overlookingArcs: false,
    underlay: true,
  });

  // Core Project & BIM/CAD Scene State
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('Woodlea Pavilion Residence — Lot 4218');
  const [lot, setLot] = useState<LotGeometry>(initialLot);
  const [estate, setEstate] = useState<EstateGuidelineProfile>(defaultEstate);
  const [scene, setScene] = useState<ArchitecturalScene>(initialScene);
  const [manualOverrides, setManualOverrides] = useState<Partial<HomeDesignModel>>({});
  const [importedAsset, setImportedAsset] = useState<ImportedAssetSummary | null>(null);

  // Undo / Redo Stack on full ArchitecturalScene
  const [pastScenes, setPastScenes] = useState<ArchitecturalScene[]>([]);
  const [futureScenes, setFutureScenes] = useState<ArchitecturalScene[]>([]);

  // Validation, Persistence & Idempotency
  const [dimError, setDimError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const draftIdemKeyRef = useRef(`draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  const [savedProjects, setSavedProjects] = useState<SavedHomeProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  // AI Studio Partner State
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'msg-welcome',
      role: 'assistant',
      timestamp: new Date().toISOString(),
      provider: 'deterministic-solver',
      content: `Studio ready on ${defaultEstate.estateName} (${defaultEstate.state}). Free-draw walls (W), cut doors/windows (D/G), switch to a 3-Unit Townhome Row, or drag any wall vertex to test live Dual-Gate compliance.`,
    },
  ]);

  // Apply root theme class cleanly
  useEffect(() => {
    document.documentElement.classList.toggle('theme-graphite', theme === 'graphite');
  }, [theme]);

  // Compute live BIM metrics + synced compliance model + Dual-Gate report
  const sceneMetrics = useMemo(() => computeSceneMetrics(lot, scene), [lot, scene]);

  const design: HomeDesignModel = useMemo(() => {
    const synced = syncSceneToComplianceModel(initialBaseDesign, lot, scene);
    return {
      ...synced,
      ...manualOverrides,
    };
  }, [initialBaseDesign, lot, manualOverrides, scene]);

  const report = useMemo(() => {
    const base = evaluateDualGateCompliance(lot, estate, design);
    return {
      ...base,
      totalGfaSqm: sceneMetrics.totalGfaSqm || base.totalGfaSqm,
      australianSquares: sceneMetrics.australianSquares || base.australianSquares,
      estimatedBuildCostAud:
        sceneMetrics.totalQsCostAud > 0 ? sceneMetrics.totalQsCostAud : base.estimatedBuildCostAud,
    };
  }, [design, estate, lot, sceneMetrics]);

  const markDraftMutated = useCallback(() => {
    draftIdemKeyRef.current = `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setSaveBanner(null);
  }, []);

  const solvedOptions = useMemo(
    () => (solverOpen ? solveThreeArchitecturalOptions(lot, estate) : []),
    [estate, lot, solverOpen],
  );

  const handleApplySolvedOption = (opt: GenerativeLotOption) => {
    setPastScenes((p) => [...p.slice(-24), scene]);
    setFutureScenes([]);
    setScene(opt.scene);
    setManualOverrides({});
    setActiveLevel(1);
    setSolverOpen(false);
    if (opt.scene.dwellingCount >= 2) {
      setLayers((l) => ({ ...l, overlookingArcs: true }));
    }
    setMessages((prev) => [
      ...prev,
      {
        id: `solve-${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        provider: 'deterministic-solver',
        content: `Applied Option ${opt.optionLetter} (${opt.title}): ${opt.metrics.totalGfaSqm} m² (${opt.metrics.australianSquares} sq), QS $${opt.report.estimatedBuildCostAud.toLocaleString('en-AU')}, Est. Margin ${opt.estDevelopmentMarginPct}%. All walls, openings, and 3D envelope are live and editable.`,
      },
    ]);
    markDraftMutated();
  };

  const updateSceneWithHistory = useCallback(
    (updater: (prev: ArchitecturalScene) => ArchitecturalScene) => {
      setScene((prev) => {
        setPastScenes((p) => [...p.slice(-24), prev]);
        setFutureScenes([]);
        return updater(prev);
      });
      setManualOverrides({});
      markDraftMutated();
    },
    [markDraftMutated],
  );

  const handleUndo = () => {
    if (pastScenes.length === 0) return;
    const prev = pastScenes[pastScenes.length - 1];
    setPastScenes((p) => p.slice(0, -1));
    setFutureScenes((f) => [scene, ...f]);
    setScene(prev);
    setManualOverrides({});
    markDraftMutated();
  };

  const handleRedo = () => {
    if (futureScenes.length === 0) return;
    const next = futureScenes[0];
    setFutureScenes((f) => f.slice(1));
    setPastScenes((p) => [...p, scene]);
    setScene(next);
    setManualOverrides({});
    markDraftMutated();
  };

  // Lifecycle stage switching adapts studio complexity cleanly (Year 1 -> 30-Year Principal)
  const handleSelectLifecycle = (stage: LifecycleStage) => {
    setLifecycle(stage);
    if (stage === 'studio-y1') {
      setRightDrawerOpen(false);
      setLayers((l) => ({ ...l, overlookingArcs: false }));
    } else if (stage === 'design-dev') {
      setRightDrawerOpen(true);
    } else if (stage === 'documentation') {
      setRightDrawerOpen(true);
      setLayers((l) => ({ ...l, dimensions: true, setbacks: true }));
    } else if (stage === 'principal') {
      setRightDrawerOpen(true);
      setLayers((l) => ({ ...l, overlookingArcs: true, dimensions: true, setbacks: true }));
    }
  };

  // Keyboard shortcuts for fast CAD drafting (V/W/D/G/F/M/X/E)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (k === 'v' || k === 'escape') setActiveTool('select');
      else if (k === 'w') setActiveTool('wall');
      else if (k === 'd') setActiveTool('door');
      else if (k === 'g') setActiveTool('window');
      else if (k === 'f') setActiveTool('furniture');
      else if (k === 'm') setActiveTool('measure');
      else if (k === 'x') setActiveTool('section');
      else if (k === 'e') setActiveTool('erase');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // URL Navigation Sync (Back / Forward / Refresh recovery)
  const navigateTab = useCallback(
    (tab: WorkspaceTab, projectIdOverride?: string | null) => {
      setActiveTab(tab);
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      params.set('tab', tab);
      const pid = projectIdOverride !== undefined ? projectIdOverride : activeProjectId;
      if (pid) params.set('project', pid);
      else params.delete('project');
      window.history.pushState({ tab, projectId: pid }, '', `${window.location.pathname}?${params.toString()}`);
    },
    [activeProjectId],
  );

  useEffect(() => {
    const onPop = () => setActiveTab(readTabFromUrl());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Load private saved projects + enforce Strict Private Data Wall on ?project=<id>
  useEffect(() => {
    const requestedId = readProjectIdFromUrl();
    if (!session) {
      if (requestedId) {
        setAccessDeniedNotice(
          'Sign in with the account that owns this home design to open a private project link.',
        );
      }
      return;
    }

    let cancelled = false;
    setLoadingProjects(true);

    (async () => {
      try {
        const list = await listUserProjects(session);
        if (cancelled) return;
        setSavedProjects(list);

        if (requestedId) {
          const allowed = await getPrivateProjectById(session, requestedId);
          if (cancelled) return;
          if (allowed) {
            setActiveProjectId(allowed.id);
            setProjectName(allowed.name);
            setLot(allowed.lot);
            setEstate(allowed.estate);
            if (allowed.scene) {
              setScene(allowed.scene);
            } else {
              setScene(buildArchitecturalPreset('pavilion-4bed', allowed.lot, allowed.estate));
            }
            setManualOverrides({});
            setAccessDeniedNotice(null);
          } else {
            setSaveError(
              'Access blocked: that project link does not belong to your signed-in account or no longer exists.',
            );
            const params = new URLSearchParams(window.location.search);
            params.delete('project');
            const qs = params.toString();
            window.history.replaceState({}, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setSaveError(err instanceof Error ? err.message : 'Unable to load saved projects.');
        }
      } finally {
        if (!cancelled) setLoadingProjects(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session]);

  // Bidirectional @devaware/os-bridge integration
  const handleInboundSiteProject = useCallback(
    (incoming: SiteProject) => {
      if (!incoming?.location) return;
      const st = incoming.location.state;
      const area = incoming.geometry?.grossAreaSqm;
      const estW = area && area >= 80 && area <= 50000 ? Number(Math.sqrt(area / 2.2).toFixed(1)) : lot.widthM;
      const estD = area && area >= 80 && area <= 50000 ? Number((area / estW).toFixed(1)) : lot.depthM;
      const nextEst = getEstatesForState(st)[0] ?? estate;
      const nextLot: LotGeometry = {
        ...lot,
        state: st,
        lga: incoming.location.lga || lot.lga,
        address: incoming.location.address || lot.address,
        parcelId: incoming.geometry?.parcelId || lot.parcelId,
        lat: incoming.location.lat,
        lng: incoming.location.lng,
        widthM: Math.max(8, Math.min(80, estW)),
        depthM: Math.max(15, Math.min(140, estD)),
        balRating: incoming.environment?.bushfireAttackLevel || lot.balRating,
      };
      setLot(nextLot);
      setEstate(nextEst);
      if (incoming.name) setProjectName(incoming.name);
      updateSceneWithHistory((prev) => buildArchitecturalPreset(prev.typology, nextLot, nextEst));
    },
    [estate, lot, updateSceneWithHistory],
  );

  const { openCompanionApp } = useOSBridge({
    projectName,
    lot,
    design,
    report,
    onInboundProject: handleInboundSiteProject,
    onRenderStateChange: setRenderActive,
    onBridgeModeChange: setBridgeEmbedded,
  });

  // Switch Architectural Typology Preset (Detached Pavilion / Small Lot 2St / 3-Unit Townhome / Duplex / Blank Freehand)
  const handleSelectTypology = (presetId: TypologyPresetId) => {
    const meta = TYPOLOGY_PRESETS.find((p) => p.id === presetId);
    const nextLot =
      presetId === 'townhome-row-3unit' && lot.widthM < 16
        ? { ...lot, widthM: 18.0, depthM: Math.max(30, lot.depthM) }
        : presetId === 'narrow-courtyard-2st' && lot.widthM > 12
          ? { ...lot, widthM: 10.5, depthM: 28.0 }
          : presetId === 'duplex-side-by-side' && lot.widthM < 15
            ? { ...lot, widthM: 15.0, depthM: Math.max(30, lot.depthM) }
            : lot;
    setLot(nextLot);
    const nextScene = buildArchitecturalPreset(presetId, nextLot, estate);
    setPastScenes((p) => [...p.slice(-24), scene]);
    setFutureScenes([]);
    setScene(nextScene);
    setManualOverrides({});
    setActiveLevel(1);
    if (presetId === 'blank-site') {
      setActiveTool('wall');
    } else {
      setActiveTool('select');
    }
    if (presetId === 'townhome-row-3unit') {
      setLayers((l) => ({ ...l, overlookingArcs: true }));
    }
    if (meta) {
      setMessages((prev) => [
        ...prev,
        {
          id: `typ-${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          provider: 'deterministic-solver',
          content: `Loaded "${meta.title}" on ${nextLot.widthM}m × ${nextLot.depthM}m lot (${estate.estateName}). ${presetId === 'blank-site' ? 'Free Wall Drawing tool (W) is active — click point-to-point on the drafting sheet to sketch.' : 'Drag any wall vertex or place doors/windows directly on the plan.'}`,
        },
      ]);
    }
    markDraftMutated();
  };

  const handleSelectEstate = (nextEstate: EstateGuidelineProfile) => {
    const nextLot: LotGeometry = {
      ...lot,
      state: nextEstate.state,
      lga: nextEstate.lga,
      address: `${nextEstate.suburb}, ${nextEstate.state}`,
      lat: nextEstate.lat,
      lng: nextEstate.lng,
      widthM: nextEstate.defaultLotW,
      depthM: nextEstate.defaultLotD,
    };
    const nextScene = buildArchitecturalPreset(
      scene.typology === 'blank-site' ? 'pavilion-4bed' : scene.typology,
      nextLot,
      nextEstate,
    );
    setEstate(nextEstate);
    setLot(nextLot);
    setScene(nextScene);
    setManualOverrides({});
    setActiveLevel(1);
    setProjectName(`${nextEstate.estateName} — ${nextEstate.state}`);
    setMessages((prev) => [
      ...prev,
      {
        id: `est-${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        provider: 'deterministic-solver',
        content: `Bound ${nextEstate.estateName} (${nextEstate.state} · ${nextEstate.provenance}) into the drafting envelope & AI partner. Front min ${nextEstate.rules.minFrontSetbackM.toFixed(1)}m · Garage <= ${nextEstate.rules.maxGarageFrontagePct}% · Cover <= ${nextEstate.rules.maxSiteCoveragePct}%.`,
      },
    ]);
    markDraftMutated();
    navigateTab('studio');
  };

  const handleChangeState = (nextState: AustralianState) => {
    const matching = getEstatesForState(nextState)[0];
    if (matching) {
      handleSelectEstate(matching);
      return;
    }
    const cap = STATE_CAPITAL_DEFAULTS[nextState];
    setLot((prev) => ({ ...prev, state: nextState, lga: cap.lga, lat: cap.lat, lng: cap.lng }));
    setEstate((prev) => ({ ...prev, state: nextState }));
    markDraftMutated();
  };

  const handleLotDimensionChange = (field: 'widthM' | 'depthM', raw: string) => {
    const val = Number.parseFloat(raw);
    const nextW = field === 'widthM' ? val : lot.widthM;
    const nextD = field === 'depthM' ? val : lot.depthM;
    const err = validateLotBounds(nextW, nextD);
    if (err) {
      setDimError(err);
      return;
    }
    setDimError(null);
    const nextLot = { ...lot, [field]: val };
    setLot(nextLot);
    if (scene.typology !== 'blank-site') {
      updateSceneWithHistory((prev) => buildArchitecturalPreset(prev.typology, nextLot, estate));
    } else {
      markDraftMutated();
    }
  };

  const handlePrecisionOverride = (
    field:
      | 'frontSetbackM'
      | 'garageWidthM'
      | 'entryCorridorWidthMm'
      | 'entryDoorClearWidthMm'
      | 'ceilingHeightGroundMm',
    raw: string,
    label: string,
    min: number,
    max: number,
    unit: string,
  ) => {
    const val = Number.parseFloat(raw);
    const err = validatePositiveDimension(val, label, min, max, unit);
    if (err) {
      setDimError(err);
      return;
    }
    setDimError(null);
    setManualOverrides((prev) => ({ ...prev, [field]: val }));

    // Mirror key opening/corridor edits directly onto the live BIM scene geometry too!
    if (field === 'entryDoorClearWidthMm') {
      setScene((prev) => ({
        ...prev,
        openings: prev.openings.map((o) =>
          o.level === 1 && o.kind === 'entry-door'
            ? { ...o, clearOpeningMm: val, widthMm: val + 50 }
            : o,
        ),
      }));
    } else if (field === 'garageWidthM') {
      setScene((prev) => ({
        ...prev,
        openings: prev.openings.map((o) =>
          o.level === 1 && o.kind === 'garage-door'
            ? { ...o, widthMm: Math.round(Math.max(2.4, val - 0.5) * 1000) }
            : o,
        ),
      }));
    }
    markDraftMutated();
  };

  const handleAutoFixAll = () => {
    const { nextDesign, changes } = solveComplianceAutoFix(lot, estate, design);
    // Also fix any actual BIM openings (overlooking sills < 1700mm or narrow entry doors)
    const fixedScene: ArchitecturalScene = {
      ...scene,
      roofColour: nextDesign.roofColour,
      roofPitchDeg: nextDesign.roofPitchDeg,
      roofType: nextDesign.roofType,
      drivewayWidthM: nextDesign.drivewayWidthM,
      cornerArticulationEnabled: nextDesign.cornerArticulationEnabled,
      openings: scene.openings.map((op) => {
        let updated = { ...op };
        if (op.level === 1 && op.kind === 'entry-door' && op.clearOpeningMm < 820) {
          updated = { ...updated, clearOpeningMm: 870, widthMm: 920 };
        }
        if (op.level === 1 && (op.kind === 'internal-door' || op.kind === 'cavity-slider') && op.clearOpeningMm < 820) {
          updated = { ...updated, clearOpeningMm: 820, widthMm: 870 };
        }
        if (op.level === 2 && op.sillMm > 0 && op.sillMm < 1700) {
          updated = { ...updated, sillMm: 1700, heightMm: Math.min(op.heightMm, 700), kind: 'high-sill-window' };
        }
        if (op.kind === 'garage-door') {
          const maxGarDoorMm = Math.round(Math.max(2.4, nextDesign.garageWidthM - 0.5) * 1000);
          if (op.widthMm > maxGarDoorMm) updated = { ...updated, widthMm: maxGarDoorMm };
        }
        return updated;
      }),
    };

    // Shift front-most walls back if front setback breached
    const frontShortfall = Math.max(0, report.governingFrontSetbackM - sceneMetrics.actualFrontSetbackM);
    if (frontShortfall > 0.05) {
      fixedScene.walls = fixedScene.walls.map((w) => ({
        ...w,
        y1: Number(Math.max(0.5, w.y1 - frontShortfall - 0.1).toFixed(2)),
        y2: Number(Math.max(0.5, w.y2 - frontShortfall - 0.1).toFixed(2)),
      }));
      fixedScene.spaces = fixedScene.spaces.map((s) => ({
        ...s,
        y: Number(Math.max(0.5, s.y - frontShortfall - 0.1).toFixed(2)),
      }));
      fixedScene.furniture = fixedScene.furniture.map((f) => ({
        ...f,
        y: f.kind === 'tree' ? f.y : Number(Math.max(0.5, f.y - frontShortfall - 0.1).toFixed(2)),
      }));
    }

    setPastScenes((p) => [...p.slice(-24), scene]);
    setFutureScenes([]);
    setScene(fixedScene);
    setManualOverrides({
      frontSetbackM: nextDesign.frontSetbackM,
      rearSetbackM: nextDesign.rearSetbackM,
      sideLeftSetbackM: nextDesign.sideLeftSetbackM,
      sideRightSetbackM: nextDesign.sideRightSetbackM,
      garageWidthM: nextDesign.garageWidthM,
      entryCorridorWidthMm: nextDesign.entryCorridorWidthMm,
      entryDoorClearWidthMm: nextDesign.entryDoorClearWidthMm,
      internalDoorClearWidthMm: nextDesign.internalDoorClearWidthMm,
      ceilingHeightGroundMm: nextDesign.ceilingHeightGroundMm,
      habitableGlazingPct: Math.max(12, nextDesign.habitableGlazingPct),
      ventilationOpenablePct: Math.max(6, nextDesign.ventilationOpenablePct),
    });
    setDimError(null);
    const notes =
      changes.length > 0
        ? changes
        : ['Raised upper-level privacy window sills to 1700mm & verified all openings'];
    setMessages((prev) => [
      ...prev,
      {
        id: `fix-${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        provider: 'deterministic-solver',
        content: `AI Auto-Fix remediated ${notes.length} item(s):\n• ${notes.join('\n• ')}`,
      },
    ]);
    markDraftMutated();
  };

  const handleSendAiPrompt = async (text: string) => {
    if (aiBusy) return;
    setAiError(null);
    setAiBusy(true);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: text, timestamp: new Date().toISOString() },
    ]);
    try {
      const res = await queryAiDesignCopilot(text, lot, estate, design, report);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          timestamp: new Date().toISOString(),
          provider: res.provider,
          proposedActionLabel: res.proposedActionLabel,
          proposedPatch: res.proposedPatch,
        },
      ]);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI Studio Partner unavailable — please retry.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleApplyProposedPatch = (messageId: string, patch: Partial<HomeDesignModel>) => {
    if (patch.storeys === 2 && scene.storeys === 1) {
      handleSelectTypology('narrow-courtyard-2st');
    } else if (patch.storeys === 1 && scene.storeys === 2) {
      handleSelectTypology('pavilion-4bed');
    } else {
      handleAutoFixAll();
    }
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, applied: true } : m)));
  };

  const handleImportSuccess = (res: ImportExecutionResult) => {
    setImportedAsset(res.asset);
    let nextLot = lot;
    if (res.suggestedLotPatch) {
      nextLot = { ...lot, ...res.suggestedLotPatch };
      setLot(nextLot);
    }
    if (res.extractedGuideline) {
      setEstate(res.extractedGuideline);
    }
    if (res.suggestedDesignPatch?.storeys === 2) {
      updateSceneWithHistory((prev) => ({ ...prev, storeys: 2 }));
    }
    markDraftMutated();
  };

  const handleConvertDxfToWalls = () => {
    if (!importedAsset?.vectors || importedAsset.vectors.length === 0) return;
    const newWalls = convertDxfVectorsToWalls(importedAsset.vectors, activeLevel);
    updateSceneWithHistory((prev) => ({
      ...prev,
      walls: newWalls,
      openings: [],
    }));
    setSaveBanner(`Converted ${newWalls.length} AutoCAD DXF vectors into editable 3D walls.`);
    navigateTab('studio');
  };

  // Strictly Idempotent Save Design
  const handleSaveDesign = async () => {
    if (!session || saving) return;
    const nameErr = validateProjectNameInput(projectName);
    if (nameErr) {
      setSaveError(nameErr);
      return;
    }
    const lotErr = validateLotBounds(lot.widthM, lot.depthM);
    if (lotErr) {
      setSaveError(lotErr);
      return;
    }

    setSaveError(null);
    setSaving(true);
    try {
      const saved = await saveUserProjectIdempotent(
        session,
        {
          id: activeProjectId || '',
          name: projectName,
          notes: `${estate.estateName} (${lot.state}) · ${scene.typology}`,
          lot,
          estate,
          design,
          scene,
          importedAssetMeta: importedAsset
            ? {
                id: importedAsset.id,
                fileName: importedAsset.fileName,
                format: importedAsset.format,
                fileSizeBytes: importedAsset.fileSizeBytes,
                importedAt: importedAsset.importedAt,
                entityCount: importedAsset.entityCount,
                layers: importedAsset.layers,
                notes: importedAsset.notes,
                opacity: importedAsset.opacity,
                visible: importedAsset.visible,
              }
            : null,
          complianceSummary: {
            gfaSqm: report.totalGfaSqm,
            squares: report.australianSquares,
            gate1Passed: report.gate1FailCount === 0,
            gate2Passed: report.gate2FailCount === 0,
            overallScorePct: report.overallScorePct,
          },
        },
        draftIdemKeyRef.current,
      );

      setActiveProjectId(saved.id);
      setSavedProjects((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setSaveBanner(`Saved "${saved.name}" securely to your private studio vault.`);

      const params = new URLSearchParams(window.location.search);
      params.set('tab', activeTab);
      params.set('project', saved.id);
      window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save right now. Your drawing is intact.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleOpenSavedProject = (proj: SavedHomeProject) => {
    setActiveProjectId(proj.id);
    setProjectName(proj.name);
    setLot(proj.lot);
    setEstate(proj.estate);
    setScene(proj.scene ?? buildArchitecturalPreset('pavilion-4bed', proj.lot, proj.estate));
    setManualOverrides({});
    setActiveLevel(1);
    setDimError(null);
    setSaveError(null);
    setSaveBanner(`Opened "${proj.name}".`);
    navigateTab('studio', proj.id);
  };

  const handleDeleteSavedProject = async (projectId: string) => {
    if (!session) return;
    await deleteUserProject(session, projectId);
    setSavedProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
      const params = new URLSearchParams(window.location.search);
      params.delete('project');
      window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
    }
  };

  const handleSignOut = () => {
    signOutUser();
    setSession(null);
    setSavedProjects([]);
    setActiveProjectId(null);
    setSaveBanner(null);
    setSaveError(null);
    setAccessDeniedNotice(null);
    window.history.replaceState({}, '', window.location.pathname);
  };

  if (!session) {
    return (
      <AuthWelcomeScreen
        onAuthenticated={(newSession) => {
          setAccessDeniedNotice(null);
          setSession(newSession);
        }}
        accessDeniedNotice={accessDeniedNotice}
      />
    );
  }

  const mga = getMga2020FromLng(lot.lng);
  const activeStageMeta = LIFECYCLE_STAGES.find((s) => s.id === lifecycle) ?? LIFECYCLE_STAGES[1];

  return (
    <div className="min-h-screen bg-[var(--studio-bg)] text-[var(--studio-ink)] flex flex-col overflow-x-hidden">
      {/* Slim Architectural Studio Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--studio-border)] bg-[var(--studio-surface)]/95 backdrop-blur px-3 sm:px-4 py-2">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2">
          {/* Practice Mark + Editable Drawing Title */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--studio-ink)] text-[var(--studio-surface)] flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm tracking-tight text-[var(--studio-ink)] shrink-0">
                  HomeLab. DA
                </span>
                <span className="hidden xl:inline text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--studio-surface-2)] text-[var(--studio-ink-muted)]">
                  {lot.state} · MGA{mga.mgaZone}
                </span>
              </div>
              <input
                type="text"
                value={projectName}
                onChange={(e) => {
                  setProjectName(e.target.value);
                  if (saveError) setSaveError(null);
                  markDraftMutated();
                }}
                aria-label="Project Name"
                className="bg-transparent text-xs text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] focus:text-[var(--studio-ink)] focus:outline-none border-b border-transparent focus:border-[var(--studio-accent)] w-44 sm:w-56 truncate"
              />
            </div>
          </div>

          {/* Primary Architectural Workspace Sheets */}
          <nav
            aria-label="Studio workspace sheets"
            className="flex flex-wrap items-center gap-1 max-w-full py-0.5"
          >
            {(
              [
                ['studio', 'Drafting & 3D'],
                ['elevations', 'Elevations & A–A’'],
                ['schedules', 'Schedules & QS'],
                ['estates', 'Trading Estates'],
                ['imports', 'CAD / BIM Imports'],
                ['exports', 'Exports & History'],
              ] as const
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => navigateTab(tabKey)}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                  activeTab === tabKey
                    ? 'bg-[var(--studio-ink)] text-[var(--studio-surface)] font-semibold'
                    : 'text-[var(--studio-ink-muted)] hover:bg-[var(--studio-surface-2)] hover:text-[var(--studio-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Studio Utilities: Paper/Graphite Toggle, Undo/Redo, Save, Sign Out */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'paper' ? 'graphite' : 'paper'))}
              title={theme === 'paper' ? 'Switch to Warm Graphite Studio' : 'Switch to Architectural Paper'}
              aria-label="Toggle Paper or Graphite theme"
              className="p-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-surface)] hover:bg-[var(--studio-surface-2)] text-[var(--studio-ink)] cursor-pointer"
            >
              {theme === 'paper' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={pastScenes.length === 0}
              aria-label="Undo"
              className="p-2 rounded-lg border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] disabled:opacity-35 text-[var(--studio-ink)] cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={futureScenes.length === 0}
              aria-label="Redo"
              className="p-2 rounded-lg border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] disabled:opacity-35 text-[var(--studio-ink)] cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveDesign()}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] disabled:opacity-60 text-[var(--studio-accent-ink)] font-semibold text-xs cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Design'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${session.email})`}
              aria-label="Sign out"
              className="p-2 rounded-lg border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Specialist Lifecycle Bar (Year 1 Architecture Student -> 30-Year Principal) */}
      <div className="border-b border-[var(--studio-border)] bg-[var(--studio-surface-2)]/70 px-3 sm:px-4 py-1.5">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Mobile Compact Dropdown (Zero Mid-Word Clipping on 390px) */}
          <label className="flex md:hidden items-center gap-2 w-full">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--studio-ink-soft)] shrink-0">
              Practice Depth:
            </span>
            <select
              aria-label="Practice Depth"
              value={lifecycle}
              onChange={(e) => handleSelectLifecycle(e.target.value as LifecycleStage)}
              className="flex-1 min-w-0 rounded-md border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] px-2 py-1 text-xs font-medium text-[var(--studio-ink)]"
            >
              {LIFECYCLE_STAGES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.badge} · {st.label}
                </option>
              ))}
            </select>
          </label>

          {/* Desktop Horizontal Practice Depth Switcher */}
          <div className="hidden md:flex items-center gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--studio-ink-soft)] pr-1 shrink-0">
              Practice Depth:
            </span>
            {LIFECYCLE_STAGES.map((st) => (
              <button
                key={st.id}
                type="button"
                title={st.desc}
                onClick={() => handleSelectLifecycle(st.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  lifecycle === st.id
                    ? 'bg-[var(--studio-surface)] border border-[var(--studio-border-strong)] text-[var(--studio-ink)] font-semibold shadow-xs'
                    : 'text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
                }`}
              >
                {st.badge} · {st.label}
              </button>
            ))}
          </div>

          <div className="hidden md:flex items-center gap-3 font-mono text-[11px] text-[var(--studio-ink-muted)] tabular-nums">
            <span>
              <strong className="text-[var(--studio-ink)]">{report.totalGfaSqm} m²</strong> (
              {report.australianSquares} sq)
            </span>
            <span>·</span>
            <span>Cover {report.siteCoveragePct}%</span>
            <span>·</span>
            <span>
              QS{' '}
              <strong className="text-[var(--studio-ink)]">
                ${report.estimatedBuildCostAud.toLocaleString('en-AU')}
              </strong>
            </span>
            <span>·</span>
            <span style={{ color: report.readyForSubmission ? 'var(--studio-ok)' : 'var(--studio-err)' }}>
              {report.readyForSubmission
                ? 'DUAL-GATE PASS'
                : `${report.gate1FailCount + report.gate2FailCount} ALERT(S)`}
            </span>
          </div>
        </div>
      </div>

      {/* Inline Global Feedback / Validation Banners */}
      {(saveBanner || saveError || dimError) && (
        <div className="max-w-[1680px] w-full mx-auto px-3 sm:px-4 pt-3 space-y-2">
          {saveBanner && (
            <div
              role="status"
              className="rounded-lg border px-3.5 py-2 text-xs flex items-center justify-between gap-2"
              style={{ borderColor: 'var(--studio-ok)', backgroundColor: 'var(--studio-ok-bg)', color: 'var(--studio-ok)' }}
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {saveBanner}
              </span>
              <button
                type="button"
                onClick={() => navigateTab('exports')}
                className="underline font-semibold cursor-pointer shrink-0"
              >
                Exports &amp; History
              </button>
            </div>
          )}
          {(saveError || dimError) && (
            <div
              role="alert"
              className="rounded-lg border px-3.5 py-2 text-xs"
              style={{ borderColor: 'var(--studio-err)', backgroundColor: 'var(--studio-err-bg)', color: 'var(--studio-err)' }}
            >
              {saveError || dimError}
            </div>
          )}
        </div>
      )}

      {/* Main Canvas-First Studio Body */}
      <main className="flex-1 max-w-[1680px] w-full mx-auto px-3 sm:px-4 py-3">
        {activeTab === 'studio' && (
          <div className="flex flex-col lg:flex-row gap-3 items-stretch">
            {/* LEFT COLLAPSIBLE ARCHITECTURAL BRIEF & TYPOLOGY RAIL */}
            {leftDrawerOpen && (
              <aside className="w-full lg:w-[272px] shrink-0 space-y-3">
                {/* Architectural Typology / Townhome Starter Picker */}
                <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--studio-ink-muted)] font-semibold">
                      Typology &amp; Free Design
                    </span>
                    <button
                      type="button"
                      onClick={() => setLeftDrawerOpen(false)}
                      title="Collapse Brief Rail for full canvas"
                      aria-label="Collapse left panel"
                      className="p-1 rounded hover:bg-[var(--studio-surface-2)] text-[var(--studio-ink-muted)] cursor-pointer"
                    >
                      <PanelLeftClose className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {TYPOLOGY_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectTypology(p.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          scene.typology === p.id
                            ? 'border-[var(--studio-accent)] bg-[var(--studio-surface-2)]'
                            : 'border-transparent hover:bg-[var(--studio-surface-2)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-[var(--studio-ink)]">{p.title}</span>
                        </div>
                        <div className="text-[11px] text-[var(--studio-ink-muted)] line-clamp-1">
                          {p.subtitle}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Active Trading Project & Site Envelope */}
                <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--studio-accent)] font-semibold">
                      Active Trading Project
                    </span>
                    <button
                      type="button"
                      onClick={() => navigateTab('estates')}
                      className="text-[11px] underline text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
                    >
                      Browse All
                    </button>
                  </div>
                  <div>
                    <div className="font-semibold text-[var(--studio-ink)]">{estate.estateName}</div>
                    <div className="text-[11px] text-[var(--studio-ink-muted)]">
                      {estate.suburb}, {estate.state} · {estate.developer}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[var(--studio-border)]">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">State</span>
                      <select
                        value={lot.state}
                        onChange={(e) => handleChangeState(e.target.value as AustralianState)}
                        aria-label="Australian State"
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs font-mono text-[var(--studio-ink)]"
                      >
                        {AUSTRALIAN_STATES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Width (m)</span>
                      <input
                        type="number"
                        step={0.5}
                        min={6}
                        max={120}
                        value={lot.widthM}
                        onChange={(e) => handleLotDimensionChange('widthM', e.target.value)}
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs font-mono text-[var(--studio-ink)]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Depth (m)</span>
                      <input
                        type="number"
                        step={0.5}
                        min={12}
                        max={250}
                        value={lot.depthM}
                        onChange={(e) => handleLotDimensionChange('depthM', e.target.value)}
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs font-mono text-[var(--studio-ink)]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Lot Type</span>
                      <select
                        value={lot.frontageType}
                        onChange={(e) => {
                          setLot({ ...lot, frontageType: e.target.value as LotFrontageType });
                          markDraftMutated();
                        }}
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs text-[var(--studio-ink)]"
                      >
                        <option value="standard">Standard</option>
                        <option value="corner">Corner Lot</option>
                        <option value="zero-lot">Zero-Lot</option>
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">AS 3959 BAL</span>
                      <select
                        value={lot.balRating}
                        onChange={(e) => {
                          setLot({ ...lot, balRating: e.target.value as BushfireAttackLevel });
                          markDraftMutated();
                        }}
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs font-mono text-[var(--studio-ink)]"
                      >
                        {(['BAL-LOW', 'BAL-12.5', 'BAL-19', 'BAL-29', 'BAL-40', 'BAL-FZ'] as const).map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                {/* Materials, Roof & Precision Code Audit Controls */}
                <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-3 space-y-2.5 text-xs">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--studio-ink-muted)] font-semibold">
                    Materiality &amp; Roof Form
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Roof Form</span>
                      <select
                        value={scene.roofType}
                        onChange={(e) =>
                          updateSceneWithHistory((prev) => ({
                            ...prev,
                            roofType: e.target.value as RoofType,
                          }))
                        }
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs text-[var(--studio-ink)]"
                      >
                        <option value="hip">Hip Roof</option>
                        <option value="gable">Gable</option>
                        <option value="skillion">Skillion</option>
                        <option value="flat-parapet">Flat Parapet</option>
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Colorbond</span>
                      <select
                        value={scene.roofColour}
                        onChange={(e) =>
                          updateSceneWithHistory((prev) => ({
                            ...prev,
                            roofColour: e.target.value as RoofColour,
                          }))
                        }
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs text-[var(--studio-ink)]"
                      >
                        <option value="Surfmist (Light)">Surfmist</option>
                        <option value="Shale Grey (Medium-Light)">Shale Grey</option>
                        <option value="Woodland Grey (Medium-Dark)">Woodland</option>
                        <option value="Monument (Dark)">Monument</option>
                      </select>
                    </label>
                    <label className="space-y-0.5 col-span-2">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Architectural Palette</span>
                      <select
                        value={scene.facadePalette}
                        onChange={(e) =>
                          updateSceneWithHistory((prev) => ({
                            ...prev,
                            facadePalette: e.target.value as FacadePaletteId,
                          }))
                        }
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs text-[var(--studio-ink)]"
                      >
                        <option value="melbourne-brick">Melbourne Kiln Brick &amp; Spotted Gum</option>
                        <option value="coastal-render">Coastal Lime Render &amp; Oak</option>
                        <option value="sandstone-cedar">Warm Sandstone &amp; Western Red Cedar</option>
                        <option value="contemporary-charcoal">Monochrome Charcoal &amp; Zinc</option>
                      </select>
                    </label>
                  </div>

                  {/* Direct Precision Numeric Parameters for Code Verification */}
                  <div className="pt-2 border-t border-[var(--studio-border)] grid grid-cols-2 gap-1.5">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Front Setback (m)</span>
                      <input
                        type="number"
                        step={0.1}
                        min={0.5}
                        max={20}
                        value={design.frontSetbackM}
                        onChange={(e) =>
                          handlePrecisionOverride('frontSetbackM', e.target.value, 'Front setback', 0.5, 20, 'm')
                        }
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs font-mono text-[var(--studio-ink)]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Garage W (m)</span>
                      <input
                        type="number"
                        step={0.1}
                        min={2.8}
                        max={9}
                        value={design.garageWidthM}
                        onChange={(e) =>
                          handlePrecisionOverride('garageWidthM', e.target.value, 'Garage width', 2.8, 9, 'm')
                        }
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs font-mono text-[var(--studio-ink)]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Corridor (mm)</span>
                      <input
                        type="number"
                        step={20}
                        min={600}
                        max={2400}
                        value={design.entryCorridorWidthMm}
                        onChange={(e) =>
                          handlePrecisionOverride('entryCorridorWidthMm', e.target.value, 'Entry corridor', 600, 2400, 'mm')
                        }
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs font-mono text-[var(--studio-ink)]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--studio-ink-muted)]">Entry Door (mm)</span>
                      <input
                        type="number"
                        step={10}
                        min={600}
                        max={1400}
                        value={design.entryDoorClearWidthMm}
                        onChange={(e) =>
                          handlePrecisionOverride('entryDoorClearWidthMm', e.target.value, 'Entry door', 600, 1400, 'mm')
                        }
                        className="w-full rounded border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-1.5 py-1 text-xs font-mono text-[var(--studio-ink)]"
                      />
                    </label>
                  </div>
                </div>
              </aside>
            )}

            {/* DOMINANT CENTER CANVAS: FREE-DESIGN 2D CAD + PBR 3D ARCHITECTURAL STUDIO */}
            <section className="flex-1 min-w-0 flex flex-col gap-2.5">
              {/* Compact Canvas View Strip */}
              <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  {!leftDrawerOpen && (
                    <button
                      type="button"
                      onClick={() => setLeftDrawerOpen(true)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[11px] cursor-pointer"
                    >
                      <PanelLeftOpen className="w-3.5 h-3.5" />
                      Brief
                    </button>
                  )}
                  <div className="flex items-center gap-0.5 rounded-lg bg-[var(--studio-surface-2)] p-0.5 border border-[var(--studio-border)]">
                    {(
                      [
                        ['split', 'Split 2D + 3D'],
                        ['2d', 'Full 2D CAD'],
                        ['3d', 'Full 3D Render'],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSplitMode(m)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                          splitMode === m
                            ? 'bg-[var(--studio-surface)] text-[var(--studio-ink)] font-semibold shadow-xs'
                            : 'text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSolverOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--studio-accent)] bg-[var(--studio-surface-2)] text-[var(--studio-accent)] hover:bg-[var(--studio-accent)] hover:text-[var(--studio-accent-ink)] text-[11px] font-semibold transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Solve Lot (3 Options)
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="hidden sm:inline font-mono text-[11px] text-[var(--studio-ink-muted)]">
                    {bridgeEmbedded ? 'devaware-os Synced' : `${report.stateCodeName}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRightDrawerOpen((r) => !r)}
                    title="Toggle Compliance & AI Studio Partner"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[11px] cursor-pointer"
                  >
                    {rightDrawerOpen ? (
                      <>
                        <PanelRightClose className="w-3.5 h-3.5" />
                        Hide Audit
                      </>
                    ) : (
                      <>
                        <PanelRightOpen className="w-3.5 h-3.5" />
                        Code &amp; AI
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Active Canvas Grid */}
              <div
                className={`grid gap-3 flex-1 ${
                  splitMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {splitMode !== '3d' && (
                  <FreeDesignCanvas2D
                    lot={lot}
                    scene={scene}
                    report={report}
                    theme={theme}
                    activeLevel={activeLevel}
                    activeTool={activeTool}
                    wallDrawType={wallDrawType}
                    doorDrawKind={doorDrawKind}
                    windowDrawKind={windowDrawKind}
                    furnitureDrawKind={furnitureDrawKind}
                    layers={layers}
                    importedAsset={importedAsset}
                    onChangeTool={setActiveTool}
                    onChangeLevel={setActiveLevel}
                    onChangeWallType={setWallDrawType}
                    onChangeDoorKind={setDoorDrawKind}
                    onChangeWindowKind={setWindowDrawKind}
                    onChangeFurnitureKind={setFurnitureDrawKind}
                    onToggleLayer={(key) => setLayers((l) => ({ ...l, [key]: !l[key] }))}
                    onUpdateScene={updateSceneWithHistory}
                  />
                )}

                {splitMode !== '2d' && (
                  <ArchitecturalRenderer3D
                    lot={lot}
                    sceneData={scene}
                    report={report}
                    renderActive={renderActive}
                    defaultRenderStyle={activeStageMeta.defaultRender}
                    projectName={projectName}
                  />
                )}
              </div>
            </section>

            {/* RIGHT COLLAPSIBLE COMPLIANCE & AI STUDIO PARTNER RAIL */}
            {rightDrawerOpen && (
              <aside className="w-full lg:w-[300px] shrink-0">
                <ComplianceAndCopilotRail
                  lot={lot}
                  estate={estate}
                  report={report}
                  overlookingAlerts={sceneMetrics.upperOverlookingAlerts}
                  messages={messages}
                  aiBusy={aiBusy}
                  aiError={aiError}
                  onAutoFixAll={handleAutoFixAll}
                  onSendPrompt={(p) => void handleSendAiPrompt(p)}
                  onApplyProposedPatch={handleApplyProposedPatch}
                />
              </aside>
            )}
          </div>
        )}

        {activeTab === 'elevations' && (
          <ElevationsAndSectionView
            lot={lot}
            scene={scene}
            report={report}
            theme={theme}
            projectName={projectName}
            estate={estate}
            onExportA3Set={() =>
              void import('./engines/export/a3DrawingSetExport').then((mod) =>
                mod.downloadCouncilA3DrawingSetPdf(
                  projectName,
                  lot,
                  estate,
                  scene,
                  sceneMetrics,
                  report,
                ),
              )
            }
          />
        )}

        {activeTab === 'schedules' && (
          <SchedulesAndQsPanel scene={scene} metrics={sceneMetrics} />
        )}

        {activeTab === 'estates' && (
          <EstateDiscoveryPanel
            lot={lot}
            activeEstate={estate}
            onSelectEstate={handleSelectEstate}
            onUpdateEstateRules={(updated) => {
              setEstate(updated);
              markDraftMutated();
            }}
            onChangeState={handleChangeState}
          />
        )}

        {activeTab === 'imports' && (
          <ImportHubPanel
            lot={lot}
            importedAsset={importedAsset}
            onImportSuccess={handleImportSuccess}
            onConvertDxfToWalls={handleConvertDxfToWalls}
            onClearImport={() => setImportedAsset(null)}
            onSyncMapLabSample={() => {
              openCompanionApp('cutsheet-au');
              setSaveBanner('Requested live surveyed parcel sync from Map Lab. DA via @devaware/os-bridge.');
            }}
          />
        )}

        {activeTab === 'exports' && (
          <ExportsAndHistoryPanel
            projectName={projectName}
            activeProjectId={activeProjectId}
            lot={lot}
            estate={estate}
            design={design}
            scene={scene}
            metrics={sceneMetrics}
            report={report}
            savedProjects={savedProjects}
            loadingProjects={loadingProjects}
            onOpenProject={handleOpenSavedProject}
            onDeleteProject={handleDeleteSavedProject}
            onOpenCompanion={openCompanionApp}
          />
        )}
      </main>

      {solverOpen && (
        <LotSolverModal
          lot={lot}
          estate={estate}
          options={solvedOptions}
          onApplyOption={handleApplySolvedOption}
          onClose={() => setSolverOpen(false)}
        />
      )}
    </div>
  );
}
