import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  LogOut,
  Redo2,
  Save,
  Undo2,
  Upload,
} from 'lucide-react';
import { AUSTRALIAN_STATES, getMga2020FromLng, type AustralianState, type SiteProject } from './bridge/types';
import { useOSBridge } from './bridge/useOSBridge';
import { AuthWelcomeScreen } from './components/AuthWelcomeScreen';
import { Canvas2D } from './components/Canvas2D';
import { ComplianceAndCopilotRail } from './components/ComplianceAndCopilotRail';
import { EstateDiscoveryPanel } from './components/EstateDiscoveryPanel';
import { ExportsAndHistoryPanel } from './components/ExportsAndHistoryPanel';
import { ImportHubPanel } from './components/ImportHubPanel';
import { Viewport3D } from './components/Viewport3D';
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
  createInitialDesignForEstate,
  evaluateDualGateCompliance,
  generateParametricRooms,
  solveComplianceAutoFix,
  validateLotBounds,
  validatePositiveDimension,
  validateProjectNameInput,
} from './engines/compliance/dualGateEngine';
import type { ImportExecutionResult } from './engines/import/importEngine';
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

type StudioTab = 'studio' | 'estates' | 'imports' | 'exports';
type ViewportSplitMode = 'split' | '2d' | '3d';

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

function readTabFromUrl(): StudioTab {
  if (typeof window === 'undefined') return 'studio';
  const params = new URLSearchParams(window.location.search);
  const t = params.get('tab');
  if (t === 'estates' || t === 'imports' || t === 'exports' || t === 'studio') return t;
  return 'studio';
}

function readProjectIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const id = new URLSearchParams(window.location.search).get('project');
  return id?.trim() || null;
}

export default function App() {
  const defaultEstate = ACTIVE_TRADING_ESTATES[0];
  const initialLot = useMemo(() => createDefaultLot(defaultEstate), [defaultEstate]);
  const initialDesign = useMemo(
    () => createInitialDesignForEstate(defaultEstate, initialLot),
    [defaultEstate, initialLot],
  );

  const [session, setSession] = useState<HomeLabUserSession | null>(() => loadActiveSession());
  const [accessDeniedNotice, setAccessDeniedNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<StudioTab>(() => readTabFromUrl());
  const [splitMode, setSplitMode] = useState<ViewportSplitMode>('split');
  const [activeLevel, setActiveLevel] = useState<1 | 2>(1);
  const [renderActive, setRenderActive] = useState(true);
  const [bridgeEmbedded, setBridgeEmbedded] = useState(false);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('Woodlea Family Residence — Lot 4218');
  const [lot, setLot] = useState<LotGeometry>(initialLot);
  const [estate, setEstate] = useState<EstateGuidelineProfile>(defaultEstate);
  const [design, setDesign] = useState<HomeDesignModel>(initialDesign);
  const [importedAsset, setImportedAsset] = useState<ImportedAssetSummary | null>(null);

  // Undo / Redo design history stack
  const [pastDesigns, setPastDesigns] = useState<HomeDesignModel[]>([]);
  const [futureDesigns, setFutureDesigns] = useState<HomeDesignModel[]>([]);

  // Validation & Save state (with strict idempotency key per dirty draft)
  const [dimError, setDimError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const draftIdempotencyKeyRef = useRef<string>(`draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  // Saved projects list
  const [savedProjects, setSavedProjects] = useState<SavedHomeProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  // AI Co-Pilot state
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'msg-welcome',
      role: 'assistant',
      timestamp: new Date().toISOString(),
      provider: 'deterministic-solver',
      content: `Loaded ${defaultEstate.estateName} (${defaultEstate.state}) guidelines & NCC 2022 Vol 2 Part H8. Adjust any setback, garage width, or door/corridor dimension to test real-time Dual-Gate compliance, or ask me to generate a compliant layout.`,
    },
  ]);

  const report = useMemo(
    () => evaluateDualGateCompliance(lot, estate, design),
    [design, estate, lot],
  );

  // Refresh draft idempotency key whenever core content changes so genuine new edits save cleanly,
  // while rapid triple-clicks on the same unmodified state reuse the identical key!
  const markDraftMutated = useCallback(() => {
    draftIdempotencyKeyRef.current = `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setSaveBanner(null);
  }, []);

  const commitDesignChange = useCallback(
    (updater: (prev: HomeDesignModel) => HomeDesignModel, currentLot: LotGeometry = lot) => {
      setDesign((prev) => {
        setPastDesigns((h) => [...h.slice(-24), prev]);
        setFutureDesigns([]);
        const updated = updater(prev);
        return {
          ...updated,
          rooms: generateParametricRooms(currentLot, updated),
        };
      });
      markDraftMutated();
    },
    [lot, markDraftMutated],
  );

  const handleUndo = () => {
    if (pastDesigns.length === 0) return;
    const previous = pastDesigns[pastDesigns.length - 1];
    setPastDesigns((h) => h.slice(0, -1));
    setFutureDesigns((f) => [design, ...f]);
    setDesign(previous);
    markDraftMutated();
  };

  const handleRedo = () => {
    if (futureDesigns.length === 0) return;
    const next = futureDesigns[0];
    setFutureDesigns((f) => f.slice(1));
    setPastDesigns((h) => [...h, design]);
    setDesign(next);
    markDraftMutated();
  };

  // URL Navigation Sync (Back / Forward / Refresh safety)
  const navigateTab = useCallback(
    (tab: StudioTab, projectIdOverride?: string | null) => {
      setActiveTab(tab);
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      params.set('tab', tab);
      const pid = projectIdOverride !== undefined ? projectIdOverride : activeProjectId;
      if (pid) params.set('project', pid);
      else params.delete('project');
      const nextUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.pushState({ tab, projectId: pid }, '', nextUrl);
    },
    [activeProjectId],
  );

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(readTabFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Load user's private projects + enforce Strict Private Data Wall on direct ?project=<id> URLs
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
            setDesign(allowed.design);
            setAccessDeniedNotice(null);
          } else {
            // Strict Private Data Wall: block & strip unauthorized ID from address bar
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
          setSaveError(
            err instanceof Error ? err.message : 'Unable to load saved projects right now.',
          );
        }
      } finally {
        if (!cancelled) setLoadingProjects(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session]);

  // Bidirectional @devaware/os-bridge connection
  const handleInboundSiteProject = useCallback(
    (incoming: SiteProject) => {
      if (!incoming?.location) return;
      const st = incoming.location.state;
      const area = incoming.geometry?.grossAreaSqm;
      const estW = area && area >= 80 && area <= 50000 ? Number(Math.sqrt(area / 2.2).toFixed(1)) : lot.widthM;
      const estD = area && area >= 80 && area <= 50000 ? Number((area / estW).toFixed(1)) : lot.depthM;
      const stateEstates = getEstatesForState(st);
      const nextEstate = stateEstates[0] ?? estate;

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
      setEstate(nextEstate);
      if (incoming.name) setProjectName(incoming.name);
      commitDesignChange((prev) => prev, nextLot);
    },
    [commitDesignChange, estate, lot],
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

  // Switch active trading estate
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
    const nextDesign = createInitialDesignForEstate(nextEstate, nextLot);
    setEstate(nextEstate);
    setLot(nextLot);
    setDesign(nextDesign);
    setActiveLevel(1);
    setProjectName(`${nextEstate.estateName} Residence (${nextEstate.state})`);
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        provider: 'deterministic-solver',
        content: `Bound ${nextEstate.estateName} (${nextEstate.state} · ${nextEstate.provenance}) into the AI model & compliance engine. Governing minimums: Front ${nextEstate.rules.minFrontSetbackM.toFixed(1)}m, Garage <= ${nextEstate.rules.maxGarageFrontagePct}%, Site Cover <= ${nextEstate.rules.maxSiteCoveragePct}%, POS >= ${nextEstate.rules.minPrivateOpenSpaceSqm} m².`,
      },
    ]);
    markDraftMutated();
    navigateTab('studio');
  };

  // Switch jurisdiction state directly without single-state lock-in
  const handleChangeState = (nextState: AustralianState) => {
    const cap = STATE_CAPITAL_DEFAULTS[nextState];
    const matchingEstate = getEstatesForState(nextState)[0];
    if (matchingEstate) {
      handleSelectEstate(matchingEstate);
      return;
    }
    const nextLot: LotGeometry = {
      ...lot,
      state: nextState,
      lga: cap.lga,
      address: `${cap.city}, ${nextState}`,
      lat: cap.lat,
      lng: cap.lng,
    };
    setLot(nextLot);
    setEstate((prev) => ({ ...prev, state: nextState }));
    markDraftMutated();
  };

  // Strictly validated numeric lot & design field handlers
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
    commitDesignChange((prev) => prev, nextLot);
  };

  const handleDesignNumberChange = (
    field:
      | 'frontSetbackM'
      | 'sideLeftSetbackM'
      | 'sideRightSetbackM'
      | 'rearSetbackM'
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
    commitDesignChange((prev) => ({ ...prev, [field]: val }));
  };

  const handleAutoFixAll = () => {
    const { nextDesign, changes } = solveComplianceAutoFix(lot, estate, design);
    if (changes.length === 0) return;
    setPastDesigns((h) => [...h.slice(-24), design]);
    setFutureDesigns([]);
    setDesign(nextDesign);
    setDimError(null);
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-fix-${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        provider: 'deterministic-solver',
        content: `AI Auto-Fix applied ${changes.length} deterministic adjustment(s):\n• ${changes.join('\n• ')}`,
      },
    ]);
    markDraftMutated();
  };

  const handleSendAiPrompt = async (text: string) => {
    if (aiBusy) return;
    setAiError(null);
    setAiBusy(true);
    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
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
      setAiError(
        err instanceof Error
          ? err.message
          : 'AI Co-Pilot is temporarily unavailable. Your design is safe — please retry.',
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleApplyProposedPatch = (messageId: string, patch: Partial<HomeDesignModel>) => {
    commitDesignChange((prev) => ({ ...prev, ...patch }));
    if (patch.storeys === 1) setActiveLevel(1);
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, applied: true } : m)),
    );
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
    if (res.suggestedDesignPatch) {
      commitDesignChange((prev) => ({ ...prev, ...res.suggestedDesignPatch }), nextLot);
    }
    markDraftMutated();
  };

  // Strictly idempotent Save Design action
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
          notes: `${estate.estateName} (${lot.state})`,
          lot,
          estate,
          design,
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
        draftIdempotencyKeyRef.current,
      );

      setActiveProjectId(saved.id);
      setSavedProjects((prev) => {
        const others = prev.filter((p) => p.id !== saved.id);
        return [saved, ...others];
      });
      setSaveBanner(`Saved "${saved.name}" securely to your private vault.`);

      // Update URL cleanly so refresh reloads this exact saved project
      const params = new URLSearchParams(window.location.search);
      params.set('tab', activeTab);
      params.set('project', saved.id);
      window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Could not save right now. Your work is intact on screen — please retry.',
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
    setDesign(proj.design);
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
    const params = new URLSearchParams(window.location.search);
    params.delete('project');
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

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex flex-col overflow-x-hidden">
      {/* Top Guided Studio Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0d1320]/95 backdrop-blur px-3 sm:px-4 py-2.5">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          {/* Brand + Editable Project Title */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1 sm:flex-initial">
            <div className="w-8 h-8 rounded-lg bg-sky-500 text-slate-950 flex items-center justify-center font-bold text-xs shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-white shrink-0">HomeLab. DA</span>
                <span className="hidden md:inline text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-sky-300">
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
                className="bg-transparent text-xs text-slate-300 hover:text-white focus:text-white focus:outline-none border-b border-transparent focus:border-sky-500 w-44 sm:w-60 truncate"
              />
            </div>
          </div>

          {/* 4-Step Plain-English Navigation Tabs */}
          <nav
            aria-label="Studio navigation"
            className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5"
          >
            {(
              [
                ['studio', '1. 2D/3D Studio'],
                ['estates', '2. Trading Estates'],
                ['imports', '3. CAD / BIM Imports'],
                ['exports', '4. Exports & History'],
              ] as const
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => navigateTab(tabKey)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                  activeTab === tabKey
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Undo/Redo + Idempotent Save + User Account */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={pastDesigns.length === 0}
              title="Undo"
              aria-label="Undo change"
              className="p-2 rounded-lg border border-slate-800 bg-[#111827] hover:bg-slate-800 disabled:opacity-40 text-slate-300 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={futureDesigns.length === 0}
              title="Redo"
              aria-label="Redo change"
              className="p-2 rounded-lg border border-slate-800 bg-[#111827] hover:bg-slate-800 disabled:opacity-40 text-slate-300 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigateTab('imports')}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 bg-[#111827] hover:bg-slate-800 text-xs text-slate-200 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              Import
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveDesign()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 disabled:cursor-not-allowed text-slate-950 font-semibold text-xs cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Design'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${session.email})`}
              aria-label="Sign out"
              className="p-2 rounded-lg border border-slate-800 bg-[#111827] hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Inline Global Save Confirmation / Error Banners */}
      {(saveBanner || saveError || dimError) && (
        <div className="max-w-[1600px] w-full mx-auto px-3 sm:px-4 pt-3 space-y-2">
          {saveBanner && (
            <div
              role="status"
              className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2 text-xs text-emerald-200 flex items-center justify-between gap-2"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                {saveBanner}
              </span>
              <button
                type="button"
                onClick={() => navigateTab('exports')}
                className="underline text-emerald-300 font-medium cursor-pointer shrink-0"
              >
                View History &amp; Exports
              </button>
            </div>
          )}
          {(saveError || dimError) && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2 text-xs text-rose-200"
            >
              {saveError || dimError}
            </div>
          )}
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-4">
        {activeTab === 'studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT RAIL: Lot, Active Estate & Easy Architectural Controls */}
            <aside className="lg:col-span-3 space-y-4">
              {/* Active Trading Estate Summary Card */}
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-sky-400 font-semibold">
                    Active Trading Project
                  </span>
                  <button
                    type="button"
                    onClick={() => navigateTab('estates')}
                    className="text-xs text-sky-400 hover:underline cursor-pointer"
                  >
                    Change Estate
                  </button>
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">{estate.estateName}</div>
                  <div className="text-xs text-slate-400">
                    {estate.suburb}, {estate.state} · {estate.developer}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {estate.provenance}
                  </div>
                </div>

                {/* 8-State Quick Switch + Lot Size */}
                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-400 text-[11px]">State</span>
                    <select
                      value={lot.state}
                      onChange={(e) => handleChangeState(e.target.value as AustralianState)}
                      aria-label="Australian State"
                      className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs text-white font-mono"
                    >
                      {AUSTRALIAN_STATES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400 text-[11px]">Lot W (m)</span>
                    <input
                      type="number"
                      step={0.5}
                      min={6}
                      max={120}
                      value={lot.widthM}
                      onChange={(e) => handleLotDimensionChange('widthM', e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400 text-[11px]">Lot D (m)</span>
                    <input
                      type="number"
                      step={0.5}
                      min={12}
                      max={250}
                      value={lot.depthM}
                      onChange={(e) => handleLotDimensionChange('depthM', e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs text-white font-mono"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-400 text-[11px]">Lot Type</span>
                    <select
                      value={lot.frontageType}
                      onChange={(e) => {
                        const nextLot = {
                          ...lot,
                          frontageType: e.target.value as LotFrontageType,
                        };
                        setLot(nextLot);
                        markDraftMutated();
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs text-white"
                    >
                      <option value="standard">Standard Mid-Lot</option>
                      <option value="corner">Corner Lot</option>
                      <option value="zero-lot">Zero-Lot Boundary</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400 text-[11px]">Bushfire (AS 3959)</span>
                    <select
                      value={lot.balRating}
                      onChange={(e) => {
                        setLot({ ...lot, balRating: e.target.value as BushfireAttackLevel });
                        markDraftMutated();
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs text-white font-mono"
                    >
                      {(['BAL-LOW', 'BAL-12.5', 'BAL-19', 'BAL-29', 'BAL-40', 'BAL-FZ'] as const).map(
                        (b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                </div>
              </div>

              {/* Architectural Design & Code Geometry Controls */}
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
                    Home Design Controls
                  </span>
                  <div className="flex rounded-md border border-slate-700 overflow-hidden">
                    {([1, 2] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          commitDesignChange((prev) => ({ ...prev, storeys: st }));
                          if (st === 1) setActiveLevel(1);
                        }}
                        className={`px-2 py-0.5 cursor-pointer ${
                          design.storeys === st
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {st} Storey
                      </button>
                    ))}
                  </div>
                </div>

                {/* Setbacks & Garage Sliders */}
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <label htmlFor="ctrl-front" className="text-slate-400">Front Setback</label>
                      <span className="font-mono text-white tabular-nums">
                        {design.frontSetbackM.toFixed(1)} m (min {report.governingFrontSetbackM.toFixed(1)}m)
                      </span>
                    </div>
                    <input
                      id="ctrl-front"
                      type="range"
                      min={1.5}
                      max={8.0}
                      step={0.1}
                      value={design.frontSetbackM}
                      onChange={(e) =>
                        handleDesignNumberChange('frontSetbackM', e.target.value, 'Front setback', 0.5, 20, 'm')
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <label htmlFor="ctrl-rear" className="text-slate-400">Rear Setback (POS)</label>
                      <span className="font-mono text-white tabular-nums">
                        {design.rearSetbackM.toFixed(1)} m ({report.privateOpenSpaceSqm} m²)
                      </span>
                    </div>
                    <input
                      id="ctrl-rear"
                      type="range"
                      min={1.0}
                      max={10.0}
                      step={0.1}
                      value={design.rearSetbackM}
                      onChange={(e) =>
                        handleDesignNumberChange('rearSetbackM', e.target.value, 'Rear setback', 0.5, 30, 'm')
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <label htmlFor="ctrl-gar" className="text-slate-400">Garage Width</label>
                      <span className="font-mono text-white tabular-nums">
                        {design.garageWidthM.toFixed(1)} m ({report.garageFrontagePct}%)
                      </span>
                    </div>
                    <input
                      id="ctrl-gar"
                      type="range"
                      min={3.2}
                      max={7.5}
                      step={0.1}
                      value={design.garageWidthM}
                      onChange={(e) =>
                        handleDesignNumberChange('garageWidthM', e.target.value, 'Garage width', 2.8, 9, 'm')
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                </div>

                {/* NCC 2022 Part H8 Livable Housing Controls */}
                <div className="pt-2.5 border-t border-slate-800 space-y-2.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    NCC 2022 Part H8 Clearances
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-400 text-[11px]">Corridor (mm)</span>
                      <input
                        type="number"
                        step={20}
                        min={600}
                        max={2000}
                        value={design.entryCorridorWidthMm}
                        onChange={(e) =>
                          handleDesignNumberChange('entryCorridorWidthMm', e.target.value, 'Entry corridor', 600, 2400, 'mm')
                        }
                        className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400 text-[11px]">Entry Door (mm)</span>
                      <input
                        type="number"
                        step={10}
                        min={600}
                        max={1200}
                        value={design.entryDoorClearWidthMm}
                        onChange={(e) =>
                          handleDesignNumberChange('entryDoorClearWidthMm', e.target.value, 'Entry door width', 600, 1400, 'mm')
                        }
                        className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-white font-mono"
                      />
                    </label>
                  </div>
                  <label className="space-y-1 block">
                    <span className="text-slate-400 text-[11px]">Ground Ceiling Height (mm)</span>
                    <input
                      type="number"
                      step={50}
                      min={2000}
                      max={4000}
                      value={design.ceilingHeightGroundMm}
                      onChange={(e) =>
                        handleDesignNumberChange('ceilingHeightGroundMm', e.target.value, 'Ceiling height', 2000, 4200, 'mm')
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-white font-mono"
                    />
                  </label>
                </div>

                {/* Roof & Facade Materials */}
                <div className="pt-2.5 border-t border-slate-800 grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-slate-400 text-[11px]">Roof Style</span>
                    <select
                      value={design.roofType}
                      onChange={(e) =>
                        commitDesignChange((prev) => ({ ...prev, roofType: e.target.value as RoofType }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs text-white"
                    >
                      <option value="hip">Hip Roof</option>
                      <option value="gable">Gable Roof</option>
                      <option value="skillion">Skillion</option>
                      <option value="flat-parapet">Flat Parapet</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400 text-[11px]">Roof Colour</span>
                    <select
                      value={design.roofColour}
                      onChange={(e) =>
                        commitDesignChange((prev) => ({
                          ...prev,
                          roofColour: e.target.value as RoofColour,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs text-white"
                    >
                      <option value="Surfmist (Light)">Surfmist (Light)</option>
                      <option value="Shale Grey (Medium-Light)">Shale Grey</option>
                      <option value="Woodland Grey (Medium-Dark)">Woodland Grey</option>
                      <option value="Monument (Dark)">Monument (Dark)</option>
                    </select>
                  </label>
                  <label className="space-y-1 col-span-2">
                    <span className="text-slate-400 text-[11px]">Facade Palette</span>
                    <select
                      value={design.facadePalette}
                      onChange={(e) =>
                        commitDesignChange((prev) => ({
                          ...prev,
                          facadePalette: e.target.value as FacadePaletteId,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs text-white"
                    >
                      <option value="melbourne-brick">Melbourne Face Brick &amp; Render</option>
                      <option value="coastal-render">Coastal White Render &amp; Timber</option>
                      <option value="sandstone-cedar">Warm Sandstone &amp; Cedar</option>
                      <option value="contemporary-charcoal">Contemporary Charcoal &amp; Zinc</option>
                    </select>
                  </label>
                </div>
              </div>
            </aside>

            {/* CENTRE WORKSPACE: Split 2D Floor Plan & Live 3D Architectural Studio */}
            <section className="lg:col-span-6 space-y-3">
              {/* KPI + Split View Switcher Bar */}
              <div className="rounded-xl border border-slate-800 bg-[#111827] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                  <span>
                    <strong className="text-white">{report.totalGfaSqm} m²</strong>{' '}
                    <span className="text-slate-400">({report.australianSquares} sq)</span>
                  </span>
                  <span className="text-slate-600">|</span>
                  <span>
                    Cover <strong className="text-white">{report.siteCoveragePct}%</strong>
                  </span>
                  <span className="text-slate-600">|</span>
                  <span>
                    Est.{' '}
                    <strong className="text-emerald-400">
                      ${report.estimatedBuildCostAud.toLocaleString('en-AU')}
                    </strong>
                  </span>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-[#0b0f17] p-0.5 border border-slate-800">
                  {(
                    [
                      ['split', 'Split 2D/3D'],
                      ['2d', '2D Plan'],
                      ['3d', '3D Studio'],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSplitMode(m)}
                      className={`px-2.5 py-1 rounded-md text-xs cursor-pointer ${
                        splitMode === m
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2D + 3D Viewports */}
              <div
                className={`grid gap-3 ${
                  splitMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {splitMode !== '3d' && (
                  <Canvas2D
                    lot={lot}
                    design={design}
                    report={report}
                    importedAsset={importedAsset}
                    activeLevel={activeLevel}
                    onChangeLevel={setActiveLevel}
                    onToggleImportVisible={() =>
                      setImportedAsset((a) => (a ? { ...a, visible: !a.visible } : null))
                    }
                    onChangeImportOpacity={(op) =>
                      setImportedAsset((a) => (a ? { ...a, opacity: op } : null))
                    }
                  />
                )}
                {splitMode !== '2d' && (
                  <Viewport3D
                    lot={lot}
                    design={design}
                    report={report}
                    renderActive={renderActive}
                  />
                )}
              </div>

              {/* Suite Status Footer Strip */}
              <div className="rounded-xl border border-slate-800 bg-[#111827] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                <span>
                  GDA2020 MGA Zone {mga.mgaZone} ({mga.mgaEpsg}) · {report.stateCodeName}
                </span>
                <span className="text-sky-400">
                  {bridgeEmbedded
                    ? 'Synced inside devaware-os'
                    : 'Standalone Cloud Mode · @devaware/os-bridge Ready'}
                </span>
              </div>
            </section>

            {/* RIGHT RAIL: Dual-Gate Compliance Engine + AI Design Co-Pilot */}
            <aside className="lg:col-span-3">
              <ComplianceAndCopilotRail
                lot={lot}
                estate={estate}
                report={report}
                messages={messages}
                aiBusy={aiBusy}
                aiError={aiError}
                onAutoFixAll={handleAutoFixAll}
                onSendPrompt={(p) => void handleSendAiPrompt(p)}
                onApplyProposedPatch={handleApplyProposedPatch}
              />
            </aside>
          </div>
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
            onImportSuccess={(res) => {
              handleImportSuccess(res);
            }}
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
            report={report}
            savedProjects={savedProjects}
            loadingProjects={loadingProjects}
            onOpenProject={handleOpenSavedProject}
            onDeleteProject={handleDeleteSavedProject}
            onOpenCompanion={openCompanionApp}
          />
        )}
      </main>
    </div>
  );
}
