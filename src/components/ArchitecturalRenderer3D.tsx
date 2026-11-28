import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Camera, Sun } from 'lucide-react';
import type {
  ArchitecturalScene,
  OpeningNode,
  RenderStyle,
  SolarSeason,
  WallNode,
} from '../types/architecture';
import type { ComplianceReport, FacadePaletteId, LotGeometry, RoofColour } from '../types/homeDesign';

interface ArchitecturalRenderer3DProps {
  lot: LotGeometry;
  sceneData: ArchitecturalScene;
  report: ComplianceReport;
  renderActive: boolean;
  defaultRenderStyle?: RenderStyle;
}

type CameraAnglePreset = 'hero-3q' | 'street-eye' | 'courtyard' | 'aerial';

const ROOF_HEX: Record<RoofColour, string> = {
  'Surfmist (Light)': '#e4e5e0',
  'Shale Grey (Medium-Light)': '#b7bab4',
  'Woodland Grey (Medium-Dark)': '#535852',
  'Monument (Dark)': '#2a2d31',
};

const PALETTE_SWATCH: Record<
  FacadePaletteId,
  { brickBase: string; mortar: string; render: string; timber: string; trim: string }
> = {
  'melbourne-brick': { brickBase: '#9b5a42', mortar: '#d6cfc4', render: '#ebe7df', timber: '#a46c42', trim: '#252629' },
  'coastal-render': { brickBase: '#ddd9d0', mortar: '#eceae4', render: '#f3f1eb', timber: '#ba8a5c', trim: '#383a3e' },
  'sandstone-cedar': { brickBase: '#cbb697', mortar: '#e5dccb', render: '#ede6d9', timber: '#8f5834', trim: '#2c2927' },
  'contemporary-charcoal': { brickBase: '#3e4249', mortar: '#5a5f68', render: '#dad8d2', timber: '#9e6840', trim: '#1a1b1e' },
};

function makeProceduralTexture(
  kind: 'brick' | 'timber' | 'render' | 'roof' | 'oak' | 'lawn' | 'garage',
  primary: string,
  secondary: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 256, 256);

  if (kind === 'brick') {
    const rows = 14;
    const rowH = 256 / rows;
    for (let r = 0; r < rows; r += 1) {
      const y = r * rowH;
      const offset = r % 2 === 0 ? 0 : 32;
      for (let x = offset - 64; x < 256; x += 64) {
        ctx.fillStyle = (r + x) % 3 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(x + 2, y + 2, 60, rowH - 3);
      }
      ctx.fillStyle = secondary;
      ctx.fillRect(0, y, 256, 2.2);
      for (let x = offset; x < 256; x += 64) {
        ctx.fillRect(x, y, 2.2, rowH);
      }
    }
  } else if (kind === 'timber') {
    for (let x = 0; x < 256; x += 14) {
      ctx.fillStyle = x % 28 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, 0, 12, 256);
      ctx.fillStyle = 'rgba(24,14,8,0.42)';
      ctx.fillRect(x + 12, 0, 2, 256);
    }
  } else if (kind === 'garage') {
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, y + 2, 256, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.fillRect(0, y, 256, 2.5);
    }
  } else if (kind === 'roof') {
    for (let x = 0; x < 256; x += 12) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x, 0, 3, 256);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x + 6, 0, 2, 256);
    }
  } else if (kind === 'oak') {
    for (let y = 0; y < 256; y += 20) {
      ctx.fillStyle = y % 40 === 0 ? 'rgba(120,80,38,0.14)' : 'rgba(255,242,216,0.12)';
      ctx.fillRect(0, y, 256, 18);
      ctx.fillStyle = 'rgba(60,35,15,0.20)';
      ctx.fillRect(0, y + 18, 256, 1.5);
    }
  } else if (kind === 'render' || kind === 'lawn') {
    for (let i = 0; i < 1000; i += 1) {
      const rx = (i * 73) % 256;
      const ry = (i * 137) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.055)';
      ctx.fillRect(rx, ry, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === 'garage' ? 1 : 2.5, kind === 'garage' ? 1 : 2.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function detectWebGl(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

function computeAustralianSunVector(latDeg: number, season: SolarSeason, hour: number): THREE.Vector3 {
  const declination =
    season === 'winter-solstice' ? 23.4 : season === 'summer-solstice' ? -23.4 : 0;
  const latRad = (Math.abs(latDeg) * Math.PI) / 180;
  const decRad = (declination * Math.PI) / 180;
  const hourAngle = ((hour - 12) * 15 * Math.PI) / 180;
  const sinAlt =
    Math.sin(-latRad) * Math.sin(decRad) +
    Math.cos(-latRad) * Math.cos(decRad) * Math.cos(hourAngle);
  const alt = Math.max(0.22, Math.asin(Math.max(-0.99, Math.min(0.99, sinAlt))));
  const radius = 52;
  const y = Math.sin(alt) * radius;
  const horiz = Math.cos(alt) * radius;
  const x = -Math.sin(hourAngle) * horiz;
  // Slightly favour front-quarter key lighting for architectural facade relief
  const z = Math.cos(hourAngle) * horiz * 0.65;
  return new THREE.Vector3(x, Math.max(12, y), z);
}

export function ArchitecturalRenderer3D({
  lot,
  sceneData,
  report,
  renderActive,
  defaultRenderStyle = 'pbr-daylight',
}: ArchitecturalRenderer3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const [renderStyle, setRenderStyle] = useState<RenderStyle>(defaultRenderStyle);
  const [anglePreset, setAnglePreset] = useState<CameraAnglePreset>('hero-3q');
  const [dollhouseCut, setDollhouseCut] = useState(false);
  const [season, setSeason] = useState<SolarSeason>('winter-solstice');
  const [sunHour, setSunHour] = useState(10.5);
  const [webglReady] = useState(() => detectWebGl());
  const orbitRef = useRef({
    theta: 0.62,
    phi: 1.06,
    radius: 44,
    targetY: 2.2,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    setRenderStyle(defaultRenderStyle);
  }, [defaultRenderStyle]);

  useEffect(() => {
    if (!webglReady || !containerRef.current) return;
    const container = containerRef.current;
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(300, container.clientHeight);
    const aspect = width / height;

    // Aspect-aware hero camera framing so narrow split panes STILL show the entire architectural home & lot!
    const sceneRadius = Math.max(lot.widthM, lot.depthM) * 0.72;
    const aspectFactor = Math.max(1.0, 1.12 / Math.max(0.45, Math.min(1.2, aspect)));
    const baseDist = Math.max(28, sceneRadius * 1.95 * aspectFactor);

    if (renderStyle === 'street-eye' || anglePreset === 'street-eye') {
      orbitRef.current.theta = 0.28;
      orbitRef.current.phi = 1.43;
      orbitRef.current.radius = Math.max(22, baseDist * 0.68);
      orbitRef.current.targetY = 2.4;
    } else if (anglePreset === 'courtyard') {
      orbitRef.current.theta = Math.PI - 0.52;
      orbitRef.current.phi = 1.08;
      orbitRef.current.radius = baseDist * 0.92;
      orbitRef.current.targetY = 2.1;
    } else if (anglePreset === 'aerial') {
      orbitRef.current.theta = 0.55;
      orbitRef.current.phi = 0.62;
      orbitRef.current.radius = baseDist * 1.08;
      orbitRef.current.targetY = 1.5;
    } else {
      orbitRef.current.theta = 0.56;
      orbitRef.current.phi = 1.12;
      orbitRef.current.radius = baseDist * 0.94;
      orbitRef.current.targetY = 2.3;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = renderStyle === 'golden-dusk' ? 1.15 : 1.12;
    rendererRef.current = renderer;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const isClay = renderStyle === 'clay-model';
    const isDusk = renderStyle === 'golden-dusk';
    const isXray = renderStyle === 'technical-envelope';

    scene.background = new THREE.Color(
      isClay ? 0xf2f0eb : isDusk ? 0x222a3d : isXray ? 0x15181e : 0xdbe7f3,
    );
    scene.fog = new THREE.Fog(
      isClay ? 0xf2f0eb : isDusk ? 0x2a2f44 : isXray ? 0x15181e : 0xdbe7f3,
      90,
      210,
    );

    const camera = new THREE.PerspectiveCamera(42, aspect, 0.3, 280);

    // Architectural Hemisphere & Sun Lighting
    const hemi = new THREE.HemisphereLight(
      isDusk ? 0xffc694 : isClay ? 0xffffff : 0xf4f9ff,
      isClay ? 0xd4d0c7 : isDusk ? 0x3b4154 : 0x6b675f,
      isDusk ? 0.78 : isClay ? 1.08 : 0.96,
    );
    scene.add(hemi);

    const sunPos = computeAustralianSunVector(lot.lat, season, isDusk ? 16.4 : sunHour);
    const sun = new THREE.DirectionalLight(
      isDusk ? 0xffae66 : 0xfffaf0,
      isDusk ? 2.1 : isClay ? 1.25 : 1.8,
    );
    sun.position.copy(sunPos);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    const sc = Math.max(26, lot.depthM * 0.95);
    sun.shadow.camera.left = -sc;
    sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc;
    sun.shadow.camera.bottom = -sc;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 150;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(isDusk ? 0x7c98cc : 0xd6e6f8, 0.38);
    fill.position.set(-sunPos.x * 0.7, 16, -sunPos.z * 0.7);
    scene.add(fill);

    // Procedural PBR Architectural Textures
    const pal = PALETTE_SWATCH[sceneData.facadePalette];
    const texBrick = !isClay ? makeProceduralTexture('brick', pal.brickBase, pal.mortar) : null;
    const texTimber = !isClay ? makeProceduralTexture('timber', pal.timber, '#4a2b17') : null;
    const texRender = !isClay ? makeProceduralTexture('render', pal.render, '#d4cfc5') : null;
    const texRoof = !isClay ? makeProceduralTexture('roof', ROOF_HEX[sceneData.roofColour], '#333') : null;
    const texOak = !isClay ? makeProceduralTexture('oak', '#c7a278', '#8d6640') : null;
    const texLawn = !isClay ? makeProceduralTexture('lawn', '#637d53', '#4f6841') : null;
    const texGarage = !isClay ? makeProceduralTexture('garage', pal.trim, '#111') : null;

    const clayWallMat = new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.9 });
    const clayRoofMat = new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.92 });
    const xrayWallMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8e4f0,
      roughness: 0.3,
      transparent: true,
      opacity: 0.4,
    });

    const getWallMat = (wt: WallNode['wallType']): THREE.Material => {
      if (isClay) return clayWallMat;
      if (isXray) return xrayWallMat;
      if (wt === 'external-brick') {
        return new THREE.MeshStandardMaterial({
          map: texBrick ?? undefined,
          color: texBrick ? 0xffffff : pal.brickBase,
          roughness: 0.82,
        });
      }
      if (wt === 'external-timber') {
        return new THREE.MeshStandardMaterial({
          map: texTimber ?? undefined,
          color: texTimber ? 0xffffff : pal.timber,
          roughness: 0.7,
        });
      }
      if (wt === 'party-fire-frl60') {
        return new THREE.MeshStandardMaterial({ color: 0xc9c0b5, roughness: 0.88 });
      }
      if (wt === 'internal-stud') {
        return new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.88 });
      }
      return new THREE.MeshStandardMaterial({
        map: texRender ?? undefined,
        color: texRender ? 0xffffff : pal.render,
        roughness: 0.84,
      });
    };

    const trimMat = new THREE.MeshStandardMaterial({
      color: isClay ? 0xb5b0a6 : pal.trim,
      roughness: 0.42,
      metalness: 0.32,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: isDusk ? 0xffd599 : 0x7ba8ca,
      emissive: isDusk ? new THREE.Color(0xff9f45) : new THREE.Color(0x000000),
      emissiveIntensity: isDusk ? 0.88 : 0,
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: isDusk ? 0.88 : 0.62,
    });
    const garageDoorMat = new THREE.MeshStandardMaterial({
      map: texGarage ?? undefined,
      color: isClay ? 0xdcd8ce : texGarage ? 0xffffff : pal.trim,
      roughness: 0.55,
      metalness: 0.25,
    });
    const doorTimberMat = new THREE.MeshStandardMaterial({
      color: isClay ? 0xd9d4c9 : 0x87522e,
      roughness: 0.58,
    });
    const roofMat = isClay
      ? clayRoofMat
      : new THREE.MeshStandardMaterial({
          map: texRoof ?? undefined,
          color: texRoof ? 0xffffff : ROOF_HEX[sceneData.roofColour],
          roughness: 0.5,
          metalness: 0.22,
        });

    const wx = (mx: number) => mx - lot.widthM / 2;
    const wz = (my: number) => my - lot.depthM / 2;

    // Context Ground, Site Lawn, Footpath & Street
    const contextGround = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({
        color: isClay ? 0xeae6dc : isDusk ? 0x1e242e : 0xcbc7bc,
        roughness: 0.96,
      }),
    );
    contextGround.rotation.x = -Math.PI / 2;
    contextGround.position.y = -0.14;
    contextGround.receiveShadow = true;
    scene.add(contextGround);

    const lotGround = new THREE.Mesh(
      new THREE.BoxGeometry(lot.widthM, 0.22, lot.depthM),
      new THREE.MeshStandardMaterial({
        map: texLawn ?? undefined,
        color: isClay ? 0xf2efe8 : texLawn ? 0xffffff : 0x5c774d,
        roughness: 0.94,
      }),
    );
    lotGround.position.set(0, -0.11, 0);
    lotGround.receiveShadow = true;
    scene.add(lotGround);

    const footpath = new THREE.Mesh(
      new THREE.BoxGeometry(lot.widthM + 34, 0.14, 2.2),
      new THREE.MeshStandardMaterial({ color: isClay ? 0xe5e2d9 : 0xcbc7bd, roughness: 0.9 }),
    );
    footpath.position.set(0, -0.08, lot.depthM / 2 + 1.2);
    footpath.receiveShadow = true;
    scene.add(footpath);

    const street = new THREE.Mesh(
      new THREE.BoxGeometry(lot.widthM + 34, 0.1, 7.2),
      new THREE.MeshStandardMaterial({ color: isClay ? 0xd9d5cc : 0x353941, roughness: 0.92 }),
    );
    street.position.set(0, -0.12, lot.depthM / 2 + 5.9);
    street.receiveShadow = true;
    scene.add(street);

    // Subtle Ghost Streetscape Neighbors
    const ghostMat = new THREE.MeshStandardMaterial({
      color: isClay ? 0xe6e2da : 0xbec4ce,
      transparent: true,
      opacity: isClay ? 0.5 : 0.22,
      roughness: 0.92,
    });
    for (const sideDir of [-1, 1]) {
      const nBox = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.4, 16.5), ghostMat);
      nBox.position.set(sideDir * (lot.widthM / 2 + 6.8), 2.2, 0.6);
      scene.add(nBox);
    }

    // Boundary Timber Fences
    const fenceMat = new THREE.MeshStandardMaterial({
      color: isClay ? 0xdad5ca : 0x8a7560,
      roughness: 0.9,
    });
    const addFence = (x: number, z: number, w: number, d: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.8, d), fenceMat);
      m.position.set(x, 0.9, z);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
    };
    addFence(0, -lot.depthM / 2, lot.widthM, 0.08);
    addFence(-lot.widthM / 2, -2, 0.08, lot.depthM - 4.4);
    addFence(lot.widthM / 2, -2, 0.08, lot.depthM - 4.4);

    // Architectural Slabs + Segmented Cutout Walls
    const openingsByWall = new Map<string, OpeningNode[]>();
    for (const op of sceneData.openings) {
      const arr = openingsByWall.get(op.wallId) ?? [];
      arr.push(op);
      openingsByWall.set(op.wallId, arr);
    }

    const levelsPresent: Array<1 | 2> = sceneData.storeys === 2 ? [1, 2] : [1];
    const slabMat = new THREE.MeshStandardMaterial({
      map: texOak ?? undefined,
      color: isClay ? 0xefece4 : texOak ? 0xffffff : 0xc49f74,
      roughness: 0.78,
    });

    const levelBboxes: Record<1 | 2, { minX: number; maxX: number; minY: number; maxY: number; topY: number } | null> = {
      1: null,
      2: null,
    };

    for (const lvl of levelsPresent) {
      const lvlWalls = sceneData.walls.filter((w) => w.level === lvl);
      if (lvlWalls.length === 0) continue;

      let minX = lot.widthM;
      let maxX = 0;
      let minY = lot.depthM;
      let maxY = 0;
      let maxH = 2.7;
      for (const w of lvlWalls) {
        minX = Math.min(minX, w.x1, w.x2);
        maxX = Math.max(maxX, w.x1, w.x2);
        minY = Math.min(minY, w.y1, w.y2);
        maxY = Math.max(maxY, w.y1, w.y2);
        maxH = Math.max(maxH, w.heightMm / 1000);
      }

      const baseY = lvl === 1 ? 0.24 : 0.24 + 2.74 + 0.30;
      const slabThickness = lvl === 1 ? 0.24 : 0.28;
      const spanW = Math.max(1, maxX - minX);
      const spanD = Math.max(1, maxY - minY);
      levelBboxes[lvl] = { minX, maxX, minY, maxY, topY: baseY + maxH };

      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(spanW + 0.2, slabThickness, spanD + 0.2),
        slabMat,
      );
      slab.position.set(wx((minX + maxX) / 2), baseY - slabThickness / 2, wz((minY + maxY) / 2));
      slab.receiveShadow = true;
      slab.castShadow = true;
      scene.add(slab);

      if (isDusk) {
        const warmGlow = new THREE.PointLight(0xffb463, 18, 22);
        warmGlow.position.set(wx((minX + maxX) / 2), baseY + maxH * 0.6, wz((minY + maxY) / 2));
        scene.add(warmGlow);
      }

      const wallCutScale = dollhouseCut && lvl === sceneData.storeys ? 0.68 : 1.0;

      for (const w of lvlWalls) {
        const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
        if (len < 0.05) continue;
        const h = (w.heightMm / 1000) * wallCutScale;
        const thick = Math.max(0.11, w.thicknessMm / 1000);
        const angle = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
        const mat = getWallMat(w.wallType);

        const wallGroup = new THREE.Group();
        wallGroup.position.set(wx(w.x1), baseY, wz(w.y1));
        wallGroup.rotation.y = -angle;

        const hosted = (openingsByWall.get(w.id) ?? [])
          .map((op) => {
            const ow = Math.min(len * 0.86, op.widthMm / 1000);
            const c = op.offsetRatio * len;
            const s = Math.max(0.08, c - ow / 2);
            const e = Math.min(len - 0.08, c + ow / 2);
            return { op, s, e, ow: Math.max(0.2, e - s) };
          })
          .toSorted((a, b) => a.s - b.s);

        let cursor = 0;
        for (const seg of hosted) {
          if (seg.s > cursor + 0.02) {
            const sw = seg.s - cursor;
            const m = new THREE.Mesh(new THREE.BoxGeometry(sw, h, thick), mat);
            m.position.set(cursor + sw / 2, h / 2, 0);
            m.castShadow = true;
            m.receiveShadow = true;
            wallGroup.add(m);
          }

          const sillH = Math.min(h * 0.85, seg.op.sillMm / 1000);
          const opH = Math.min(h - sillH, (seg.op.heightMm / 1000) * (dollhouseCut ? 0.72 : 1));
          const headerH = Math.max(0, h - sillH - opH);

          if (sillH > 0.04) {
            const sillMesh = new THREE.Mesh(new THREE.BoxGeometry(seg.ow, sillH, thick), mat);
            sillMesh.position.set(seg.s + seg.ow / 2, sillH / 2, 0);
            sillMesh.castShadow = true;
            sillMesh.receiveShadow = true;
            wallGroup.add(sillMesh);
          }
          if (headerH > 0.04) {
            const headMesh = new THREE.Mesh(new THREE.BoxGeometry(seg.ow, headerH, thick), mat);
            headMesh.position.set(seg.s + seg.ow / 2, sillH + opH + headerH / 2, 0);
            headMesh.castShadow = true;
            headMesh.receiveShadow = true;
            wallGroup.add(headMesh);
          }

          const opMidX = seg.s + seg.ow / 2;
          const opMidY = sillH + opH / 2;
          if (seg.op.kind === 'garage-door') {
            const gPanel = new THREE.Mesh(
              new THREE.BoxGeometry(seg.ow - 0.04, opH - 0.03, 0.08),
              garageDoorMat,
            );
            gPanel.position.set(opMidX, opMidY, 0);
            gPanel.castShadow = true;
            wallGroup.add(gPanel);
          } else if (seg.op.sillMm > 0 || seg.op.kind === 'alfresco-stacker') {
            const glass = new THREE.Mesh(
              new THREE.BoxGeometry(seg.ow - 0.08, opH - 0.08, 0.03),
              glassMat,
            );
            glass.position.set(opMidX, opMidY, 0);
            wallGroup.add(glass);

            const topF = new THREE.Mesh(new THREE.BoxGeometry(seg.ow, 0.06, thick + 0.03), trimMat);
            topF.position.set(opMidX, sillH + opH - 0.03, 0);
            const botF = new THREE.Mesh(new THREE.BoxGeometry(seg.ow, 0.06, thick + 0.06), trimMat);
            botF.position.set(opMidX, sillH + 0.03, 0);
            const leftJ = new THREE.Mesh(new THREE.BoxGeometry(0.05, opH, thick + 0.02), trimMat);
            leftJ.position.set(seg.s + 0.025, opMidY, 0);
            const rightJ = new THREE.Mesh(new THREE.BoxGeometry(0.05, opH, thick + 0.02), trimMat);
            rightJ.position.set(seg.e - 0.025, opMidY, 0);
            const midM = new THREE.Mesh(new THREE.BoxGeometry(0.045, opH, thick * 0.78), trimMat);
            midM.position.set(opMidX, opMidY, 0);
            wallGroup.add(topF, botF, leftJ, rightJ, midM);
          } else {
            const leaf = new THREE.Mesh(
              new THREE.BoxGeometry(seg.ow - 0.06, opH - 0.03, 0.06),
              doorTimberMat,
            );
            leaf.position.set(opMidX, opMidY, 0);
            leaf.castShadow = true;
            // Subtle architectural portico canopy over front entry doors!
            if (seg.op.kind === 'entry-door' && !dollhouseCut) {
              const canopy = new THREE.Mesh(
                new THREE.BoxGeometry(seg.ow + 0.9, 0.14, 1.1),
                trimMat,
              );
              canopy.position.set(opMidX, sillH + opH + 0.22, 0.55);
              canopy.castShadow = true;
              wallGroup.add(canopy);
            }
            wallGroup.add(leaf);
          }

          cursor = Math.max(cursor, seg.e);
        }

        if (cursor < len - 0.02) {
          const rem = len - cursor;
          const m = new THREE.Mesh(new THREE.BoxGeometry(rem, h, thick), mat);
          m.position.set(cursor + rem / 2, h / 2, 0);
          m.castShadow = true;
          m.receiveShadow = true;
          wallGroup.add(m);
        }

        scene.add(wallGroup);
      }
    }

    // Driveway(s) + Stepping Stone Entry Path + Front Garden Shrubs
    const gBox = levelBboxes[1];
    if (gBox) {
      const frontDist = Math.max(0.8, lot.depthM - gBox.maxY);
      const driveMat = new THREE.MeshStandardMaterial({
        color: isClay ? 0xe3dfd6 : 0xbcb8ae,
        roughness: 0.88,
      });
      const garageOps = sceneData.openings.filter((o) => o.kind === 'garage-door');
      const wallMap = new Map(sceneData.walls.map((w) => [w.id, w]));

      if (garageOps.length > 0) {
        for (const gOp of garageOps) {
          const host = wallMap.get(gOp.wallId);
          if (!host) continue;
          const gx = host.x1 + (host.x2 - host.x1) * gOp.offsetRatio;
          const gy = host.y1 + (host.y2 - host.y1) * gOp.offsetRatio;
          const dLen = Math.max(1.0, lot.depthM - gy + 1.2);
          const dW = Math.max(2.6, gOp.widthMm / 1000);
          const dMesh = new THREE.Mesh(new THREE.BoxGeometry(dW, 0.07, dLen), driveMat);
          dMesh.position.set(wx(gx), 0.035, wz(gy + dLen / 2));
          dMesh.receiveShadow = true;
          scene.add(dMesh);
        }
      } else {
        const dW = Math.min(lot.widthM * 0.45, sceneData.drivewayWidthM);
        const drive = new THREE.Mesh(new THREE.BoxGeometry(dW, 0.07, frontDist + 1.2), driveMat);
        drive.position.set(wx(gBox.maxX - dW / 2), 0.035, wz(gBox.maxY + frontDist / 2 + 0.5));
        drive.receiveShadow = true;
        scene.add(drive);
      }

      // Landscaped Front Garden Bed Shrubs
      const shrubMat = new THREE.MeshStandardMaterial({
        color: isClay ? 0xdcd8ce : 0x45633e,
        roughness: 0.92,
      });
      for (let i = 0; i < 4; i += 1) {
        const sx = gBox.minX + 0.8 + i * ((gBox.maxX - gBox.minX) * 0.14);
        const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 1), shrubMat);
        shrub.position.set(wx(sx), 0.32, wz(gBox.maxY + 0.9));
        shrub.castShadow = true;
        scene.add(shrub);
      }
    }

    // 3D Interior Furniture, Stepped Stairs & Trees
    const joineryMat = new THREE.MeshStandardMaterial({ color: isClay ? 0xece8df : 0xf4f2ec, roughness: 0.5 });
    const stoneTopMat = new THREE.MeshStandardMaterial({ color: isClay ? 0xf7f5f0 : 0xdcdad4, roughness: 0.25 });
    const sofaMat = new THREE.MeshStandardMaterial({ color: isClay ? 0xe0dcd2 : 0x76746e, roughness: 0.92 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: isClay ? 0xdedad0 : 0x4c6e44, roughness: 0.88 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: isClay ? 0xc8c2b7 : 0x6b4d37, roughness: 0.9 });

    for (const f of sceneData.furniture) {
      const fBaseY = f.level === 1 ? 0.24 : 0.24 + 2.74 + 0.30;
      const g = new THREE.Group();
      g.position.set(wx(f.x), fBaseY, wz(f.y));
      g.rotation.y = -(f.rotationDeg * Math.PI) / 180;

      if (f.kind === 'tree') {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.5, 8), trunkMat);
        trunk.position.y = 1.25;
        trunk.castShadow = true;
        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(f.widthM * 0.48, 1), foliageMat);
        crown.position.y = 3.2;
        crown.castShadow = true;
        g.add(trunk, crown);
      } else if (f.kind === 'kitchen-island') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.88, f.depthM - 0.1), joineryMat);
        base.position.y = 0.44;
        const top = new THREE.Mesh(new THREE.BoxGeometry(f.widthM + 0.06, 0.06, f.depthM), stoneTopMat);
        top.position.y = 0.91;
        base.castShadow = true;
        g.add(base, top);
      } else if (f.kind === 'stair') {
        const steps = 13;
        const stepH = 2.95 / steps;
        const stepD = f.depthM / steps;
        for (let s = 0; s < steps; s += 1) {
          const tread = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.06, stepD + 0.03), doorTimberMat);
          tread.position.set(0, stepH * (s + 0.5), f.depthM / 2 - stepD * (s + 0.5));
          tread.castShadow = true;
          g.add(tread);
        }
      } else if (f.kind === 'bed-king' || f.kind === 'bed-queen') {
        const mat = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.48, f.depthM), joineryMat);
        mat.position.y = 0.24;
        const head = new THREE.Mesh(new THREE.BoxGeometry(f.widthM + 0.08, 1.05, 0.12), sofaMat);
        head.position.set(0, 0.52, -f.depthM / 2 + 0.06);
        g.add(mat, head);
      } else if (f.kind === 'sofa') {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.42, f.depthM), sofaMat);
        seat.position.y = 0.21;
        const back = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.78, 0.22), sofaMat);
        back.position.set(0, 0.39, -f.depthM / 2 + 0.11);
        g.add(seat, back);
      }
      scene.add(g);
    }

    // Architectural Roof with Overhanging Eaves & Fascia (or Stepped Townhome Parapets!)
    const topBox = levelBboxes[2] ?? levelBboxes[1];
    if (topBox && !dollhouseCut) {
      const eave = sceneData.roofType === 'flat-parapet' ? 0.12 : sceneData.eaveOverhangMm / 1000;
      const rw = topBox.maxX - topBox.minX + eave * 2;
      const rd = topBox.maxY - topBox.minY + eave * 2;
      const rcx = wx((topBox.minX + topBox.maxX) / 2);
      const rcz = wz((topBox.minY + topBox.maxY) / 2);
      const baseRoofY = topBox.topY;

      const fascia = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.22, rd), trimMat);
      fascia.position.set(rcx, baseRoofY + 0.11, rcz);
      fascia.castShadow = true;
      scene.add(fascia);

      const pitchRad = (sceneData.roofPitchDeg * Math.PI) / 180;
      const peakH =
        sceneData.roofType === 'flat-parapet'
          ? 0.46
          : Math.max(0.75, Math.min(3.3, (Math.min(rw, rd) / 2) * Math.tan(pitchRad)));

      if (sceneData.roofType === 'flat-parapet') {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.06, peakH, rd + 0.06), roofMat);
        parapet.position.set(rcx, baseRoofY + 0.22 + peakH / 2, rcz);
        parapet.castShadow = true;
        scene.add(parapet);
      } else if (sceneData.roofType === 'skillion') {
        const sk = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.22, rd), roofMat);
        sk.position.set(rcx, baseRoofY + 0.22 + peakH * 0.32, rcz);
        sk.rotation.x = Math.min(0.24, pitchRad * 0.65);
        sk.castShadow = true;
        scene.add(sk);
      } else {
        const hipGeo = new THREE.ConeGeometry(Math.max(rw, rd) * 0.72, peakH, 4);
        hipGeo.rotateY(Math.PI / 4);
        hipGeo.scale(rw / Math.max(rw, rd), 1, rd / Math.max(rw, rd));
        const roofMesh = new THREE.Mesh(hipGeo, roofMat);
        roofMesh.position.set(rcx, baseRoofY + 0.22 + peakH / 2, rcz);
        roofMesh.castShadow = true;
        scene.add(roofMesh);
      }
    }

    // Legal Building Envelope Wireframe (shown in Envelope X-Ray or on active breach)
    if (isXray || report.gate1FailCount > 0 || report.gate2FailCount > 0) {
      const envW = Math.max(2, lot.widthM - report.governingSideSetbackM * 2);
      const envD = Math.max(
        4,
        lot.depthM - report.governingFrontSetbackM - report.governingRearSetbackM,
      );
      const envH = report.governingMaxHeightM;
      const envGeo = new THREE.BoxGeometry(envW, envH, envD);
      const envCol = report.readyForSubmission ? 0x0284c7 : 0xdc2626;
      const envLines = new THREE.LineSegments(
        new THREE.EdgesGeometry(envGeo),
        new THREE.LineBasicMaterial({ color: envCol, transparent: true, opacity: 0.75 }),
      );
      envLines.position.set(0, envH / 2, wz(report.governingRearSetbackM + envD / 2));
      scene.add(envLines);
    }

    const renderFrame = () => {
      const o = orbitRef.current;
      const cx = o.radius * Math.sin(o.phi) * Math.sin(o.theta);
      const cy = Math.max(1.5, o.radius * Math.cos(o.phi));
      const cz = o.radius * Math.sin(o.phi) * Math.cos(o.theta);
      camera.position.set(cx, cy, cz);
      camera.lookAt(0, o.targetY, 1.0);
      renderer.render(scene, camera);
    };

    renderFrame();

    const onDown = (e: PointerEvent) => {
      orbitRef.current.dragging = true;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!orbitRef.current.dragging || !renderActive) return;
      const dx = e.clientX - orbitRef.current.lastX;
      const dy = e.clientY - orbitRef.current.lastY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.theta -= dx * 0.0075;
      orbitRef.current.phi = Math.max(0.14, Math.min(1.48, orbitRef.current.phi - dy * 0.0075));
      renderFrame();
    };
    const onUp = () => {
      orbitRef.current.dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      if (!renderActive) return;
      e.preventDefault();
      orbitRef.current.radius = Math.max(12, Math.min(96, orbitRef.current.radius + e.deltaY * 0.025));
      renderFrame();
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      if (!containerRef.current) return;
      const nw = Math.max(260, containerRef.current.clientWidth);
      const nh = Math.max(260, containerRef.current.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      if (renderActive) renderFrame();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      texBrick?.dispose();
      texTimber?.dispose();
      texRender?.dispose();
      texRoof?.dispose();
      texOak?.dispose();
      texLawn?.dispose();
      texGarage?.dispose();
      renderer.dispose();
    };
  }, [anglePreset, dollhouseCut, lot, renderActive, renderStyle, report, sceneData, season, sunHour, webglReady]);

  const handleCaptureRender = () => {
    const r = rendererRef.current;
    if (!r) return;
    const url = r.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `homelab-render-${renderStyle}.png`;
    a.click();
  };

  return (
    <div className="flex flex-col h-full rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] overflow-hidden">
      {/* Studio Render Style & Camera Angle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--studio-border)] text-xs">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['pbr-daylight', 'PBR Daylight'],
              ['golden-dusk', 'Golden Dusk'],
              ['clay-model', 'White-Card Clay'],
              ['technical-envelope', 'Envelope'],
            ] as const
          ).map(([styleKey, label]) => (
            <button
              key={styleKey}
              type="button"
              onClick={() => setRenderStyle(styleKey)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                renderStyle === styleKey
                  ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-ink)]'
                  : 'text-[var(--studio-ink-muted)] hover:bg-[var(--studio-surface-2)] hover:text-[var(--studio-ink)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={anglePreset}
            onChange={(e) => setAnglePreset(e.target.value as CameraAnglePreset)}
            aria-label="3D Camera View"
            className="rounded border border-[var(--studio-border)] bg-[var(--studio-surface-2)] px-2 py-1 text-[11px] text-[var(--studio-ink)]"
          >
            <option value="hero-3q">Hero 3/4 Facade</option>
            <option value="street-eye">Street Eye-Level</option>
            <option value="courtyard">Rear Courtyard</option>
            <option value="aerial">Aerial Site Iso</option>
          </select>
          <button
            type="button"
            onClick={() => setDollhouseCut((d) => !d)}
            className={`px-2 py-1 rounded border text-[11px] font-medium cursor-pointer ${
              dollhouseCut
                ? 'border-[var(--studio-accent)] text-[var(--studio-accent)] bg-[var(--studio-surface-2)]'
                : 'border-[var(--studio-border)] text-[var(--studio-ink-muted)]'
            }`}
          >
            {dollhouseCut ? 'Cutaway ON' : 'Cutaway'}
          </button>
          <button
            type="button"
            onClick={handleCaptureRender}
            title="Capture High-Res Presentation Render PNG"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[11px] font-medium text-[var(--studio-ink)] cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            PNG
          </button>
        </div>
      </div>

      {/* Live Three.js PBR Viewport */}
      <div className="relative flex-1 min-h-[430px]">
        {webglReady ? (
          <div ref={containerRef} className="w-full h-full min-h-[430px] cursor-grab active:cursor-grabbing" />
        ) : (
          <div className="w-full h-full min-h-[430px] flex items-center justify-center p-6 text-xs text-[var(--studio-ink-muted)]">
            Architectural 3D renderer requires WebGL; 2D CAD drafting and Elevations remain fully active.
          </div>
        )}

        {/* Australian Solar Shadow Study HUD */}
        <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-surface)]/92 backdrop-blur text-[11px] shadow-sm">
          <Sun className="w-3.5 h-3.5 text-[var(--studio-warn)]" />
          <select
            value={season}
            onChange={(e) => setSeason(e.target.value as SolarSeason)}
            aria-label="Australian Solar Season"
            className="bg-transparent font-medium text-[var(--studio-ink)] focus:outline-none"
          >
            <option value="winter-solstice">Jun 21 Winter</option>
            <option value="equinox">Mar 21 Equinox</option>
            <option value="summer-solstice">Dec 21 Summer</option>
          </select>
          <input
            type="range"
            min={8}
            max={16}
            step={0.5}
            value={sunHour}
            onChange={(e) => setSunHour(parseFloat(e.target.value))}
            aria-label="Solar Hour"
            className="w-16 accent-[var(--studio-accent)]"
          />
          <span className="font-mono text-[var(--studio-ink)] tabular-nums">
            {Math.floor(sunHour)}:{sunHour % 1 === 0 ? '00' : '30'}
          </span>
        </div>
      </div>
    </div>
  );
}
