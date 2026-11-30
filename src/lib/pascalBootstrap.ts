'use client';

import {
  type AnyNodeDefinition,
  nodeRegistry,
  registerNode,
} from '@pascal-app/core';
import { builtinPlugin } from '@pascal-app/nodes';
import { configureViewer } from '@pascal-app/viewer';

let initialized = false;

/**
 * Synchronously registers every built-in `@pascal-app/nodes` kind into the
 * `@pascal-app/core` node registry and configures the Pascal viewer asset CDN
 * before `<Editor />` or `<Viewer />` mounts on the client.
 */
export function ensurePascalInitialized(): void {
  if (initialized) return;
  initialized = true;

  configureViewer({
    assetsBaseUrl:
      process.env.NEXT_PUBLIC_PASCAL_ASSETS_CDN_URL || 'https://editor.pascal.app',
    iconsBaseUrl: 'https://editor.pascal.app/icons',
    sfxBaseUrl: 'https://editor.pascal.app/audios/sfx',
    storageUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });

  // On narrow touch viewports (< 768px), dismiss Pascal's desktop mouse-scroll hint card
  // before <Editor /> mounts so it never collides with the level selector pill.
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    try {
      window.localStorage.setItem('editor-camera-controls-hint-dismissed:v1', '1');
    } catch {
      // Ignore restricted storage contexts
    }
  }

  for (const def of builtinPlugin.nodes ?? []) {
    const typed = def as AnyNodeDefinition;
    if (!nodeRegistry.has(typed.kind)) {
      registerNode(typed);
    }
  }
}

if (typeof window !== 'undefined') {
  ensurePascalInitialized();
}
