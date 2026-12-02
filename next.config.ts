import type { NextConfig } from 'next';
import { buildFrameAncestorsCsp } from './src/bridge/originGuard';

const vercelEnv = process.env.VERCEL_ENV || process.env.NEXT_PUBLIC_VERCEL_ENV || '';
const frameAncestorsCsp = buildFrameAncestorsCsp({
  extraOriginsRaw: process.env.NEXT_PUBLIC_BRIDGE_EXTRA_ORIGINS,
  vercelEnv,
});

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_DA_VERCEL_ENV: vercelEnv,
  },
  typescript: {
    // @pascal-app/editor publishes raw TS7 source under node_modules/@pascal-app/editor/src;
    // our own src/ & tests/ are strictly checked via `npm run typecheck`.
    ignoreBuildErrors: true,
  },
  transpilePackages: [
    'three',
    '@pascal-app/core',
    '@pascal-app/viewer',
    '@pascal-app/editor',
    '@pascal-app/nodes',
    '@pascal-app/ifc-converter',
  ],
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  async rewrites() {
    const cdn = (
      process.env.NEXT_PUBLIC_PASCAL_ASSETS_CDN_URL || 'https://editor.pascal.app'
    ).replace(/\/+$/, '');
    return [
      { source: '/icons/:path*', destination: `${cdn}/icons/:path*` },
      { source: '/cursor.svg', destination: `${cdn}/cursor.svg` },
      { source: '/audios/:path*', destination: `${cdn}/audios/:path*` },
      { source: '/material/:path*', destination: `${cdn}/material/:path*` },
      { source: '/items/:path*', destination: `${cdn}/items/:path*` },
      { source: '/hdri/:path*', destination: `${cdn}/hdri/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Content-Security-Policy', value: frameAncestorsCsp },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
