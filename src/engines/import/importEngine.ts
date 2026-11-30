import DxfParser from 'dxf-parser';
import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import type {
  EstateGuidelineProfile,
  HomeDesignModel,
  ImportedAssetSummary,
  ImportedVectorLine,
  LotGeometry,
} from '../../types/homeDesign';
import { parseEstateGuidelineText } from '../guidelines/guidelineParser';

export const MAX_IMPORT_BYTES = 25 * 1024 * 1024; // 25 MB safety cap

export const ALLOWED_IMPORT_EXTENSIONS = [
  '.dxf',
  '.dwg',
  '.ifc',
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.geojson',
  '.kml',
] as const;

export interface ImportExecutionResult {
  asset: ImportedAssetSummary;
  suggestedLotPatch?: Partial<LotGeometry>;
  suggestedDesignPatch?: Partial<HomeDesignModel>;
  extractedGuideline?: EstateGuidelineProfile;
  plainEnglishSummary: string;
}

function getLowerExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

export function validateImportFile(file: Pick<File, 'name' | 'size'>): string | null {
  if (!file || !file.name) {
    return 'Please select a file to import.';
  }
  const ext = getLowerExtension(file.name);
  if (!(ALLOWED_IMPORT_EXTENSIONS as readonly string[]).includes(ext)) {
    return `Unsupported file type "${ext || 'unknown'}". Allowed commercial formats: ${ALLOWED_IMPORT_EXTENSIONS.join(', ')}.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty (0 bytes). Please upload a valid drawing or guideline file.`;
  }
  if (file.size > MAX_IMPORT_BYTES) {
    return `"${file.name}" exceeds the 25 MB safety limit (${(file.size / (1024 * 1024)).toFixed(1)} MB). Please compress or export a lighter plan sheet.`;
  }
  return null;
}

function normaliseVectorsToLot(
  rawLines: ImportedVectorLine[],
  targetW: number,
  targetD: number,
): { vectors: ImportedVectorLine[]; rawSpanW: number; rawSpanD: number } {
  if (rawLines.length === 0) return { vectors: [], rawSpanW: 0, rawSpanD: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const l of rawLines) {
    minX = Math.min(minX, l.x1, l.x2);
    maxX = Math.max(maxX, l.x1, l.x2);
    minY = Math.min(minY, l.y1, l.y2);
    maxY = Math.max(maxY, l.y1, l.y2);
  }
  const spanW = Math.max(0.001, maxX - minX);
  const spanD = Math.max(0.001, maxY - minY);
  // Detect millimetres (> 500 units) vs metres
  const unitDivisor = Math.max(spanW, spanD) > 400 ? 1000 : 1;
  const metricW = spanW / unitDivisor;
  const metricD = spanD / unitDivisor;

  const scale = Math.min((targetW * 0.88) / spanW, (targetD * 0.88) / spanD);
  const offX = (targetW - spanW * scale) / 2;
  const offY = (targetD - spanD * scale) / 2;

  const vectors = rawLines.slice(0, 600).map((l) => ({
    x1: Number(((l.x1 - minX) * scale + offX).toFixed(3)),
    y1: Number(((l.y1 - minY) * scale + offY).toFixed(3)),
    x2: Number(((l.x2 - minX) * scale + offX).toFixed(3)),
    y2: Number(((l.y2 - minY) * scale + offY).toFixed(3)),
    layer: l.layer,
  }));

  return { vectors, rawSpanW: metricW, rawSpanD: metricD };
}

export function parseDxfContent(
  text: string,
  fileName: string,
  fileSizeBytes: number,
  currentLot: LotGeometry,
): ImportExecutionResult {
  if (!text.includes('SECTION') || !text.includes('EOF')) {
    throw new Error(
      `"${fileName}" does not contain valid ASCII AutoCAD DXF section markers. Export as ASCII DXF (R12–R2018) and retry.`,
    );
  }
  const parser = new DxfParser();
  const parsed = parser.parseSync(text);
  if (!parsed || !Array.isArray(parsed.entities) || parsed.entities.length === 0) {
    throw new Error(
      `"${fileName}" parsed with zero drawable CAD entities. Check that layers are thawed and exported in Model Space.`,
    );
  }

  const rawLines: ImportedVectorLine[] = [];
  const layerSet = new Set<string>();

  for (const ent of parsed.entities) {
    const layer = ent.layer || '0';
    layerSet.add(layer);
    const anyEnt = ent as unknown as Record<string, unknown>;
    if (ent.type === 'LINE' && Array.isArray(anyEnt.vertices) && anyEnt.vertices.length >= 2) {
      const [p1, p2] = anyEnt.vertices as Array<{ x: number; y: number }>;
      if (Number.isFinite(p1.x) && Number.isFinite(p1.y) && Number.isFinite(p2.x) && Number.isFinite(p2.y)) {
        rawLines.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, layer });
      }
    } else if (
      (ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE') &&
      Array.isArray(anyEnt.vertices) &&
      anyEnt.vertices.length >= 2
    ) {
      const verts = anyEnt.vertices as Array<{ x: number; y: number }>;
      for (let i = 0; i < verts.length - 1; i += 1) {
        rawLines.push({
          x1: verts[i].x,
          y1: verts[i].y,
          x2: verts[i + 1].x,
          y2: verts[i + 1].y,
          layer,
        });
      }
      if (anyEnt.shape && verts.length > 2) {
        rawLines.push({
          x1: verts[verts.length - 1].x,
          y1: verts[verts.length - 1].y,
          x2: verts[0].x,
          y2: verts[0].y,
          layer,
        });
      }
    }
  }

  if (rawLines.length === 0) {
    throw new Error(
      `"${fileName}" contains ${parsed.entities.length} DXF objects, but no supported LINE/POLYLINE wall geometry was found.`,
    );
  }

  const { vectors, rawSpanW, rawSpanD } = normaliseVectorsToLot(
    rawLines,
    currentLot.widthM,
    currentLot.depthM,
  );
  const layers = Array.from(layerSet);

  const asset: ImportedAssetSummary = {
    id: `imp-${Date.now()}`,
    fileName,
    format: 'dxf',
    fileSizeBytes,
    importedAt: new Date().toISOString(),
    entityCount: rawLines.length,
    layers,
    notes: `Parsed ${rawLines.length} CAD segments across ${layers.length} layer(s) (${rawSpanW.toFixed(1)}m × ${rawSpanD.toFixed(1)}m source extents).`,
    vectors,
    opacity: 0.72,
    visible: true,
  };

  return {
    asset,
    plainEnglishSummary: `Imported AutoCAD DXF "${fileName}" (${rawLines.length} line segments, ${layers.length} layers) directly onto the 2D drafting underlay.`,
  };
}

export function parseIfcContent(
  text: string,
  fileName: string,
  fileSizeBytes: number,
): ImportExecutionResult {
  if (!text.includes('ISO-10303-21') || !text.includes('DATA;')) {
    throw new Error(
      `"${fileName}" is not a valid ISO-10303-21 STEP IFC2x3/IFC4 file. Export as standard .IFC from Revit, ArchiCAD, or FormGen AU.`,
    );
  }

  const wallCount = (text.match(/IFCWALL(?:STANDARDCASE)?\(/gi) ?? []).length;
  const doorCount = (text.match(/IFCDOOR\(/gi) ?? []).length;
  const windowCount = (text.match(/IFCWINDOW\(/gi) ?? []).length;
  const slabCount = (text.match(/IFCSLAB\(/gi) ?? []).length;
  const spaceCount = (text.match(/IFCSPACE\(/gi) ?? []).length;
  const storeyCount = (text.match(/IFCBUILDINGSTOREY\(/gi) ?? []).length;
  const totalEntities = wallCount + doorCount + windowCount + slabCount + spaceCount;

  if (totalEntities === 0) {
    throw new Error(
      `"${fileName}" has valid STEP framing but contains zero IFC building elements (walls, doors, slabs, or spaces).`,
    );
  }

  const storeys: 1 | 2 = storeyCount >= 2 ? 2 : 1;
  const layers = [
    wallCount ? `IfcWall (${wallCount})` : '',
    doorCount ? `IfcDoor (${doorCount})` : '',
    windowCount ? `IfcWindow (${windowCount})` : '',
    slabCount ? `IfcSlab (${slabCount})` : '',
    spaceCount ? `IfcSpace (${spaceCount})` : '',
  ].filter(Boolean);

  const asset: ImportedAssetSummary = {
    id: `imp-${Date.now()}`,
    fileName,
    format: 'ifc',
    fileSizeBytes,
    importedAt: new Date().toISOString(),
    entityCount: totalEntities,
    layers,
    notes: `OpenBIM IFC parsed: ${storeyCount || 1} storey(s), ${wallCount} walls, ${doorCount} doors, ${windowCount} windows, ${spaceCount} rooms.`,
    opacity: 0.8,
    visible: true,
  };

  return {
    asset,
    suggestedDesignPatch: { storeys },
    plainEnglishSummary: `Imported OpenBIM IFC "${fileName}" (${totalEntities} BIM elements; synced ${storeys}-storey configuration).`,
  };
}

export function parseGeoJsonOrKml(
  text: string,
  fileName: string,
  fileSizeBytes: number,
): ImportExecutionResult {
  const ext = getLowerExtension(fileName);
  let polyFeature: Feature<Polygon> | null = null;

  if (ext === '.geojson') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`"${fileName}" contains malformed JSON and could not be parsed.`);
    }
    const obj = parsed as { type?: string; features?: Feature[]; geometry?: Polygon };
    if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
      const found = obj.features.find((f) => f.geometry?.type === 'Polygon');
      if (found) polyFeature = found as Feature<Polygon>;
    } else if (obj.type === 'Feature' && obj.geometry?.type === 'Polygon') {
      polyFeature = obj as Feature<Polygon>;
    }
  } else {
    // Minimal KML <coordinates> extractor
    const m = text.match(/<coordinates>([\s\S]*?)<\/coordinates>/i);
    if (m && m[1]) {
      const ring = m[1]
        .trim()
        .split(/\s+/)
        .map((pair) => {
          const parts = pair.split(',').map(Number);
          return [parts[0], parts[1]];
        })
        .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
      if (ring.length >= 4) {
        if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) {
          ring.push(ring[0]);
        }
        polyFeature = turf.polygon([ring]);
      }
    }
  }

  if (!polyFeature) {
    throw new Error(`No closed Polygon lot boundary was found inside "${fileName}".`);
  }

  const areaSqm = turf.area(polyFeature);
  if (areaSqm < 80 || areaSqm > 50000) {
    throw new Error(
      `Imported parcel area (${Math.round(areaSqm).toLocaleString('en-AU')} m²) is outside the Class 1a residential limit (80–50,000 m²).`,
    );
  }

  const bbox = turf.bbox(polyFeature);
  const wM = turf.distance([bbox[0], bbox[1]], [bbox[2], bbox[1]], { units: 'meters' });
  const dM = turf.distance([bbox[0], bbox[1]], [bbox[0], bbox[3]], { units: 'meters' });
  const center = turf.centerOfMass(polyFeature);
  const [lng, lat] = center.geometry.coordinates;

  const widthM = Number(Math.max(8, Math.min(80, Math.min(wM, dM))).toFixed(1));
  const depthM = Number(Math.max(15, Math.min(140, Math.max(wM, dM))).toFixed(1));
  const fc: FeatureCollection<Polygon> = { type: 'FeatureCollection', features: [polyFeature] };

  const asset: ImportedAssetSummary = {
    id: `imp-${Date.now()}`,
    fileName,
    format: ext === '.kml' ? 'kml' : 'geojson',
    fileSizeBytes,
    importedAt: new Date().toISOString(),
    entityCount: polyFeature.geometry.coordinates[0]?.length ?? 4,
    layers: ['LOT_BOUNDARY'],
    notes: `Measured surveyed lot: ${widthM}m × ${depthM}m (${Math.round(areaSqm)} m²).`,
    opacity: 0.8,
    visible: true,
  };

  return {
    asset,
    suggestedLotPatch: {
      widthM,
      depthM,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      boundaryGeoJson: fc,
    },
    plainEnglishSummary: `Imported surveyed lot boundary from "${fileName}" (${widthM}m × ${depthM}m, ${Math.round(areaSqm)} m²).`,
  };
}

async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Unable to read binary file header.'));
      }
    });
    reader.addEventListener('error', () => reject(new Error('Unable to read binary file header.')));
    reader.readAsArrayBuffer(blob);
  });
}

export async function processCommercialFileImport(
  file: File,
  currentLot: LotGeometry,
  mode: 'drawing' | 'guideline-pdf' = 'drawing',
): Promise<ImportExecutionResult> {
  const err = validateImportFile(file);
  if (err) {
    throw new Error(err);
  }

  const ext = getLowerExtension(file.name);

  if (ext === '.dxf') {
    const text = await file.text();
    return parseDxfContent(text, file.name, file.size, currentLot);
  }

  if (ext === '.dwg') {
    const buf = await readBlobBytes(file.slice(0, 16));
    const header = new TextDecoder('ascii').decode(buf);
    if (!header.startsWith('AC10')) {
      throw new Error(
        `"${file.name}" does not have a valid AutoCAD DWG binary signature (expected AC10xx). Verify the file is not corrupted.`,
      );
    }
    const dwgVersion = header.slice(0, 6);
    const asset: ImportedAssetSummary = {
      id: `imp-${Date.now()}`,
      fileName: file.name,
      format: 'dwg',
      fileSizeBytes: file.size,
      importedAt: new Date().toISOString(),
      entityCount: 1,
      layers: [`DWG ${dwgVersion}`],
      notes: `Verified binary AutoCAD ${dwgVersion} signature locally. For editable smart wall tracing, export ASCII .DXF or .IFC from AutoCAD/MLightCAD.`,
      opacity: 0.7,
      visible: true,
    };
    return {
      asset,
      plainEnglishSummary: `Verified binary AutoCAD DWG "${file.name}" (${dwgVersion}). Attached to project metadata — export as ASCII .DXF or .IFC to snap vector walls directly.`,
    };
  }

  if (ext === '.ifc') {
    const text = await file.text();
    const baseResult = parseIfcContent(text, file.name, file.size);
    // In browser environments with WebAssembly, upgrade valid IFC files via @pascal-app/ifc-converter
    if (typeof window !== 'undefined' && typeof WebAssembly !== 'undefined') {
      try {
        const bytes = await readBlobBytes(file);
        const { convertIfcToPascalWithReport } = await import('@pascal-app/ifc-converter');
        const { scene: pascalScene } = await convertIfcToPascalWithReport(bytes, undefined, {
          locateWasmFile: (fileName) => `/${fileName}`,
        });
        const nodeCount = Object.keys(pascalScene.nodes ?? {}).length;
        if (nodeCount > 0) {
          baseResult.asset.pascalSceneGraph = pascalScene;
          baseResult.asset.notes = `${baseResult.asset.notes} Converted ${nodeCount} native @pascal-app/core BIM nodes via OpenBIM WebIFC.`;
          baseResult.plainEnglishSummary = `Imported OpenBIM IFC "${file.name}" (${nodeCount} native Pascal BIM nodes loaded straight into the 2D/3D editor).`;
        }
      } catch {
        // Minimal or lightweight STEP IFC files without full B-rep geometry fall back cleanly to baseResult
      }
    }
    return baseResult;
  }

  if (ext === '.geojson' || ext === '.kml') {
    const text = await file.text();
    return parseGeoJsonOrKml(text, file.name, file.size);
  }

  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
    const headerBytes = await readBlobBytes(file.slice(0, 12));
    const isValidPng =
      headerBytes.length >= 8 &&
      headerBytes[0] === 0x89 &&
      headerBytes[1] === 0x50 &&
      headerBytes[2] === 0x4e &&
      headerBytes[3] === 0x47 &&
      headerBytes[4] === 0x0d &&
      headerBytes[5] === 0x0a &&
      headerBytes[6] === 0x1a &&
      headerBytes[7] === 0x0a;
    const isValidJpeg =
      headerBytes.length >= 3 &&
      headerBytes[0] === 0xff &&
      headerBytes[1] === 0xd8 &&
      headerBytes[2] === 0xff;

    if ((ext === '.png' && !isValidPng) || ((ext === '.jpg' || ext === '.jpeg') && !isValidJpeg)) {
      throw new Error(
        `"${file.name}" does not have a valid ${ext.slice(1).toUpperCase()} image signature and cannot be imported. Your active floor plan was not modified.`,
      );
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener('load', () => resolve(String(reader.result ?? '')));
      reader.addEventListener('error', () =>
        reject(new Error(`Unable to read image "${file.name}".`)),
      );
      reader.readAsDataURL(file);
    });

    // Verify the image decodes cleanly in browser environments
    if (typeof Image !== 'undefined') {
      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.addEventListener('load', () => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve();
          else reject(new Error(`"${file.name}" appears corrupted (0×0 image dimensions).`));
        });
        img.addEventListener('error', () =>
          reject(
            new Error(
              `"${file.name}" is corrupted or not a readable image. Your active floor plan was not modified.`,
            ),
          ),
        );
        img.src = dataUrl;
      });
    }

    const asset: ImportedAssetSummary = {
      id: `imp-${Date.now()}`,
      fileName: file.name,
      format: 'image',
      fileSizeBytes: file.size,
      importedAt: new Date().toISOString(),
      entityCount: 1,
      layers: ['RASTER_UNDERLAY'],
      notes: 'Verified raster floor plan underlay placed behind 2D smart walls.',
      underlayDataUrl: dataUrl,
      opacity: 0.45,
      visible: true,
    };
    return {
      asset,
      plainEnglishSummary: `Loaded "${file.name}" as a semi-transparent 2D floor plan tracing underlay.`,
    };
  }

  if (ext === '.pdf') {
    // Parse PDF text using pdfjs-dist when running in browser, with safe fallback
    const bytes = await readBlobBytes(file);
    const sig = new TextDecoder('ascii').decode(bytes.slice(0, 5));
    if (sig !== '%PDF-') {
      throw new Error(`"${file.name}" does not start with a valid %PDF- header and cannot be opened.`);
    }

    let extractedText = '';
    try {
      const pdfjs = await import('pdfjs-dist');
      const loadingTask = pdfjs.getDocument({ data: bytes, useWorkerFetch: false });
      const pdf = await loadingTask.promise;
      const pagesToRead = Math.min(pdf.numPages, 12);
      const chunks: string[] = [];
      for (let p = 1; p <= pagesToRead; p += 1) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const pageStr = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ');
        chunks.push(pageStr);
      }
      extractedText = chunks.join('\n');
    } catch {
      // Fallback ASCII scan for lightweight PDFs or test environments without PDF worker
      extractedText = new TextDecoder('latin1').decode(bytes);
    }

    const looksLikeGuideline =
      mode === 'guideline-pdf' ||
      /setback|covenant|design\s+guideline|site\s+coverage|garage/i.test(extractedText);

    const extractedGuideline = looksLikeGuideline
      ? parseEstateGuidelineText(extractedText, {
          estateName: file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '),
          state: currentLot.state,
          sourceDocTitle: file.name,
          provenance: 'Uploaded Official Estate Guideline PDF',
        })
      : undefined;

    const asset: ImportedAssetSummary = {
      id: `imp-${Date.now()}`,
      fileName: file.name,
      format: 'pdf',
      fileSizeBytes: file.size,
      importedAt: new Date().toISOString(),
      entityCount: extractedGuideline ? extractedGuideline.rules.clauses.length : 1,
      layers: extractedGuideline ? ['ESTATE_GUIDELINES_PDF'] : ['FLOORPLAN_PDF'],
      notes: extractedGuideline
        ? `Extracted ${extractedGuideline.rules.clauses.length} estate guideline clauses directly into the AI compliance engine.`
        : 'Verified PDF document attached to project reference layer.',
      opacity: 0.5,
      visible: true,
    };

    return {
      asset,
      extractedGuideline,
      plainEnglishSummary: extractedGuideline
        ? `Ingested official estate PDF "${file.name}" — extracted setbacks, garage cap, coverage, and roof rules straight into the AI compliance model.`
        : `Verified architectural PDF "${file.name}" and attached it to the project import drawer.`,
    };
  }

  throw new Error(`Unable to process "${file.name}".`);
}
