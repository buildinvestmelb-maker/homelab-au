import type { SpaceTagNode, WallNode } from '../../types/architecture';

export interface Point2D {
  x: number;
  y: number;
}

export interface DetectedRoomPolygon {
  id: string;
  level: 1 | 2;
  vertices: Point2D[];
  areaSqm: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  centroid: Point2D;
}

/**
 * Victorian ResCode Clause 54/55 Standard A10 / B17 Side & Rear Setback Envelope Profile:
 * - Up to 3.6m wall height: minimum 1.0m setback (or estate side setback)
 * - 3.6m to 6.9m height: 1.0m + 0.3m per metre of height above 3.6m
 * - Above 6.9m height: 1.99m + 1.0m per metre of height above 6.9m (45° daylight plane)
 * Returns the maximum permitted building height (m) at a given horizontal distance from a side/rear boundary.
 */
export function getResCodeB17MaxHeightAtSetback(
  distanceFromBoundaryM: number,
  baseMinSetbackM = 1.0,
  statutoryMaxHeightM = 9.0,
): number {
  const d = Math.max(0, distanceFromBoundaryM);
  if (d < baseMinSetbackM - 0.01) {
    // Zero-lot wall on boundary allowed up to 3.2m max average / 3.6m max in SLHC / ResCode B18
    return 3.2;
  }
  const offsetAboveBase = d - baseMinSetbackM;
  if (offsetAboveBase <= 0.99) {
    // Slope of 0.3m setback per 1.0m vertical => 3.333m height per 1.0m setback
    return Math.min(statutoryMaxHeightM, Number((3.6 + offsetAboveBase / 0.3).toFixed(2)));
  }
  // Above 6.9m height, 1:1 (45-degree) plane
  const h = 6.9 + (offsetAboveBase - 0.99);
  return Math.min(statutoryMaxHeightM, Number(h.toFixed(2)));
}

/**
 * Computes the cross-section profile points (offset from boundary m, height m)
 * for drawing the true 3D & 2D ResCode B17 daylight setback envelope prism.
 */
export function getResCodeB17ProfilePoints(
  baseMinSetbackM = 1.0,
  statutoryMaxHeightM = 8.5,
): Array<{ offsetM: number; heightM: number }> {
  const s0 = Math.max(0.9, baseMinSetbackM);
  const pts: Array<{ offsetM: number; heightM: number }> = [
    { offsetM: s0, heightM: 0 },
    { offsetM: s0, heightM: Math.min(3.6, statutoryMaxHeightM) },
  ];

  if (statutoryMaxHeightM > 3.6) {
    const hMid = Math.min(6.9, statutoryMaxHeightM);
    const sMid = Number((s0 + (hMid - 3.6) * 0.3).toFixed(2));
    pts.push({ offsetM: sMid, heightM: hMid });

    if (statutoryMaxHeightM > 6.9) {
      const sTop = Number((sMid + (statutoryMaxHeightM - 6.9)).toFixed(2));
      pts.push({ offsetM: sTop, heightM: statutoryMaxHeightM });
    }
  }
  return pts;
}

function roundKey(v: number): number {
  return Math.round(v * 20) / 20; // 50mm architectural snap tolerance
}

function pointKey(p: Point2D): string {
  return `${roundKey(p.x).toFixed(2)},${roundKey(p.y).toFixed(2)}`;
}

function polygonSignedArea(pts: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function segmentIntersectionT(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
): { ta: number; tb: number; pt: Point2D } | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-6) return null;
  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;
  const ta = (dx * dby - dy * dbx) / denom;
  const tb = (dx * day - dy * dax) / denom;
  if (ta < -0.01 || ta > 1.01 || tb < -0.01 || tb > 1.01) return null;
  return {
    ta: Math.max(0, Math.min(1, ta)),
    tb: Math.max(0, Math.min(1, tb)),
    pt: { x: roundKey(a1.x + dax * ta), y: roundKey(a1.y + day * ta) },
  };
}

/**
 * Splits a set of free-drawn walls at all T-junctions & X-crossings into a clean planar graph,
 * then extracts every minimal enclosed interior room polygon via planar half-edge face tracing.
 */
export function detectClosedRoomsFromWalls(
  walls: WallNode[],
  level: 1 | 2,
): DetectedRoomPolygon[] {
  const lvlWalls = walls.filter((w) => w.level === level && Math.hypot(w.x2 - w.x1, w.y2 - w.y1) >= 0.3);
  if (lvlWalls.length < 3) return [];

  // 1. Collect split parameters on each wall (endpoints + T/X intersections + nearby endpoint projections)
  const splitParams: number[][] = lvlWalls.map(() => [0, 1]);

  for (let i = 0; i < lvlWalls.length; i += 1) {
    const wa = lvlWalls[i];
    const a1 = { x: roundKey(wa.x1), y: roundKey(wa.y1) };
    const a2 = { x: roundKey(wa.x2), y: roundKey(wa.y2) };
    const lenA = Math.hypot(a2.x - a1.x, a2.y - a1.y);
    if (lenA < 0.1) continue;

    for (let j = i + 1; j < lvlWalls.length; j += 1) {
      const wb = lvlWalls[j];
      const b1 = { x: roundKey(wb.x1), y: roundKey(wb.y1) };
      const b2 = { x: roundKey(wb.x2), y: roundKey(wb.y2) };

      const hit = segmentIntersectionT(a1, a2, b1, b2);
      if (hit) {
        if (hit.ta > 0.02 && hit.ta < 0.98) splitParams[i].push(hit.ta);
        if (hit.tb > 0.02 && hit.tb < 0.98) splitParams[j].push(hit.tb);
      }

      // Check T-junctions where an endpoint of wb lies directly on wa (within 120mm snap)
      for (const ep of [b1, b2]) {
        const dx = a2.x - a1.x;
        const dy = a2.y - a1.y;
        const t = ((ep.x - a1.x) * dx + (ep.y - a1.y) * dy) / (lenA * lenA);
        if (t > 0.02 && t < 0.98) {
          const px = a1.x + dx * t;
          const py = a1.y + dy * t;
          if (Math.hypot(ep.x - px, ep.y - py) <= 0.14) {
            splitParams[i].push(t);
          }
        }
      }
      // Symmetrically check endpoints of wa on wb
      const lenB = Math.hypot(b2.x - b1.x, b2.y - b1.y);
      if (lenB >= 0.1) {
        for (const ep of [a1, a2]) {
          const dx = b2.x - b1.x;
          const dy = b2.y - b1.y;
          const t = ((ep.x - b1.x) * dx + (ep.y - b1.y) * dy) / (lenB * lenB);
          if (t > 0.02 && t < 0.98) {
            const px = b1.x + dx * t;
            const py = b1.y + dy * t;
            if (Math.hypot(ep.x - px, ep.y - py) <= 0.14) {
              splitParams[j].push(t);
            }
          }
        }
      }
    }
  }

  // 2. Build planar vertices and undirected atomic edges
  const vertices = new Map<string, Point2D>();
  const adjacency = new Map<string, Set<string>>();

  const addVertex = (p: Point2D): string => {
    const k = pointKey(p);
    if (!vertices.has(k)) {
      vertices.set(k, { x: roundKey(p.x), y: roundKey(p.y) });
      adjacency.set(k, new Set());
    }
    return k;
  };

  for (let i = 0; i < lvlWalls.length; i += 1) {
    const w = lvlWalls[i];
    const sorted = splitParams[i]
      .toSorted((a, b) => a - b)
      .filter((t, idx, arr) => idx === 0 || t - arr[idx - 1] > 0.015);
    for (let s = 0; s < sorted.length - 1; s += 1) {
      const t0 = sorted[s];
      const t1 = sorted[s + 1];
      const p0 = { x: w.x1 + (w.x2 - w.x1) * t0, y: w.y1 + (w.y2 - w.y1) * t0 };
      const p1 = { x: w.x1 + (w.x2 - w.x1) * t1, y: w.y1 + (w.y2 - w.y1) * t1 };
      if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 0.2) continue;
      const k0 = addVertex(p0);
      const k1 = addVertex(p1);
      if (k0 !== k1) {
        adjacency.get(k0)?.add(k1);
        adjacency.get(k1)?.add(k0);
      }
    }
  }

  // 3. Sort outgoing half-edges counter-clockwise around each vertex
  const sortedNeighbors = new Map<string, string[]>();
  for (const [k, nbrs] of adjacency.entries()) {
    const origin = vertices.get(k)!;
    const arr = Array.from(nbrs).toSorted((a, b) => {
      const pa = vertices.get(a)!;
      const pb = vertices.get(b)!;
      return Math.atan2(pa.y - origin.y, pa.x - origin.x) - Math.atan2(pb.y - origin.y, pb.x - origin.x);
    });
    sortedNeighbors.set(k, arr);
  }

  // 4. Trace minimal faces via "next right-most turn" half-edge traversal
  const visitedHalfEdges = new Set<string>();
  const detected: DetectedRoomPolygon[] = [];

  for (const [u, nbrs] of sortedNeighbors.entries()) {
    for (const v of nbrs) {
      const startHe = `${u}->${v}`;
      if (visitedHalfEdges.has(startHe)) continue;

      const cycleKeys: string[] = [u];
      let currU = u;
      let currV = v;
      let steps = 0;
      let closed = false;

      while (steps < 48) {
        steps += 1;
        visitedHalfEdges.add(`${currU}->${currV}`);
        if (currV === u) {
          closed = true;
          break;
        }
        cycleKeys.push(currV);
        const nextList = sortedNeighbors.get(currV);
        if (!nextList || nextList.length < 2) break;
        const backIdx = nextList.indexOf(currU);
        if (backIdx === -1) break;
        // Take the next edge counter-clockwise before backIdx (interior right-hand rule in Y-down SVG)
        const nextIdx = (backIdx - 1 + nextList.length) % nextList.length;
        currU = currV;
        currV = nextList[nextIdx];
        if (visitedHalfEdges.has(`${currU}->${currV}`)) break;
      }

      if (!closed || cycleKeys.length < 3) continue;
      const pts = cycleKeys.map((k) => vertices.get(k)!);
      const signed = polygonSignedArea(pts);
      // Interior rooms have positive signed area in Y-down coords (outer unbounded face has negative area)
      if (signed < 2.2 || signed > 180) continue;

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let cx = 0;
      let cy = 0;
      for (const p of pts) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
        cx += p.x;
        cy += p.y;
      }
      detected.push({
        id: `auto-rm-${level}-${detected.length + 1}`,
        level,
        vertices: pts,
        areaSqm: Number(signed.toFixed(1)),
        minX: Number(minX.toFixed(2)),
        maxX: Number(maxX.toFixed(2)),
        minY: Number(minY.toFixed(2)),
        maxY: Number(maxY.toFixed(2)),
        centroid: {
          x: Number((cx / pts.length).toFixed(2)),
          y: Number((cy / pts.length).toFixed(2)),
        },
      });
    }
  }

  return detected;
}

/**
 * Merges detected closed-room polygons with existing named SpaceTagNodes so
 * dragging a wall automatically updates room dimensions & areas, and sketching
 * new closed rooms on a blank site automatically creates labelled BIM spaces!
 */
export function syncSpacesFromDrawnWalls(
  walls: WallNode[],
  existingSpaces: SpaceTagNode[],
  level: 1 | 2,
): SpaceTagNode[] {
  const polygons = detectClosedRoomsFromWalls(walls, level);
  const otherLevelSpaces = existingSpaces.filter((s) => s.level !== level);
  if (polygons.length === 0) return existingSpaces;

  const sameLevel = existingSpaces.filter((s) => s.level === level);
  const usedExisting = new Set<string>();

  const nextLevelSpaces: SpaceTagNode[] = polygons.map((poly, idx) => {
    const w = Number(Math.max(0.8, poly.maxX - poly.minX).toFixed(2));
    const d = Number(Math.max(0.8, poly.maxY - poly.minY).toFixed(2));

    // Match closest existing space whose centre falls inside this polygon bbox
    let matched: SpaceTagNode | null = null;
    let bestDist = Infinity;
    for (const sp of sameLevel) {
      if (usedExisting.has(sp.id)) continue;
      const sx = sp.x + sp.widthM / 2;
      const sy = sp.y + sp.depthM / 2;
      const inside = sx >= poly.minX - 0.3 && sx <= poly.maxX + 0.3 && sy >= poly.minY - 0.3 && sy <= poly.maxY + 0.3;
      const dist = Math.hypot(sx - poly.centroid.x, sy - poly.centroid.y);
      if (inside && dist < bestDist) {
        bestDist = dist;
        matched = sp;
      }
    }

    if (matched) {
      usedExisting.add(matched.id);
      return {
        ...matched,
        x: poly.minX,
        y: poly.minY,
        widthM: w,
        depthM: d,
      };
    }

    const isCorridor = Math.min(w, d) <= 1.65 && Math.max(w, d) >= 2.8;
    const isLarge = poly.areaSqm >= 24;
    const isSmall = poly.areaSqm <= 7.5;
    return {
      id: `sp-auto-${level}-${idx + 1}-${Date.now().toString(36).slice(-3)}`,
      level,
      name: isCorridor ? 'Gallery' : isLarge ? `Living Zone ${idx + 1}` : isSmall ? `Wet / Robe ${idx + 1}` : `Room ${idx + 1}`,
      category: isCorridor ? 'corridor' : isLarge ? 'living' : isSmall ? 'bathroom' : 'bedroom',
      x: poly.minX,
      y: poly.minY,
      widthM: w,
      depthM: d,
      ceilingMm: level === 1 ? 2740 : 2550,
      floorFinish: isLarge ? 'oak' : isSmall ? 'tile' : 'carpet',
    };
  });

  return [...otherLevelSpaces, ...nextLevelSpaces];
}
