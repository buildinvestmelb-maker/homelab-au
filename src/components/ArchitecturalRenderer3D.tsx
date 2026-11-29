import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Box, Camera, Download, Eye, Sparkles, Sun, X } from 'lucide-react';
import { getResCodeB17ProfilePoints } from '../engines/cad/spatialBimEngine';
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
  projectName?: string;
}

type CameraAnglePreset =
  | 'hero-3q'
  | 'street-eye'
  | 'courtyard'
  | 'aerial'
  | 'interior-living'
  | 'interior-gallery'
  | 'interior-master';

function isInteriorCamera(preset: CameraAnglePreset): boolean {
  return (
    preset === 'interior-living' ||
    preset === 'interior-gallery' ||
    preset === 'interior-master'
  );
}

const ROOF_HEX: Record<RoofColour, string> = {
  'Surfmist (Light)': '#e4e5e0',
  'Shale Grey (Medium-Light)': '#b4b8b2',
  'Woodland Grey (Medium-Dark)': '#4e534d',
  'Monument (Dark)': '#2a2d31',
};

const PALETTE_SWATCH: Record<
  FacadePaletteId,
  { brickBase: string; mortar: string; render: string; timber: string; trim: string }
> = {
  'melbourne-brick': {
    brickBase: '#9b583f',
    mortar: '#d9d2c5',
    render: '#eeeae2',
    timber: '#a4693d',
    trim: '#232529',
  },
  'coastal-render': {
    brickBase: '#dcd8cf',
    mortar: '#eceae4',
    render: '#f5f3ed',
    timber: '#bc8c5e',
    trim: '#32353a',
  },
  'sandstone-cedar': {
    brickBase: '#cbb697',
    mortar: '#e6ddcc',
    render: '#efe8db',
    timber: '#8e5733',
    trim: '#272523',
  },
  'contemporary-charcoal': {
    brickBase: '#3c4047',
    mortar: '#575c65',
    render: '#dcdad4',
    timber: '#a46b3e',
    trim: '#191b1f',
  },
};

interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function makePbrTextureSet(
  kind: 'brick' | 'timber' | 'render' | 'roof' | 'oak' | 'deck' | 'lawn' | 'driveway' | 'garage',
  primary: string,
  secondary: string,
  repeatX = 2.6,
  repeatY = 2.6,
): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bctx = b.getContext('2d');
  if (!ctx || !bctx) return null;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#909090';
  bctx.fillRect(0, 0, size, size);

  if (kind === 'brick') {
    const rows = 18;
    const rowH = size / rows;
    const brickW = 96;
    const tones = ['rgba(0,0,0,0.11)', 'rgba(255,255,255,0.06)', 'rgba(52,18,6,0.09)', 'rgba(255,220,190,0.07)', 'rgba(0,0,0,0.04)'];
    for (let r = 0; r < rows; r += 1) {
      const y = r * rowH;
      const offset = r % 2 === 0 ? 0 : brickW / 2;
      for (let x = offset - brickW; x < size + brickW; x += brickW) {
        const hash = Math.abs((r * 31 + Math.round(x) * 17) % tones.length);
        ctx.fillStyle = tones[hash];
        ctx.fillRect(x + 3, y + 3, brickW - 6, rowH - 5);
        bctx.fillStyle = hash % 2 === 0 ? '#dcdcdc' : '#c8c8c8';
        bctx.fillRect(x + 3, y + 3, brickW - 6, rowH - 5);
      }
      // Recessed lime mortar lines
      ctx.fillStyle = secondary;
      ctx.fillRect(0, y, size, 3.2);
      bctx.fillStyle = '#282828';
      bctx.fillRect(0, y, size, 3.2);
      for (let x = offset; x < size; x += brickW) {
        ctx.fillRect(x, y, 3.2, rowH);
        bctx.fillRect(x, y, 3.2, rowH);
      }
    }
  } else if (kind === 'timber') {
    // Architectural vertical Spotted Gum / Cedar batten cladding with deep shadow reveals
    for (let x = 0; x < size; x += 22) {
      const shade = (x / 22) % 3 === 0 ? 'rgba(0,0,0,0.13)' : (x / 22) % 3 === 1 ? 'rgba(255,235,205,0.08)' : 'rgba(65,30,10,0.08)';
      ctx.fillStyle = shade;
      ctx.fillRect(x, 0, 17, size);
      // Subtle wood grain fibers
      ctx.fillStyle = 'rgba(40,18,6,0.09)';
      ctx.fillRect(x + 4, 0, 1.5, size);
      ctx.fillRect(x + 11, 0, 1.2, size);
      // Deep shadow gap between battens
      ctx.fillStyle = 'rgba(18,10,6,0.62)';
      ctx.fillRect(x + 17, 0, 5, size);

      bctx.fillStyle = '#e4e4e4';
      bctx.fillRect(x, 0, 17, size);
      bctx.fillStyle = '#181818';
      bctx.fillRect(x + 17, 0, 5, size);
    }
  } else if (kind === 'roof') {
    // Colorbond Klip-Lok standing-seam metallic ribs
    for (let x = 0; x < size; x += 24) {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x, 0, 4, size);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x + 4, 0, 3, size);
      bctx.fillStyle = '#f0f0f0';
      bctx.fillRect(x, 0, 5, size);
      bctx.fillStyle = '#606060';
      bctx.fillRect(x + 5, 0, 19, size);
    }
  } else if (kind === 'garage') {
    // Modern flush architectural sectional timber/charcoal panel lift door
    for (let y = 0; y < size; y += 64) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(0, y + 4, size, 28);
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.fillRect(0, y, size, 4);
      bctx.fillStyle = '#d4d4d4';
      bctx.fillRect(0, y + 4, size, 60);
      bctx.fillStyle = '#141414';
      bctx.fillRect(0, y, size, 4);
    }
  } else if (kind === 'deck' || kind === 'oak') {
    const plankH = kind === 'deck' ? 28 : 38;
    for (let y = 0; y < size; y += plankH) {
      ctx.fillStyle = (y / plankH) % 2 === 0 ? 'rgba(90,45,15,0.14)' : 'rgba(255,235,205,0.08)';
      ctx.fillRect(0, y, size, plankH - 3);
      ctx.fillStyle = kind === 'deck' ? 'rgba(18,9,4,0.58)' : 'rgba(60,36,16,0.22)';
      ctx.fillRect(0, y + plankH - 3, size, 3);
      bctx.fillStyle = '#dcdcdc';
      bctx.fillRect(0, y, size, plankH - 3);
      bctx.fillStyle = '#202020';
      bctx.fillRect(0, y + plankH - 3, size, 3);
    }
  } else if (kind === 'driveway') {
    // Exposed aggregate architectural concrete with saw-cut expansion joints
    for (let i = 0; i < 4200; i += 1) {
      const rx = (i * 97) % size;
      const ry = (i * 193) % size;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.14)' : i % 3 === 1 ? 'rgba(40,38,35,0.15)' : 'rgba(130,115,98,0.13)';
      ctx.fillRect(rx, ry, 2.5, 2.5);
      bctx.fillStyle = i % 2 === 0 ? '#bcbcbc' : '#6e6e6e';
      bctx.fillRect(rx, ry, 2, 2);
    }
    ctx.fillStyle = 'rgba(30,28,25,0.34)';
    ctx.fillRect(0, size / 2, size, 2.5);
    ctx.fillRect(size / 2, 0, 2.5, size);
    bctx.fillStyle = '#181818';
    bctx.fillRect(0, size / 2, size, 3);
    bctx.fillRect(size / 2, 0, 3, size);
  } else if (kind === 'lawn') {
    // Architectural landscaped lawn with subtle alternating mowing stripes & turf texture
    for (let x = 0; x < size; x += 64) {
      ctx.fillStyle = (x / 64) % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
      ctx.fillRect(x, 0, 64, size);
    }
    for (let i = 0; i < 4800; i += 1) {
      const rx = (i * 113) % size;
      const ry = (i * 227) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(190,220,140,0.09)' : 'rgba(22,42,18,0.12)';
      ctx.fillRect(rx, ry, 2, 3);
      bctx.fillStyle = i % 2 === 0 ? '#aeaeae' : '#656565';
      bctx.fillRect(rx, ry, 2, 2);
    }
  } else {
    // Architectural bagged render micro-stipple
    for (let i = 0; i < 3600; i += 1) {
      const rx = (i * 73) % size;
      const ry = (i * 137) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.048)';
      ctx.fillRect(rx, ry, 2.5, 2.5);
      bctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#787878';
      bctx.fillRect(rx, ry, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);

  return { map, bumpMap };
}

/**
 * Generates an equirectangular procedural Australian Sky & IBL Environment map
 * so metallic Colorbond roofs, glazing reflections, and bounce shadows look physical.
 */
function createSkyEnvironment(
  renderer: THREE.WebGLRenderer,
  mode: 'daylight' | 'dusk' | 'clay' | 'xray',
): { bgTex: THREE.CanvasTexture; envRT: THREE.WebGLRenderTarget } | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  if (mode === 'dusk') {
    grad.addColorStop(0.0, '#0f172b');
    grad.addColorStop(0.28, '#233258');
    grad.addColorStop(0.45, '#7c5368');
    grad.addColorStop(0.51, '#e89358');
    grad.addColorStop(0.55, '#f6c382');
    grad.addColorStop(0.59, '#2c2c38');
    grad.addColorStop(1.0, '#14171f');
  } else if (mode === 'clay') {
    grad.addColorStop(0.0, '#fbfaf6');
    grad.addColorStop(0.48, '#f0ede5');
    grad.addColorStop(0.55, '#e2ddd2');
    grad.addColorStop(1.0, '#d5cfc2');
  } else if (mode === 'xray') {
    grad.addColorStop(0.0, '#0c1017');
    grad.addColorStop(0.5, '#171d29');
    grad.addColorStop(1.0, '#0c1017');
  } else {
    // Crisp Australian coastal daylight sky
    grad.addColorStop(0.0, '#2c66a3');
    grad.addColorStop(0.26, '#659dd0');
    grad.addColorStop(0.46, '#c8dfee');
    grad.addColorStop(0.52, '#f0ede4');
    grad.addColorStop(0.58, '#c5c1b5');
    grad.addColorStop(1.0, '#78746a');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Add subtle high-altitude architectural cirrus clouds & solar glow
  if (mode === 'daylight' || mode === 'dusk') {
    const sunX = mode === 'dusk' ? 760 : 280;
    const sunY = mode === 'dusk' ? 252 : 178;
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, mode === 'dusk' ? 190 : 140);
    halo.addColorStop(0, mode === 'dusk' ? 'rgba(255,226,170,0.95)' : 'rgba(255,254,244,0.9)');
    halo.addColorStop(0.35, mode === 'dusk' ? 'rgba(255,152,80,0.42)' : 'rgba(255,248,225,0.28)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 1024, 300);

    // Subtle wispy clouds
    ctx.fillStyle = mode === 'dusk' ? 'rgba(255,190,145,0.16)' : 'rgba(255,255,255,0.28)';
    for (let i = 0; i < 16; i += 1) {
      const cx = (i * 89 + 40) % 980;
      const cy = 115 + (i % 4) * 28;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 70 + (i % 3) * 35, 9 + (i % 2) * 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const bgTex = new THREE.CanvasTexture(c);
  bgTex.mapping = THREE.EquirectangularReflectionMapping;
  bgTex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(bgTex);
  pmrem.dispose();

  return { bgTex, envRT };
}

/**
 * Builds an organic branching Australian Eucalyptus / Ornamental Pear tree
 * (tapered trunk + 3 Y-limbs + 10 clustered varied-tone foliage canopies — never a lollipop sphere).
 */
function buildArchitecturalTree(
  canopyRadius: number,
  isClay: boolean,
  seed: number,
): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: isClay ? 0xcac4b8 : 0x7a6554,
    roughness: 0.92,
  });
  const leafPalette = isClay
    ? [0xe4e0d6, 0xdad5ca, 0xd1ccc0]
    : [0x4c6b43, 0x5d7c51, 0x3f5b38, 0x6c865b];
  const leafMats = leafPalette.map(
    (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.86 }),
  );

  // Main trunk
  const trunkH = canopyRadius * 1.35;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.17, trunkH, 7),
    trunkMat,
  );
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  g.add(trunk);

  // 3 branching upper limbs
  for (let b = 0; b < 3; b += 1) {
    const a = (b * Math.PI * 2) / 3 + seed * 0.7;
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.085, canopyRadius * 0.95, 6), trunkMat);
    limb.position.set(Math.cos(a) * 0.35, trunkH + 0.35, Math.sin(a) * 0.35);
    limb.rotation.z = -Math.cos(a) * 0.45;
    limb.rotation.x = Math.sin(a) * 0.45;
    limb.castShadow = true;
    g.add(limb);
  }

  // Clustered irregular organic canopy tufts
  const offsets: Array<[number, number, number, number]> = [
    [0, 0.95, 0, 0.62],
    [0.52, 0.55, 0.25, 0.52],
    [-0.5, 0.62, 0.32, 0.5],
    [0.18, 0.58, -0.55, 0.52],
    [-0.42, 0.48, -0.42, 0.46],
    [0.62, 0.32, -0.25, 0.42],
    [-0.22, 0.85, 0.45, 0.44],
    [0.32, 0.88, -0.22, 0.44],
    [-0.58, 0.32, 0.05, 0.38],
  ];

  offsets.forEach(([ox, oy, oz, rScale], idx) => {
    const geo = new THREE.IcosahedronGeometry(canopyRadius * rScale, 1);
    const puff = new THREE.Mesh(geo, leafMats[(idx + seed) % leafMats.length]);
    puff.position.set(ox * canopyRadius * 0.75, trunkH + oy * canopyRadius * 0.85, oz * canopyRadius * 0.75);
    puff.scale.set(1.12, 0.78, 1.05);
    puff.rotation.set(idx * 0.5, seed + idx * 0.8, 0);
    puff.castShadow = true;
    puff.receiveShadow = true;
    g.add(puff);
  });

  // Soft contact ground shadow disc under tree
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(canopyRadius * 0.88, 20),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: isClay ? 0.07 : 0.16,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  g.add(shadowDisc);

  return g;
}

/**
 * Builds native Australian Lomandra / ornamental grass tuft for front architectural garden beds.
 */
function buildNativeGrassTuft(isClay: boolean): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: isClay ? 0xdad5ca : 0x567346,
    roughness: 0.88,
  });
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.58, 4), mat);
    blade.position.set(Math.cos(a) * 0.14, 0.24, Math.sin(a) * 0.14);
    blade.rotation.z = -Math.cos(a) * 0.42;
    blade.rotation.x = Math.sin(a) * 0.42;
    blade.castShadow = true;
    g.add(blade);
  }
  return g;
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
  const alt = Math.max(0.24, Math.asin(Math.max(-0.99, Math.min(0.99, sinAlt))));
  const radius = 56;
  const y = Math.sin(alt) * radius;
  const horiz = Math.cos(alt) * radius;
  const x = -Math.sin(hourAngle) * horiz;
  const z = Math.cos(hourAngle) * horiz * 0.68;
  return new THREE.Vector3(x, Math.max(11, y), z);
}

/**
 * Applies a high-resolution photographic grading & architectural presentation plate pass
 * to the captured 3D WebGL frame (used both standalone and as preview before optional cloud AI render).
 */
async function buildPresentationPlateDataUrl(
  rawPngDataUrl: string,
  meta: {
    projectName: string;
    state: string;
    style: RenderStyle;
    gfaSqm: number;
    squares: number;
    sunLabel: string;
    providerLabel: string;
  },
  includeTitleBar: boolean,
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.addEventListener('load', () => {
      const w = 1600;
      const h = includeTitleBar ? 1060 : 960;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawPngDataUrl);
        return;
      }

      const imgH = includeTitleBar ? 960 : h;
      // Cover crop smoothly
      const srcAspect = img.width / img.height;
      const dstAspect = w / imgH;
      let sx = 0;
      let sy = 0;
      let sw = img.width;
      let sh = img.height;
      if (srcAspect > dstAspect) {
        sw = img.height * dstAspect;
        sx = (img.width - sw) / 2;
      } else {
        sh = img.width / dstAspect;
        sy = (img.height - sh) / 2;
      }

      // Photographic contrast, vibrance & warmth grading
      ctx.filter =
        meta.style === 'golden-dusk'
          ? 'contrast(1.1) saturate(1.16) brightness(1.04)'
          : meta.style === 'clay-model'
            ? 'contrast(1.07) saturate(0.92) brightness(1.02)'
            : 'contrast(1.08) saturate(1.12) brightness(1.03)';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, imgH);
      ctx.filter = 'none';

      // Volumetric golden sun bloom overlay
      const bloom = ctx.createRadialGradient(
        meta.style === 'golden-dusk' ? w * 0.78 : w * 0.22,
        imgH * 0.18,
        20,
        meta.style === 'golden-dusk' ? w * 0.78 : w * 0.22,
        imgH * 0.18,
        w * 0.55,
      );
      bloom.addColorStop(
        0,
        meta.style === 'golden-dusk' ? 'rgba(255,176,92,0.20)' : 'rgba(255,248,230,0.13)',
      );
      bloom.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, w, imgH);

      // Subtle architectural lens vignette
      const vig = ctx.createRadialGradient(w / 2, imgH / 2, w * 0.36, w / 2, imgH / 2, w * 0.68);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(12,14,18,0.22)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, imgH);

      if (includeTitleBar) {
        ctx.fillStyle = '#f5f4ef';
        ctx.fillRect(0, imgH, w, h - imgH);
        ctx.fillStyle = '#d6d3cb';
        ctx.fillRect(0, imgH, w, 1.5);

        ctx.fillStyle = '#18181b';
        ctx.font = '600 22px Inter, system-ui, sans-serif';
        ctx.fillText(meta.projectName, 36, imgH + 44);

        ctx.fillStyle = '#57534e';
        ctx.font = '500 14px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(
          `${meta.state} · GFA ${meta.gfaSqm.toFixed(1)} m² (${meta.squares.toFixed(1)} sq) · ${meta.sunLabel} · ${meta.providerLabel}`,
          36,
          imgH + 74,
        );

        ctx.textAlign = 'right';
        ctx.fillStyle = '#c2512d';
        ctx.font = '700 15px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText('HOMELAB. DA · ARCHVIZ PLATE', w - 36, imgH + 46);
        ctx.fillStyle = '#78716c';
        ctx.font = '400 13px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText('PRE-CERTIFICATION ARCHITECTURAL VISUALISATION', w - 36, imgH + 74);
      }

      resolve(canvas.toDataURL('image/png'));
    });
    img.addEventListener('error', () => resolve(rawPngDataUrl));
    img.src = rawPngDataUrl;
  });
}

export function ArchitecturalRenderer3D({
  lot,
  sceneData,
  report,
  renderActive,
  defaultRenderStyle = 'pbr-daylight',
  projectName = 'HomeLab. DA Residence',
}: ArchitecturalRenderer3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const [renderStyle, setRenderStyle] = useState<RenderStyle>(defaultRenderStyle);
  const [anglePreset, setAnglePreset] = useState<CameraAnglePreset>('hero-3q');
  const [dollhouseCut, setDollhouseCut] = useState(false);
  const [showB17Prism, setShowB17Prism] = useState(false);
  const [season, setSeason] = useState<SolarSeason>('winter-solstice');
  const [sunHour, setSunHour] = useState(10.5);
  const [webglReady] = useState(() => detectWebGl());

  // Photoreal Studio Modal State
  const [photorealBusy, setPhotorealBusy] = useState(false);
  const [photorealModalUrl, setPhotorealModalUrl] = useState<string | null>(null);
  const [photorealProvider, setPhotorealProvider] = useState('ArchViz PBR Studio Plate');

  const orbitRef = useRef({
    theta: 0.52,
    phi: 1.14,
    radius: 38,
    targetY: 2.3,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const walkRef = useRef({
    x: 0,
    y: 1.62,
    z: 0,
    yaw: Math.PI, // looking toward -Z (North Alfresco!)
    pitch: -0.05,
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
    const inWalk = isInteriorCamera(anglePreset);

    // Aspect-aware hero camera framing so narrow split panes & wide 3D panes frame the architecture crisply
    const sceneRadius = Math.max(lot.widthM, lot.depthM) * 0.68;
    const aspectFactor = Math.max(1.0, 1.1 / Math.max(0.46, Math.min(1.2, aspect)));
    const baseDist = Math.max(25, sceneRadius * 1.82 * aspectFactor);

    if (inWalk) {
      // Dynamically spawn eye-level 1.60m camera inside real BIM room coordinates & aim at architectural focal assemblies
      const toWx = (mx: number) => mx - lot.widthM / 2;
      const toWz = (my: number) => my - lot.depthM / 2;
      const livingSp = sceneData.spaces.find((s) => s.level === 1 && s.category === 'living');
      const kitchenSp = sceneData.spaces.find((s) => s.level === 1 && s.category === 'kitchen');
      const gallerySp = sceneData.spaces.find((s) => s.level === 1 && s.category === 'corridor');
      const masterSp = sceneData.spaces.find((s) => s.category === 'master');
      const islandFurn = sceneData.furniture.find((f) => f.level === 1 && f.kind === 'kitchen-island');
      const sofaFurn = sceneData.furniture.find((f) => f.level === 1 && f.kind === 'sofa');
      const masterBed = sceneData.furniture.find(
        (f) =>
          (f.kind === 'bed-king' || f.kind === 'bed-queen') &&
          (!masterSp || f.level === masterSp.level),
      );

      if (anglePreset === 'interior-gallery' && gallerySp) {
        const camX = toWx(gallerySp.x + gallerySp.widthM * 0.5);
        const camZ = toWz(gallerySp.y + Math.max(1.2, gallerySp.depthM - 0.95));
        const lookX = toWx(islandFurn ? islandFurn.x - 0.4 : gallerySp.x + gallerySp.widthM * 0.5);
        const lookZ = toWz(livingSp ? livingSp.y : gallerySp.y - 6.0);
        walkRef.current = {
          x: camX,
          y: 1.6,
          z: camZ,
          yaw: Math.atan2(lookX - camX, lookZ - camZ),
          pitch: -0.04,
        };
      } else if (anglePreset === 'interior-master' && masterSp) {
        const baseEyeY = masterSp.level === 2 ? 0.24 + 2.74 + 0.3 + 1.54 : 1.56;
        // Stand safely inside the NE corner of Master Suite looking diagonally SW across the King Bed & Bedside Lamps
        const camX = toWx(masterSp.x + Math.max(0.6, masterSp.widthM - 0.55));
        const camZ = toWz(masterSp.y + Math.min(0.65, masterSp.depthM * 0.22));
        const lookX = toWx(masterBed ? masterBed.x - 0.15 : masterSp.x + masterSp.widthM * 0.42);
        const lookZ = toWz(masterBed ? masterBed.y + 0.35 : masterSp.y + masterSp.depthM * 0.75);
        walkRef.current = {
          x: camX,
          y: baseEyeY,
          z: camZ,
          yaw: Math.atan2(lookX - camX, lookZ - camZ),
          pitch: -0.14,
        };
      } else if (kitchenSp || livingSp) {
        const anchor = kitchenSp ?? livingSp!;
        const target = livingSp ?? kitchenSp!;
        // Stand at the open gallery-to-kitchen architectural threshold (clear of Butler's Pantry wall on far East)
        const camX = toWx(anchor.x + Math.min(1.05, anchor.widthM * 0.22));
        const camZ = toWz(anchor.y + Math.max(0.6, anchor.depthM - 0.32));
        const focusX = islandFurn && sofaFurn
          ? (islandFurn.x * 0.55 + sofaFurn.x * 0.45)
          : islandFurn
            ? islandFurn.x + 0.2
            : target.x + target.widthM * 0.52;
        const lookX = toWx(focusX);
        const lookZ = toWz(target.y - 0.6);
        walkRef.current = {
          x: camX,
          y: 1.62,
          z: camZ,
          yaw: Math.atan2(lookX - camX, lookZ - camZ),
          pitch: -0.08,
        };
      } else {
        walkRef.current = { x: 0, y: 1.62, z: 2.0, yaw: Math.PI, pitch: -0.04 };
      }
    } else if (renderStyle === 'street-eye' || anglePreset === 'street-eye') {
      orbitRef.current.theta = 0.28;
      orbitRef.current.phi = 1.44;
      orbitRef.current.radius = Math.max(19, baseDist * 0.66);
      orbitRef.current.targetY = 2.45;
    } else if (anglePreset === 'courtyard') {
      orbitRef.current.theta = Math.PI - 0.52;
      orbitRef.current.phi = 1.1;
      orbitRef.current.radius = baseDist * 0.88;
      orbitRef.current.targetY = 2.1;
    } else if (anglePreset === 'aerial') {
      orbitRef.current.theta = 0.55;
      orbitRef.current.phi = 0.62;
      orbitRef.current.radius = baseDist * 1.05;
      orbitRef.current.targetY = 1.5;
    } else {
      orbitRef.current.theta = 0.52;
      orbitRef.current.phi = 1.16;
      orbitRef.current.radius = baseDist * 1.05;
      orbitRef.current.targetY = 2.4;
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
    renderer.toneMappingExposure = inWalk ? 1.16 : renderStyle === 'golden-dusk' ? 1.18 : 1.08;
    rendererRef.current = renderer;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const isClay = renderStyle === 'clay-model';
    const isDusk = renderStyle === 'golden-dusk';
    const isXray = renderStyle === 'technical-envelope';

    const skyMode = isClay ? 'clay' : isDusk ? 'dusk' : isXray ? 'xray' : 'daylight';
    const skyEnv = createSkyEnvironment(renderer, skyMode);
    if (skyEnv) {
      scene.environment = skyEnv.envRT.texture;
      scene.background = skyEnv.bgTex;
    } else {
      scene.background = new THREE.Color(isClay ? 0xf2f0eb : isDusk ? 0x222a3d : 0xdbe7f3);
    }

    scene.fog = new THREE.FogExp2(
      isClay ? 0xefece4 : isDusk ? 0x252d43 : isXray ? 0x11151d : 0xdbe6ef,
      inWalk ? 0.0022 : isXray ? 0.004 : 0.0052,
    );

    const camera = new THREE.PerspectiveCamera(inWalk ? 60 : 40, aspect, inWalk ? 0.1 : 0.3, 300);

    // Physical Hemisphere + Australian Solar Key Light + Rim Fill
    const hemi = new THREE.HemisphereLight(
      isDusk ? 0xffc694 : isClay ? 0xffffff : 0xeaf4ff,
      isClay ? 0xd4cfc4 : isDusk ? 0x2e354a : 0x676258,
      inWalk ? 1.05 : isDusk ? 0.65 : isClay ? 1.05 : 0.82,
    );
    scene.add(hemi);

    const sunPos = computeAustralianSunVector(lot.lat, season, isDusk ? 16.5 : sunHour);
    const sun = new THREE.DirectionalLight(
      isDusk ? 0xffa657 : 0xfff8ec,
      isDusk ? 2.3 : isClay ? 1.35 : 2.05,
    );
    sun.position.copy(sunPos);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.025;
    const sc = Math.max(26, lot.depthM * 0.96);
    sun.shadow.camera.left = -sc;
    sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc;
    sun.shadow.camera.bottom = -sc;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 160;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(isDusk ? 0x7392cc : 0xcce0f7, inWalk ? 0.55 : 0.42);
    fill.position.set(-sunPos.x * 0.65, 18, -sunPos.z * 0.65);
    scene.add(fill);

    // Dual-Map 512px PBR Architectural Materials
    const pal = PALETTE_SWATCH[sceneData.facadePalette];
    const texBrick = !isClay ? makePbrTextureSet('brick', pal.brickBase, pal.mortar, 2.8, 2.4) : null;
    const texTimber = !isClay ? makePbrTextureSet('timber', pal.timber, '#3a1f0f', 3.0, 2.0) : null;
    const texRender = !isClay ? makePbrTextureSet('render', pal.render, '#d4cfc5', 2.4, 2.4) : null;
    const texRoof = !isClay ? makePbrTextureSet('roof', ROOF_HEX[sceneData.roofColour], '#222', 4.5, 4.5) : null;
    const texOak = !isClay ? makePbrTextureSet('oak', '#c9a377', '#8b633c', 3.2, 3.2) : null;
    const texDeck = !isClay ? makePbrTextureSet('deck', '#8c5330', '#381e0e', 3.0, 3.0) : null;
    const texLawn = !isClay ? makePbrTextureSet('lawn', '#5e7a4c', '#4a643b', 4.0, 6.0) : null;
    const texDrive = !isClay ? makePbrTextureSet('driveway', '#b8b3a8', '#7d786e', 2.2, 3.6) : null;
    const texGarage = !isClay ? makePbrTextureSet('garage', pal.trim, '#111', 1.0, 1.0) : null;

    const clayWallMat = new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.88 });
    const clayRoofMat = new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.9 });
    const xrayWallMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8e4f0,
      roughness: 0.28,
      transparent: true,
      opacity: 0.36,
    });

    const wallMatCache = new Map<string, THREE.Material>();
    const getWallMat = (wt: WallNode['wallType']): THREE.Material => {
      if (isClay) return clayWallMat;
      if (isXray) return xrayWallMat;
      const existing = wallMatCache.get(wt);
      if (existing) return existing;

      let mat: THREE.Material;
      if (wt === 'external-brick') {
        mat = new THREE.MeshStandardMaterial({
          map: texBrick?.map,
          bumpMap: texBrick?.bumpMap,
          bumpScale: 0.045,
          color: texBrick ? 0xffffff : pal.brickBase,
          roughness: 0.84,
        });
      } else if (wt === 'external-timber') {
        mat = new THREE.MeshStandardMaterial({
          map: texTimber?.map,
          bumpMap: texTimber?.bumpMap,
          bumpScale: 0.055,
          color: texTimber ? 0xffffff : pal.timber,
          roughness: 0.68,
        });
      } else if (wt === 'party-fire-frl60') {
        mat = new THREE.MeshStandardMaterial({ color: 0xc9c0b5, roughness: 0.88 });
      } else if (wt === 'internal-stud') {
        mat = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.86 });
      } else {
        mat = new THREE.MeshStandardMaterial({
          map: texRender?.map,
          bumpMap: texRender?.bumpMap,
          bumpScale: 0.02,
          color: texRender ? 0xffffff : pal.render,
          roughness: 0.82,
        });
      }
      wallMatCache.set(wt, mat);
      return mat;
    };

    const trimMat = new THREE.MeshStandardMaterial({
      color: isClay ? 0xb5b0a6 : pal.trim,
      roughness: 0.34,
      metalness: 0.55,
      envMapIntensity: 1.2,
    });
    const soffitMat = new THREE.MeshStandardMaterial({
      map: !isClay ? texTimber?.map : undefined,
      color: isClay ? 0xebe7de : texTimber ? 0xf5e5d4 : 0xbd8a5c,
      roughness: 0.72,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: inWalk ? 0xdbeeff : isDusk ? 0xffd599 : 0x8bb6d4,
      emissive: inWalk ? new THREE.Color(0x000000) : isDusk ? new THREE.Color(0xff9b3d) : new THREE.Color(0x0b1622),
      emissiveIntensity: inWalk ? 0 : isDusk ? 0.95 : 0.08,
      roughness: 0.05,
      metalness: 0.1,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: inWalk ? 1.1 : 1.85,
      transparent: true,
      opacity: inWalk ? 0.18 : isDusk ? 0.88 : 0.66,
    });
    const balustradeGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xc8e1f0,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      envMapIntensity: 1.6,
      transparent: true,
      opacity: 0.36,
    });
    const garageDoorMat = new THREE.MeshStandardMaterial({
      map: texGarage?.map,
      bumpMap: texGarage?.bumpMap,
      bumpScale: 0.035,
      color: isClay ? 0xdcd8ce : texGarage ? 0xffffff : pal.trim,
      roughness: 0.48,
      metalness: 0.35,
    });
    const doorTimberMat = new THREE.MeshStandardMaterial({
      map: !isClay ? texTimber?.map : undefined,
      color: isClay ? 0xd9d4c9 : 0x8e5630,
      roughness: 0.54,
    });
    const roofMat = isClay
      ? clayRoofMat
      : new THREE.MeshStandardMaterial({
          map: texRoof?.map,
          bumpMap: texRoof?.bumpMap,
          bumpScale: 0.04,
          color: texRoof ? 0xffffff : ROOF_HEX[sceneData.roofColour],
          roughness: 0.44,
          metalness: 0.42,
          envMapIntensity: 1.35,
        });
    const solarPanelMat = new THREE.MeshPhysicalMaterial({
      color: isClay ? 0xc8c5bd : 0x162238,
      roughness: 0.14,
      metalness: 0.35,
      clearcoat: 1.0,
      envMapIntensity: 1.9,
    });
    const ledGlowMat = new THREE.MeshBasicMaterial({
      color: isDusk ? 0xffd28e : 0xfff7e6,
    });

    const wx = (mx: number) => mx - lot.widthM / 2;
    const wz = (my: number) => my - lot.depthM / 2;

    // Context Horizon Ground, Site Turf, Nature Strip, Footpath, Kerb & Street
    const contextGround = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({
        color: isClay ? 0xeae6dc : isDusk ? 0x1a2029 : 0x9aa38e,
        roughness: 0.96,
      }),
    );
    contextGround.rotation.x = -Math.PI / 2;
    contextGround.position.y = -0.15;
    contextGround.receiveShadow = true;
    scene.add(contextGround);

    const lotGround = new THREE.Mesh(
      new THREE.BoxGeometry(lot.widthM, 0.22, lot.depthM),
      new THREE.MeshStandardMaterial({
        map: texLawn?.map,
        bumpMap: texLawn?.bumpMap,
        bumpScale: 0.025,
        color: isClay ? 0xf2efe8 : texLawn ? 0xffffff : 0x5c774d,
        roughness: 0.94,
      }),
    );
    lotGround.position.set(0, -0.11, 0);
    lotGround.receiveShadow = true;
    scene.add(lotGround);

    // Concrete Footpath + Nature Strip + Rolled Kerb + Asphalt Street
    const concreteMat = new THREE.MeshStandardMaterial({
      map: texDrive?.map,
      bumpMap: texDrive?.bumpMap,
      bumpScale: 0.02,
      color: isClay ? 0xe5e2d9 : texDrive ? 0xf2efe8 : 0xcbc7bd,
      roughness: 0.88,
    });
    const footpath = new THREE.Mesh(new THREE.BoxGeometry(lot.widthM + 48, 0.14, 1.8), concreteMat);
    footpath.position.set(0, -0.07, lot.depthM / 2 + 1.0);
    footpath.receiveShadow = true;
    scene.add(footpath);

    const natureStrip = new THREE.Mesh(
      new THREE.BoxGeometry(lot.widthM + 48, 0.12, 2.0),
      new THREE.MeshStandardMaterial({
        map: texLawn?.map,
        color: isClay ? 0xece8de : 0x627c51,
        roughness: 0.95,
      }),
    );
    natureStrip.position.set(0, -0.09, lot.depthM / 2 + 2.9);
    natureStrip.receiveShadow = true;
    scene.add(natureStrip);

    const kerb = new THREE.Mesh(new THREE.BoxGeometry(lot.widthM + 48, 0.16, 0.35), concreteMat);
    kerb.position.set(0, -0.08, lot.depthM / 2 + 4.05);
    kerb.receiveShadow = true;
    scene.add(kerb);

    const street = new THREE.Mesh(
      new THREE.BoxGeometry(lot.widthM + 48, 0.1, 7.6),
      new THREE.MeshStandardMaterial({ color: isClay ? 0xd9d5cc : 0x333740, roughness: 0.9 }),
    );
    street.position.set(0, -0.13, lot.depthM / 2 + 8.0);
    street.receiveShadow = true;
    scene.add(street);

    // Street Trees on Nature Strip framing the lot (subtle context)
    for (const sDir of [-1, 1]) {
      const stTree = buildArchitecturalTree(1.25, isClay, sDir > 0 ? 5 : 2);
      stTree.position.set(sDir * (lot.widthM / 2 + 2.8), -0.03, lot.depthM / 2 + 2.9);
      scene.add(stTree);
    }

    // Subtle Architectural Context Neighbour Houses (pitched roof silhouettes, not crude boxes!)
    const ghostMat = new THREE.MeshStandardMaterial({
      color: isClay ? 0xe6e2da : 0xcbd0d8,
      transparent: true,
      opacity: isClay ? 0.45 : 0.24,
      roughness: 0.9,
    });
    for (const sideDir of [-1, 1]) {
      const nGroup = new THREE.Group();
      const nBody = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.0, 16.0), ghostMat);
      nBody.position.y = 2.0;
      const nRoof = new THREE.Mesh(new THREE.ConeGeometry(8.8, 2.2, 4), ghostMat);
      nRoof.rotation.y = Math.PI / 4;
      nRoof.scale.set(0.86, 1, 1.3);
      nRoof.position.y = 5.1;
      nGroup.add(nBody, nRoof);
      nGroup.position.set(sideDir * (lot.widthM / 2 + 6.9), 0, 0.4);
      scene.add(nGroup);
    }

    // Boundary Colorbond / Timber Paling Fences with Capping Rail & Posts
    const fenceMat = new THREE.MeshStandardMaterial({
      map: !isClay ? texTimber?.map : undefined,
      color: isClay ? 0xdad5ca : 0x7c6855,
      roughness: 0.9,
    });
    const addFence = (x: number, z: number, w: number, d: number) => {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 1.82, d), fenceMat);
      panel.position.set(x, 0.91, z);
      panel.castShadow = true;
      panel.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.07, d + 0.04), trimMat);
      cap.position.set(x, 1.85, z);
      scene.add(panel, cap);
    };
    addFence(0, -lot.depthM / 2, lot.widthM, 0.07);
    addFence(-lot.widthM / 2, -2.1, 0.07, lot.depthM - 4.5);
    addFence(lot.widthM / 2, -2.1, 0.07, lot.depthM - 4.5);

    // Architectural Slabs + Merbau Alfresco Decks + Segmented Recessed-Reveal Walls
    const openingsByWall = new Map<string, OpeningNode[]>();
    for (const op of sceneData.openings) {
      const arr = openingsByWall.get(op.wallId) ?? [];
      arr.push(op);
      openingsByWall.set(op.wallId, arr);
    }

    const levelsPresent: Array<1 | 2> = sceneData.storeys === 2 ? [1, 2] : [1];
    const oakSlabMat = new THREE.MeshStandardMaterial({
      map: texOak?.map,
      bumpMap: texOak?.bumpMap,
      bumpScale: 0.015,
      color: isClay ? 0xefece4 : texOak ? 0xffffff : 0xc49f74,
      roughness: 0.72,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      color: isClay ? 0xdedad0 : 0x5c5b57,
      roughness: 0.9,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: texDeck?.map,
      bumpMap: texDeck?.bumpMap,
      bumpScale: 0.03,
      color: isClay ? 0xe5dfd4 : texDeck ? 0xffffff : 0x8b5230,
      roughness: 0.76,
    });

    const levelBboxes: Record<
      1 | 2,
      { minX: number; maxX: number; minY: number; maxY: number; topY: number } | null
    > = { 1: null, 2: null };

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

      const baseY = lvl === 1 ? 0.24 : 0.24 + 2.74 + 0.3;
      const slabThickness = lvl === 1 ? 0.24 : 0.3;
      const spanW = Math.max(1, maxX - minX);
      const spanD = Math.max(1, maxY - minY);
      levelBboxes[lvl] = { minX, maxX, minY, maxY, topY: baseY + maxH };

      // Architectural Concrete Edge Plinth + Interior Oak Slab
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(spanW + 0.22, slabThickness, spanD + 0.22),
        lvl === 1 ? plinthMat : trimMat,
      );
      plinth.position.set(wx((minX + maxX) / 2), baseY - slabThickness / 2, wz((minY + maxY) / 2));
      plinth.receiveShadow = true;
      plinth.castShadow = true;
      scene.add(plinth);

      const floorFinishMesh = new THREE.Mesh(
        new THREE.BoxGeometry(spanW - 0.16, 0.03, spanD - 0.16),
        oakSlabMat,
      );
      floorFinishMesh.position.set(wx((minX + maxX) / 2), baseY + 0.015, wz((minY + maxY) / 2));
      floorFinishMesh.receiveShadow = true;
      scene.add(floorFinishMesh);

      // Interior Plasterboard Ceiling + Recessed Warm LED Downlight Grid (for realistic interior walkthrough!)
      if (!dollhouseCut) {
        const ceilMat = new THREE.MeshStandardMaterial({
          color: isClay ? 0xf5f3ed : 0xf7f5f0,
          roughness: 0.92,
        });
        const ceilingPlane = new THREE.Mesh(
          new THREE.BoxGeometry(spanW - 0.12, 0.05, spanD - 0.12),
          ceilMat,
        );
        ceilingPlane.position.set(wx((minX + maxX) / 2), baseY + maxH - 0.025, wz((minY + maxY) / 2));
        scene.add(ceilingPlane);

        // Recessed architectural downlights across living/kitchen & bedrooms
        const cols = Math.max(2, Math.min(4, Math.floor(spanW / 3.4)));
        const rows = Math.max(2, Math.min(5, Math.floor(spanD / 3.6)));
        for (let cxIdx = 0; cxIdx < cols; cxIdx += 1) {
          for (let czIdx = 0; czIdx < rows; czIdx += 1) {
            const lx = minX + ((cxIdx + 0.5) * spanW) / cols;
            const lz = minY + ((czIdx + 0.5) * spanD) / rows;
            const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 10), ledGlowMat);
            puck.position.set(wx(lx), baseY + maxH - 0.055, wz(lz));
            scene.add(puck);
          }
        }
      }

      if (isDusk || inWalk) {
        const warmGlow = new THREE.PointLight(
          isDusk ? 0xffb45c : 0xfff1dc,
          isDusk ? 22 : 14,
          24,
        );
        warmGlow.position.set(wx((minX + maxX) / 2), baseY + maxH * 0.72, wz((minY + maxY) / 2));
        scene.add(warmGlow);

        // Secondary North Living / Kitchen warm architectural fill light
        const livingGlow = new THREE.PointLight(isDusk ? 0xffc074 : 0xfff5e4, inWalk ? 13 : 10, 18);
        livingGlow.position.set(wx(minX + spanW * 0.7), baseY + maxH * 0.76, wz(minY + spanD * 0.32));
        scene.add(livingGlow);
      }

      const wallCutScale = dollhouseCut && lvl === sceneData.storeys ? 0.65 : 1.0;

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
            // Deep recessed sectional panel garage door (80mm reveal shadow)
            const gPanel = new THREE.Mesh(
              new THREE.BoxGeometry(seg.ow - 0.05, opH - 0.03, 0.07),
              garageDoorMat,
            );
            gPanel.position.set(opMidX, opMidY, -0.05);
            gPanel.castShadow = true;
            gPanel.receiveShadow = true;
            const gHead = new THREE.Mesh(new THREE.BoxGeometry(seg.ow + 0.08, 0.08, thick + 0.06), trimMat);
            gHead.position.set(opMidX, sillH + opH, 0.02);
            wallGroup.add(gPanel, gHead);
          } else if (seg.op.sillMm > 0 || seg.op.kind === 'alfresco-stacker') {
            // Deep recessed low-iron reflective glass + crisp aluminium extrusion + sill flashing
            const glass = new THREE.Mesh(
              new THREE.BoxGeometry(seg.ow - 0.09, opH - 0.09, 0.035),
              glassMat,
            );
            glass.position.set(opMidX, opMidY, -0.03);
            wallGroup.add(glass);

            const topF = new THREE.Mesh(new THREE.BoxGeometry(seg.ow + 0.02, 0.065, thick + 0.05), trimMat);
            topF.position.set(opMidX, sillH + opH - 0.03, 0.01);
            const botF = new THREE.Mesh(new THREE.BoxGeometry(seg.ow + 0.06, 0.065, thick + 0.1), trimMat);
            botF.position.set(opMidX, sillH + 0.025, 0.03);
            const leftJ = new THREE.Mesh(new THREE.BoxGeometry(0.055, opH, thick + 0.03), trimMat);
            leftJ.position.set(seg.s + 0.028, opMidY, 0);
            const rightJ = new THREE.Mesh(new THREE.BoxGeometry(0.055, opH, thick + 0.03), trimMat);
            rightJ.position.set(seg.e - 0.028, opMidY, 0);
            wallGroup.add(topF, botF, leftJ, rightJ);

            // Multi-panel mullions for wide architectural glazing (> 2.2m)
            const panels = seg.ow >= 3.2 ? 3 : seg.ow >= 1.6 ? 2 : 1;
            for (let p = 1; p < panels; p += 1) {
              const mx = seg.s + (seg.ow * p) / panels;
              const mull = new THREE.Mesh(new THREE.BoxGeometry(0.045, opH - 0.08, thick * 0.72), trimMat);
              mull.position.set(mx, opMidY, -0.01);
              wallGroup.add(mull);
            }
          } else {
            // Architectural pivot/hinged timber entry door with sidelight & cantilevered portico canopy + soffit LED
            const leaf = new THREE.Mesh(
              new THREE.BoxGeometry(seg.ow - 0.08, opH - 0.04, 0.065),
              doorTimberMat,
            );
            leaf.position.set(opMidX, opMidY, -0.03);
            leaf.castShadow = true;
            const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.65, 8), trimMat);
            handle.position.set(opMidX + seg.ow * 0.3, opMidY, 0.04);
            wallGroup.add(leaf, handle);

            if (seg.op.kind === 'entry-door' && !dollhouseCut) {
              // Cantilevered architectural entry blade canopy + timber lined soffit + warm LED downlight + feature blade pier!
              const canopyW = seg.ow + 1.15;
              const canopy = new THREE.Mesh(new THREE.BoxGeometry(canopyW, 0.16, 1.35), trimMat);
              canopy.position.set(opMidX, sillH + opH + 0.24, 0.68);
              canopy.castShadow = true;
              const soffit = new THREE.Mesh(new THREE.BoxGeometry(canopyW - 0.12, 0.03, 1.24), soffitMat);
              soffit.position.set(opMidX, sillH + opH + 0.15, 0.66);
              const downlight = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 12), ledGlowMat);
              downlight.position.set(opMidX, sillH + opH + 0.13, 0.52);
              const pier = new THREE.Mesh(new THREE.BoxGeometry(0.18, sillH + opH + 0.24, 0.42), soffitMat);
              pier.position.set(opMidX - canopyW / 2 + 0.09, (sillH + opH + 0.24) / 2, 1.08);
              pier.castShadow = true;
              wallGroup.add(canopy, soffit, downlight, pier);

              if (isDusk) {
                const entryLamp = new THREE.PointLight(0xffbf72, 10, 7);
                entryLamp.position.set(opMidX, sillH + opH + 0.06, 0.55);
                wallGroup.add(entryLamp);
              }
            }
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

    // Merbau Timber Alfresco Deck + Overhead Architectural Timber Pergola Beams
    const alfrescoSpaces = sceneData.spaces.filter((s) => s.category === 'alfresco' || s.floorFinish === 'deck');
    for (const sp of alfrescoSpaces) {
      const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(sp.widthM, 0.22, sp.depthM), deckMat);
      deckMesh.position.set(wx(sp.x + sp.widthM / 2), 0.11, wz(sp.y + sp.depthM / 2));
      deckMesh.receiveShadow = true;
      deckMesh.castShadow = true;
      scene.add(deckMesh);

      if (!dollhouseCut) {
        const pergY = 2.98;
        const beamCount = Math.max(4, Math.floor(sp.widthM / 0.55));
        for (let b = 0; b < beamCount; b += 1) {
          const bx = sp.x + 0.2 + (b * (sp.widthM - 0.4)) / Math.max(1, beamCount - 1);
          const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.16, sp.depthM), soffitMat);
          rafter.position.set(wx(bx), pergY, wz(sp.y + sp.depthM / 2));
          rafter.castShadow = true;
          scene.add(rafter);
        }
        // Perimeter fascia beam + corner RHS steel post
        const pBeam = new THREE.Mesh(new THREE.BoxGeometry(sp.widthM + 0.12, 0.22, 0.14), trimMat);
        pBeam.position.set(wx(sp.x + sp.widthM / 2), pergY + 0.03, wz(sp.y + 0.07));
        pBeam.castShadow = true;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.86, 0.11), trimMat);
        post.position.set(wx(sp.x + sp.widthM - 0.08), 1.54, wz(sp.y + 0.08));
        post.castShadow = true;
        scene.add(pBeam, post);
      }
    }

    // Upper-Level Frameless Glass Balconies on 2-Storey Homes / Townhomes / Duplexes
    const gBox = levelBboxes[1];
    const uBox = levelBboxes[2];
    if (sceneData.storeys === 2 && gBox && uBox && !dollhouseCut) {
      const balcD = Math.min(1.8, Math.max(0.95, gBox.maxY - uBox.maxY + 0.35));
      const balcW = uBox.maxX - uBox.minX - 0.2;
      const balcY = 0.24 + 2.74 + 0.28;
      const balcZ = wz(uBox.maxY + balcD / 2);

      const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(balcW, 0.18, balcD), trimMat);
      balcSlab.position.set(wx((uBox.minX + uBox.maxX) / 2), balcY - 0.09, balcZ);
      balcSlab.castShadow = true;
      const balcSoffit = new THREE.Mesh(new THREE.BoxGeometry(balcW - 0.08, 0.03, balcD - 0.08), soffitMat);
      balcSoffit.position.set(wx((uBox.minX + uBox.maxX) / 2), balcY - 0.19, balcZ);
      const railGlass = new THREE.Mesh(new THREE.BoxGeometry(balcW - 0.06, 1.02, 0.025), balustradeGlassMat);
      railGlass.position.set(wx((uBox.minX + uBox.maxX) / 2), balcY + 0.51, wz(uBox.maxY + balcD - 0.04));
      const railCap = new THREE.Mesh(new THREE.BoxGeometry(balcW, 0.04, 0.055), trimMat);
      railCap.position.set(wx((uBox.minX + uBox.maxX) / 2), balcY + 1.03, wz(uBox.maxY + balcD - 0.04));
      scene.add(balcSlab, balcSoffit, railGlass, railCap);
    }

    // Exposed Aggregate Driveways, Entry Stepping Stones, Garden Beds & Letterbox Pillar
    if (gBox) {
      const frontDist = Math.max(0.8, lot.depthM - gBox.maxY);
      const driveMat = new THREE.MeshStandardMaterial({
        map: texDrive?.map,
        bumpMap: texDrive?.bumpMap,
        bumpScale: 0.025,
        color: isClay ? 0xe3dfd6 : texDrive ? 0xffffff : 0xbcb8ae,
        roughness: 0.86,
      });
      const garageOps = sceneData.openings.filter((o) => o.kind === 'garage-door');
      const wallMap = new Map(sceneData.walls.map((w) => [w.id, w]));

      if (garageOps.length > 0) {
        for (const gOp of garageOps) {
          const host = wallMap.get(gOp.wallId);
          if (!host) continue;
          const gx = host.x1 + (host.x2 - host.x1) * gOp.offsetRatio;
          const gy = host.y1 + (host.y2 - host.y1) * gOp.offsetRatio;
          const dLen = Math.max(1.2, lot.depthM - gy + 3.9);
          const dW = Math.max(2.6, gOp.widthMm / 1000 + 0.25);
          const dMesh = new THREE.Mesh(new THREE.BoxGeometry(dW, 0.075, dLen), driveMat);
          dMesh.position.set(wx(gx), 0.038, wz(gy + dLen / 2));
          dMesh.receiveShadow = true;
          scene.add(dMesh);
        }
      } else {
        const dW = Math.min(lot.widthM * 0.45, sceneData.drivewayWidthM);
        const drive = new THREE.Mesh(new THREE.BoxGeometry(dW, 0.075, frontDist + 3.8), driveMat);
        drive.position.set(wx(gBox.maxX - dW / 2), 0.038, wz(gBox.maxY + (frontDist + 3.8) / 2));
        drive.receiveShadow = true;
        scene.add(drive);
      }

      // Floating Exposed-Aggregate Entry Stepping Stones leading from footpath to Entry Door(s)
      const entryOps = sceneData.openings.filter((o) => o.kind === 'entry-door');
      for (const eOp of entryOps) {
        const host = wallMap.get(eOp.wallId);
        if (!host) continue;
        const ex = host.x1 + (host.x2 - host.x1) * eOp.offsetRatio;
        const ey = host.y1 + (host.y2 - host.y1) * eOp.offsetRatio;
        const steps = Math.max(3, Math.floor((lot.depthM - ey) / 0.85));
        for (let s = 0; s < steps; s += 1) {
          const paver = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.56), driveMat);
          paver.position.set(wx(ex), 0.035, wz(ey + 0.55 + s * 0.82));
          paver.receiveShadow = true;
          paver.castShadow = true;
          scene.add(paver);
        }
      }

      // Architectural Front Garden Bed with Dark Edging, Native Lomandra Grasses & Letterbox Pillar
      const bedW = Math.max(2.6, (gBox.maxX - gBox.minX) * 0.44);
      const bedX = wx(gBox.minX + bedW / 2);
      const bedZ = wz(gBox.maxY + 1.05);
      const mulchBed = new THREE.Mesh(
        new THREE.BoxGeometry(bedW, 0.07, 1.35),
        new THREE.MeshStandardMaterial({ color: isClay ? 0xe0dcd2 : 0x453528, roughness: 0.96 }),
      );
      mulchBed.position.set(bedX, 0.035, bedZ);
      mulchBed.receiveShadow = true;
      scene.add(mulchBed);

      const tuftCount = Math.max(3, Math.floor(bedW / 0.95));
      for (let t = 0; t < tuftCount; t += 1) {
        const tuft = buildNativeGrassTuft(isClay);
        tuft.position.set(
          wx(gBox.minX + 0.5 + (t * (bedW - 1.0)) / Math.max(1, tuftCount - 1)),
          0.05,
          bedZ + (t % 2 === 0 ? 0.18 : -0.16),
        );
        scene.add(tuft);
      }

      // Modern Architectural Rendered Letterbox Pillar at Front Boundary
      const letterbox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.12, 0.32), getWallMat('external-render'));
      letterbox.position.set(wx(gBox.minX + 0.5), 0.56, wz(lot.depthM - 0.35));
      letterbox.castShadow = true;
      const mailSlot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.35), trimMat);
      mailSlot.position.set(wx(gBox.minX + 0.5), 0.88, wz(lot.depthM - 0.35));
      scene.add(letterbox, mailSlot);
    }

    // 3D Interior Furniture, Stepped Timber Stairs & Branching Botanical Trees
    const joineryMat = new THREE.MeshStandardMaterial({ color: isClay ? 0xece8df : 0xf4f2ec, roughness: 0.45 });
    const stoneTopMat = new THREE.MeshStandardMaterial({ color: isClay ? 0xf7f5f0 : 0xe3e0d8, roughness: 0.22 });
    const sofaMat = new THREE.MeshStandardMaterial({ color: isClay ? 0xe0dcd2 : 0x6f6c66, roughness: 0.92 });

    sceneData.furniture.forEach((f, idx) => {
      const fBaseY = f.level === 1 ? 0.24 : 0.24 + 2.74 + 0.3;
      if (f.kind === 'tree') {
        const tree = buildArchitecturalTree(f.widthM * 0.54, isClay, idx + 1);
        tree.position.set(wx(f.x), 0.0, wz(f.y));
        scene.add(tree);
        return;
      }

      const g = new THREE.Group();
      g.position.set(wx(f.x), fBaseY, wz(f.y));
      g.rotation.y = -(f.rotationDeg * Math.PI) / 180;

      const brassMat = new THREE.MeshStandardMaterial({
        color: isClay ? 0xd2ccc0 : 0xc7a063,
        roughness: 0.28,
        metalness: 0.72,
      });
      const rugMat = new THREE.MeshStandardMaterial({
        color: isClay ? 0xe8e4db : 0xdcd6cb,
        roughness: 0.96,
      });

      if (f.kind === 'kitchen-island') {
        // Architectural stone waterfall island + recessed matte cabinetry + 3 bar stools + 3 hanging brass/black pendants!
        const base = new THREE.Mesh(new THREE.BoxGeometry(f.widthM - 0.1, 0.88, f.depthM - 0.24), doorTimberMat);
        base.position.set(0, 0.44, 0.06);
        const top = new THREE.Mesh(new THREE.BoxGeometry(f.widthM + 0.08, 0.065, f.depthM), stoneTopMat);
        top.position.y = 0.91;
        const wfL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, f.depthM), stoneTopMat);
        wfL.position.set(-f.widthM / 2 - 0.01, 0.46, 0);
        const wfR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, f.depthM), stoneTopMat);
        wfR.position.set(f.widthM / 2 + 0.01, 0.46, 0);
        base.castShadow = true;
        top.castShadow = true;
        g.add(base, top, wfL, wfR);

        // 3 Architectural Bar Stools tucked on living side of island
        for (const sr of [-0.32, 0, 0.32]) {
          const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.05, 12), doorTimberMat);
          stoolSeat.position.set(f.widthM * sr, 0.66, -f.depthM / 2 - 0.18);
          const stoolLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.64, 8), trimMat);
          stoolLeg.position.set(f.widthM * sr, 0.32, -f.depthM / 2 - 0.18);
          g.add(stoolSeat, stoolLeg);
        }

        // 3 Hanging Architectural Pendant Lights from Ceiling above Island
        if (!dollhouseCut) {
          for (const pr of [-0.3, 0, 0.3]) {
            const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.88, 6), trimMat);
            cord.position.set(f.widthM * pr, 2.26, 0);
            const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.16, 14), brassMat);
            shade.position.set(f.widthM * pr, 1.82, 0);
            const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), ledGlowMat);
            bulb.position.set(f.widthM * pr, 1.74, 0);
            g.add(cord, shade, bulb);
          }
          if (inWalk || isDusk) {
            const islandLight = new THREE.PointLight(
              isDusk ? 0xffc67c : 0xfff5e6,
              isDusk ? 16 : 9,
              9.5,
            );
            islandLight.position.set(0, 1.92, 0);
            g.add(islandLight);
          }
        }
      } else if (f.kind === 'dining' || f.kind === 'alfresco-table') {
        const top = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.06, f.depthM), soffitMat);
        top.position.y = 0.74;
        top.castShadow = true;
        const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, f.depthM * 0.8), trimMat);
        leg1.position.set(-f.widthM * 0.38, 0.36, 0);
        const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, f.depthM * 0.8), trimMat);
        leg2.position.set(f.widthM * 0.38, 0.36, 0);
        g.add(top, leg1, leg2);

        // 6 Minimal Architectural Dining Chairs
        for (const cr of [-0.32, 0, 0.32]) {
          for (const side of [-1, 1]) {
            const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.4), doorTimberMat);
            seat.position.set(f.widthM * cr, 0.45, side * (f.depthM / 2 + 0.22));
            const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.045), doorTimberMat);
            back.position.set(f.widthM * cr, 0.65, side * (f.depthM / 2 + 0.4));
            const cLeg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.34), trimMat);
            cLeg.position.set(f.widthM * cr, 0.22, side * (f.depthM / 2 + 0.22));
            g.add(seat, back, cLeg);
          }
        }
      } else if (f.kind === 'stair') {
        const steps = 14;
        const stepH = 3.0 / steps;
        const stepD = f.depthM / steps;
        for (let s = 0; s < steps; s += 1) {
          const tread = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.055, stepD + 0.03), doorTimberMat);
          tread.position.set(0, stepH * (s + 0.5), f.depthM / 2 - stepD * (s + 0.5));
          tread.castShadow = true;
          g.add(tread);
        }
      } else if (f.kind === 'bed-king' || f.kind === 'bed-queen') {
        const bedRug = new THREE.Mesh(new THREE.BoxGeometry(f.widthM + 1.25, 0.02, f.depthM + 0.7), rugMat);
        bedRug.position.set(0, 0.01, 0.15);
        bedRug.receiveShadow = true;
        const mat = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.46, f.depthM), joineryMat);
        mat.position.y = 0.23;
        const duvet = new THREE.Mesh(new THREE.BoxGeometry(f.widthM + 0.04, 0.24, f.depthM * 0.68), rugMat);
        duvet.position.set(0, 0.38, f.depthM * 0.14);
        const head = new THREE.Mesh(new THREE.BoxGeometry(f.widthM + 0.26, 1.15, 0.12), sofaMat);
        head.position.set(0, 0.57, -f.depthM / 2 + 0.06);
        const pil1 = new THREE.Mesh(new THREE.BoxGeometry(f.widthM * 0.38, 0.16, 0.42), stoneTopMat);
        pil1.position.set(-f.widthM * 0.23, 0.52, -f.depthM / 2 + 0.34);
        const pil2 = new THREE.Mesh(new THREE.BoxGeometry(f.widthM * 0.38, 0.16, 0.42), stoneTopMat);
        pil2.position.set(f.widthM * 0.23, 0.52, -f.depthM / 2 + 0.34);
        g.add(bedRug, mat, duvet, head, pil1, pil2);

        // Twin Oak Bedside Tables + Warm Bedside Globe Lamps
        for (const side of [-1, 1]) {
          const bx = side * (f.widthM / 2 + 0.34);
          const table = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.42), doorTimberMat);
          table.position.set(bx, 0.23, -f.depthM / 2 + 0.24);
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.14, 8), brassMat);
          stem.position.set(bx, 0.51, -f.depthM / 2 + 0.24);
          const globe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), ledGlowMat);
          globe.position.set(bx, 0.64, -f.depthM / 2 + 0.24);
          g.add(table, stem, globe);
        }

        if (f.kind === 'bed-king' && (inWalk || isDusk)) {
          const bedLight = new THREE.PointLight(
            isDusk ? 0xffba6a : 0xfff3de,
            isDusk ? 14 : 8,
            8.5,
          );
          bedLight.position.set(0, 1.85, 0.2);
          g.add(bedLight);
        }
      } else if (f.kind === 'sofa') {
        // Woven Neutral Wool Area Rug + Architectural Sofa + Walnut Coffee Table
        const rug = new THREE.Mesh(new THREE.BoxGeometry(f.widthM + 1.1, 0.02, f.depthM + 1.8), rugMat);
        rug.position.set(0, 0.01, 0.55);
        rug.receiveShadow = true;
        const seat = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.42, f.depthM), sofaMat);
        seat.position.y = 0.21;
        seat.castShadow = true;
        const back = new THREE.Mesh(new THREE.BoxGeometry(f.widthM, 0.78, 0.22), sofaMat);
        back.position.set(0, 0.39, -f.depthM / 2 + 0.11);
        const armL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, f.depthM), sofaMat);
        armL.position.set(-f.widthM / 2 + 0.09, 0.31, 0);
        const armR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, f.depthM), sofaMat);
        armR.position.set(f.widthM / 2 - 0.09, 0.31, 0);
        const coffeeTop = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.05, 0.72), doorTimberMat);
        coffeeTop.position.set(0, 0.36, f.depthM / 2 + 0.68);
        coffeeTop.castShadow = true;
        const coffeeBase = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 0.56), trimMat);
        coffeeBase.position.set(0, 0.17, f.depthM / 2 + 0.68);
        g.add(rug, seat, back, armL, armR, coffeeTop, coffeeBase);
      }
      scene.add(g);
    });

    // Articulated Multi-Wing / Stepped Townhome Roof System + Fascia + Gutters + Downpipes + Solar PV Array
    const topBox = levelBboxes[2] ?? levelBboxes[1];
    if (topBox && !dollhouseCut) {
      const eave = sceneData.roofType === 'flat-parapet' ? 0.14 : sceneData.eaveOverhangMm / 1000;
      const rw = topBox.maxX - topBox.minX + eave * 2;
      const rd = topBox.maxY - topBox.minY + eave * 2;
      const rcx = wx((topBox.minX + topBox.maxX) / 2);
      const rcz = wz((topBox.minY + topBox.maxY) / 2);
      const baseRoofY = topBox.topY;

      // Timber-lined Eave Soffit + Monument Fascia Board + Quad Gutter Profile
      const soffitBox = new THREE.Mesh(new THREE.BoxGeometry(rw - 0.08, 0.05, rd - 0.08), soffitMat);
      soffitBox.position.set(rcx, baseRoofY + 0.025, rcz);
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.24, rd), trimMat);
      fascia.position.set(rcx, baseRoofY + 0.14, rcz);
      fascia.castShadow = true;
      scene.add(soffitBox, fascia);

      // Corner Architectural Rainwater Downpipes (4 corners of building!)
      const pipePositions: Array<[number, number]> = [
        [topBox.minX + 0.04, topBox.minY + 0.04],
        [topBox.maxX - 0.04, topBox.minY + 0.04],
        [topBox.minX + 0.04, topBox.maxY - 0.04],
        [topBox.maxX - 0.04, topBox.maxY - 0.04],
      ];
      for (const [px, py] of pipePositions) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, baseRoofY, 8), trimMat);
        pipe.position.set(wx(px), baseRoofY / 2, wz(py));
        scene.add(pipe);
      }

      const pitchRad = (sceneData.roofPitchDeg * Math.PI) / 180;
      const peakH =
        sceneData.roofType === 'flat-parapet'
          ? 0.56
          : Math.max(0.85, Math.min(3.2, (Math.min(rw, rd) / 2) * Math.tan(pitchRad)));

      if (sceneData.roofType === 'flat-parapet') {
        if (sceneData.dwellingCount >= 2) {
          // Individually articulated stepped parapet bays for Townhomes / Duplexes!
          const bayW = rw / sceneData.dwellingCount;
          for (let b = 0; b < sceneData.dwellingCount; b += 1) {
            const bStepH = b === 1 ? 0.22 : 0;
            const bx = rcx - rw / 2 + bayW * (b + 0.5);
            const bayWall = new THREE.Mesh(
              new THREE.BoxGeometry(bayW - 0.06, peakH + bStepH, rd + 0.04),
              b === 1 ? getWallMat('external-timber') : getWallMat('external-render'),
            );
            bayWall.position.set(bx, baseRoofY + 0.22 + (peakH + bStepH) / 2, rcz);
            bayWall.castShadow = true;
            const coping = new THREE.Mesh(new THREE.BoxGeometry(bayW, 0.08, rd + 0.1), trimMat);
            coping.position.set(bx, baseRoofY + 0.24 + peakH + bStepH, rcz);
            scene.add(bayWall, coping);
          }
        } else {
          const parapet = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.06, peakH, rd + 0.06), roofMat);
          parapet.position.set(rcx, baseRoofY + 0.22 + peakH / 2, rcz);
          parapet.castShadow = true;
          const cap = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.14, 0.08, rd + 0.14), trimMat);
          cap.position.set(rcx, baseRoofY + 0.24 + peakH, rcz);
          scene.add(parapet, cap);
        }
      } else if (sceneData.roofType === 'skillion') {
        const sk = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.22, rd), roofMat);
        sk.position.set(rcx, baseRoofY + 0.24 + peakH * 0.34, rcz);
        sk.rotation.x = Math.min(0.24, pitchRad * 0.65);
        sk.castShadow = true;
        scene.add(sk);
      } else {
        // Multi-face Hip Roof + Ridge Capping Beam
        const hipGeo = new THREE.ConeGeometry(Math.max(rw, rd) * 0.72, peakH, 4);
        hipGeo.rotateY(Math.PI / 4);
        hipGeo.scale(rw / Math.max(rw, rd), 1, rd / Math.max(rw, rd));
        const roofMesh = new THREE.Mesh(hipGeo, roofMat);
        roofMesh.position.set(rcx, baseRoofY + 0.24 + peakH / 2, rcz);
        roofMesh.castShadow = true;
        roofMesh.receiveShadow = true;
        scene.add(roofMesh);

        // Northern-slope 6.6 kW Monocrystalline Rooftop Solar PV Array (true modern AU NCC 7-Star detail!)
        const solarW = Math.min(4.8, rw * 0.38);
        const solarD = Math.min(2.2, rd * 0.18);
        const pv = new THREE.Mesh(new THREE.BoxGeometry(solarW, 0.06, solarD), solarPanelMat);
        pv.position.set(rcx, baseRoofY + 0.24 + peakH * 0.62, rcz - rd * 0.22);
        pv.rotation.x = -Math.min(0.36, pitchRad * 0.85);
        scene.add(pv);
      }
    }

    // TRUE 3D Carved Statutory ResCode B17 / Estate DAP Daylight Envelope Prism + 9m Overlooking Cones!
    const displayEnvelope =
      showB17Prism || isXray || report.gate1FailCount > 0 || report.gate2FailCount > 0;
    if (displayEnvelope) {
      const sideS = report.governingSideSetbackM;
      const frontS = report.governingFrontSetbackM;
      const rearS = report.governingRearSetbackM;
      const maxH = report.governingMaxHeightM;
      const envD = Math.max(4, lot.depthM - frontS - rearS);

      // Build stepped ResCode B17 cross-section shape in local X-Y plane and extrude along lot depth!
      const prof = getResCodeB17ProfilePoints(sideS, maxH);
      const halfW = lot.widthM / 2;
      const shape = new THREE.Shape();
      // Left stepped boundary rising up to maxH
      const leftPts = prof.map((p) => ({
        x: Math.min(0, -halfW + p.offsetM),
        y: p.heightM,
      }));
      // Right stepped boundary descending back to ground
      const rightPts = prof
        .toReversed()
        .map((p) => ({
          x: Math.max(0, halfW - p.offsetM),
          y: p.heightM,
        }));

      shape.moveTo(leftPts[0].x, 0);
      for (const pt of leftPts) shape.lineTo(pt.x, pt.y);
      for (const pt of rightPts) shape.lineTo(pt.x, pt.y);
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: envD, bevelEnabled: false });
      const envCol = report.readyForSubmission ? 0x0284c7 : 0xdc2626;
      const envPrism = new THREE.Mesh(
        extrudeGeo,
        new THREE.MeshPhysicalMaterial({
          color: envCol,
          transparent: true,
          opacity: isXray ? 0.14 : 0.09,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      envPrism.position.set(0, 0, wz(rearS));
      scene.add(envPrism);

      const envLines = new THREE.LineSegments(
        new THREE.EdgesGeometry(extrudeGeo, 12),
        new THREE.LineBasicMaterial({ color: envCol, transparent: true, opacity: 0.78 }),
      );
      envLines.position.set(0, 0, wz(rearS));
      scene.add(envLines);

      // 3D Overlooking 9m Sight-Line Cones from Upper Non-Front Windows
      const wallMapAll = new Map(sceneData.walls.map((w) => [w.id, w]));
      for (const op of sceneData.openings) {
        if (op.level !== 2 || op.sillMm <= 0) continue;
        const w = wallMapAll.get(op.wallId);
        if (!w) continue;
        const ox = w.x1 + (w.x2 - w.x1) * op.offsetRatio;
        const oy = w.y1 + (w.y2 - w.y1) * op.offsetRatio;
        if (lot.depthM - oy < frontS + 1.8) continue; // street face exempt
        const coneMat = new THREE.MeshBasicMaterial({
          color: op.sillMm < 1700 ? 0xdc2626 : 0x15803d,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 4.2, 7.5, 18, 1, true), coneMat);
        cone.position.set(wx(ox), 3.6, wz(oy) - 3.6);
        cone.rotation.x = Math.PI / 2.25;
        scene.add(cone);
      }
    }

    const renderFrame = () => {
      if (inWalk) {
        const w = walkRef.current;
        camera.position.set(w.x, w.y, w.z);
        const lookDist = 4.0;
        const lx = w.x + Math.sin(w.yaw) * Math.cos(w.pitch) * lookDist;
        const ly = w.y + Math.sin(w.pitch) * lookDist;
        const lz = w.z + Math.cos(w.yaw) * Math.cos(w.pitch) * lookDist;
        camera.lookAt(lx, ly, lz);
      } else {
        const o = orbitRef.current;
        const cx = o.radius * Math.sin(o.phi) * Math.sin(o.theta);
        const cy = Math.max(1.5, o.radius * Math.cos(o.phi));
        const cz = o.radius * Math.sin(o.phi) * Math.cos(o.theta);
        camera.position.set(cx, cy, cz);
        camera.lookAt(0, o.targetY, 1.0);
      }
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
      if (inWalk) {
        walkRef.current.yaw -= dx * 0.0055;
        walkRef.current.pitch = Math.max(-0.55, Math.min(0.55, walkRef.current.pitch - dy * 0.0045));
      } else {
        orbitRef.current.theta -= dx * 0.0075;
        orbitRef.current.phi = Math.max(0.14, Math.min(1.48, orbitRef.current.phi - dy * 0.0075));
      }
      renderFrame();
    };
    const onUp = () => {
      orbitRef.current.dragging = false;
    };
    const stepWalk = (forward: number, strafe: number) => {
      const w = walkRef.current;
      const fx = Math.sin(w.yaw);
      const fz = Math.cos(w.yaw);
      const rx = Math.cos(w.yaw);
      const rz = -Math.sin(w.yaw);
      w.x = Math.max(-lot.widthM / 2 + 0.5, Math.min(lot.widthM / 2 - 0.5, w.x + fx * forward + rx * strafe));
      w.z = Math.max(-lot.depthM / 2 + 0.5, Math.min(lot.depthM / 2 - 0.5, w.z + fz * forward + rz * strafe));
      renderFrame();
    };
    const onWheel = (e: WheelEvent) => {
      if (!renderActive) return;
      e.preventDefault();
      if (inWalk) {
        stepWalk(-Math.sign(e.deltaY) * 0.45, 0);
      } else {
        orbitRef.current.radius = Math.max(11, Math.min(82, orbitRef.current.radius + e.deltaY * 0.03));
        renderFrame();
      }
    };
    const onWalkKey = (e: KeyboardEvent) => {
      if (!inWalk || !renderActive) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        stepWalk(0.45, 0);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        stepWalk(-0.45, 0);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepWalk(0, -0.4);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepWalk(0, 0.4);
      }
    };

    const el = renderer.domElement;
    el.style.cursor = 'grab';
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onWalkKey);

    const ro = new ResizeObserver(() => {
      const nw = Math.max(300, container.clientWidth);
      const nh = Math.max(300, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      renderFrame();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onWalkKey);
      skyEnv?.bgTex.dispose();
      skyEnv?.envRT.dispose();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [anglePreset, dollhouseCut, lot, renderActive, renderStyle, report, sceneData, season, showB17Prism, sunHour, webglReady]);

  const handleCapturePng = () => {
    const r = rendererRef.current;
    if (!r) return;
    const url = r.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `homelab-${sceneData.typology}-${renderStyle}.png`;
    a.click();
  };

  const handlePhotorealStudioPass = async () => {
    const r = rendererRef.current;
    if (!r || photorealBusy) return;
    setPhotorealBusy(true);
    try {
      const rawUrl = r.domElement.toDataURL('image/png');
      let enhancedUrl = rawUrl;
      let providerLabel = '2× PBR ArchViz Studio Plate';

      try {
        const resp = await fetch('/api/ai-render', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageDataUrl: rawUrl,
            style: renderStyle,
            summary: `${sceneData.typology}, ${sceneData.facadePalette}, ${sceneData.roofColour} ${sceneData.roofType} roof, ${lot.state}`,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { provider?: string; imageDataUrl?: string };
          if (data.provider === 'cloud-photoreal' && data.imageDataUrl) {
            enhancedUrl = data.imageDataUrl;
            providerLabel = 'Cloud AI Photoreal Pass';
          }
        }
      } catch {
        // Local ArchViz Studio pass runs cleanly offline/without external render keys
      }

      const seasonText =
        season === 'winter-solstice'
          ? '21 Jun Winter'
          : season === 'summer-solstice'
            ? '21 Dec Summer'
            : '21 Mar Equinox';
      const sunLabel = `${seasonText} ${String(Math.floor(sunHour)).padStart(2, '0')}:${sunHour % 1 >= 0.5 ? '30' : '00'}`;

      const plateUrl = await buildPresentationPlateDataUrl(
        enhancedUrl,
        {
          projectName,
          state: lot.state,
          style: renderStyle,
          gfaSqm: report.totalGfaSqm,
          squares: report.australianSquares,
          sunLabel,
          providerLabel,
        },
        true,
      );
      setPhotorealProvider(providerLabel);
      setPhotorealModalUrl(plateUrl);
    } finally {
      setPhotorealBusy(false);
    }
  };

  const walkthroughActive = isInteriorCamera(anglePreset);

  return (
    <div className="relative flex flex-col h-full rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] overflow-hidden">
      {/* Minimal Architectural Render Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--studio-border)] bg-[var(--studio-surface)] text-xs">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['pbr-daylight', 'PBR Daylight'],
              ['golden-dusk', 'Golden Dusk'],
              ['clay-model', 'White-Card Clay'],
              ['technical-envelope', 'B17 X-Ray'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setRenderStyle(k)}
              className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition ${
                renderStyle === k
                  ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-ink)]'
                  : 'text-[var(--studio-ink-muted)] hover:bg-[var(--studio-surface-2)] hover:text-[var(--studio-ink)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="3D Camera Angle"
            value={anglePreset}
            onChange={(e) => setAnglePreset(e.target.value as CameraAnglePreset)}
            className="rounded border border-[var(--studio-border)] bg-[var(--studio-surface-2)] px-2 py-1 text-[11px] text-[var(--studio-ink)]"
          >
            <optgroup label="Exterior Cameras">
              <option value="hero-3q">Hero 3/4 Facade</option>
              <option value="street-eye">Street Eye-Level</option>
              <option value="courtyard">North Courtyard</option>
              <option value="aerial">Site Massing Aerial</option>
            </optgroup>
            <optgroup label="Interior Walkthrough (1.6m Eye)">
              <option value="interior-living">Interior · Living &amp; Kitchen</option>
              <option value="interior-gallery">Interior · Entry Gallery</option>
              <option value="interior-master">Interior · Master Suite</option>
            </optgroup>
          </select>

          <button
            type="button"
            onClick={() =>
              setAnglePreset((prev) =>
                isInteriorCamera(prev) ? 'hero-3q' : 'interior-living',
              )
            }
            title="Toggle First-Person Interior Architectural Walkthrough"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
              walkthroughActive
                ? 'border-[var(--studio-accent)] text-[var(--studio-accent)] bg-[var(--studio-surface-2)] font-medium'
                : 'border-[var(--studio-border)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
            }`}
          >
            <Eye className="w-3 h-3" />
            {walkthroughActive ? 'Exit Interior' : 'Walk Inside'}
          </button>

          <button
            type="button"
            onClick={() => setShowB17Prism((v) => !v)}
            title="Toggle 3D ResCode B17 Daylight Envelope Prism & Overlooking Cones"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
              showB17Prism
                ? 'border-[var(--studio-accent)] text-[var(--studio-accent)] bg-[var(--studio-surface-2)] font-medium'
                : 'border-[var(--studio-border)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
            }`}
          >
            <Box className="w-3 h-3" />
            B17 Prism
          </button>

          <button
            type="button"
            onClick={() => setDollhouseCut((c) => !c)}
            className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${
              dollhouseCut
                ? 'border-[var(--studio-accent)] text-[var(--studio-accent)] bg-[var(--studio-surface-2)]'
                : 'border-[var(--studio-border)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
            }`}
          >
            Cutaway
          </button>

          <button
            type="button"
            onClick={handlePhotorealStudioPass}
            disabled={photorealBusy || !webglReady}
            title="Generate high-resolution Architectural Presentation Plate locked to active camera"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--studio-ink)] text-[var(--studio-surface)] text-[11px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            {photorealBusy ? 'Rendering…' : 'ArchViz Plate'}
          </button>

          <button
            type="button"
            onClick={handleCapturePng}
            title="Download quick viewport PNG"
            aria-label="Download quick viewport PNG"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)] text-[11px] text-[var(--studio-ink)] cursor-pointer"
          >
            <Camera className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 3D WebGL Canvas */}
      <div className="relative flex-1 min-h-[400px]">
        {walkthroughActive && webglReady && (
          <div className="absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-[var(--studio-border-strong)] bg-[var(--studio-surface)]/92 backdrop-blur text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-mono text-[var(--studio-ink)]">
              <Eye className="w-3.5 h-3.5 text-[var(--studio-accent)]" />
              INTERIOR WALKTHROUGH (1.6m EYE) · Drag to look · Scroll / Arrows to step
            </span>
            <div className="flex items-center gap-1">
              {(
                [
                  ['interior-living', 'Living'],
                  ['interior-gallery', 'Gallery'],
                  ['interior-master', 'Master'],
                ] as const
              ).map(([presetKey, lbl]) => (
                <button
                  key={presetKey}
                  type="button"
                  onClick={() => setAnglePreset(presetKey)}
                  className={`px-2 py-0.5 rounded font-mono text-[10px] cursor-pointer ${
                    anglePreset === presetKey
                      ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-ink)]'
                      : 'bg-[var(--studio-surface-2)] text-[var(--studio-ink)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        )}
        {webglReady ? (
          <div
            ref={containerRef}
            className="w-full h-full min-h-[400px]"
            aria-label="Interactive Architectural 3D Studio Viewport"
          />
        ) : (
          <div className="w-full h-full min-h-[400px] flex flex-col items-center justify-center p-6 text-center bg-[var(--studio-surface-2)]">
            <p className="text-sm font-semibold text-[var(--studio-ink)]">
              Architectural 3D Fallback (WebGL Inactive)
            </p>
            <p className="text-xs text-[var(--studio-ink-muted)] mt-1 max-w-sm">
              {sceneData.storeys}-storey {sceneData.typology} · {sceneData.roofType} roof (
              {sceneData.roofColour}) · {report.totalGfaSqm} m² ({report.australianSquares} sq).
            </p>
          </div>
        )}

        {/* Australian Seasonal Sun-Path & Shadow Study Floating Bar */}
        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-surface)]/92 backdrop-blur text-[11px]">
          <div className="flex items-center gap-2">
            <Sun className="w-3.5 h-3.5 text-[var(--studio-accent)] shrink-0" />
            <select
              aria-label="Australian Solar Season"
              value={season}
              onChange={(e) => setSeason(e.target.value as SolarSeason)}
              className="bg-transparent font-mono text-[11px] text-[var(--studio-ink)] focus:outline-none"
            >
              <option value="winter-solstice">21 Jun · Winter Sun (ResCode Shadow)</option>
              <option value="equinox">21 Mar / Sep · Equinox</option>
              <option value="summer-solstice">21 Dec · Summer High Sun</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={7}
              max={18}
              step={0.5}
              value={sunHour}
              onChange={(e) => setSunHour(Number(e.target.value))}
              aria-label="Solar time of day"
              className="w-24 accent-[var(--studio-accent)]"
            />
            <span className="font-mono text-[11px] text-[var(--studio-ink)] tabular-nums w-11">
              {String(Math.floor(sunHour)).padStart(2, '0')}:{sunHour % 1 >= 0.5 ? '30' : '00'}
            </span>
          </div>
        </div>
      </div>

      {/* ArchViz Presentation Plate Lightbox Modal */}
      {photorealModalUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ArchViz Presentation Plate Preview"
        >
          <div className="w-full max-w-4xl rounded-2xl border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--studio-border)]">
              <div>
                <h3 className="text-sm font-semibold text-[var(--studio-ink)]">
                  ArchViz Presentation Plate · {photorealProvider}
                </h3>
                <p className="text-[11px] text-[var(--studio-ink-muted)] font-mono">
                  Camera-locked 1600×1060 graded studio plate ready for client & DAP submissions
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={photorealModalUrl}
                  download={`homelab-archviz-${sceneData.typology}-${renderStyle}.png`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--studio-accent)] text-[var(--studio-accent-ink)] text-xs font-semibold hover:opacity-90"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download High-Res Plate
                </a>
                <button
                  type="button"
                  onClick={() => setPhotorealModalUrl(null)}
                  aria-label="Close ArchViz plate preview"
                  className="p-1.5 rounded-lg border border-[var(--studio-border)] text-[var(--studio-ink)] hover:bg-[var(--studio-surface-2)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-3 bg-[var(--studio-surface-2)]">
              <img
                src={photorealModalUrl}
                alt="High-resolution graded architectural presentation plate"
                className="w-full h-auto rounded-lg border border-[var(--studio-border)] shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
