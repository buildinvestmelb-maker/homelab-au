import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ClientBootstrap } from './client-bootstrap';
import './globals.css';

const ROUTE_F_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Hubot+Sans:wdth,wght@75..125,200..900&family=Mona+Sans:wdth,wght@75..125,200..900&family=Geist+Mono:wght@300..700&display=swap';

const THEME_PREPAINT_SCRIPT = `
(function(){
  try {
    var stored = localStorage.getItem('da-f-theme');
    var theme = stored === 'light' ? 'light' : 'dark';
    var root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.dataset.studioTheme = theme === 'light' ? 'paper' : 'graphite';
    if (theme === 'dark') {
      root.classList.add('dark', 'theme-graphite');
    } else {
      root.classList.remove('dark', 'theme-graphite');
    }
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
    document.documentElement.classList.add('dark', 'theme-graphite');
  }
})();
`;

export const metadata: Metadata = {
  title: 'Home.lab — Development Awareness. Lab',
  description:
    'Home.lab by Development Awareness. Lab — Australian residential and townhome CAD/BIM studio powered by @pascal-app/editor with active trading estate DAP guidelines, NCC 2022 Vol 2 + 8-state compliance, ResCode B17 3D envelopes, OpenBIM IFC import, and 4-sheet Landscape A3 Council PDF exports.',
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
    <html
      className="dark theme-graphite"
      data-studio-theme="graphite"
      data-theme="dark"
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <link href="https://fonts.googleapis.com" rel="preconnect" />
        <link crossOrigin="anonymous" href="https://fonts.gstatic.com" rel="preconnect" />
        <link href={ROUTE_F_FONTS_HREF} rel="stylesheet" />
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Static theme bootstrap avoids light/dark flash before paint */}
        <script dangerouslySetInnerHTML={{ __html: THEME_PREPAINT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <ClientBootstrap>{children}</ClientBootstrap>
      </body>
    </html>
  );
}
