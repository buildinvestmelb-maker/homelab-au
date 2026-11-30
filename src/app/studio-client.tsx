'use client';

import dynamic from 'next/dynamic';

const HomeLabPascalStudio = dynamic(
  () =>
    import('../components/pascal/HomeLabPascalStudio').then(
      (mod) => mod.HomeLabPascalStudio,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen flex items-center justify-center bg-[var(--studio-canvas)] text-[var(--studio-ink-muted)] text-xs font-mono">
        Loading HomeLab. DA · Pascal 3D BIM Studio...
      </div>
    ),
  },
);

export function StudioClientEntry() {
  return <HomeLabPascalStudio />;
}
