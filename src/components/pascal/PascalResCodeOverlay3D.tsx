'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { getResCodeB17ProfilePoints } from '../../engines/cad/spatialBimEngine';
import type { ArchitecturalScene } from '../../types/architecture';
import type { ComplianceReport, LotGeometry } from '../../types/homeDesign';

interface PascalResCodeOverlay3DProps {
  lot: LotGeometry;
  report: ComplianceReport;
  sceneData: ArchitecturalScene;
  showB17Prism: boolean;
}

function makeLoopLineGeometry(points: Array<[number, number, number]>): THREE.BufferGeometry {
  const flat: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    flat.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
  return geo;
}

/**
 * Mounted inside `@pascal-app/editor`'s `viewerSceneSlot` (React Three Fiber).
 * Draws Australian statutory geometry directly inside Pascal's live 3D scene:
 * - Lot Title Boundary
 * - Governing Estate / State Setback Cage
 * - Rear Drainage / Sewer Easement plane
 * - Carved 3D ResCode B17 / Daylight Envelope Prism (colour-coded PASS vs FAIL)
 */
export function PascalResCodeOverlay3D({
  lot,
  report,
  sceneData,
  showB17Prism,
}: PascalResCodeOverlay3DProps) {
  const hasViolation = report.gate1FailCount > 0 || report.gate2FailCount > 0;
  const displayEnvelope = showB17Prism || hasViolation;

  const halfW = lot.widthM / 2;
  const halfD = lot.depthM / 2;
  const sideS = report.governingSideSetbackM;
  const frontS = report.governingFrontSetbackM;
  const rearS = report.governingRearSetbackM;
  const maxH = report.governingMaxHeightM;

  const lotOutlineGeo = useMemo(
    () =>
      makeLoopLineGeometry([
        [-halfW, 0.04, -halfD],
        [halfW, 0.04, -halfD],
        [halfW, 0.04, halfD],
        [-halfW, 0.04, halfD],
      ]),
    [halfW, halfD],
  );

  const setbackOutlineGeo = useMemo(() => {
    const xL = -halfW + sideS;
    const xR = halfW - sideS;
    const zRear = -halfD + rearS;
    const zFront = halfD - frontS;
    return makeLoopLineGeometry([
      [xL, 0.06, zRear],
      [xR, 0.06, zRear],
      [xR, 0.06, zFront],
      [xL, 0.06, zFront],
    ]);
  }, [halfW, halfD, sideS, rearS, frontS]);

  const { prismGeo, prismEdgesGeo, prismZStart } = useMemo(() => {
    const envD = Math.max(4, lot.depthM - frontS - rearS);
    const prof = getResCodeB17ProfilePoints(sideS, maxH);
    const shape = new THREE.Shape();
    const leftPts = prof.map((p) => ({
      x: Math.min(0, -halfW + p.offsetM),
      y: p.heightM,
    }));
    const rightPts = prof.toReversed().map((p) => ({
      x: Math.max(0, halfW - p.offsetM),
      y: p.heightM,
    }));

    shape.moveTo(leftPts[0].x, 0);
    for (const pt of leftPts) shape.lineTo(pt.x, pt.y);
    for (const pt of rightPts) shape.lineTo(pt.x, pt.y);
    shape.lineTo(rightPts[rightPts.length - 1].x, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: envD, bevelEnabled: false });
    const edges = new THREE.EdgesGeometry(geo);
    return {
      prismGeo: geo,
      prismEdgesGeo: edges,
      prismZStart: -halfD + rearS,
    };
  }, [lot.depthM, frontS, rearS, sideS, maxH, halfW, halfD]);

  useEffect(() => {
    return () => {
      lotOutlineGeo.dispose();
      setbackOutlineGeo.dispose();
      prismGeo.dispose();
      prismEdgesGeo.dispose();
    };
  }, [lotOutlineGeo, setbackOutlineGeo, prismGeo, prismEdgesGeo]);

  const envelopeColor = hasViolation ? '#dc2626' : '#1f6e49';
  const setbackColor = hasViolation ? '#dc2626' : '#c2512d';

  return (
    <group name="homelab-australian-statutory-overlay">
      {/* Lot Title Boundary */}
      <lineSegments geometry={lotOutlineGeo}>
        <lineBasicMaterial color="#18181b" />
      </lineSegments>

      {/* Governing Setback Envelope */}
      <lineSegments geometry={setbackOutlineGeo}>
        <lineBasicMaterial color={setbackColor} />
      </lineSegments>

      {/* Rear Drainage / Sewer Easement Plane */}
      {lot.rearEasementM > 0 && (
        <mesh
          position={[0, 0.03, -halfD + lot.rearEasementM / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[lot.widthM - 0.1, lot.rearEasementM]} />
          <meshBasicMaterial
            color="#d97706"
            opacity={0.18}
            side={THREE.DoubleSide}
            transparent
          />
        </mesh>
      )}

      {/* 3D Carved ResCode B17 / Estate Daylight Envelope Prism */}
      {displayEnvelope && (
        <group position={[0, 0.02, prismZStart]}>
          <mesh geometry={prismGeo}>
            <meshBasicMaterial
              color={envelopeColor}
              depthWrite={false}
              opacity={hasViolation ? 0.14 : 0.08}
              side={THREE.DoubleSide}
              transparent
            />
          </mesh>
          <lineSegments geometry={prismEdgesGeo}>
            <lineBasicMaterial
              color={envelopeColor}
              opacity={0.75}
              transparent
            />
          </lineSegments>
        </group>
      )}

      {/* Upper-Floor 9 m Overlooking Verification Ring (when 2-storey & B17 active) */}
      {displayEnvelope && sceneData.storeys === 2 && (
        <mesh position={[0, 4.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[8.85, 9.0, 48]} />
          <meshBasicMaterial
            color="#2563eb"
            depthWrite={false}
            opacity={0.28}
            side={THREE.DoubleSide}
            transparent
          />
        </mesh>
      )}
    </group>
  );
}
