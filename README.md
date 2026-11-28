# HomeLab. DA (`homelab-au`)

**AI-Powered Commercial Australian Home Design Studio** — uniting intuitive 2D/3D residential architecture, multi-format CAD/BIM/PDF imports, active trading land estate design guideline intelligence, deterministic Dual-Gate **NCC 2022 + 8-State Building Code** compliance, and native **`@devaware/os-bridge`** integration across all 8 Australian states and territories (`NSW, VIC, QLD, WA, SA, TAS, ACT, NT`).

[![Import & Deploy on Vercel](https://vercel.com/button)](https://vercel.com/new/import?s=https://github.com/buildinvestmelb-maker/homelab-au)

## Commercial Capabilities

- **Active Trading Projects & Estate Design Guideline Engine (`src/data/tradingEstates.ts`, `src/engines/guidelines/guidelineParser.ts`)**
  - Select from active masterplanned residential estates across all 8 Australian states & territories (including *Woodlea*, *Alamora*, *Mt. Atkinson*, *Oran Park*, *Elara*, *Aura*, *Flagstone*, *Alkimos Beach*, *Brabham*, *Riverlea Park*, *Huntingfield*, *Whitlam*, and *Zuccoli Village*).
  - Upload official Estate Design Guideline **PDFs** or paste covenant clauses to extract numerical restrictions (setbacks, garage frontage dominance %, recess behind facade, site coverage %, private open space, roof pitch & cool-roof solar reflectance rules, corner-lot articulation) directly into the AI model with provenance badges and clause citations.
- **Deterministic Dual-Gate Building Code Engine (`src/engines/compliance/dualGateEngine.ts`)**
  - **Gate 1 — Estate Developer / DAP Guidelines** verified independently from **Gate 2 — Statutory Building Codes**:
    - **NCC 2022 Volume Two (Housing Provisions)** & **ABCB Livable Housing Design Standard (Part H8 — Silver Tier)**: step-free access, `>= 820 mm` door clear openings, `>= 1000 mm` corridors, `>= 1200 mm` ground WC circulation, hobless shower, reinforced walls, `>= 2400 mm` habitable ceiling heights, natural light (`>= 10%`), ventilation (`>= 5%`), and AS 3959 Bushfire Attack Level (`BAL-LOW` to `BAL-FZ`).
    - **Universal 8-State Residential Siting Parity**: `VIC` (ResCode Clause 54 & Small Lot Housing Code), `NSW` (Codes SEPP Housing Code), `QLD` (QDC MP1.1 / MP1.2), `WA` (R-Codes Vol 1), `SA` (Planning & Design Code), `TAS` (Tasmanian Planning Scheme), `ACT` (Territory Plan), and `NT` (NT Planning Scheme).
  - 1-click deterministic **AI Auto-Fix** solver plus code-grounded **AI Design Co-Pilot** (`api/ai-copilot.ts` with resilient local architectural solver fallback).
- **Split 2D Metric CAD Plan & Real-Time Three.js 3D Studio (`src/components/Canvas2D.tsx`, `src/components/Viewport3D.tsx`)**
  - Precision 1:100 metric 2D floor plan with governing setback cage, easement zones, selectable room inspector, Level 1 / Level 2 switching, and CAD/Image underlay opacity controls.
  - Real Three.js 3D studio with translucent 3D buildable envelope wireframe, Dollhouse interior cutaway toggle, Australian facade & Colorbond roof palettes, solar time-of-day shadows, and graceful no-WebGL fallback.
- **Browser-Native Multi-Format Import Hub (`src/engines/import/importEngine.ts`)**
  - Supports **AutoCAD `.DXF` & `.DWG`**, **OpenBIM `.IFC` (IFC2x3 / IFC4)**, **`.PDF` / `.PNG` / `.JPG`** underlays & guideline PDFs, and **`.GeoJSON` / `.KML`** surveyed lots with a strict `25 MB` cap and safe error recovery.
- **Commercial Export Pack (`src/engines/export/exportEngine.ts`)**
  - **DAP & Pre-Certification Compliance PDF Report** (`jsPDF` + `jspdf-autotable`), **Layered Metric AutoCAD `.DXF`**, **OpenBIM `.IFC4`**, and **Area & Preliminary Cost `.CSV`**.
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
