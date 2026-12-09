# Seat Map · employee-seats

[中文](README.md) · **English**

An open-source, self-hosted office floor-plan and seat-management platform. Every floor is a live digital blueprint: **import floor plans with AI vision into rendered 2D/3D maps**, **edit rooms, workstations and 80+ procedural objects in 2D & 3D**, **generate parametric 3D furniture from photos**, and **query, update or batch-move employees and seats in natural language** via the built-in AI assistant or **MCP** (`Claude Code`, `Claude Desktop`, `Cursor`). Anyone on the team can sign in, search for a colleague, and share deep links to any desk.

![Overview](docs/screenshots/overview.en.png)

| 2D Standard Blueprint | 2D Rendered Floor Plan |
|---|---|
| ![2D floor plan](docs/screenshots/floor-2d.en.png) | ![Rendered 2D floor plan](docs/screenshots/floor-render.en.png) |

| 3D Isometric View | Roster Import Preview |
|---|---|
| ![3D view](docs/screenshots/floor-3d.en.png) | ![Roster import](docs/screenshots/import.en.png) |

---

## Core Highlights

### 1. Direct Floor-Plan Import & Automatic Rendered 2D / 3D Generation

Turn a static architectural drawing, CAD export, or lease plan (PNG / JPG / WebP) directly into an **editable, material-rendered, assignable** digital floor:

- **AI Vision Recognition**: Automatically detects room outlines and types (meeting rooms, pantry, storage, open office…), door swings, dimension annotations, and every workstation's position, orientation, and seat code. Turning on **Read desk codes tile by tile** scans 4 overlapping high-resolution crops and deduplicates detections so dense desk numbers stay crisp.
- **Magnetic-Snap Review & Real-Scale Calibration**: Fine-tune room vertices on top of the drawing (snapping magnetically to plan lines), or refill regular desk clusters by row/column. Calibrate the real scale in one click from a detected dimension label (e.g., `24.0 m`, with automatic feet/inches conversion) or by dragging a reference wall line — committed as a single undoable editor step.
- **Instant Rendered Floor Plans & 3D**: Switch seamlessly between **Standard** blueprint, **Drawing** underlay (cleaned architectural drawing beneath live seats), **Rendered** 2D (wood, tile, and carpet vector materials, ambient-occlusion wall shading, top-down furniture projections, animated elevators), and **3D Isometric View**.
- **Portable Packages & Manual Fallback**: Save any recognition/review session as a portable `.json` package (`office-floorplan` v1) to resume on another machine or floor. Without AI configured, you can trace rooms and doors manually or use the uploaded plan as a scaled background.

| Floor-Plan Recognition & Review | Resulting Rendered Floor Plan |
|---|---|
| ![Floor-plan import wizard](docs/screenshots/floorplan-import.en.png) | ![Rendered floor plan](docs/screenshots/floor-render.en.png) |

> **Example workflow**:
> 1. Open **Import → Import floor plan**, drop `3F-plan.png`, add an optional hint (`"Grey areas are corridors; desk codes start with A and B"`), and click **Recognize with AI**.
> 2. Review the detected rooms, doors, and 24 workstations, pick the detected `24.0 m` dimension under **Scale & build**, and click **Build on floor**.
> 3. In Step 5 (**Seat people**), upload a `Seat, Employee No, Name, Department` sheet to seat the entire floor by seat code in seconds.

---

### 2. Editable Office Floor Plans, Desks & 80+ Procedural Objects in 2D and 3D

Design and maintain floor layouts in the browser without external CAD tools:

- **Smart Rectilinear Rooms & Derived Walls**: Drag rectangles, pull edges and corners, or combine shapes into L-rooms. Walls are derived automatically from room boundaries so neighboring rooms share one wall, while doors snap to wall segments, slide along them, and flip swing/hinge direction.
- **Precision Layout Tools**: Rulers, live dimensions and room area readouts, smart snap guides (`⌥` to bypass snap, `⇧` to lock axis), align, distribute, rotate, mirror, desk-array generator, one-click room desk fill, batch renumbering, cross-floor copy/paste, full undo/redo, autosave, and optimistic-lock conflict protection for concurrent editors.
- **80+ Procedural Objects with Physical Mount Rules**: Standing desks, L-desks, bench pods, sectional sofas, café booths, kitchen islands, espresso machines, focus pods, phone booths, meeting TVs, whiteboards, logo walls, ping-pong & foosball tables, plants, pendant lights, and more — all with 3D thumbnails. Tabletop items (coffee machines, lamps, dual monitors, vases) automatically sit at the surface height of the counter or desk underneath, while rugs and pendant lights overlap furniture cleanly.
- **Unified 2D & 3D Editing**: Switch to **3D** right inside Edit mode to draw rooms, drag department zones, and stamp furniture in 3D space — sharing the exact same state, autosave, and undo stack with the 2D canvas.

| Blueprint Editor & Object Library | 3D Floor View & Dressed Workstations |
|---|---|
| ![Editor](docs/screenshots/editor.en.png) | ![3D view](docs/screenshots/floor-3d.en.png) |

---

### 3. Built-in AI Assistant & MCP for Natural-Language Queries, Edits & Moves

A non-blocking floating **AI Assistant** in the bottom-right corner and a stateless Streamable HTTP **MCP server (`/api/mcp`)** expose the exact same permission-checked tools to people in the browser and to external AI agents (**Claude Code, Claude Desktop, Cursor**):

- **Non-Blocking Workspace Companion**: Drag, resize, or minimize the assistant into a bottom bar while panning, zooming, and inspecting the map behind it.
- **Preview-First Safety & Serializable Execution**: Neither the assistant nor an MCP client can mutate data directly — every write tool returns a **signed 15-minute preview card** bound to the user, parameters, and database state hash. Changes are applied only when confirmed, inside a **Serializable PostgreSQL transaction** that re-verifies permissions, detects stale state, writes a full audit trail, and never silently displaces seated employees.

![AI Assistant & Batch Move Preview](docs/screenshots/assistant-mcp.en.png)

#### Natural-Language Examples (In-App Assistant & MCP Clients)

- **Querying people & available seats (read-only)**
  - *"Which free seats are available on 2F of HQ Tower right now?"*
  - *"Where does Platform R&D sit, and what seat is employee 9100015 assigned to?"*
- **Updating employee profiles & seat assignments (preview → confirm)**
  - *"Update employee 9100278's title to Sales Director and keep seat A01."*
  - *"Add new hire Yuhang Zhou (ID 9200101, Sales, Account Manager) and assign seat A04 on Sales Center 12F."*
- **Batch department or cross-office moves**
  - *"Move QA & Testing on HQ Tower 2F to R&D Center 5F using available seats in code order."*
  - *"Move employees 9100021, 9100022, and 9100025 to seats C01, C02, and C03 on 3F."*
- **File attachments & spreadsheet exports**
  - Drop an `.xlsx` / `.csv` roster into the assistant: *"Preview applying this roster to the current office"* (the server processes every row, not just a prompt sample).
  - Drop a floor-plan image: *"Recognize rooms and desks on this new 8F floor plan"* (jumps to that floor and opens the import wizard).
  - *"Export the seating chart for HQ Tower 2F as Excel."*

#### Connecting External Agents via MCP

Generate a one-time Bearer token in your deployment directory (the server stores only its SHA-256 hash, and permissions follow the chosen user account in real time):

```bash
pnpm mcp:token -- --user admin@example.com
```

Add the printed `MCP_CREDENTIALS` to your environment and restart, then connect **Claude Code** or **Cursor**:

```bash
# Claude Code
claude mcp add --transport http employee-seats https://seats.example.com/api/mcp \
  --header "Authorization: Bearer esk_your_generated_token"
```

```json
// Cursor (~/.cursor/mcp.json)
{
  "mcpServers": {
    "employee-seats": {
      "url": "https://seats.example.com/api/mcp",
      "headers": {
        "Authorization": "Bearer esk_your_generated_token"
      }
    }
  }
}
```

Available MCP tools (details in [office-import-and-assistant.md](docs/office-import-and-assistant.md)):
`list_offices` · `find_employees` · `list_seats` · `recognize_floorplan` · `preview_layout` · `preview_roster` · `preview_roster_file` · `preview_move` · `export_seats` · `execute_proposal`.

---

### 4. Photo-to-3D Object Import & Multi-Style Floor Rendering

Have a signature lounge chair, espresso bar, server rack, or custom booth that isn't in the built-in catalog? Turn a photograph into a reusable parametric 3D object:

- **Photo → Parametric `ObjectSpec`**: Click **From photo** in the Object Library, drop a furniture or equipment photo, and a vision model decomposes it into geometric primitives (`box`, `rbox`, `cylinder`, `cone`, `sphere`), dimensions, and semantic material tokens (`$wood`, `$cushion`, `$metal`, `$stone`, `$glass`, `$light`…) with live 3D and 2D top-down previews.
- **Iterative Prompts + Part-by-Part Studio**: Regenerate with natural-language notes, or switch to the **Parts** tab to tweak individual primitives' dimensions, coordinates, rotation, and colors.
- **Rendered Everywhere, Zero External Assets**: Once saved to the library, custom objects render through the exact same instanced 3D pipeline, 2D **Rendered** top-down projections, and 3D thumbnails across every floor — no `.glb` files or external CDNs required.

![Photo to 3D Object Studio](docs/screenshots/photo-object.en.png)

> **Example photo prompts**:
> - Lounge chair photo + *"Walnut wood frame with cognac leather cushions, 80 cm wide"*
> - Café counter photo + *"1.5 m light oak coffee bar with a silver dual-head espresso machine on top"*
> - Lab equipment photo + *"2 m black server rack cabinet with blue status LEDs on the front"*

---

## More Features

- **Chinese / English (`中 / EN`) Live Switching**: One-click toggle in the top bar and sign-in page (follows browser `Accept-Language` on first visit and remembers your choice). All **four bundled sample offices** (*HQ Tower* in Shanghai, *R&D Center* in Hangzhou, *Sales Center* in Shenzhen, and *Singapore Office* — 7 floors, 100+ rooms, ~900 furniture items, 330+ people) **automatically switch office, city, region, room, department, zone, and employee names between Chinese and English**; your own user-entered offices and rosters always display exactly as entered.
- **Drag-and-Drop Seat Assignment**: Drag unseated colleagues onto open desks, drag seated colleagues to move or swap seats in one motion, and automatically free seats when someone leaves.
- **Global Search & Deep Links**: Press `⌘K` / `Ctrl+K` to search by name, employee ID, seat code, or office in either language with smooth fly-to camera focus; share `?seat=A12`, `?view=3d`, or `?style=render` links directly in chat.
- **Roster Import & Round-Trip Editing**: Upload `.xlsx` / `.csv` or paste directly from a spreadsheet; Chinese and English headers map automatically (with manual column mapping when needed); preview every created, updated, seated, moved, freed, or deactivated row before applying; exported Excel seating charts round-trip cleanly back into Import.
- **Role-Based Access & Full Audit Log**: `Super Admin → Admin → Office Manager → Seat Editor → Employee`, with every assignment, layout edit, import, AI execution, and permission grant recorded in the audit log.
- **100% Offline-Ready**: Fonts (`geist`) ship with the app and all 3D models and floor textures are procedural — nothing is fetched from a CDN at runtime. Only optional AI providers and Jboo sign-in make outbound calls.

---

## Quick Start

### Docker Compose (Recommended)

```bash
git clone https://github.com/ejbo/employee-seats.git
cd employee-seats
echo "AUTH_SECRET=$(openssl rand -base64 32)" >> .env
docker compose up -d --build                         # http://localhost:3000
```

The first visit walks you through creating the super-admin account. To explore with rich sample data right away, open **Admin** and click **Load sample offices**, or run:

```bash
docker compose --profile demo run --rm seed
```

Database migrations run automatically on container start, and PostgreSQL data and uploads persist in the `db-data` and `uploads` volumes. To serve under a subpath such as `https://example.com/seats`, set `NEXT_BASE_PATH=/seats` and `AUTH_URL=https://example.com/seats/api/auth` in `.env`, then re-run `docker compose up -d --build`.

### Local Development

Requires Node.js 22+, pnpm 11, and PostgreSQL 16+.

```bash
pnpm install
cp .env.example .env.local     # set DATABASE_URL and AUTH_SECRET
pnpm db:migrate
pnpm db:seed                   # optional: bilingual sample offices (idempotent; --remove removes them)
pnpm dev                       # http://localhost:3000, create super admin on first visit
```

To skip account setup locally, set `ENABLE_DEV_LOGIN=true` and `SUPER_ADMIN_EMAILS=admin@example.com` in `.env.local` and sign in via the development login form. See [CONTRIBUTING.md](CONTRIBUTING.md) for architecture conventions and tests.

---

## Configuration

All settings live in environment variables (see [`.env.example`](.env.example)), and `pnpm preflight` validates database connectivity, migrations, upload directory permissions, and URLs before deployment.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string with `?schema=employee_seats` |
| `AUTH_SECRET` | Session & key-encryption secret (`openssl rand -base64 32`); keep stable once set |
| `AUTH_URL` | Public URL of the app (ends with `/api/auth` when deployed under a subpath) |
| `NEXT_BASE_PATH` | Optional subpath such as `/seats` (build-time; rebuild after changing) |
| `UPLOAD_DIR` | Directory for floor-plan backgrounds and uploaded files |
| `FRAME_ANCESTORS` | Origins allowed to embed the app in an `<iframe>` (space- or comma-separated) |
| `DEMO_MODE` | Public no-login demo mode (`false` by default; see below) |

### Sign-In Methods (Multiple Can Be Enabled Together)

| Method | Variables |
|---|---|
| Local accounts (email + password, on by default) | `AUTH_LOCAL`; `AUTH_ALLOW_SIGNUP` for self-service sign-up; `AUTH_ALLOWED_EMAIL_DOMAINS` |
| OpenID Connect (Keycloak, Authentik, Okta, Entra ID, Google Workspace…) | `OIDC_ISSUER` `OIDC_CLIENT_ID` `OIDC_CLIENT_SECRET` `OIDC_DISPLAY_NAME`, optional `OIDC_EMPLOYEE_NO_CLAIM` |
| Jboo integration | `JBOO_URL` `JBOO_APP_ID`, optional `JBOO_SECRET_KEY` (see [docs/jboo.md](docs/jboo.md)) |
| Development login (local dev only, ignored in production) | `ENABLE_DEV_LOGIN=true` |
| Automatic super-admin emails | `SUPER_ADMIN_EMAILS` (comma-separated) |

Signed-in users are automatically linked to roster employees by employee number or email.

### AI Model Configuration (Optional)

AI is configured in **one place**: the **AI models** button in the top bar. Admins pick a provider and paste an API key — no config edits or restarts needed — while other signed-in users see a read-only summary (provider and model name only, never the endpoint or key).

- **Built-in Presets**: OpenAI, Claude, Gemini, DeepSeek, Qwen, Zhipu GLM, Kimi, Doubao, Grok, OpenRouter, Mistral, Groq, Z.ai, MiniMax, SiliconFlow, Meta, local Ollama / LM Studio / vLLM, plus any custom OpenAI- or Anthropic-compatible endpoint (keys pasted under the wrong provider automatically route to the matching one).
- **Chat + Vision Slots**: Optionally configure a dedicated vision model for floor-plan and photo recognition (defaults to the main model, with a notice when the main model is text-only). Keys are stored encrypted with AES-256-GCM (derived from `AUTH_SECRET`) and only the last 4 characters are ever shown.
- **Environment Fallback**: Falls back to `LLM_PROVIDER`, `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` when no UI setting is saved. Without either, manual floor-plan tracing and the 3D part builder continue to work offline.

---

## Public Demo Mode

Setting `DEMO_MODE=true` turns an instance into a sign-in-free live demo: visitors enter as a shared guest who can switch languages, assign seats, edit 2D/3D layouts, manually trace floor plans, import rosters, and create offices and custom objects, while user/permission management, server AI settings, MCP, and deleting the sample offices are blocked on the server. Run `pnpm demo:reset` nightly to clear guest-created records and restore the sample offices in place.

`DEMO_AI` controls AI behavior for demo guests:
- `off` (default): Runs no AI in the public demo; every AI endpoint and MCP refuses guests on the server and ignores guest headers.
- `byok` (Bring Your Own Key): Guests paste their own key in the top-bar **AI models** dialog. The key stays in that browser's `localStorage`, travels only in per-request headers, is never stored or logged, connects only to official HTTPS preset endpoints, and is bounded by per-IP hourly limits (`DEMO_AI_CALLS_PER_HOUR`, default 30) and site-wide concurrency (`DEMO_AI_MAX_CONCURRENT`, default 2).

---

## Roster Import Template

On any floor page choose **Import → Download template** to get an Excel workbook pre-populated with that office's seats in your active language (both Chinese and English column headers parse back automatically):

`Seat | Employee ID | Name | Department | Note | Floor | Team | Title | Email | Phone | Status`

- **Employee ID** is the unique identity; fill in **Floor** only when the same seat code exists on multiple floors.
- `Status=Left` (or `离职`) marks a leaver and frees their seat; a row with only a seat code clears that seat.
- Exported seating charts use the exact same headers, so **Export → Edit in Excel → Import** round-trips cleanly.

---

## Documentation

- [Deployment Guide](docs/deploy.md): reverse proxy, subpath, HTTPS, upgrades, and demo mode
- [Architecture](docs/architecture.md): data model, coordinate conventions, editor, 3D, AI, assistant, and MCP design
- [Floor-Plan Quick Import, AI Assistant & MCP](docs/office-import-and-assistant.md)
- [Jboo Integration](docs/jboo.md)
- [Contributing](CONTRIBUTING.md) · [Security Policy](SECURITY.md)

## Tech Stack

Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · Prisma 7 + PostgreSQL · Auth.js v5 · SVG Editor (zustand + zundo) · react-three-fiber / three.js · Model Context Protocol SDK · exceljs

## License

[MIT](LICENSE). Third-party components and assets (Geist font under OFL, three.js and MCP TypeScript SDK under MIT, LobeHub Provider Icons under MIT, etc.) are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
