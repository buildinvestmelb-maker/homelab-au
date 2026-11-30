# Home.lab — Development Awareness. Lab (`homelab-au`)

**Australian Residential & Townhome CAD / BIM Studio (V5)** under **Development Awareness. Lab** (Route F · *Line of Sight*) — built on **`@pascal-app/editor` (`pascalorg/editor` 1.1.6) + Next.js 16 + React Three Fiber + OpenBIM IFC**, uniting Pascal's native 2D/3D architectural CAD & PBR spatial engine with Home.lab's Australian specialist practice lifecycle (**Year 1 Architecture Studio** → **30-Year Principal Director**), active trading land estate design guidelines, Dual-Gate **NCC 2022 + 8-State Building Code** compliance, 3-Option Generative Lot Solver, 4-Sheet Landscape A3 Council Drawing Sets, `/api/mcp` Agent Tool Discovery, and native **`@devaware/os-bridge`** integration across all 8 Australian states and territories (`NSW, VIC, QLD, WA, SA, TAS, ACT, NT`).

[![Import & Deploy on Vercel](https://vercel.com/button)](https://vercel.com/new/import?s=https://github.com/buildinvestmelb-maker/homelab-au)

## Commercial Capabilities (V5)

- **Instant Studio Access + Automatic Local Persistence + Optional Cloud Sync**
  - Opens directly into the full 2D/3D architectural studio with zero required login wall.
  - Auto-provisions a stable device-local studio workspace (`local-vault`), automatically persists in-progress drafts and Pascal 2D/3D edits across hard refreshes, and supports optional **Cloud Sync** accounts via the header for private account-isolated storage.
- **Route F (*Line of Sight*) Design System**
  - Dark default (`#000000` / `#0A0A0C`) with a persistent Light paper (`#FAFAF9` / `#FFFFFF`) theme toggle (`da-f-theme`), square drawing-sheet geometry, Hubot Sans / Mona Sans / Geist Mono typography, and restrained amber (`#F5A524` / `#B45309`) attention accents.
- **Native `@pascal-app/editor` 1.1.6 3D + 2D Spatial Studio (`src/components/pascal/HomeLabPascalStudio.tsx`)**
  - Full live `@pascal-app/core`, `@pascal-app/viewer`, `@pascal-app/editor`, `@pascal-app/nodes`, and `@pascal-app/ifc-converter` foundation inside Next.js 16 App Router.
  - Native 2D/3D free-design wall drafting, hosted doors & windows with live CSG wall cutouts, multi-storey floor & roof authoring, KTX2 PBR material painter (`Paint`), 3D furniture & fixture catalog (`Items`), Split 2D+3D viewport (`\`), First-Person Interior Walkthrough (`Walk`), and live Daylight / Sun Angle controls.
  - **Bidirectional `@pascal-app/core` ↔ Home.lab BIM Scene Bridge (`src/engines/pascal/pascalSceneBridge.ts`)**: compiles Australian residential & townhome presets into Zod-validated `@pascal-app/core` `SceneGraph` models and live-syncs any Pascal 2D/3D edits or imported OpenBIM `.IFC` files back into compliance, elevations, schedules, QS costing, and PDF/CAD exports.
- **Australian 3D ResCode B17 & 2D Lot Overlays (`src/components/pascal/PascalResCodeOverlay3D.tsx`, `src/components/pascal/PascalLotOverlay2D.tsx`)**
  - Live 3D Carved ResCode B17 / Estate DAP Daylight Envelope Prism, 9 m overlooking sight-line ring, lot boundary, setback cage, and rear drainage easement mounted directly inside Pascal's R3F 3D viewport and 2D floorplan SVG canvas.
- **4-Stage Specialist Practice Lifecycle (`Yr 1 Studio` → `Grad CAD` → `Architect` → `30-Yr Director`)**
  - Adapts workspace craft, annotations, and verification depth across practice seniority.
- **3-Option Generative Lot Solver (`src/engines/cad/generativeLotSolver.ts`)**
  - 1-click **Solve Lot** synthesises 3 **100% Dual-Gate PASS** architectural schemes tailored to narrow, standard, wide, and corner lots (Single-Storey North Pavilion, 2-Storey Stepped Courtyard, and 3-Unit Townhome Row / Dual-Occ Duplex) with side-by-side SVG plans, Elemental QS cost, Est. GRV, and Developer Margin %.
- **Council / DAP-Ready 4-Sheet Landscape A3 Drawing Set, Elevations, Structural Section & Elemental QS (`src/components/ElevationsAndSectionView.tsx`, `src/engines/export/a3DrawingSetExport.ts`, `src/components/SchedulesAndQsPanel.tsx`)**
  - Publication-grade A3 orthographic sheets (`A-201 Street Elevation`, `A-202 North Elevation`, `A-203 Side & ResCode B17 Envelope`, `A-301 Structural Section A–A’`) with SVG material hatching, 45° cast shadows, waffle-slab edge beams, pitched roof trusses, `FRL 60/60/60` fire party walls, anti-collision RL datum ladders, and 1-click **Full 4-Sheet Landscape A3 Council PDF Set (`A-101` to `A-401`)** export.
- **Active Trading Projects & Estate Design Guideline Engine (`src/data/tradingEstates.ts`, `src/engines/guidelines/guidelineParser.ts`, `src/app/api/estate-lookup/route.ts`)**
  - Select from active masterplanned residential estates across all 8 Australian states & territories (*Woodlea*, *Alamora*, *Mt. Atkinson*, *Oran Park*, *Elara*, *Aura*, *Flagstone*, *Alkimos Beach*, *Brabham*, *Riverlea Park*, *Huntingfield*, *Whitlam*, and *Zuccoli Village*).
  - Upload official Estate Design Guideline **PDFs** or paste covenant clauses to extract numerical restrictions (setbacks, garage frontage dominance %, recess behind facade, site coverage %, private open space, roof pitch & cool-roof solar reflectance rules, corner-lot articulation) directly into the AI model with provenance badges and clause citations.
- **Deterministic Dual-Gate Building Code Engine & Agentic API (`src/engines/compliance/dualGateEngine.ts`, `src/app/api/ai-copilot/route.ts`, `src/app/api/mcp/route.ts`)**
  - **Gate 1 — Estate Developer / DAP Guidelines** verified independently from **Gate 2 — Statutory Building Codes** (**NCC 2022 Volume Two**, **ABCB Livable Housing Part H8 — Silver Tier**, **AS 3959 BAL**, and all 8 state siting codes: `VIC` ResCode/SLHC, `NSW` Codes SEPP, `QLD` QDC MP1.1/MP1.2, `WA` R-Codes Vol 1, `SA` Planning & Design Code, `TAS`, `ACT`, `NT`).
  - 1-click deterministic **AI Auto-Fix** solver, code-grounded **AI Design Co-Pilot** (`/api/ai-copilot`), ArchViz Presentation Plate generator (`/api/ai-render`), and Model Context Protocol tool manifest (`/api/mcp`).
- **Browser-Native Multi-Format Import Hub & OpenBIM IFC (`src/engines/import/importEngine.ts`)**
  - Supports **OpenBIM `.IFC` (IFC2x3 / IFC4)** via `@pascal-app/ifc-converter` (`web-ifc.wasm`) loading directly into editable Pascal 3D geometry, **AutoCAD `.DXF` & `.DWG`** (with 1-click **Convert DXF Vectors to Editable 3D Walls**), **`.PDF` / `.PNG` / `.JPG`** underlays & guideline PDFs (with binary signature verification), and **`.GeoJSON` / `.KML`** surveyed lots with a strict `25 MB` cap and safe error recovery.
- **Commercial Export Pack (`src/engines/export/exportEngine.ts`)**
  - **4-Sheet Landscape A3 Council Drawing Set PDF**, **DAP & Pre-Certification Compliance PDF Report** (`jsPDF` + `jspdf-autotable`), **Layered Metric AutoCAD `.DXF`**, **OpenBIM `.IFC4`**, and **Area & Elemental QS Cost `.CSV`**.
- **Connected `devaware-os` Ecosystem (`src/bridge/useOSBridge.ts`)**
  - Native bidirectional `@devaware/os-bridge` handshake (`APP_READY`, `APP_FOCUS`, `OS_INIT`, `OS_PROJECT_SYNC`, `OS_RENDER_STATE` GPU pause, debounced `PROJECT_PATCH`, and 1-click `OPEN_APP` handoffs to `cutsheet-au` CutSheet.lab, `enviro-sim-au` EnviroSim, and `feaso-os` Feaso.lab).
- **Optional Private Accounts & Strict Data Wall (`src/data/cloudHomeStore.ts`, `supabase/migrations/001_homelab_da_projects.sql`)**
  - Email/password authentication via optional Cloud Sync, strict per-user project isolation on direct `?project=<id>` links, idempotent single-record saves (including full Pascal `SceneGraph` persistence), and Supabase Postgres Row-Level Security (`auth.uid() = user_id`) with automatic salted IndexedDB vault fallback.

## Vercel Environment Variables

Configure these Environment Variables in your Vercel project settings (see `.env.example` — never hardcode secrets in code):

| Variable Name | Scope | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client + Server | Optional (Recommended for multi-device cloud sync) | Your Supabase project HTTPS URL (`https://<ref>.supabase.co`). Run `supabase/migrations/001_homelab_da_projects.sql` once in Supabase SQL Editor. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client + Server | Optional (Recommended with `NEXT_PUBLIC_SUPABASE_URL`) | Your Supabase public anon key (safe with Postgres RLS enabled). |
| `OPENAI_API_KEY` | Server Only (`/api/ai-copilot`) | Optional | Enables OpenAI-powered architectural responses in `/api/ai-copilot`. |
| `ANTHROPIC_API_KEY` | Server Only (`/api/ai-copilot`) | Optional | Alternative server-side Anthropic Claude provider for `/api/ai-copilot`. |
| `GEMINI_API_KEY` | Server Only (`/api/ai-copilot`, `/api/ai-render`) | Optional | Alternative server-side Google Gemini provider for `/api/ai-copilot` and photoreal ArchViz rendering. |
| `AI_MODEL` | Server Only (`/api/ai-copilot`) | Optional | Custom model override (e.g., `gpt-4o-mini` or `gemini-2.0-flash`). |
| `NEXT_PUBLIC_ALLOWED_ORIGIN_REGEX` | Client | Optional | Custom allowed host regex when embedded in a custom `devaware-os` deployment. |

> If optional Supabase or LLM keys are omitted, Home.lab still runs cleanly with its device-local persistent studio vault, optional local salted accounts, and deterministic architectural solver.

## Development & Verification Scripts

```bash
npm install
npm run dev        # Local Next.js 16 dev server
npm run typecheck  # Strict TypeScript checking across src/ & tests/
npm run lint       # Oxlint static analysis
npm run test       # Vitest compliance, Pascal BIM round-trip, import/export, privacy wall & idempotency suite
npm run build      # Production Next.js 16 build (.next/)
```
