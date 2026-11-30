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
  Wand2,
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
  onConvertDxfToWalls: () => void;
  onClearImport: () => void;
  onSyncMapLabSample: () => void;
}

const SAMPLE_BUILDER_DXF = [
  '0', 'SECTION', '2', 'HEADER', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', 'WALLS', '10', '1.0', '20', '5.5', '11', '13.0', '21', '5.5',
  '0', 'LINE', '8', 'WALLS', '10', '13.0', '20', '5.5', '11', '13.0', '21', '26.5',
  '0', 'LINE', '8', 'WALLS', '10', '13.0', '20', '26.5', '11', '1.0', '21', '26.5',
  '0', 'LINE', '8', 'WALLS', '10', '1.0', '20', '26.5', '11', '1.0', '21', '5.5',
  '0', 'LINE', '8', 'INTERNAL', '10', '6.2', '20', '5.5', '11', '6.2', '21', '18.5',
  '0', 'LINE', '8', 'INTERNAL', '10', '1.0', '20', '13.0', '11', '13.0', '21', '13.0',
  '0', 'LINE', '8', 'GARAGE', '10', '7.6', '20', '20.5', '11', '13.0', '21', '20.5',
  '0', 'LINE', '8', 'GARAGE', '10', '7.6', '20', '20.5', '11', '7.6', '21', '26.5',
  '0', 'ENDSEC', '0', 'EOF',
].join('\n');

export function ImportHubPanel({
  lot,
  importedAsset,
  onImportSuccess,
  onConvertDxfToWalls,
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
          <h2 className="font-display text-base font-bold text-[var(--studio-ink)]">
            Commercial CAD, OpenBIM &amp; Floor Plan Import Hub
          </h2>
          <p className="text-xs text-[var(--studio-ink-muted)]">
            Browser-native parsing with zero backend CAD servers. Max 25 MB. Allowed:{' '}
            <span className="font-mono text-[var(--studio-ink)]">
              {ALLOWED_IMPORT_EXTENSIONS.join(', ')}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={handleLoadSampleDxf}
          disabled={busy}
          className="px-3 py-2 rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] hover:bg-[var(--studio-surface-2)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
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
        className={`rounded-none border border-dashed p-6 text-center transition ${
          dragging
            ? 'border-[var(--studio-accent)] bg-[var(--studio-surface-2)]'
            : 'border-[var(--studio-border-strong)] bg-[var(--studio-surface)]'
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
        <Upload className="w-7 h-7 text-[var(--studio-accent)] mx-auto mb-2" />
        <p className="text-sm font-medium text-[var(--studio-ink)]">
          Drop your AutoCAD .DXF/.DWG, OpenBIM .IFC, Builder .PDF/.PNG, or Survey .GeoJSON here
        </p>
        <p className="text-xs text-[var(--studio-ink-muted)] mt-1">
          Imported .DXF vectors can be converted straight into editable 3D smart walls in one click.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="mt-4 min-h-[44px] px-5 py-2 rounded-none bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] disabled:opacity-60 text-[var(--studio-accent-ink)] font-semibold text-xs cursor-pointer"
        >
          {busy ? 'Inspecting & parsing file...' : 'Choose File to Import'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-none border p-3 text-xs"
          style={{ borderColor: 'var(--studio-err)', backgroundColor: 'var(--studio-err-bg)', color: 'var(--studio-err)' }}
        >
          {error}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-none border p-3 text-xs flex items-center gap-2"
          style={{ borderColor: 'var(--studio-ok)', backgroundColor: 'var(--studio-ok-bg)', color: 'var(--studio-ok)' }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 4 Format Capabilities */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-1.5">
          <FileCode2 className="w-5 h-5 text-[var(--studio-accent)]" />
          <div className="font-display text-sm font-bold text-[var(--studio-ink)]">AutoCAD .DXF &amp; .DWG</div>
          <p className="text-xs text-[var(--studio-ink-muted)]">
            Extracts CAD wall vectors directly onto the drafting sheet and converts them into
            editable 3D BIM walls.
          </p>
        </div>
        <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-1.5">
          <Layers className="w-5 h-5 text-[var(--studio-ok)]" />
          <div className="font-display text-sm font-bold text-[var(--studio-ink)]">OpenBIM .IFC2x3 / .IFC4</div>
          <p className="text-xs text-[var(--studio-ink-muted)]">
            Reads ISO-10303-21 BIM elements (IfcWall, IfcDoor, IfcWindow, IfcSpace) from Revit,
            ArchiCAD, or FormGen AU.
          </p>
        </div>
        <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-1.5">
          <FileImage className="w-5 h-5 text-[var(--studio-warn)]" />
          <div className="font-display text-sm font-bold text-[var(--studio-ink)]">PDF / Image Underlay</div>
          <p className="text-xs text-[var(--studio-ink-muted)]">
            Trace over a builder floor plan image on the drafting sheet, or upload an official
            Estate Guideline PDF to extract DAP rules.
          </p>
        </div>
        <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-2 flex flex-col justify-between">
          <div className="space-y-1.5">
            <Compass className="w-5 h-5 text-[var(--studio-accent)]" />
            <div className="font-display text-sm font-bold text-[var(--studio-ink)]">Survey &amp; CutSheet.lab</div>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              Import .GeoJSON / .KML lot polygons or pull an 8-state surveyed parcel from
              CutSheet.lab.
            </p>
          </div>
          <button
            type="button"
            onClick={onSyncMapLabSample}
            className="w-full py-1.5 px-2.5 rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface-2)] hover:opacity-90 text-[var(--studio-ink)] text-xs font-medium cursor-pointer"
          >
            Sync Parcel via devaware-os
          </button>
        </div>
      </div>

      {/* Loaded Asset Banner + 1-Click DXF -> Smart Walls Conversion */}
      {importedAsset && (
        <div className="rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <FileText className="w-5 h-5 text-[var(--studio-accent)] mt-0.5 shrink-0" />
            <div className="space-y-0.5">
              <div className="font-display text-sm font-bold text-[var(--studio-ink)]">{importedAsset.fileName}</div>
              <div className="text-xs text-[var(--studio-ink-muted)]">{importedAsset.notes}</div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {importedAsset.layers.slice(0, 6).map((layer) => (
                  <span
                    key={layer}
                    className="px-2 py-0.5 rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface-2)] text-[11px] font-mono text-[var(--studio-ink)]"
                  >
                    {layer}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {importedAsset.vectors && importedAsset.vectors.length > 0 && (
              <button
                type="button"
                onClick={onConvertDxfToWalls}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none bg-[var(--studio-accent)] text-[var(--studio-accent-ink)] text-xs font-semibold cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Convert DXF to Editable 3D Walls
              </button>
            )}
            <button
              type="button"
              onClick={onClearImport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none border border-[var(--studio-border)] text-xs text-[var(--studio-err)] hover:bg-[var(--studio-err-bg)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove Underlay
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
