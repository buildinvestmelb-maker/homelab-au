import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CURRENT_PROTOCOL_VERSION,
  PACKAGE_NAME,
  PACKAGE_VERSION,
  applyProjectPatch,
  createOsInitMessage,
  createOsPatchRejectedMessage,
  createOsProjectSyncMessage,
  getGoldenBaysideProject,
  getGoldenWoodleaProject,
  projectV2ToV1,
  validateChildToHostMessage,
  type OsPatchRejectedMessageV2,
  type ProjectV2,
} from '@development-awareness/lab-contract';
import { resetOriginGuardForTests } from '../src/bridge/originGuard';
import {
  APP_ID,
  buildHomeDesignPatchMessage,
  formatPatchRejectedNotice,
  parseInboundHostMessage,
} from '../src/bridge/protocol';
import { useOSBridge } from '../src/bridge/useOSBridge';
import { ACTIVE_TRADING_ESTATES } from '../src/data/tradingEstates';
import { buildArchitecturalPreset } from '../src/engines/cad/architecturalPresets';
import {
  createInitialDesignForEstate,
  evaluateDualGateCompliance,
} from '../src/engines/compliance/dualGateEngine';
import type { ComplianceReport, HomeDesignModel, LotGeometry } from '../src/types/homeDesign';

const DESKTOP_ORIGIN = 'https://www.developmentawareness.com';
const EXPECTED_BUNDLE_SHA256 =
  '85f0d97aadaaf940e4df816254345c736f03b10ff4609bba18c10393c5043680';

function makeLot(): LotGeometry {
  return {
    widthM: 14,
    depthM: 32,
    frontageType: 'standard',
    orientationDeg: 0,
    state: 'VIC',
    lga: 'City of Melton',
    address: 'Lot 4218, Woodlea Estate, Aintree VIC 3336',
    parcelId: 'LOT4218\\PS842119',
    lat: -37.717,
    lng: 144.664,
    slopePct: 1,
    balRating: 'BAL-LOW',
    rearEasementM: 2,
    sideEasementM: 0,
  };
}

describe('Home.lab @development-awareness/lab-contract v2 compliance (DA-17)', () => {
  const originalParentDescriptor = Object.getOwnPropertyDescriptor(window, 'parent');
  const originalReferrerDescriptor = Object.getOwnPropertyDescriptor(document, 'referrer');
  const actEnv = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  let prevActEnv: boolean | undefined;

  beforeEach(() => {
    prevActEnv = actEnv.IS_REACT_ACT_ENVIRONMENT;
    actEnv.IS_REACT_ACT_ENVIRONMENT = true;
    resetOriginGuardForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    actEnv.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    resetOriginGuardForTests();
    if (originalParentDescriptor) {
      Object.defineProperty(window, 'parent', originalParentDescriptor);
    }
    if (originalReferrerDescriptor) {
      Object.defineProperty(document, 'referrer', originalReferrerDescriptor);
    }
  });

  it('verifies vendored lab-contract SHA-256 manifest, pinned bundle hash, and drift detection', () => {
    const vendorDir = path.resolve(process.cwd(), 'vendor/lab-contract');
    const manifestPath = path.join(vendorDir, 'manifest.sha256.json');
    const scriptPath = path.join(vendorDir, 'scripts/verify-manifest.mjs');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      packageVersion: string;
      bundleSha256: string;
    };

    const check = spawnSync(process.execPath, [scriptPath, '--check'], { encoding: 'utf8' });
    expect(check.status).toBe(0);
    expect(check.stdout).toContain('Contract manifest verified');
    expect(PACKAGE_NAME).toBe('@development-awareness/lab-contract');
    expect(PACKAGE_VERSION).toBe('2.0.0');
    expect(manifest.packageVersion).toBe('2.0.0');
    expect(manifest.bundleSha256).toBe(EXPECTED_BUNDLE_SHA256);

    // Drift detection fails non-zero if any vendored file is tampered with
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'homelab-contract-drift-'));
    try {
      fs.cpSync(vendorDir, tmpDir, { recursive: true });
      fs.appendFileSync(path.join(tmpDir, 'src/constants.js'), '\n// drift\n', 'utf8');
      const driftCheck = spawnSync(
        process.execPath,
        [path.join(tmpDir, 'scripts/verify-manifest.mjs'), '--check'],
        { encoding: 'utf8' },
      );
      expect(driftCheck.status).toBe(1);
      expect(driftCheck.stderr).toContain('Modified vendored file: src/constants.js');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Live Bug 1 regression: emits zero PROJECT_PATCH on mount, proactive 1.0 OS_INIT, 2.0 OS_INIT, and OS_PROJECT_SYNC', async () => {
    vi.useFakeTimers();
    const posted: Array<{ msg: Record<string, unknown>; targetOrigin: string }> = [];
    const mockParent = {
      postMessage: (msg: Record<string, unknown>, targetOrigin: string) => {
        posted.push({ msg, targetOrigin });
      },
    } as unknown as Window;

    Object.defineProperty(window, 'parent', { configurable: true, value: mockParent });
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      value: `${DESKTOP_ORIGIN}/computer`,
    });

    const estate = ACTIVE_TRADING_ESTATES[0];
    const lot = makeLot();
    const scene = buildArchitecturalPreset('pavilion-4bed', lot, estate);
    const design = createInitialDesignForEstate(estate, lot);
    const report = evaluateDualGateCompliance(lot, estate, design);
    const inboundProjects: ProjectV2[] = [];

    function Harness({
      currentLot,
      currentDesign,
      currentReport,
      currentScene,
      editSeq,
    }: {
      currentLot: LotGeometry;
      currentDesign: HomeDesignModel;
      currentReport: ComplianceReport;
      currentScene: typeof scene;
      editSeq: number;
    }) {
      useOSBridge({
        lot: currentLot,
        design: currentDesign,
        report: currentReport,
        scene: currentScene,
        userDesignEditSeq: editSeq,
        onInboundProject: (project) => inboundProjects.push(project),
        onRenderStateChange: () => {},
        onBridgeModeChange: () => {},
      });
      return null;
    }

    const hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    const root = createRoot(hostEl);

    try {
      // Mount with no user edit (editSeq = 0)
      await act(async () => {
        root.render(
          React.createElement(Harness, {
            currentLot: lot,
            currentDesign: design,
            currentReport: report,
            currentScene: scene,
            editSeq: 0,
          }),
        );
        vi.advanceTimersByTime(3_000);
      });

      expect(posted.filter((p) => p.msg.type === 'APP_READY')).toHaveLength(1);
      expect(posted[0].msg).toEqual({
        protocolVersion: '2.0',
        type: 'APP_READY',
        appId: 'homelab-au',
        appVersion: '5.0.0',
      });
      expect(posted.filter((p) => p.msg.type === 'PROJECT_PATCH')).toHaveLength(0);

      // Receive proactive 1.0 OS_INIT (5-storey Bayside project) then canonical 2.0 OS_INIT
      const bayside = getGoldenBaysideProject();
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP_ORIGIN,
            source: mockParent,
            data: {
              protocolVersion: '1.0',
              type: 'OS_INIT',
              appId: APP_ID,
              windowId: 'W-02',
              active: true,
              theme: 'dark',
              project: projectV2ToV1(bayside),
            },
          }),
        );
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP_ORIGIN,
            source: mockParent,
            data: createOsInitMessage({
              appId: APP_ID,
              windowId: 'W-02',
              active: true,
              theme: 'dark',
              project: bayside,
            }),
          }),
        );
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP_ORIGIN,
            source: mockParent,
            data: createOsProjectSyncMessage({
              sourceAppId: 'feasolab-au',
              project: {
                ...bayside,
                identity: { ...bayside.identity, revision: 2 },
                feasibility: { ...bayside.feasibility, buildCostPerSqmAud: 5450 },
              },
            }),
          }),
        );
        vi.advanceTimersByTime(3_000);
      });

      expect(inboundProjects).toHaveLength(3);
      expect(inboundProjects[1].design.storeys).toBe(6);
      expect(inboundProjects[1].design.gfaSqm).toBe(4480);
      expect(posted.filter((p) => p.msg.type === 'PROJECT_PATCH')).toHaveLength(0);
    } finally {
      await act(async () => {
        root.unmount();
      });
      hostEl.remove();
    }
  });

  it('sends design-only v2 PROJECT_PATCH after user edit, honours own-app commit ack without optimistic advance, and retries stale_revision at most once', async () => {
    vi.useFakeTimers();
    const posted: Array<{ msg: Record<string, unknown>; targetOrigin: string }> = [];
    const mockParent = {
      postMessage: (msg: Record<string, unknown>, targetOrigin: string) => {
        posted.push({ msg, targetOrigin });
      },
    } as unknown as Window;

    Object.defineProperty(window, 'parent', { configurable: true, value: mockParent });
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      value: `${DESKTOP_ORIGIN}/computer`,
    });

    const estate = ACTIVE_TRADING_ESTATES[0];
    const lot = makeLot();
    const scene1 = buildArchitecturalPreset('pavilion-4bed', lot, estate);
    const design1 = createInitialDesignForEstate(estate, lot);
    const report1 = evaluateDualGateCompliance(lot, estate, design1);

    const scene2 = buildArchitecturalPreset('narrow-courtyard-2st', { ...lot, widthM: 12.5 }, estate);
    const design2: HomeDesignModel = { ...design1, storeys: 2 };
    const report2 = evaluateDualGateCompliance({ ...lot, widthM: 12.5 }, estate, design2);

    const onInboundProject = vi.fn();
    const onPatchRejected = vi.fn<(r: OsPatchRejectedMessageV2) => void>();
    const onAuthSignOut = vi.fn();

    function Harness({
      currentDesign,
      currentReport,
      currentScene,
      editSeq,
    }: {
      currentDesign: HomeDesignModel;
      currentReport: ComplianceReport;
      currentScene: typeof scene1;
      editSeq: number;
    }) {
      useOSBridge({
        lot,
        design: currentDesign,
        report: currentReport,
        scene: currentScene,
        userDesignEditSeq: editSeq,
        onInboundProject,
        onRenderStateChange: () => {},
        onBridgeModeChange: () => {},
        onPatchRejected,
        onAuthSignOut,
      });
      return null;
    }

    const hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    const root = createRoot(hostEl);

    try {
      await act(async () => {
        root.render(
          React.createElement(Harness, {
            currentDesign: design1,
            currentReport: report1,
            currentScene: scene1,
            editSeq: 0,
          }),
        );
      });

      const woodlea = getGoldenWoodleaProject();
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP_ORIGIN,
            source: mockParent,
            data: createOsInitMessage({
              appId: APP_ID,
              windowId: 'W-02',
              active: true,
              theme: 'dark',
              project: woodlea,
            }),
          }),
        );
      });
      onInboundProject.mockClear();

      // User switches typology (editSeq: 1) -> sends design-only patch with baseRevision: 1
      await act(async () => {
        root.render(
          React.createElement(Harness, {
            currentDesign: design2,
            currentReport: report2,
            currentScene: scene2,
            editSeq: 1,
          }),
        );
      });
      await act(async () => {
        vi.advanceTimersByTime(350);
      });

      const patches1 = posted.filter((p) => p.msg.type === 'PROJECT_PATCH');
      expect(patches1).toHaveLength(1);
      const patchMsg1 = patches1[0].msg;
      expect(patchMsg1.protocolVersion).toBe(CURRENT_PROTOCOL_VERSION);
      expect(patchMsg1.projectId).toBe(woodlea.identity.id);
      expect(patchMsg1.baseRevision).toBe(1);
      expect(validateChildToHostMessage(patchMsg1, { senderId: APP_ID }).ok).toBe(true);

      const patchBody = patchMsg1.patch as Record<string, unknown>;
      expect(Object.keys(patchBody).toSorted()).toEqual(['design', 'provenance']);
      expect((patchBody.design as Record<string, unknown>).storeys).toBe(2);
      expect((patchBody.design as Record<string, unknown>).chosenOption).toBe('narrow-courtyard-2st');

      const applied = applyProjectPatch(woodlea, patchBody, APP_ID, {
        baseRevision: 1,
        nowIso: '2026-12-02T00:00:00.000Z',
      });
      expect(applied.ok).toBe(true);
      if (!applied.ok) return;
      expect(applied.revision).toBe(2);
      expect(applied.project.site).toEqual(woodlea.site);
      expect(applied.project.feasibility).toEqual(woodlea.feasibility);
      expect(applied.project.identity.name).toBe(woodlea.identity.name);

      // Desktop sends commit ack (OS_PROJECT_SYNC with sourceAppId === homelab-au, revision: 2)
      // Must update known revision ONLY — no rehydration, no notice, no echo patch.
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP_ORIGIN,
            source: mockParent,
            data: createOsProjectSyncMessage({
              sourceAppId: APP_ID,
              project: applied.project,
              revision: 2,
            }),
          }),
        );
      });
      await act(async () => {
        vi.advanceTimersByTime(500);
      });
      expect(onInboundProject).not.toHaveBeenCalled();
      expect(onPatchRejected).not.toHaveBeenCalled();
      expect(posted.filter((p) => p.msg.type === 'PROJECT_PATCH')).toHaveLength(1);

      // Second user edit (editSeq: 2) sends baseRevision: 2 (from commit ack, NOT optimistic guess)
      await act(async () => {
        root.render(
          React.createElement(Harness, {
            currentDesign: { ...design2, carSpaces: 1 },
            currentReport: report2,
            currentScene: scene2,
            editSeq: 2,
          }),
        );
      });
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      const patches2 = posted.filter((p) => p.msg.type === 'PROJECT_PATCH');
      expect(patches2).toHaveLength(2);
      expect(patches2[1].msg.baseRevision).toBe(2);

      // Simulate stale_revision -> retries strictly ONCE with revision: 4
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP_ORIGIN,
            source: mockParent,
            data: createOsPatchRejectedMessage({
              projectId: woodlea.identity.id,
              revision: 4,
              reason: 'stale_revision',
              rejectedPaths: ['identity.revision'],
            }),
          }),
        );
      });
      const patchesAfterRetry = posted.filter((p) => p.msg.type === 'PROJECT_PATCH');
      expect(patchesAfterRetry).toHaveLength(3);
      expect(patchesAfterRetry[2].msg.baseRevision).toBe(4);
      expect(onPatchRejected).not.toHaveBeenCalled();

      // Second stale_revision in a row must NOT retry again; surfaces notice instead
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP_ORIGIN,
            source: mockParent,
            data: createOsPatchRejectedMessage({
              projectId: woodlea.identity.id,
              revision: 5,
              reason: 'stale_revision',
              rejectedPaths: ['identity.revision'],
            }),
          }),
        );
      });
      expect(posted.filter((p) => p.msg.type === 'PROJECT_PATCH')).toHaveLength(3);
      expect(onPatchRejected).toHaveBeenCalledTimes(1);

      // unauthorised_section must NEVER retry and surfaces plain-English notice
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP_ORIGIN,
            source: mockParent,
            data: createOsPatchRejectedMessage({
              projectId: woodlea.identity.id,
              revision: 5,
              reason: 'unauthorised_section',
              rejectedPaths: ['feasibility'],
            }),
          }),
        );
      });
      expect(posted.filter((p) => p.msg.type === 'PROJECT_PATCH')).toHaveLength(3);
      expect(onPatchRejected).toHaveBeenCalledTimes(2);
      const notice = formatPatchRejectedNotice(onPatchRejected.mock.calls[1][0]);
      expect(notice).toMatch(/design section/i);
      expect(notice.includes('!')).toBe(false);

      // OS_AUTH_SIGN_OUT triggers sign-out callback cleanly
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP_ORIGIN,
            source: mockParent,
            data: { protocolVersion: '2.0', type: 'OS_AUTH_SIGN_OUT', appId: APP_ID },
          }),
        );
      });
      expect(onAuthSignOut).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => {
        root.unmount();
      });
      hostEl.remove();
    }
  });

  it('drops unsupported protocol versions with exact error log, handles 2.1 additive fields, and stays silent standalone', async () => {
    const errors: string[] = [];
    const logger = { error: (line: string) => errors.push(line) };
    for (const bad of ['3.0', '0.9', 'v2-beta']) {
      const res = parseInboundHostMessage(
        { protocolVersion: bad, type: 'OS_THEME_SYNC', theme: 'light' },
        DESKTOP_ORIGIN,
        logger,
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.reason).toBe('unsupported_protocol_version');
        expect(res.logLine).toContain('supported=2.x,1.x');
        expect(res.logLine).toContain('app=homelab-au');
      }
    }
    expect(errors).toHaveLength(3);

    // 2.1 additive fields accepted
    const woodlea = getGoldenWoodleaProject();
    const additiveRes = parseInboundHostMessage(
      {
        ...createOsInitMessage({
          appId: APP_ID,
          windowId: 'W-02',
          active: true,
          theme: 'light',
          project: woodlea,
        }),
        protocolVersion: '2.1',
        extraDesktopFlag: true,
      },
      DESKTOP_ORIGIN,
      logger,
    );
    expect(additiveRes.ok).toBe(true);

    // Build patch helper produces strictly valid design-only message
    const estate = ACTIVE_TRADING_ESTATES[0];
    const lot = makeLot();
    const design = createInitialDesignForEstate(estate, lot);
    const report = evaluateDualGateCompliance(lot, estate, design);
    const built = buildHomeDesignPatchMessage({
      projectId: woodlea.identity.id,
      design,
      report,
      baseRevision: 1,
    });
    expect(built).not.toBeNull();
    expect(built?.protocolVersion).toBe('2.0');

    // Standalone mode (window.parent === window): zero bridge traffic, embedded = false
    Object.defineProperty(window, 'parent', { configurable: true, value: window });
    const bridgeModes: boolean[] = [];
    function StandaloneHarness() {
      useOSBridge({
        lot,
        design,
        report,
        userDesignEditSeq: 1,
        onInboundProject: () => {},
        onRenderStateChange: () => {},
        onBridgeModeChange: (embedded) => bridgeModes.push(embedded),
      });
      return null;
    }
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(React.createElement(StandaloneHarness));
    });
    expect(bridgeModes).toEqual([false]);
    await act(async () => {
      root.unmount();
    });
    el.remove();
  });
});
