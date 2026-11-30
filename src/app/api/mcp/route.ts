import { NextResponse } from 'next/server';

/**
 * Exposes Home.lab (Development Awareness. Lab) + @pascal-app/core MCP integration metadata
 * for AI agents (Claude Code, Cursor, Codex, and local Pascal CLI connectors).
 */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      name: 'Home.lab — Development Awareness. Lab (Pascal Editor Foundation)',
      version: '5.0.0',
      sceneSchema: '@pascal-app/core@1.1.6',
      capabilities: [
        'australian-dual-gate-compliance',
        'estate-dap-guidelines-8-states',
        'rescode-b17-daylight-envelope',
        'generative-3-option-lot-solver',
        'openbim-ifc-converter',
        'landscape-a3-4sheet-council-pdf',
      ],
      localCliBridge: 'npx @pascal-app/cli editor',
      mcpConnectCommand: 'pascal mcp connect',
      disclaimer:
        'Pre-certification commercial guidance only — confirm statutory permits with a registered Australian Building Surveyor and Estate DAP.',
    },
    { status: 200, headers: { 'Cache-Control': 'public, max-age=300' } },
  );
}
