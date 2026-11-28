import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Box, Eye, Sun } from 'lucide-react';
import type {
  ComplianceReport,
  FacadePaletteId,
  HomeDesignModel,
  LotGeometry,
  RoofColour,
} from '../types/homeDesign';

interface Viewport3DProps {
  lot: LotGeometry;
  design: HomeDesignModel;
  report: ComplianceReport;
  renderActive: boolean;
}

type CameraPreset = 'iso' | 'front' | 'top';

const PALETTE_COLORS: Record<
  FacadePaletteId,
  { wall: number; accent: number; garage: number }
> = {
  'coastal-render': { wall: 0xe8e5de, accent: 0xc29b70, garage: 0x9ca3af },
  'melbourne-brick': { wall: 0xa6634b, accent: 0xd6d3cd, garage: 0x475569 },
  'sandstone-cedar': { wall: 0xdccbb3, accent: 0x9a643d, garage: 0x64748b },
  'contemporary-charcoal': { wall: 0x334155, accent: 0xcbd5e1, garage: 0x1e293b },
};

const ROOF_COLORS: Record<RoofColour, number> = {
  'Surfmist (Light)': 0xe2e5e2,
  'Shale Grey (Medium-Light)': 0xb3b8b5,
  'Woodland Grey (Medium-Dark)': 0x525852,
  'Monument (Dark)': 0x26292d,
};

function detectWebGlSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

export function Viewport3D({ lot, design, report, renderActive }: Viewport3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dollhouse, setDollhouse] = useState(true);
  const [sunHour, setSunHour] = useState(11);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [webglAvailable] = useState<boolean>(() => detectWebGlSupport());
  const orbitRef = useRef({ theta: 0.72, phi: 0.92, radius: 34, dragging: false, lastX: 0, lastY: 0 });

  useEffect(() => {
    if (cameraPreset === 'iso') {
      orbitRef.current.theta = 0.72;
      orbitRef.current.phi = 0.92;
      orbitRef.current.radius = Math.max(26, Math.max(lot.widthM, lot.depthM) * 1.15);
    } else if (cameraPreset === 'front') {
      orbitRef.current.theta = 0;
      orbitRef.current.phi = 1.32;
      orbitRef.current.radius = Math.max(24, lot.depthM * 0.95);
    } else {
      orbitRef.current.theta = 0.01;
      orbitRef.current.phi = 0.14;
      orbitRef.current.radius = Math.max(30, lot.depthM * 1.25);
    }
  }, [cameraPreset, lot.depthM, lot.widthM]);

  useEffect(() => {
    if (!webglAvailable || !containerRef.current) return;
    const container = containerRef.current;
    const width = Math.max(280, container.clientWidth);
    const height = Math.max(280, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'default' });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 240);

    // Ambient + Australian Solar Directional Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
    scene.add(hemi);

    const sunAngle = ((sunHour - 6) / 12) * Math.PI;
    const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
    sunLight.position.set(
      Math.cos(sunAngle) * 32,
      Math.max(10, Math.sin(sunAngle) * 34),
      -18,
    );
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 110;
    const sc = 28;
    sunLight.shadow.camera.left = -sc;
    sunLight.shadow.camera.right = sc;
    sunLight.shadow.camera.top = sc;
    sunLight.shadow.camera.bottom = -sc;
    scene.add(sunLight);

    // Ground plane / Lot Lawn
    const lotMesh = new THREE.Mesh(
      new THREE.BoxGeometry(lot.widthM, 0.25, lot.depthM),
      new THREE.MeshStandardMaterial({ color: 0x3f6239, roughness: 0.92 }),
    );
    lotMesh.position.set(0, -0.13, 0);
    lotMesh.receiveShadow = true;
    scene.add(lotMesh);

    // Street Road Strip at +Z (front)
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(lot.widthM + 8, 0.16, 4.5),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.95 }),
    );
    road.position.set(0, -0.18, lot.depthM / 2 + 2.5);
    scene.add(road);

    // Dwelling footprint coordinates centered around lot
    const fpW = Math.max(4, lot.widthM - design.sideLeftSetbackM - design.sideRightSetbackM);
    const fpD = Math.max(6, lot.depthM - design.frontSetbackM - design.rearSetbackM);
    const fpCenterX = -lot.widthM / 2 + design.sideLeftSetbackM + fpW / 2;
    const fpCenterZ = -lot.depthM / 2 + design.rearSetbackM + fpD / 2;

    // Concrete Driveway
    const driveW = Math.min(fpW, design.drivewayWidthM);
    const driveD = Math.max(1, design.frontSetbackM);
    const driveway = new THREE.Mesh(
      new THREE.BoxGeometry(driveW, 0.08, driveD + 0.4),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 }),
    );
    driveway.position.set(
      fpCenterX + fpW / 2 - driveW / 2,
      0.04,
      lot.depthM / 2 - driveD / 2,
    );
    driveway.receiveShadow = true;
    scene.add(driveway);

    // Translucent 3D Buildable Compliance Envelope Wireframe
    const envW = Math.max(2, lot.widthM - report.governingSideSetbackM * 2);
    const envD = Math.max(
      4,
      lot.depthM - report.governingFrontSetbackM - report.governingRearSetbackM,
    );
    const envH = report.governingMaxHeightM;
    const envCenterZ = -lot.depthM / 2 + report.governingRearSetbackM + envD / 2;
    const envBreached = report.gate1FailCount > 0 || report.gate2FailCount > 0;
    const envColor = envBreached ? 0xf43f5e : 0x38bdf8;

    const envBoxGeo = new THREE.BoxGeometry(envW, envH, envD);
    const envEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(envBoxGeo),
      new THREE.LineBasicMaterial({ color: envColor, transparent: true, opacity: 0.85 }),
    );
    envEdges.position.set(0, envH / 2, envCenterZ);
    scene.add(envEdges);

    const envFill = new THREE.Mesh(
      envBoxGeo,
      new THREE.MeshBasicMaterial({
        color: envColor,
        transparent: true,
        opacity: 0.055,
        depthWrite: false,
      }),
    );
    envFill.position.set(0, envH / 2, envCenterZ);
    scene.add(envFill);

    // House Materials
    const pal = PALETTE_COLORS[design.facadePalette];
    const wallMat = new THREE.MeshStandardMaterial({ color: pal.wall, roughness: 0.72 });
    const accentMat = new THREE.MeshStandardMaterial({ color: pal.accent, roughness: 0.65 });
    const garageMat = new THREE.MeshStandardMaterial({ color: pal.garage, roughness: 0.55 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.15,
      metalness: 0.3,
      transparent: true,
      opacity: 0.75,
    });
    const slabMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.85 });
    const floorTimberMat = new THREE.MeshStandardMaterial({ color: 0xc49a6c, roughness: 0.75 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: ROOF_COLORS[design.roofColour],
      roughness: 0.48,
      metalness: 0.2,
    });

    const groundH = design.ceilingHeightGroundMm / 1000;

    // Ground Concrete Waffle Slab
    const slab = new THREE.Mesh(new THREE.BoxGeometry(fpW + 0.15, 0.24, fpD + 0.15), slabMat);
    slab.position.set(fpCenterX, 0.12, fpCenterZ);
    slab.receiveShadow = true;
    slab.castShadow = true;
    scene.add(slab);

    if (dollhouse) {
      // Dollhouse Cutaway Interior View — render interior floor + perimeter & partition walls
      const interiorFloor = new THREE.Mesh(
        new THREE.BoxGeometry(fpW - 0.3, 0.06, fpD - 0.3),
        floorTimberMat,
      );
      interiorFloor.position.set(fpCenterX, 0.25, fpCenterZ);
      interiorFloor.receiveShadow = true;
      scene.add(interiorFloor);

      const cutWallH = Math.min(2.2, groundH * 0.82);
      const t = 0.22;
      const addWall = (x: number, z: number, w: number, d: number, mat: THREE.Material) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, cutWallH, d), mat);
        m.position.set(x, 0.24 + cutWallH / 2, z);
        m.castShadow = true;
        m.receiveShadow = true;
        scene.add(m);
      };

      // Outer shell walls
      addWall(fpCenterX, fpCenterZ - fpD / 2 + t / 2, fpW, t, wallMat); // Rear
      addWall(fpCenterX, fpCenterZ + fpD / 2 - t / 2, fpW, t, accentMat); // Front
      addWall(fpCenterX - fpW / 2 + t / 2, fpCenterZ, t, fpD, wallMat); // Left
      addWall(fpCenterX + fpW / 2 - t / 2, fpCenterZ, t, fpD, wallMat); // Right

      // Interior room partitions from parametric room graph
      const intMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 });
      for (const room of design.rooms.filter((r) => r.level === 1)) {
        const rx = fpCenterX - fpW / 2 + room.xM;
        const rz = fpCenterZ - fpD / 2 + room.yM;
        addWall(rx + room.widthM / 2, rz, room.widthM, 0.11, intMat);
        addWall(rx, rz + room.depthM / 2, 0.11, room.depthM, intMat);
      }

      // Garage Door Feature on front wall
      const gDoor = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(fpW * 0.55, design.garageWidthM - 0.3), cutWallH * 0.85, 0.16),
        garageMat,
      );
      gDoor.position.set(
        fpCenterX + fpW / 2 - design.garageWidthM / 2,
        0.24 + cutWallH * 0.42,
        fpCenterZ + fpD / 2 + 0.04,
      );
      scene.add(gDoor);
    } else {
      // Full Architectural Exterior Volume
      const body = new THREE.Mesh(new THREE.BoxGeometry(fpW, groundH, fpD), wallMat);
      body.position.set(fpCenterX, 0.24 + groundH / 2, fpCenterZ);
      body.castShadow = true;
      body.receiveShadow = true;
      scene.add(body);

      // Front Accent Portico & Glazing
      const porticoW = Math.max(2.2, fpW - design.garageWidthM - 0.4);
      const portico = new THREE.Mesh(
        new THREE.BoxGeometry(porticoW, groundH * 0.94, 0.45),
        accentMat,
      );
      portico.position.set(
        fpCenterX - fpW / 2 + porticoW / 2 + 0.15,
        0.24 + groundH * 0.47,
        fpCenterZ + fpD / 2 + 0.12,
      );
      portico.castShadow = true;
      scene.add(portico);

      const frontWin = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(1.4, porticoW * 0.55), 1.45, 0.12),
        glassMat,
      );
      frontWin.position.set(
        fpCenterX - fpW / 2 + porticoW / 2 + 0.15,
        0.24 + groundH * 0.55,
        fpCenterZ + fpD / 2 + 0.35,
      );
      scene.add(frontWin);

      // Garage Door
      const gDoor = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(fpW * 0.55, design.garageWidthM - 0.35), 2.15, 0.14),
        garageMat,
      );
      gDoor.position.set(
        fpCenterX + fpW / 2 - design.garageWidthM / 2,
        0.24 + 1.08,
        fpCenterZ + fpD / 2 + 0.05,
      );
      scene.add(gDoor);

      // Optional Upper Floor Volume for 2-Storey Homes
      let roofBaseY = 0.24 + groundH;
      let roofW = fpW + 0.9;
      let roofD = fpD + 0.9;
      let roofZ = fpCenterZ;

      if (design.storeys === 2) {
        const upH = design.ceilingHeightUpperMm / 1000;
        const upW = fpW * 0.86;
        const upD = fpD * 0.64;
        const upZ = fpCenterZ + fpD * 0.05;
        const upperBox = new THREE.Mesh(new THREE.BoxGeometry(upW, upH, upD), accentMat);
        upperBox.position.set(fpCenterX, roofBaseY + upH / 2, upZ);
        upperBox.castShadow = true;
        upperBox.receiveShadow = true;
        scene.add(upperBox);

        const upWin = new THREE.Mesh(new THREE.BoxGeometry(upW * 0.55, 1.3, 0.12), glassMat);
        upWin.position.set(fpCenterX, roofBaseY + upH * 0.55, upZ + upD / 2 + 0.04);
        scene.add(upWin);

        roofBaseY += upH;
        roofW = upW + 0.9;
        roofD = upD + 0.9;
        roofZ = upZ;
      }

      // Roof Geometry
      const pitchRad = (design.roofPitchDeg * Math.PI) / 180;
      const roofPeakH =
        design.roofType === 'flat-parapet'
          ? 0.45
          : Math.max(0.8, Math.min(3.4, (roofW / 2) * Math.tan(pitchRad)));

      if (design.roofType === 'flat-parapet') {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(roofW, roofPeakH, roofD), roofMat);
        parapet.position.set(fpCenterX, roofBaseY + roofPeakH / 2, roofZ);
        parapet.castShadow = true;
        scene.add(parapet);
      } else {
        const hipGeo = new THREE.ConeGeometry(Math.max(roofW, roofD) * 0.72, roofPeakH, 4);
        hipGeo.rotateY(Math.PI / 4);
        hipGeo.scale(roofW / Math.max(roofW, roofD), 1, roofD / Math.max(roofW, roofD));
        const roof = new THREE.Mesh(hipGeo, roofMat);
        roof.position.set(fpCenterX, roofBaseY + roofPeakH / 2, roofZ);
        roof.castShadow = true;
        scene.add(roof);
      }
    }

    const updateCameraAndRender = () => {
      const o = orbitRef.current;
      const x = o.radius * Math.sin(o.phi) * Math.sin(o.theta);
      const y = Math.max(2.5, o.radius * Math.cos(o.phi));
      const z = o.radius * Math.sin(o.phi) * Math.cos(o.theta);
      camera.position.set(x, y, z);
      camera.lookAt(0, 2.2, 0);
      renderer.render(scene, camera);
    };

    updateCameraAndRender();

    const onPointerDown = (e: PointerEvent) => {
      orbitRef.current.dragging = true;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!orbitRef.current.dragging || !renderActive) return;
      const dx = e.clientX - orbitRef.current.lastX;
      const dy = e.clientY - orbitRef.current.lastY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.theta -= dx * 0.008;
      orbitRef.current.phi = Math.max(0.14, Math.min(1.42, orbitRef.current.phi - dy * 0.008));
      updateCameraAndRender();
    };
    const onPointerUp = () => {
      orbitRef.current.dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      if (!renderActive) return;
      e.preventDefault();
      orbitRef.current.radius = Math.max(14, Math.min(72, orbitRef.current.radius + e.deltaY * 0.02));
      updateCameraAndRender();
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => {
      if (!containerRef.current) return;
      const nw = Math.max(260, containerRef.current.clientWidth);
      const nh = Math.max(260, containerRef.current.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      if (renderActive) updateCameraAndRender();
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
    };
  }, [cameraPreset, design, dollhouse, lot, renderActive, report, sunHour, webglAvailable]);

  return (
    <div className="flex flex-col h-full rounded-xl border border-slate-800 bg-[#0b1220] overflow-hidden">
      {/* Top 3D Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/90 bg-[#0e1523] text-xs">
        <div className="flex items-center gap-2">
          <Box className="w-3.5 h-3.5 text-sky-400" />
          <span className="font-mono font-semibold text-sky-400">3D STUDIO</span>
          <button
            type="button"
            onClick={() => setDollhouse((d) => !d)}
            className={`px-2 py-0.5 rounded border text-xs cursor-pointer flex items-center gap-1 ${
              dollhouse
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                : 'border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            <Eye className="w-3 h-3" />
            {dollhouse ? 'Dollhouse' : 'Exterior'}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {(['iso', 'front', 'top'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setCameraPreset(preset)}
              className={`px-2 py-0.5 rounded text-xs capitalize cursor-pointer ${
                cameraPreset === preset
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {preset}
            </button>
          ))}
          <label className="hidden sm:flex items-center gap-1 pl-2 border-l border-slate-700 text-slate-400">
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <input
              type="range"
              min={8}
              max={17}
              step={1}
              value={sunHour}
              onChange={(e) => setSunHour(parseInt(e.target.value, 10))}
              aria-label="Solar time of day"
              className="w-14 accent-amber-400"
            />
            <span className="font-mono tabular-nums">{sunHour}:00</span>
          </label>
        </div>
      </div>

      {/* WebGL Canvas or Crisp Isometric Fallback */}
      <div className="relative flex-1 min-h-[340px]">
        {webglAvailable ? (
          <div ref={containerRef} className="w-full h-full min-h-[340px] cursor-grab active:cursor-grabbing" />
        ) : (
          <div className="w-full h-full min-h-[340px] flex flex-col items-center justify-center p-4 text-center bg-[#0b1220]">
            <svg viewBox="0 0 320 220" className="w-full max-w-[320px] h-[200px]" role="img" aria-label="3D Envelope Fallback">
              <polygon points="160,30 290,105 160,185 30,110" fill="rgba(63,98,57,0.35)" stroke="#64748b" strokeWidth="1.5" />
              <polygon
                points="160,55 255,110 160,165 65,110"
                fill="none"
                stroke={report.readyForSubmission ? '#38bdf8' : '#f43f5e'}
                strokeWidth="1.4"
                strokeDasharray="4 3"
              />
              <polygon points="90,115 160,155 230,115 230,85 160,125 90,85" fill="#1e293b" stroke="#f8fafc" strokeWidth="1.5" />
              <polygon points="160,52 232,85 160,125 88,85" fill="#475569" stroke="#cbd5e1" strokeWidth="1.4" />
            </svg>
            <p className="text-xs text-slate-400">
              Lightweight 3D envelope preview active (WebGL unavailable in this browser context).
            </p>
          </div>
        )}

        {/* Floating Envelope HUD */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-mono border backdrop-blur ${
              report.readyForSubmission
                ? 'bg-emerald-950/75 border-emerald-500/50 text-emerald-300'
                : 'bg-rose-950/80 border-rose-500/60 text-rose-200'
            }`}
          >
            {report.readyForSubmission ? 'INSIDE LEGAL ENVELOPE' : 'ENVELOPE / CODE ALERT'}
          </span>
          <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-slate-900/80 border border-slate-700 text-slate-300">
            Ht {report.estimatedHeightM}m / Max {report.governingMaxHeightM}m
          </span>
        </div>
      </div>

      {/* Footer Info */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-slate-800/90 bg-[#0e1523] text-xs text-slate-400 font-mono">
        <span>Drag to orbit · Scroll to zoom · {design.roofColour}</span>
        <span>{renderActive ? 'GPU Active' : 'Paused (OS Background)'}</span>
      </div>
    </div>
  );
}
