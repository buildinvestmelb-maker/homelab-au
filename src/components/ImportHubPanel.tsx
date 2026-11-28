import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  CheckCircle2,
  Compass,
  FileCode2,
  FileImage,
  FileText,
  Layers,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ALLOWED_IMPORT_EXTENSIONS,
  parseDxfContent,
  processCommercialFileImport,
  type ImportExecutionResult,
} from '../engines/import/importEngine';
import type { ImportedAssetSummary, LotGeometry } from '../types/homeDesign';

interface ImportHubPanelProps {
  lot: LotGeometry;
  importedAsset: ImportedAssetSummary | null;
  onImportSuccess: (result: ImportExecutionResult) => void;
  onClearImport: () => void;
  onSyncMapLabSample: () => void;
}

const SAMPLE_BUILDER_DXF = [
  '0', 'SECTION', '2', 'HEADER', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', 'WALLS', '10', '1.0', '20', '4.2', '11', '13.0', '21', '4.2',
  '0', 'LINE', '8', 'WALLS', '10', '13.0', '20', '4.2', '11', '13.0', '21', '26.5',
  '0', 'LINE', '8', 'WALLS', '10', '13.0', '20', '26.5', '11', '1.0', '21', '26.5',
  '0', 'LINE', '8', 'WALLS', '10', '1.0', '20', '26.5', '11', '1.0', '21', '4.2',
  '0', 'LINE', '8', 'INTERNAL', '10', '6.2', '20', '4.2', '11', '6.2', '21', '18.5',
  '0', 'LINE', '8', 'INTERNAL', '10', '1.0', '20', '12.0', '11', '13.0', '21', '12.0',
  '0', 'LINE', '8', 'GARAGE', '10', '7.6', '20', '20.5', '11', '13.0', '21', '20.5',
  '0', 'LINE', '8', 'GARAGE', '10', '7.6', '20', '20.5', '11', '7.6', '21', '26.5',
  '0', 'ENDSEC', '0', 'EOF',
].join('\n');

export function ImportHubPanel({
  lot,
  importedAsset,
  onImportSuccess,
  onClearImport,
  onSyncMapLabSample,
}: ImportHubPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    if (busy) return;
    setError(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const result = await processCommercialFileImport(file, lot, 'drawing');
      onImportSuccess(result);
      setSuccessMsg(result.plainEnglishSummary);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not import that file. Your current home design was not modified.',
      );
    } finally {
      setBusy(false);
    }
  };

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void handleFile(f);
    e.target.value = '';
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void handleFile(f);
  };

  const handleLoadSampleDxf = () => {
    setError(null);
    const result = parseDxfContent(
      SAMPLE_BUILDER_DXF,
      'sample-australian-4bed-plan.dxf',
      SAMPLE_BUILDER_DXF.length,
      lot,
    );
    onImportSuccess(result);
    setSuccessMsg(result.plainEnglishSummary);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">
            Commercial CAD, OpenBIM &amp; Floor Plan Import Hub
          </h2>
          <p className="text-xs text-slate-400">
            Browser-native parsing with zero backend CAD servers. Max 25 MB per file. Allowed:{' '}
            <span className="font-mono text-slate-300">
              {ALLOWED_IMPORT_EXTENSIONS.join(', ')}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={handleLoadSampleDxf}
          disabled={busy}
          className="px-3 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 cursor-pointer"
        >
          Load Sample Builder .DXF
        </button>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-xl border-2 border-dashed p-6 text-center transition ${
          dragging
            ? 'border-sky-400 bg-sky-500/10'
            : 'border-slate-700 bg-[#0b0f17] hover:border-slate-600'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={ALLOWED_IMPORT_EXTENSIONS.join(',')}
          onChange={onInputChange}
          className="hidden"
          aria-label="Upload CAD, BIM, PDF, Image or GeoJSON file"
        />
        <Upload className="w-7 h-7 text-sky-400 mx-auto mb-2" />
        <p className="text-sm font-medium text-white">
          Drop your AutoCAD .DXF/.DWG, OpenBIM .IFC, Builder .PDF/.PNG, or Survey .GeoJSON here
        </p>
        <p className="text-xs text-slate-400 mt-1">
          Invalid or corrupted files are safely rejected without losing your active floor plan.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="mt-4 min-h-[44px] px-5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-xs cursor-pointer"
        >
          {busy ? 'Inspecting & parsing file...' : 'Choose File to Import'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-3 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 4 Format Capabilities Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1.5">
          <FileCode2 className="w-5 h-5 text-sky-400" />
          <div className="text-sm font-semibold text-white">AutoCAD .DXF &amp; .DWG</div>
          <p className="text-xs text-slate-400">
            Extracts CAD wall &amp; boundary vectors directly onto the 2D drafting layer and checks
            DWG header integrity.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1.5">
          <Layers className="w-5 h-5 text-emerald-400" />
          <div className="text-sm font-semibold text-white">OpenBIM .IFC2x3 / .IFC4</div>
          <p className="text-xs text-slate-400">
            Reads ISO-10303-21 BIM elements (IfcWall, IfcDoor, IfcWindow, IfcSpace) from Revit,
            ArchiCAD, or FormGen AU.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1.5">
          <FileImage className="w-5 h-5 text-amber-400" />
          <div className="text-sm font-semibold text-white">PDF / Image Underlay</div>
          <p className="text-xs text-slate-400">
            Drop a builder brochure image for 2D tracing, or upload an official Estate Guideline PDF
            to extract DAP rules automatically.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-2 flex flex-col justify-between">
          <div className="space-y-1.5">
            <Compass className="w-5 h-5 text-sky-400" />
            <div className="text-sm font-semibold text-white">Survey &amp; Map Lab. DA</div>
            <p className="text-xs text-slate-400">
              Import .GeoJSON / .KML lot polygons or pull an 8-state surveyed parcel from Map Lab.
              DA.
            </p>
          </div>
          <button
            type="button"
            onClick={onSyncMapLabSample}
            className="w-full py-1.5 px-2.5 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-xs font-medium cursor-pointer"
          >
            Sync Parcel via devaware-os
          </button>
        </div>
      </div>

      {/* Currently Loaded Asset Summary */}
      {importedAsset && (
        <div className="rounded-xl border border-slate-700 bg-[#111827] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <FileText className="w-5 h-5 text-sky-400 mt-0.5 shrink-0" />
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-white">{importedAsset.fileName}</div>
              <div className="text-xs text-slate-400">{importedAsset.notes}</div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {importedAsset.layers.slice(0, 6).map((layer) => (
                  <span
                    key={layer}
                    className="px-2 py-0.5 rounded bg-slate-800 text-[11px] font-mono text-slate-300"
                  >
                    {layer}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearImport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-rose-950/50 hover:border-rose-500/40 text-xs text-slate-300 hover:text-rose-200 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove Underlay
          </button>
        </div>
      )}
    </div>
  );
}
