import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { ClientBootstrap } from './client-bootstrap';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'HomeLab. DA — Australian Residential & Townhome CAD / BIM Studio',
  description:
    'Commercial Australian residential & townhome CAD/BIM studio powered by @pascal-app/editor with active trading estate DAP guidelines, NCC 2022 Vol 2 + 8-state compliance, ResCode B17 3D envelopes, OpenBIM IFC import, and 4-sheet Landscape A3 Council PDF exports.',
  icons: {
    icon: '/favicon.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html className={`${inter.variable} ${jetbrainsMono.variable}`} lang="en">
      <body className="font-sans antialiased">
        <ClientBootstrap>{children}</ClientBootstrap>
      </body>
    </html>
  );
}
