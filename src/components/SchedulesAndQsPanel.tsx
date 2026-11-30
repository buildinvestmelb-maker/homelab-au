import type { ArchitecturalScene, SceneMetricsSummary } from '../types/architecture';

interface SchedulesAndQsPanelProps {
  scene: ArchitecturalScene;
  metrics: SceneMetricsSummary;
}

export function SchedulesAndQsPanel({ scene, metrics }: SchedulesAndQsPanelProps) {
  const doors = scene.openings.filter((o) => o.sillMm === 0 && o.kind !== 'alfresco-stacker');
  const windows = scene.openings.filter((o) => o.sillMm > 0 || o.kind === 'alfresco-stacker');

  return (
    <div className="space-y-5">
      {/* Elemental Quantity Surveyor (QS) Cost Summary */}
      <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--studio-border)] pb-2.5">
          <div>
            <h3 className="font-display text-sm font-bold text-[var(--studio-ink)]">
              Elemental Quantity Surveyor (QS) Cost Estimate
            </h3>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              Measured live from drawn wall linear metres ({metrics.externalWallLengthM} m ext ·{' '}
              {metrics.partyFireWallLengthM} m FRL60 party), glazing ({metrics.totalGlazingSqm} m²),
              and slab footprint.
            </p>
          </div>
          <div className="text-right font-mono">
            <div className="text-base font-bold text-[var(--studio-ink)] tabular-nums">
              AUD ${metrics.totalQsCostAud.toLocaleString('en-AU')}
            </div>
            <div className="text-[11px] text-[var(--studio-ink-muted)] tabular-nums">
              ~${Math.round(metrics.totalQsCostAud / Math.max(1, metrics.totalGfaSqm)).toLocaleString('en-AU')} / m² GFA
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--studio-border)] text-[var(--studio-ink-muted)] font-mono text-[11px]">
                <th className="py-2 pr-3">Building Element</th>
                <th className="py-2 px-3">Measured Qty</th>
                <th className="py-2 px-3">Benchmark Rate</th>
                <th className="py-2 pl-3 text-right">Subtotal (AUD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--studio-border)]">
              {metrics.qsBreakdown.map((row) => (
                <tr key={row.element}>
                  <td className="py-2 pr-3 font-medium text-[var(--studio-ink)]">{row.element}</td>
                  <td className="py-2 px-3 font-mono text-[var(--studio-ink-muted)]">{row.quantity}</td>
                  <td className="py-2 px-3 font-mono text-[var(--studio-ink-muted)]">{row.rateAud}</td>
                  <td className="py-2 pl-3 font-mono text-right text-[var(--studio-ink)] tabular-nums">
                    ${row.subtotalAud.toLocaleString('en-AU')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Working Drawing Door & Window Schedules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Door Schedule */}
        <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[var(--studio-ink)]">
              Door Schedule ({doors.length})
            </h3>
            <span className="text-[11px] font-mono text-[var(--studio-ink-muted)]">
              NCC Part H8 Min 820 mm Clear
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--studio-border)] text-[var(--studio-ink-muted)] font-mono text-[11px]">
                  <th className="py-1.5 pr-2">Tag</th>
                  <th className="py-1.5 px-2">Lvl</th>
                  <th className="py-1.5 px-2">Type</th>
                  <th className="py-1.5 px-2">Size</th>
                  <th className="py-1.5 pl-2 text-right">Clear</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--studio-border)] font-mono">
                {doors.map((d) => {
                  const ok = d.kind === 'garage-door' || d.level === 2 || d.clearOpeningMm >= 820;
                  return (
                    <tr key={d.id}>
                      <td className="py-1.5 pr-2 font-semibold text-[var(--studio-ink)]">{d.tag}</td>
                      <td className="py-1.5 px-2 text-[var(--studio-ink-muted)]">L{d.level}</td>
                      <td className="py-1.5 px-2 font-sans text-[var(--studio-ink)]">{d.kind}</td>
                      <td className="py-1.5 px-2 text-[var(--studio-ink-muted)]">
                        {d.widthMm}×{d.heightMm}
                      </td>
                      <td
                        className="py-1.5 pl-2 text-right font-semibold"
                        style={{ color: ok ? 'var(--studio-ok)' : 'var(--studio-err)' }}
                      >
                        {d.clearOpeningMm} mm
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Window & Glazing Schedule */}
        <div className="rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[var(--studio-ink)]">
              Window &amp; Overlooking Schedule ({windows.length})
            </h3>
            <span className="text-[11px] font-mono text-[var(--studio-ink-muted)]">
              Light {metrics.habitableGlazingPct}% · Vent {metrics.ventilationOpenablePct}%
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--studio-border)] text-[var(--studio-ink-muted)] font-mono text-[11px]">
                  <th className="py-1.5 pr-2">Tag</th>
                  <th className="py-1.5 px-2">Lvl</th>
                  <th className="py-1.5 px-2">Size (mm)</th>
                  <th className="py-1.5 px-2">Sill</th>
                  <th className="py-1.5 pl-2 text-right">Glazing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--studio-border)] font-mono">
                {windows.map((w) => (
                  <tr key={w.id}>
                    <td className="py-1.5 pr-2 font-semibold text-[var(--studio-ink)]">{w.tag}</td>
                    <td className="py-1.5 px-2 text-[var(--studio-ink-muted)]">L{w.level}</td>
                    <td className="py-1.5 px-2 text-[var(--studio-ink)]">
                      {w.widthMm}×{w.heightMm}
                    </td>
                    <td className="py-1.5 px-2 text-[var(--studio-ink-muted)]">
                      {w.sillMm}mm {w.level === 2 && w.sillMm >= 1700 ? '(Priv)' : ''}
                    </td>
                    <td className="py-1.5 pl-2 text-right text-[var(--studio-ink)]">
                      {((w.widthMm * w.heightMm) / 1_000_000).toFixed(2)} m²
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
