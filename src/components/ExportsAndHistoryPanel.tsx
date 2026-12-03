import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Layers,
  Map as MapIcon,
  Trash2,
} from 'lucide-react';
import {
  PRE_CERTIFICATION_DISCLAIMER,
  downloadAreaCostCsv,
  downloadDxfFile,
  downloadIfc4File,
  exportCompliancePdfPack,
} from '../engines/export/exportEngine';
import type { CompanionAppId } from '../bridge/types';
import type { ArchitecturalScene, SceneMetricsSummary } from '../types/architecture';
import type {
  ComplianceReport,
  EstateGuidelineProfile,
  HomeDesignModel,
  LotGeometry,
  SavedHomeProject,
} from '../types/homeDesign';

interface ExportsAndHistoryPanelProps {
  projectName: string;
  activeProjectId: string | null;
  lot: LotGeometry;
  estate: EstateGuidelineProfile;
  design: HomeDesignModel;
  scene: ArchitecturalScene;
  metrics: SceneMetricsSummary;
  report: ComplianceReport;
  savedProjects: SavedHomeProject[];
  loadingProjects: boolean;
  isGuest?: boolean;
  onOpenProject: (project: SavedHomeProject) => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onOpenCompanion: (app: CompanionAppId) => void;
  onPackExported?: (format: 'pdf' | 'dxf' | 'ifc' | 'csv', variant?: string) => void;
}

export function ExportsAndHistoryPanel({
  projectName,
  activeProjectId,
  lot,
  estate,
  design,
  scene,
  metrics,
  report,
  savedProjects,
  loadingProjects,
  isGuest = false,
  onOpenProject,
  onDeleteProject,
  onOpenCompanion,
  onPackExported,
}: ExportsAndHistoryPanelProps) {
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const runExport = async (key: string, label: string, fn: () => void | Promise<void>) => {
    if (exportBusy) return;
    setExportBusy(key);
    try {
      await fn();
      if (key === 'a3pdf') {
        onPackExported?.('pdf', 'a3-drawing-set');
      } else if (key === 'pdf') {
        onPackExported?.('pdf', 'compliance-pack');
      } else if (key === 'dxf' || key === 'ifc' || key === 'csv') {
        onPackExported?.(key);
      }
      setToast(`${label} downloaded cleanly.`);
    } catch {
      setToast(`Unable to generate ${label}. Please retry.`);
    } finally {
      window.setTimeout(() => setExportBusy(null), 500);
    }
  };

  const copyDirectLink = async (id: string) => {
    const url = `${window.location.origin}${window.location.pathname}?project=${encodeURIComponent(id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setToast(
        isGuest
          ? 'Local studio link copied. Available only on this device unless synced to a private account.'
          : 'Private project link copied. Only your signed-in account can open it.',
      );
    } catch {
      setToast(`Project URL: ?project=${id}`);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDeleteProject(id);
      setToast('Project deleted from saved designs.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className="rounded-none border px-4 py-2.5 text-xs flex items-center gap-2"
          style={{ borderColor: 'var(--studio-ok)', backgroundColor: 'var(--studio-ok-bg)', color: 'var(--studio-ok)' }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Commercial Deliverables Export Suite */}
      <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--studio-ink)]">
              Commercial Pre-Certification &amp; CAD / BIM Export Pack
            </h2>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              Provenance: <strong className="text-[var(--studio-ink)]">{estate.provenance}</strong> (
              {estate.sourceDocTitle}) · {report.stateCodeName}
            </p>
          </div>
          <span
            className="px-2.5 py-1 rounded-none border text-xs font-mono font-semibold"
            style={{
              color: report.readyForSubmission ? 'var(--studio-ok)' : 'var(--studio-warn)',
              backgroundColor: report.readyForSubmission ? 'var(--studio-ok-bg)' : 'var(--studio-warn-bg)',
              borderColor: report.readyForSubmission ? 'var(--studio-ok)' : 'var(--studio-warn)',
            }}
          >
            {report.readyForSubmission
              ? 'Dual-Gate Ready'
              : `${report.gate1FailCount + report.gate2FailCount} Compliance Item(s) Open`}
          </span>
        </div>

        {/* Flagship 4-Sheet Landscape A3 Council / DAP Drawing Set Banner */}
        <div className="rounded-none border border-[var(--studio-accent)] bg-[var(--studio-surface-2)] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 max-w-2xl">
            <div className="w-10 h-10 rounded-none bg-[var(--studio-accent)] text-[var(--studio-accent-ink)] flex items-center justify-center shrink-0">
              <MapIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-[var(--studio-ink)]">
                Full 4-Sheet Landscape A3 Council / DAP Drawing Set (.PDF)
              </div>
              <p className="text-xs text-[var(--studio-ink-muted)] mt-0.5">
                Includes scaled <strong>A-101 Floor Plan</strong>, <strong>A-201 Street &amp; North Elevations + ResCode B17</strong>,{' '}
                <strong>A-301 Structural Section A–A’ &amp; Door/Window Schedules</strong>, and{' '}
                <strong>A-401 Dual-Gate Audit &amp; Elemental QS</strong> with Australian A3 title blocks.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() =>
              void runExport('a3pdf', '4-Sheet A3 Architectural Drawing Set', async () => {
                const { downloadCouncilA3DrawingSetPdf } = await import(
                  '../engines/export/a3DrawingSetExport'
                );
                downloadCouncilA3DrawingSetPdf(projectName, lot, estate, scene, metrics, report);
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-none bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] text-[var(--studio-accent-ink)] text-xs font-semibold disabled:opacity-60 cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" />
            {exportBusy === 'a3pdf' ? 'Building A3 Set...' : 'Download 4-Sheet A3 .PDF'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() =>
              runExport('pdf', 'DAP & Compliance PDF Pack', () =>
                exportCompliancePdfPack(projectName, lot, estate, design, report),
              )
            }
            className="rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] hover:border-[var(--studio-accent)] disabled:opacity-60 p-4 text-left space-y-2 cursor-pointer"
          >
            <FileText className="w-5 h-5 text-[var(--studio-accent)]" />
            <div className="font-display text-sm font-bold text-[var(--studio-ink)]">DAP &amp; NCC PDF Report</div>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              A4 Gate 1 + Gate 2 clause scorecard, vector plan, room areas, provenance &amp; disclaimer.
            </p>
            <div className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--studio-accent)] pt-1">
              <Download className="w-3.5 h-3.5" />
              {exportBusy === 'pdf' ? 'Generating...' : 'Download .PDF'}
            </div>
          </button>

          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() =>
              runExport('dxf', 'Layered AutoCAD DXF', () =>
                downloadDxfFile(projectName, lot, design, report),
              )
            }
            className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-canvas)] hover:border-[var(--studio-border-strong)] disabled:opacity-60 p-4 text-left space-y-2 cursor-pointer"
          >
            <FileCode2 className="w-5 h-5 text-[var(--studio-ok)]" />
            <div className="font-display text-sm font-bold text-[var(--studio-ink)]">Layered AutoCAD .DXF</div>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              Metric CAD layers: LOT_BOUNDARY, SETBACKS, EASEMENTS, WALLS, ROOMS, GARAGE.
            </p>
            <div className="inline-flex items-center gap-1 text-xs font-medium text-[var(--studio-ink)] pt-1">
              <Download className="w-3.5 h-3.5" />
              {exportBusy === 'dxf' ? 'Exporting...' : 'Download .DXF'}
            </div>
          </button>

          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() =>
              runExport('ifc', 'OpenBIM IFC4 Model', () =>
                downloadIfc4File(projectName, lot, estate, design),
              )
            }
            className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-canvas)] hover:border-[var(--studio-border-strong)] disabled:opacity-60 p-4 text-left space-y-2 cursor-pointer"
          >
            <Layers className="w-5 h-5 text-[var(--studio-warn)]" />
            <div className="font-display text-sm font-bold text-[var(--studio-ink)]">OpenBIM .IFC4</div>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              ISO-10303-21 IfcSite, IfcBuilding, IfcSlab, IfcWall, IfcDoor &amp; IfcSpace.
            </p>
            <div className="inline-flex items-center gap-1 text-xs font-medium text-[var(--studio-ink)] pt-1">
              <Download className="w-3.5 h-3.5" />
              {exportBusy === 'ifc' ? 'Exporting...' : 'Download .IFC'}
            </div>
          </button>

          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() =>
              runExport('csv', 'Area & Build Cost CSV', () =>
                downloadAreaCostCsv(projectName, lot, estate, design, report),
              )
            }
            className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-canvas)] hover:border-[var(--studio-border-strong)] disabled:opacity-60 p-4 text-left space-y-2 cursor-pointer"
          >
            <FileSpreadsheet className="w-5 h-5 text-[var(--studio-ink-muted)]" />
            <div className="font-display text-sm font-bold text-[var(--studio-ink)]">Area &amp; Cost .CSV</div>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              Room schedule ({report.australianSquares} sq) &amp; AUD $
              {report.estimatedBuildCostAud.toLocaleString('en-AU')} allowance.
            </p>
            <div className="inline-flex items-center gap-1 text-xs font-medium text-[var(--studio-ink)] pt-1">
              <Download className="w-3.5 h-3.5" />
              {exportBusy === 'csv' ? 'Exporting...' : 'Download .CSV'}
            </div>
          </button>
        </div>

        {/* devaware-os Companion Suite Handoffs */}
        <div className="pt-3 border-t border-[var(--studio-border)] flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-[var(--studio-ink-muted)]">
            Connected Development Awareness. Lab Handoffs:
          </span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['cutsheet-au', 'CutSheet.lab (Terrain & Cadastre)'],
                ['feasolab-au', 'Feaso.lab (House & Land RLV)'],
                ['property-ai-academy', 'Academy.lab (AI Learning)'],
              ] as const
            ).map(([appId, label]) => (
              <button
                key={appId}
                type="button"
                onClick={() => {
                  onOpenCompanion(appId);
                  setToast(`Opened ${label} via @development-awareness/lab-contract.`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] hover:bg-[var(--studio-surface-2)] text-xs text-[var(--studio-ink)] cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[var(--studio-accent)]" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface-2)] p-3 text-[11px] text-[var(--studio-ink-muted)] leading-relaxed">
          {PRE_CERTIFICATION_DISCLAIMER}
        </div>
      </div>

      {/* Saved Project History */}
      <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--studio-ink)]">
              {isGuest ? 'Saved Home Designs (Local Studio)' : 'Your Private Saved Home Designs'}
            </h2>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              {isGuest
                ? 'Saved automatically in local browser storage on this device. Use Cloud Sync in the header to sign in for private account-isolated storage.'
                : 'Strictly isolated to your signed-in account. Direct links are blocked for other users.'}
            </p>
          </div>
          <span className="text-xs font-mono text-[var(--studio-ink-muted)]">
            {savedProjects.length} saved design{savedProjects.length === 1 ? '' : 's'}
          </span>
        </div>

        {loadingProjects ? (
          <p className="text-xs text-[var(--studio-ink-muted)] py-6 text-center font-mono">
            Loading saved designs...
          </p>
        ) : savedProjects.length === 0 ? (
          <div className="rounded-none border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] p-8 text-center space-y-1">
            <p className="text-sm font-medium text-[var(--studio-ink)]">No saved designs yet.</p>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              Click <strong>Save Design</strong> in the studio header to record a named snapshot of
              your walls, openings, estate guidelines, and schedules.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedProjects.map((proj) => {
              const isCurrent = proj.id === activeProjectId;
              return (
                <div
                  key={proj.id}
                  className={`rounded-none border p-4 space-y-3 ${
                    isCurrent
                      ? 'border-[var(--studio-accent)] bg-[var(--studio-surface-2)]'
                      : 'border-[var(--studio-border)] bg-[var(--studio-canvas)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-[var(--studio-ink)] truncate">
                        {proj.name}
                      </h3>
                      <p className="text-xs text-[var(--studio-ink-muted)] truncate">
                        {proj.estate.estateName} · {proj.lot.state} · {proj.lot.widthM} m ×{' '}
                        {proj.lot.depthM} m
                      </p>
                    </div>
                    <span
                      className="px-2 py-0.5 rounded-none border text-[11px] font-mono shrink-0 font-semibold"
                      style={{
                        color:
                          proj.complianceSummary.gate1Passed && proj.complianceSummary.gate2Passed
                            ? 'var(--studio-ok)'
                            : 'var(--studio-warn)',
                        backgroundColor:
                          proj.complianceSummary.gate1Passed && proj.complianceSummary.gate2Passed
                            ? 'var(--studio-ok-bg)'
                            : 'var(--studio-warn-bg)',
                        borderColor:
                          proj.complianceSummary.gate1Passed && proj.complianceSummary.gate2Passed
                            ? 'var(--studio-ok)'
                            : 'var(--studio-warn)',
                      }}
                    >
                      {proj.complianceSummary.overallScorePct}%
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[var(--studio-ink-muted)]">
                    <span>
                      {proj.complianceSummary.gfaSqm} m² ({proj.complianceSummary.squares} sq)
                    </span>
                    <span>
                      Updated{' '}
                      {new Date(proj.updatedAt).toLocaleString('en-AU', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none bg-[var(--studio-ink)] text-[var(--studio-bg)] font-semibold text-xs cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyDirectLink(proj.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none border border-[var(--studio-border-strong)] text-[var(--studio-ink)] text-xs cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {isGuest ? 'Copy Local Link' : 'Copy Private Link'}
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === proj.id}
                      onClick={() => void handleDelete(proj.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none border border-[var(--studio-border)] text-[var(--studio-err)] hover:bg-[var(--studio-err-bg)] text-xs cursor-pointer ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {deletingId === proj.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
