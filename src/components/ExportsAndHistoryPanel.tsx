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
  Trash2,
} from 'lucide-react';
import {
  PRE_CERTIFICATION_DISCLAIMER,
  downloadAreaCostCsv,
  downloadDxfFile,
  downloadIfc4File,
  exportCompliancePdfPack,
} from '../engines/export/exportEngine';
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
  report: ComplianceReport;
  savedProjects: SavedHomeProject[];
  loadingProjects: boolean;
  onOpenProject: (project: SavedHomeProject) => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onOpenCompanion: (app: 'cutsheet-au' | 'enviro-sim-au' | 'feaso-os' | 'formgen-au') => void;
}

export function ExportsAndHistoryPanel({
  projectName,
  activeProjectId,
  lot,
  estate,
  design,
  report,
  savedProjects,
  loadingProjects,
  onOpenProject,
  onDeleteProject,
  onOpenCompanion,
}: ExportsAndHistoryPanelProps) {
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const runExport = (key: string, label: string, fn: () => void) => {
    if (exportBusy) return;
    setExportBusy(key);
    try {
      fn();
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
      setToast('Private project link copied. Only your signed-in account can open it.');
    } catch {
      setToast(`Private URL: ?project=${id}`);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDeleteProject(id);
      setToast('Project deleted from your private vault.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Commercial Deliverables Export Suite */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">
              Commercial Pre-Certification &amp; CAD / BIM Export Pack
            </h2>
            <p className="text-xs text-slate-400">
              Provenance: <span className="text-sky-300">{estate.provenance}</span> ({estate.sourceDocTitle}) ·{' '}
              {report.stateCodeName}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-mono font-semibold ${
              report.readyForSubmission
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {report.readyForSubmission
              ? 'Dual-Gate Ready'
              : `${report.gate1FailCount + report.gate2FailCount} Compliance Item(s) Open`}
          </span>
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
            className="rounded-xl border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 disabled:opacity-60 p-4 text-left space-y-2 transition cursor-pointer"
          >
            <FileText className="w-5 h-5 text-sky-400" />
            <div className="text-sm font-semibold text-white">DAP &amp; NCC PDF Report</div>
            <p className="text-xs text-slate-400">
              Full Gate 1 + Gate 2 clause scorecard, room areas, provenance &amp; disclaimer.
            </p>
            <div className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 pt-1">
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
            className="rounded-xl border border-slate-800 bg-[#0b0f17] hover:border-slate-600 disabled:opacity-60 p-4 text-left space-y-2 transition cursor-pointer"
          >
            <FileCode2 className="w-5 h-5 text-emerald-400" />
            <div className="text-sm font-semibold text-white">Layered AutoCAD .DXF</div>
            <p className="text-xs text-slate-400">
              Metric CAD layers: LOT_BOUNDARY, SETBACKS, EASEMENTS, WALLS, ROOMS, GARAGE.
            </p>
            <div className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 pt-1">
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
            className="rounded-xl border border-slate-800 bg-[#0b0f17] hover:border-slate-600 disabled:opacity-60 p-4 text-left space-y-2 transition cursor-pointer"
          >
            <Layers className="w-5 h-5 text-amber-400" />
            <div className="text-sm font-semibold text-white">OpenBIM .IFC4</div>
            <p className="text-xs text-slate-400">
              ISO-10303-21 IfcSite, IfcBuilding, IfcSlab, IfcWall, IfcDoor &amp; IfcSpace.
            </p>
            <div className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 pt-1">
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
            className="rounded-xl border border-slate-800 bg-[#0b0f17] hover:border-slate-600 disabled:opacity-60 p-4 text-left space-y-2 transition cursor-pointer"
          >
            <FileSpreadsheet className="w-5 h-5 text-slate-300" />
            <div className="text-sm font-semibold text-white">Area &amp; Cost .CSV</div>
            <p className="text-xs text-slate-400">
              Room schedule ({report.australianSquares} sq) &amp; AUD $
              {report.estimatedBuildCostAud.toLocaleString('en-AU')} allowance.
            </p>
            <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 pt-1">
              <Download className="w-3.5 h-3.5" />
              {exportBusy === 'csv' ? 'Exporting...' : 'Download .CSV'}
            </div>
          </button>
        </div>

        {/* devaware-os Companion Suite Handoffs */}
        <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-400">
            Connected devaware-os Suite Handoffs (push live lot &amp; home massing):
          </span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['cutsheet-au', 'Map Lab. DA (Terrain & Cadastre)'],
                ['enviro-sim-au', 'EnviroSim AU (Solar / BAL / Acoustics)'],
                ['feaso-os', 'Feaso OS (House & Land RLV)'],
              ] as const
            ).map(([appId, label]) => (
              <button
                key={appId}
                type="button"
                onClick={() => {
                  onOpenCompanion(appId);
                  setToast(`Sent live design patch to ${label} over @devaware/os-bridge.`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-[#0b0f17] hover:border-sky-500/50 text-xs text-slate-200 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Mandatory Pre-Certification Disclaimer */}
        <div className="rounded-lg border border-slate-800 bg-[#0b0f17] p-3 text-[11px] text-slate-400 leading-relaxed">
          {PRE_CERTIFICATION_DISCLAIMER}
        </div>
      </div>

      {/* Private Saved Project History */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">Your Private Saved Home Designs</h2>
            <p className="text-xs text-slate-400">
              Strictly isolated to your account. Other users cannot view or open your direct project
              links.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            {savedProjects.length} saved design{savedProjects.length === 1 ? '' : 's'}
          </span>
        </div>

        {loadingProjects ? (
          <p className="text-xs text-slate-400 py-6 text-center">Loading your private projects...</p>
        ) : savedProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-[#0b0f17] p-8 text-center space-y-1">
            <p className="text-sm font-medium text-slate-300">No saved home designs yet</p>
            <p className="text-xs text-slate-500">
              Click <strong>Save Design</strong> in the top toolbar to store your lot, estate rules,
              and floor plan in your private vault.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedProjects.map((proj) => {
              const isCurrent = proj.id === activeProjectId;
              return (
                <div
                  key={proj.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    isCurrent
                      ? 'border-sky-500/60 bg-sky-950/15'
                      : 'border-slate-800 bg-[#0b0f17]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-white truncate">{proj.name}</h3>
                      <p className="text-xs text-slate-400 truncate">
                        {proj.estate.estateName} · {proj.lot.state} · {proj.lot.widthM}m ×{' '}
                        {proj.lot.depthM}m
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-mono shrink-0 ${
                        proj.complianceSummary.gate1Passed && proj.complianceSummary.gate2Passed
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {proj.complianceSummary.overallScorePct}%
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400">
                    <span>
                      {proj.complianceSummary.gfaSqm} m² ({proj.complianceSummary.squares} sq)
                    </span>
                    <span>
                      Updated {new Date(proj.updatedAt).toLocaleString('en-AU', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyDirectLink(proj.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy Private Link
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === proj.id}
                      onClick={() => void handleDelete(proj.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 hover:border-rose-500/40 hover:bg-rose-950/40 text-slate-400 hover:text-rose-200 text-xs cursor-pointer ml-auto"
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
