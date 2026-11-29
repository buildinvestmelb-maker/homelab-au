# HomeLab. DA (`homelab-au`)

**AI-Powered Commercial Australian Home & Townhome Design Studio** — a canvas-first architectural CAD, PBR 3D rendering, elevation/section documentation, and deterministic building-code studio built for the full practitioner lifecycle from **Year 1 Architecture Studio** to **30-Year Principal Director**, uniting freehand 2D/3D design, multi-format CAD/BIM/PDF imports, active trading land estate design guidelines, Dual-Gate **NCC 2022 + 8-State Building Code** compliance, and native **`@devaware/os-bridge`** integration across all 8 Australian states and territories (`NSW, VIC, QLD, WA, SA, TAS, ACT, NT`).

[![Import & Deploy on Vercel](https://vercel.com/button)](https://vercel.com/new/import?s=https://github.com/buildinvestmelb-maker/homelab-au)

## Commercial Capabilities

- **4-Stage Specialist Practice Lifecycle (`Yr 1 Studio` → `Grad 0–5 yr` → `Registered 5–15 yr` → `30-Yr Director`)**
  - Adapts workspace craft, annotations, and verification depth to match each stage of architectural practice: clean white-card clay massing & sun studies for early studio concepts, live NCC 2022 / Livable Housing compliance for graduates, full door/window schedules, elevations & sections for registered architects, and multi-dwelling townhome feasibility, FRL 60/60/60 party walls, ResCode 9 m overlooking arcs & Elemental QS costing for 30-year practice directors.
  - Designed in **Architectural Paper** (`#f5f4ef`) and **Warm Graphite** (`#141517`) with hairline drafting precision.
- **Architectural ArchViz PBR 3D Renderer, Interior Walkthrough Cameras, 3D ResCode B17 Envelope & Presentation Plates (`src/components/ArchitecturalRenderer3D.tsx`, `api/ai-render.ts`)**
  - Real-time Three.js studio with **procedural HDRI Australian Sky & PMREM IBL environment lighting**, 512 px dual-map PBR albedo + bump materials (kiln brick, vertical Spotted Gum battens, bagged render, Colorbond Klip-Lok ribs, Merbau decking, exposed-aggregate concrete, turf), recessed `130 mm` window/door reveals, cantilevered entry porticos with soffit LEDs, UMR timber alfresco pergolas, frameless glass upper balconies, northern 6.6 kW rooftop solar PV arrays, rainwater downpipes, and organic branching botanical trees.
  - **Interactive 1.6 m Eye-Level Interior Walkthrough**: step inside `Living & Kitchen` (stone waterfall island, hanging architectural pendants, bar stools, oak dining suite, wool rug & lounge looking out through the 4.2 m alfresco stacker), `Entry Gallery`, or `Master Suite` with mouse-look + scroll/arrow-key walking, plasterboard ceilings, and recessed LED downlights.
  - **Live 3D Carved ResCode B17 / Estate DAP Daylight Envelope Prism + 9 m Overlooking Sight-Line Cones**, seasonal Australian solar shadow study (Summer / Equinox / Winter across `07:00–18:00`), and **1-Click ArchViz Presentation Plate** (`1600×1060` graded studio plate or optional server-side `GEMINI_API_KEY` photoreal pass).
- **Spatial BIM Free-Design CAD & 3-Option Generative Lot Solver (`src/components/FreeDesignCanvas2D.tsx`, `src/engines/cad/spatialBimEngine.ts`, `src/engines/cad/generativeLotSolver.ts`)**
  - Freehand wall drafting on a 50 mm snap grid with **planar-graph closed-room polygon detection** (auto-computes live room areas `m²` & Elemental QS cost as you draw or drag walls), 1:100 architectural tile/deck hatches, BIR/WIR joinery, kitchen islands, hobless showers & NCC WC clearance boxes.
  - **1-Click Solve Lot (3 Options)**: synthesizes 3 **100% Dual-Gate PASS** architectural schemes tailored to narrow, standard, wide, and corner lots (Single-Storey North Pavilion, 2-Storey Stepped Courtyard, and 3-Unit Townhome Row / Dual-Occ Duplex) with side-by-side SVG plans, Elemental QS cost, Est. GRV, and Developer Margin %.
- **Council / DAP-Ready 4-Sheet Landscape A3 Drawing Set, Elevations, Structural Section & Elemental QS (`src/components/ElevationsAndSectionView.tsx`, `src/engines/export/a3DrawingSetExport.ts`, `src/components/SchedulesAndQsPanel.tsx`)**
  - Four publication-grade A3 orthographic sheets (`A-201 Street Elevation`, `A-202 North Elevation`, `A-203 Side & ResCode B17 Envelope`, `A-301 Structural Section A–A’`) with SVG brickwork/timber/roof/glass hatching, 45° cast architectural shadows, waffle-slab edge beams, pitched roof trusses, crimson `FRL 60/60/60` fire party walls, anti-collision RL datum ladders, and 1-click **Full 4-Sheet Landscape A3 Council PDF Set (`A-101` to `A-401`)** export.
- **Active Trading Projects & Estate Design Guideline Engine (`src/data/tradingEstates.ts`, `src/engines/guidelines/guidelineParser.ts`)**
  - Select from active masterplanned residential estates across all 8 Australian states & territories (*Woodlea*, *Alamora*, *Mt. Atkinson*, *Oran Park*, *Elara*, *Aura*, *Flagstone*, *Alkimos Beach*, *Brabham*, *Riverlea Park*, *Huntingfield*, *Whitlam*, and *Zuccoli Village*).
  - Upload official Estate Design Guideline **PDFs** or paste covenant clauses to extract numerical restrictions (setbacks, garage frontage dominance %, recess behind facade, site coverage %, private open space, roof pitch & cool-roof solar reflectance rules, corner-lot articulation) directly into the AI model with provenance badges and clause citations.
- **Deterministic Dual-Gate Building Code Engine (`src/engines/compliance/dualGateEngine.ts`)**
  - **Gate 1 — Estate Developer / DAP Guidelines** verified independently from **Gate 2 — Statutory Building Codes** (**NCC 2022 Volume Two**, **ABCB Livable Housing Part H8 — Silver Tier**, **AS 3959 BAL**, and all 8 state siting codes: `VIC` ResCode/SLHC, `NSW` Codes SEPP, `QLD` QDC MP1.1/MP1.2, `WA` R-Codes Vol 1, `SA` Planning & Design Code, `TAS`, `ACT`, `NT`).
  - 1-click deterministic **AI Auto-Fix** solver plus code-grounded **AI Design Co-Pilot** (`api/ai-copilot.ts` with resilient local architectural solver fallback).
- **Browser-Native Multi-Format Import Hub (`src/engines/import/importEngine.ts`)**
  - Supports **AutoCAD `.DXF` & `.DWG`** (with 1-click **Convert DXF Vectors to Editable 3D Walls**), **OpenBIM `.IFC` (IFC2x3 / IFC4)**, **`.PDF` / `.PNG` / `.JPG`** underlays & guideline PDFs (with binary signature verification), and **`.GeoJSON` / `.KML`** surveyed lots with a strict `25 MB` cap and safe error recovery.
- **Commercial Export Pack (`src/engines/export/exportEngine.ts`)**
  - **DAP & Pre-Certification Compliance PDF Report** (`jsPDF` + `jspdf-autotable`), **Layered Metric AutoCAD `.DXF`**, **OpenBIM `.IFC4`**, and **Area & Elemental QS Cost `.CSV`**.
- **Connected `devaware-os` Ecosystem (`src/bridge/useOSBridge.ts`)**
  - Native bidirectional `@devaware/os-bridge` handshake (`APP_READY`, `APP_FOCUS`, `OS_INIT`, `OS_PROJECT_SYNC`, `OS_RENDER_STATE` GPU pause, debounced `PROJECT_PATCH`, and 1-click `OPEN_APP` handoffs to `cutsheet-au` Map Lab. DA, `enviro-sim-au`, and `feaso-os`).
- **Private Cloud Accounts & Strict Data Wall (`src/data/cloudHomeStore.ts`, `supabase/migrations/001_homelab_da_projects.sql`)**
  - Email/password authentication, strict per-user project isolation on direct `?project=<id>` links, idempotent single-record saves, and Supabase Postgres Row-Level Security (`auth.uid() = user_id`) with automatic salted IndexedDB vault fallback.

## Vercel Environment Variables

Configure these Environment Variables in your Vercel project settings (see `.env.example` — never hardcode secrets in code):

| Variable Name | Scope | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Client + Server | Optional (Recommended for multi-device cloud sync) | Your Supabase project HTTPS URL (`https://<ref>.supabase.co`). Run `supabase/migrations/001_homelab_da_projects.sql` once in Supabase SQL Editor. |
| `VITE_SUPABASE_ANON_KEY` | Client + Server | Optional (Recommended with `VITE_SUPABASE_URL`) | Your Supabase public anon key (safe with Postgres RLS enabled). |
| `OPENAI_API_KEY` | Server Only (`/api/ai-copilot`) | Optional | Enables OpenAI-powered architectural responses in `/api/ai-copilot`. |
| `ANTHROPIC_API_KEY` | Server Only (`/api/ai-copilot`) | Optional | Alternative server-side Anthropic Claude provider for `/api/ai-copilot`. |
| `GEMINI_API_KEY` | Server Only (`/api/ai-copilot`) | Optional | Alternative server-side Google Gemini provider for `/api/ai-copilot`. |
| `AI_MODEL` | Server Only (`/api/ai-copilot`) | Optional | Custom model override (e.g., `gpt-4o-mini` or `gemini-2.0-flash`). |
| `VITE_ALLOWED_ORIGIN_REGEX` | Client | Optional | Custom allowed host regex when embedded in a custom `devaware-os` deployment. |

> If optional Supabase or LLM keys are omitted, HomeLab. DA still runs cleanly with its salted per-account persistent IndexedDB vault and deterministic local architectural solver.

## Development & Verification Scripts

```bash
npm install
npm run dev        # Local Vite dev server
npm run typecheck  # Strict TypeScript checking (src/ + api/)
npm run lint       # Oxlint static analysis
npm run test       # Vitest compliance, import/export, privacy wall & idempotency suite
npm run build      # Production build (tsc -b && vite build -> dist/)
```
