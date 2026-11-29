# HomeLab. DA (`homelab-au`)

**AI-Powered Commercial Australian Home & Townhome Design Studio** — a canvas-first architectural CAD, PBR 3D rendering, elevation/section documentation, and deterministic building-code studio built for the full practitioner lifecycle from **Year 1 Architecture Studio** to **30-Year Principal Director**, uniting freehand 2D/3D design, multi-format CAD/BIM/PDF imports, active trading land estate design guidelines, Dual-Gate **NCC 2022 + 8-State Building Code** compliance, and native **`@devaware/os-bridge`** integration across all 8 Australian states and territories (`NSW, VIC, QLD, WA, SA, TAS, ACT, NT`).

[![Import & Deploy on Vercel](https://vercel.com/button)](https://vercel.com/new/import?s=https://github.com/buildinvestmelb-maker/homelab-au)

## Commercial Capabilities

- **4-Stage Specialist Practice Lifecycle (`Yr 1 Studio` → `Grad 0–5 yr` → `Registered 5–15 yr` → `30-Yr Director`)**
  - Adapts workspace craft, annotations, and verification depth to match each stage of architectural practice: clean white-card clay massing & sun studies for early studio concepts, live NCC 2022 / Livable Housing compliance for graduates, full door/window schedules, elevations & sections for registered architects, and multi-dwelling townhome feasibility, FRL 60/60/60 party walls, ResCode 9 m overlooking arcs & Elemental QS costing for 30-year practice directors.
  - Designed in **Architectural Paper** (`#f5f4ef`) and **Warm Graphite** (`#141517`) with hairline drafting precision.
- **Free-Design 2D CAD Floor Plan Engine (`src/components/FreeDesignCanvas2D.tsx`, `src/engines/cad/architecturalPresets.ts`)**
  - Draw new metric walls freely on a 50 mm architectural snap grid, drag wall vertices, cut hinged doors and glazed windows directly into any wall (with swing arcs & `D01` / `W01` tags), place architectural furniture/stair blocks, measure point-to-point clearances, toggle CAD layers, and slide a live **Section A–A'** cutting plane.
  - Five considered typologies out of the box: **Australian Pavilion 4-Bed**, **Small-Lot 2-Storey Courtyard**, **3-Unit Townhome Row** (with `190 mm FRL 60/60/60` fire-rated party walls), **Side-by-Side Duplex**, and **Blank Architectural Site** for pure freehand design.
- **Architectural PBR 3D Renderer & Sun Study (`src/components/ArchitecturalRenderer3D.tsx`)**
  - Real-time Three.js studio with procedural brick, charred timber cladding, bagged render, Colorbond standing-seam roof, oak flooring, and streetscape textures; true recessed window/door frames, mullions, and reflective glazing; entry canopies and parapets.
  - Five camera & render presets (**PBR Daylight**, **Golden Dusk**, **White-Card Clay**, **3D Setback Envelope**, **Street-Eye Perspective**), Australian seasonal solar shadow study (Summer / Equinox / Winter across `07:00–18:00`), 1-click high-res **PNG Render Capture**, and graceful no-WebGL fallback.
- **Orthographic Elevations, Live Section A–A', Schedules & Elemental QS (`src/components/ElevationsAndSectionView.tsx`, `src/components/SchedulesAndQsPanel.tsx`)**
  - True 1:100 Street & Side Elevations with RL datum levels (`NGL 0.00`, `FFL +0.15`, `Plate`, `Ridge`) and statutory height-limit line, live architectural **Section A–A'** synced to the draggable 2D cut plane, live **Door & Window Schedules**, and an **Elemental Quantity Surveyor (QS)** cost breakdown (`$/m²`, prelims, contingency, GST).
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
