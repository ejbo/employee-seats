# Architecture

employee-seats is a single Next.js application backed by PostgreSQL. Each office floor is an editable
map: rooms, walls, doors and furniture drawn like a blueprint, plus seats that employees are assigned to.
The same floor data drives a 2D SVG view, a 3D view and the editor. This document is the map of the code
for contributors; user-facing setup lives in the [README](../README.md) and [deploy guide](deploy.md).

Code comments are mostly in Chinese. The UI is bilingual (Chinese / English) through a small in-house i18n layer in
`src/i18n` (cookie-selected locale, typed dictionaries, no URL prefixes); see the i18n section of `CLAUDE.md`.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack), React 19.2 (pinned below 19.3 for react-three-fiber) |
| Styling | Tailwind CSS v4 (CSS-first tokens, light and dark themes), Radix primitives |
| Data | PostgreSQL via Prisma 7 with the `pg` driver adapter; all tables live in the `employee_seats` schema |
| Auth | Auth.js v5 (JWT sessions) |
| 2D | Hand-written SVG renderer and editor; zustand + zundo for editor state and undo |
| 3D | three.js through react-three-fiber and drei |
| AI (optional) | A small provider layer for Anthropic and any OpenAI-compatible endpoint, with image input |
| Files | `exceljs` / `jszip` for spreadsheets; uploads on the local filesystem (`UPLOAD_DIR`) |

## Repository layout

```
src/app/(app)/          signed-in pages: overview, office, floor, employees, admin
src/app/api/**/route.ts JSON API (one route handler per resource)
src/app/auth/           sign-in and error pages
src/components/map2d/   SVG viewer and shared blueprint layers
src/components/editor/  layout editor (canvas, tools, panels, dialogs, floor-plan import wizard)
src/components/map3d/   3D scene and 3D editor (camera rig, lighting, rooms and walls, instanced furniture and
                        workstations, stairs / elevators, grow-in animation)
src/components/assistant/  the built-in AI assistant panel
src/components/assign/  seat assignment mode
src/lib/auth/           Auth.js config, provisioning, guards
src/lib/map/            map types, zod schema, decor migration, geometry (rooms, walls, doors, snapping,
                        batch ops, renumbering, room fill), object catalog and 3D object DSL
src/lib/import/         roster import: parse → diff → apply
src/lib/llm/, src/lib/ai/  model providers and JSON extraction; floor-plan, workstation and photo-to-object prompts
src/lib/assistant/      assistant + MCP: shared tools, previews, signed proposals, execution
src/stores/             zustand stores (editor, view, drag, clipboard, library)
prisma/                 schema and migrations
tests/                  vitest unit tests for the pure modules
```

## Requests, authentication and permissions

- **Edge proxy** (`src/proxy.ts`) only publishes the request path in an `x-pathname` header. It never
  authenticates: behind a reverse proxy and under a subpath it cannot reliably read secure cookies.
- **Pages**: `src/app/(app)/layout.tsx` calls `requireUser()`, which redirects anonymous visitors to the
  sign-in page with a sanitized `callbackUrl`.
- **API handlers** all follow one shape (`src/lib/api.ts`):

  ```ts
  export async function POST(req: Request) {
    try {
      const actor = await gateApi({ office: officeId, need: "EDITOR" });
      // …
    } catch (e) {
      return apiError(e); // ApiError → JSON, ZodError → 400, unique/serialization conflicts → 409
    }
  }
  ```

- **Roles** form a lattice (`src/lib/permissions.ts`): `USER < EDITOR < MANAGER < ADMIN < SUPER_ADMIN`.
  `USER`, `ADMIN` and `SUPER_ADMIN` are global roles; `EDITOR` and `MANAGER` are granted per office
  (`OfficePermission`). `ADMIN` implies `MANAGER` on every office.

  | Capability | Needs |
  |---|---|
  | View, search, export | any signed-in user |
  | Assign / move / swap / release seats, edit employees of the office | office `EDITOR` |
  | Edit the layout, import rosters, grant `EDITOR` | office `MANAGER` |
  | Create offices, grant `MANAGER`, department colors, global audit log | `ADMIN` |
  | Promote or demote admins (the last super admin cannot be demoted) | `SUPER_ADMIN` |

- Office grants are **not** stored in the JWT. Every mutating request looks up the grant row, so revoking
  access takes effect immediately. The global role is refreshed from the database on a short TTL.
- Sign-in methods (local accounts, a generic OpenID Connect provider, and a development-only login) are
  configured through environment variables; see the deploy guide. Bootstrap super admins are listed in
  `SUPER_ADMIN_EMAILS`.

## Data model

| Table | Purpose | Key constraints |
|---|---|---|
| `User` | sign-in account and global role | unique login identity |
| `Office` | region / city / name / address; the sidebar groups offices by region then city | unique `(region, city, name)` |
| `Floor` | one map: size (cm), grid, background image key, `decor` JSON, `version` | unique `(officeId, name)` |
| `Department` | name and stable color, created on import | unique name |
| `Zone` | department-tinted area on a floor (rect or polygon) | |
| `Employee` | the roster (imported or edited by hand), optionally linked to a `User` | unique `employeeKey` |
| `Seat` | geometry, code, status, style, current occupant | unique `(floorId, code)`; unique `employeeId` (one seat per person) |
| `OfficePermission` | per-office `EDITOR` / `MANAGER` grant | primary key `(userId, officeId)` |
| `AuditLog` | who changed what, with before / after JSON; one `batchId` per import or layout save | |
| `ObjectType` | custom 3D objects generated from photos | unique `key` |

Rules worth knowing:

- **Employee identity** is `employeeKey`, derived from the employee number by `accountMatchKey`
  (`src/lib/employee-key.ts`): NFKC-normalized, whitespace removed and case-folded, with no assumption
  about the format — `E-1001`, `e-1001` and `Ｅ－１００１` match, while `E1001` and `E-1001` do not, and
  leading zeros count. The number as typed is kept in `employeeNo`.
- **Seat codes** are unique per floor. Imports look codes up across the whole office and ask for a floor
  column only when a code is ambiguous.
- **Moving** someone is one transaction: release the old seat, then assign the new one, so the
  one-seat-per-person constraint always holds. Seat status (`ACTIVE`, `RESERVED`, `DISABLED`) is stored;
  free versus occupied is derived from `employeeId`.
- Departments never come from the identity provider; they come from roster imports or manual edits.

## Map model

All map geometry uses **integer centimetres with y pointing down**. A rectangle's `(x, y)` is its
unrotated top-left corner and `rotation` (degrees) turns it around its centre.

- `Seat` and `Zone` rows are relational. Everything else lives in `Floor.decor`, a JSON document with
  `schemaVersion: 2` and an `elements` array of rooms, walls, doors, labels and furniture
  (`src/lib/map/types.ts`, validated by `src/lib/map/schema.ts`).
- **Migration never empties a floor.** `parseDecor` tries v2, then migrates v1 with `migrate.ts`, and only
  falls back to an empty layout for data that is neither.
- **Rooms** (`RoomEl`) are rectilinear polygons: clockwise, every edge horizontal or vertical, no rotation
  (`rectilinear.ts`). Room interiors may not overlap; shared edges are encouraged (`rooms.ts`).
  Corridors are rooms without walls.
- **Walls are derived, not stored** (`walls.ts::deriveWalls`): room edges are grouped by line, overlapping
  intervals are merged so neighbouring rooms share one wall, and door openings are subtracted. Stored
  `WallEl`s are only for free-standing or diagonal walls.
- **Doors** (`DoorEl`) are anchored to a room edge or a wall segment with an offset, width, swing and hinge
  side (`doors.ts::resolveDoor`). Deleting the host deletes its doors.
- **Furniture** (`FurnitureEl`) references the built-in catalog by `typeKey` (`catalog.ts`); custom objects
  use `typeKey: "custom"` plus a `typeId` pointing at an active `ObjectType`, checked on save.
- **Mounting** (`mount.ts`): each catalog item says how it is placed — on the floor (default), `flat` (rugs),
  `table` (lamps, coffee machines: must sit entirely on an item with a `surface` height or on a desk, and the
  3D view lifts them to that height), `wall` (art: lower furniture may stand under its `elevation`) or
  `ceiling` (pendant lights: anything may stand underneath). L-shaped items declare a `notch` so their empty
  corner stays usable. The 3D editor's placement check, the sample-floor validator and the 2D draw order
  (rugs → floor → tabletop → wall → ceiling) all use these rules.

## 2D viewer and editor

The 2D map is SVG: a few hundred seats and decorations are cheap for the DOM, CSS variables give dark mode
for free, text stays crisp at any zoom, and the DOM doubles as the SVG / PNG export format.

- **Layers** (shared by viewer and editor, `map2d/blueprint-layers.tsx`): paper and grid → background
  image → room floors → department zones → derived walls → doors → furniture glyphs → seats → labels →
  editor overlays. Stroke widths stay constant on screen; walls use their real thickness.
- **Editor state** is a zustand store with zundo history (`stores/editor-store.ts`). Drags write transient
  overrides and commit once on release through `patchMany`, so one gesture is one undo step.
- **Geometry** goes through pure modules: `transform.ts` (move / resize / rotate any element; moving a door
  slides it along its host edge), `snap.ts` (candidates collected when a gesture starts: element edges and
  centres, wall faces with clearance, floor bounds, equal spacing; ⌥ disables, ⇧ locks the axis),
  `batch.ts` (align, distribute, rotate, mirror, duplicate), `renumber.ts`, `room-fill.ts` (fill a room
  with desk rows). The clipboard (`stores/clipboard-store.ts`) survives switching floors.
- **Saving**: `PUT /api/floors/[id]/layout { baseVersion, ops }` runs in one transaction and bumps
  `Floor.version`. A stale `baseVersion` returns `409 version_conflict`; the editor offers to reload or to
  force-save the local changes over the newer version. Autosave is debounced and also triggered by ⌘S and tab hiding.
- **Assignment mode** uses its own pointer-based drag (`stores/drag-store.ts`, `hooks/use-drag-session.ts`):
  seats carry `data-seat-id` and the drop target is found with `elementFromPoint`. Assign, release and swap
  have their own endpoints and do not touch `Floor.version`, so people assigning seats never conflict with
  people editing the layout.

## 3D view

The 3D view is loaded lazily and renders the same floor scene as the 2D view.

- **Workstations and catalog objects** are described by a small DSL (`lib/map/object-spec.ts`): an
  `ObjectSpec` is a footprint plus a list of parts (`box`, rounded box, `cylinder`, `cone` (a frustum for
  lamp shades and pots), `sphere`) in cm with y up and the origin at the centre of the footprint on the floor.
  Colors are hex values or theme tokens (`$desk`, `$chair`, `$screen`, `$stone`, `$cushion`, `$light`, …)
  resolved at render time, so objects follow the theme and department colors. Built-in specs are in
  `object-specs.ts` (workstation parts, stairs, elevators) and `prop-specs.ts` (the rest of the library),
  written with the helpers in `spec-kit.ts`.
- **Rendering** (`map3d/procedural-object.tsx`) flattens every part on a floor into one `InstancedMesh` per
  shape and material class (solid, glass, and unlit `$light` parts for lamps and light strips), writing the
  instance matrices and colours directly, so a full floor costs a handful of draw calls and no per-part React
  components. Rebuilding all instances of the largest sample floor (≈6,500 parts) takes a few milliseconds.
- **Workstation dressing** (`lib/map/workstation-dressing.ts`) decides, deterministically from the seat id,
  what sits on each desk — plants, lamps, mugs, photo frames, books, dual monitors — and how far the chair is
  pulled out, so rows of desks do not look cloned. Free desks stay tidy, disabled ones bare; the 3D view and
  the 2D 「渲染」 style draw the same result.
- **Furniture** (`map3d/furniture.tsx`) renders every catalog and custom object from its spec through the
  same instanced batches (glass parts in a separate transparent batch); there are no external model files.
  The library thumbnails (`map3d/object-thumbnail.tsx`) and the 2D 「渲染」 style (`map2d/render-glyphs.tsx`,
  a top-down projection of the spec) use the same specs, so 2D, 3D and the library agree.
- **Stairs and elevators** are fixtures (`lib/map/fixtures.ts`): a `stairs` room, a car-sized `elevator`
  room or the `elevator` / `stairs-*` catalog objects become one plan that both `map2d/fixtures-2d.tsx`
  and `map3d/fixtures-3d.tsx` draw (with door / car animation in the 「渲染」 style).
- **Display styles** (`?style=standard|drawing|render`, `lib/map/render-style.ts`) apply to the 2D view,
  the 3D view and the editor: 「图纸」 shows the uploaded drawing (cleaned up by an SVG filter) under a
  white-model palette, 「渲染」 uses material patterns and spec projections.
- **Camera** (`map3d/camera-rig.tsx`): orthographic, left-drag pans, right-drag orbits, wheel zooms towards
  the pointer, arrows pan, Q/E turn, 0 resets. Walls can be low, full height or hidden.
- **3D editing** (`editor/editor-3d.tsx`) shares the editor store, autosave and undo with the 2D canvas:
  drag out rooms and zones, place library items, move and resize with grid snapping.
- **Labels** are drawn into canvas textures with system fonts; drei's `<Text>` is not used because its
  default font is downloaded at runtime.
- Lighting is a hemisphere light, one shadow-casting directional light fitted to the floor, a GPU-generated
  environment and baked contact shadows. Rooms get procedural floor textures by room type.
- drei instanced batches (walls, doors, fixtures, seat hit boxes) compute their matrices for two frames
  after mounting; while the floor grows in, they update every frame and remount afterwards
  (`map3d/grow-in.tsx::useInstanceFrames`). The procedural furniture batches write local instance matrices
  directly, so the grow-in scale applies to them without extra work.

## Roster import and export

`src/lib/import/{parse,diff,apply}.ts`:

1. **Parse** Excel, CSV or pasted tables. Column order does not matter and Chinese or English headers are
   recognised.
2. **Diff** against the office (`merge` or full `replace`) into per-row actions: create or update
   employees; assign, move, release seats; deactivate leavers. Errors block the whole import, warnings do
   not. The preview returns the normalized rows and a hash of the diff.
3. **Apply** recomputes the diff inside a serializable transaction. If the hash no longer matches, it
   returns `409 preview_stale` instead of applying changes the user never saw.

The seat-table export uses the same headers as the import, so export → edit → import round-trips.

## AI features (optional)

Without model configuration the AI buttons fall back to manual flows; the APIs answer
`503 ai_not_configured`, and model-side failures return `502 ai_failed` with a message.

- **Configuration** (`src/lib/llm/settings.ts`, `admin.ts`; UI: the top-bar 「AI 模型」 dialog, ADMIN to edit):
  one instance-wide main model (`chat`: assistant) and an optional vision model (`vision`: floor-plan and
  photo recognition; absent = same as main). Saved settings live in the `AiModelSetting` table and win over
  the `LLM_*` environment variables, which remain the fallback. Reads are cached for a few seconds on
  `globalThis` and invalidated on every save, so changes apply without a restart. API keys are sealed with
  AES-256-GCM under a key derived from `AUTH_SECRET` by HKDF (`secret.ts`); the browser only ever sees the
  last four characters (demo guests not even that), a saved key is only sent back to the address it was
  saved for, and a keyless vision setting borrows the main key only at the very same address. A key that
  can no longer be decrypted (rotated `AUTH_SECRET`) counts as not configured and asks for a new one.
  Changes are audited (`ai.update` / `ai.remove`) without keys.
- **One entry point**: AI is configured only in the 「AI 模型」 button in the top bar, right next to the theme
  toggle and visible to everyone (`components/ai-settings/ai-button.tsx`, open state in
  `stores/ai-dialog-store.ts`, content `ai-dialog-body.tsx` loaded on first open). Admins get the full settings
  (`ai-settings.tsx`: providers, paste-a-key detection, model picker, 「测试连接」, the optional vision model
  defaulting to 同主模型, with a note when the main model is known not to read images, `presets.ts::knownTextOnly`);
  other signed-in users get a read-only view (provider and model, no address or key); demo guests get their key
  form (`DEMO_AI=byok`, `guest-key.tsx`) or one line that the public demo runs no AI with a link to the repository
  (`DEMO_AI=off`). Every other place that needs AI and can't use it (assistant window, floor-plan wizard's
  recognition box, 「从照片生成」) shows one line (`ai-reminder.tsx`, texts in `lib/ai/status.ts`) pointing back to
  the top-bar 「AI 模型」, whose name opens the same dialog; there are no embedded forms. Server errors
  (`503 ai_not_configured`, `llm/not-configured.ts`) use the same sentences. Old `/admin/ai` links redirect to the
  app with `?ai`, which opens the dialog. `/api/ai/status` (`AiStatus`: mode `server` / `byok` / `off`, which
  provider and model, `canConfigure`) feeds all of this through `useAiStatus`, which also exposes the request
  headers for guests' own keys.
- **Request-scoped model choice** (`src/lib/llm/byok.ts::requestAi`): every AI route asks for the model of the
  current request. Signed-in users get the server configuration. Demo guests never get it: with `DEMO_AI=off`
  (default) they get nothing (below), with `DEMO_AI=byok` only their own key.
- **Demo without AI** (`DEMO_AI=off`, the default): the public demo is a showcase and doesn't spend the owner's
  compute. AI routes pass `gateApi({ ai: true })` (`guestPrecheck({ ai: true })` before large bodies), which
  refuses guests with `403 demo_ai_off` before the body or any `x-ai-*` header is read; `requestAi` and
  `guestConnect` check again. Covered routes: assistant chat / upload / context / execute, floor-plan and object
  recognition, the guest key check. MCP refuses the guest account regardless.
- **Guest bring-your-own-key** (`DEMO_AI=byok`): the guest pastes a key into the top-bar 「AI 模型」 dialog (the
  only key form); it is kept in that browser's localStorage (`lib/ai/byok-client.ts`) and sent with each AI
  request as `x-ai-key` / `x-ai-provider` / `x-ai-region` / `x-ai-model` (`byok-shared.ts`). The server uses it
  for that request only: it is never stored, audited, logged or echoed, and provider error texts are scrubbed of
  it (`connect.ts::scrubKey`, applied in both providers and in discovery). SSRF guard: guests can only name a
  preset with an official https address (`GUEST_PRESETS`: no custom endpoint, no Ollama / LM Studio / vLLM) and
  an index into that preset's official addresses; the URL is looked up server-side, the guest connect route
  rejects any extra body field, and guest requests use a fetch that refuses redirects. The model must be a preset
  model or one the provider lists (lists cached per provider, never per key). Guest AI calls are rate-limited
  per IP and hour (`DEMO_AI_CALLS_PER_HOUR`, default 30) on top of the per-minute demo limits, and every outbound
  guest AI call (each model request, model listing, key check) holds one of `DEMO_AI_MAX_CONCURRENT` (default 2)
  site-wide slots (`demo/guest.ts::withGuestAiSlot`, `rate-limit.ts::ConcurrencyGate`); when they're taken the
  call gets `429 ai_busy` ("busy, try later") immediately, without queueing and without spending the hourly
  quota. MCP stays closed to guests.
- **Provider presets** (`src/lib/llm/presets.ts`, logos in `public/providers/`): OpenAI, Claude, Gemini,
  DeepSeek, 通义千问, 智谱 GLM, Kimi, 豆包 up front; Grok, OpenRouter, Mistral, Groq, Z.ai, MiniMax,
  硅基流动, Meta, Ollama, LM Studio, vLLM under 「更多」; plus custom OpenAI- or Anthropic-compatible
  endpoints. Pasting a key into a row connects it (`connect.ts`, `discover.ts`): a key with a recognisable
  prefix goes to its own provider and is never sent to the row it was pasted under, regional alternate
  addresses are tried, the provider's model list decides the starting model (recommended first, then the
  preset's patterns), and providers without a model list are probed with their recommended models.
  「测试连接」 sends one tiny completion (with a 32 px image for the vision slot) and reports latency or the
  provider's error, translated; non-JSON bodies are never echoed back.
- **Providers** (`src/lib/llm`): Anthropic or any OpenAI-compatible endpoint, with text and image message
  parts. `getProvider(slot)` / `isLLMConfigured(slot)` are async and read the effective configuration. Replies are parsed with `extractJsonObject` (strips
  reasoning blocks, finds the first parseable object) rather than provider-specific `response_format`,
  which self-hosted servers support unevenly. Calls go through a concurrency limiter with timeouts.
- **Floor-plan import** (`src/lib/ai/floorplan*.ts`, `workstations.ts`, editor wizard; entry: floor header
  「导入 → 导入户型图」, the editor's floor panel and empty states): the image is downscaled in the browser,
  the model returns rooms, walls, doors, dimension hints, seat areas and individual desks (code, size,
  facing) in 0–1000 image coordinates. An optional tiled pass reads four overlapping high-resolution crops
  and merges duplicate detections. Open-plan areas become zones, not walled rooms. The user reviews rooms
  (vertices snap to detected image edges) and desks (drag, fix codes, fill regular blocks by rows and
  columns), calibrates the scale (metric or imperial dimension text; unit-less numbers are never guessed),
  and the result is written to the editor as one undo step and saved. The wizard then offers a roster
  import that matches people by seat code. The review state can be saved as an `office-floorplan` v1 JSON
  package (image + recognition + scale, no employee data or database ids) and reopened elsewhere.
- **Object builder** (`src/components/objects/object-studio.tsx`, `src/lib/map/object-builder.ts`): custom
  objects are assembled from parts (box, rounded box, cylinder, sphere) with live 3D and top-down previews,
  starting from a template, a blank object or a photo. With AI configured, a photo is turned into an
  `ObjectSpec` (`src/lib/ai/object-*.ts`) that is validated, fitted into its footprint and opened in the same
  builder for part-by-part edits; regenerating with feedback is supported. Saved objects become
  `ObjectType` rows that appear in the editor's library and can be edited later.

## Assistant and MCP (optional)

`src/lib/assistant/` holds one set of business tools used by both the built-in assistant and the MCP
endpoint: `list_offices`, `find_employees`, `list_seats`, `preview_roster`, `preview_move`, `export_seats`,
`recognize_floorplan`, `preview_layout` (MCP adds `preview_roster_file` and `execute_proposal`).

- **Previews, not writes.** Tools that change data only return a proposal: the concrete changes plus a
  token signed with `AUTH_SECRET` that binds the user, the exact parameters and a hash of the current data
  for 15 minutes. `execute` re-verifies the token, re-checks the account and office grants, recomputes the
  state inside a serializable transaction (`409 preview_stale` if anything changed), applies the change and
  writes audit rows with a receipt keyed by the token nonce, so a replay does nothing.
- **Permissions** are today's: reads follow what any signed-in user can see; changes need office `MANAGER`
  (a move needs it on both the source and the target office); inactive accounts and revoked grants are
  refused at preview and at execution. Moves never displace other people.
- **Assistant** (`/api/assistant/*`, 「AI 助手」 in the bottom-right corner): the model picks one tool per turn and sees only the
  tool definitions, the user's office list and query results; it cannot execute proposals. Uploaded
  CSV / XLSX rosters are kept server-side and passed to the tools whole. Floor-plan images and import
  packages open the import wizard on the chosen floor.
- **Assistant window** (`components/assistant/`): a launcher in the bottom-right corner for every signed-in
  user opens a non-modal floating window (`components/ui/floating-window.tsx`): no overlay, the page stays fully
  usable, drag by the title bar, resize from edges and corners, minimise to a title bar, close (the conversation
  stays mounted); key presses inside the window don't reach the page's shortcuts and Esc closes it; position,
  size and open state are remembered per browser (`stores/assistant-window-store.ts`, localStorage). Narrow
  screens get an undimmed bottom sheet. Right-docked floor panels and the 3D editing toolbar leave the corner
  free. The window shows the chat when a model is usable (`useAiStatus().chat`; guests' own key with
  `DEMO_AI=byok`), otherwise the one-line reminder pointing to the top-bar 「AI 模型」.
- **MCP** (`POST /api/mcp`): stateless Streamable HTTP with JSON responses via the official TypeScript SDK,
  configured in code: `MCP_CREDENTIALS` maps SHA-256 token hashes to existing user ids
  (`mcp-credentials.ts`). `pnpm mcp:token -- --user <email|id>` (`scripts/mcp-token.ts`) creates an `esk_` +
  32-byte token, prints it once with the entry to add (merged into an existing value with `--existing`) and
  client snippets for Claude Code, Claude Desktop and Cursor, with the endpoint derived from `AUTH_URL` (base
  path included). A token acts as its user with that user's current permissions; revoking = removing the entry.
  The endpoint is off (404) without `MCP_CREDENTIALS`; browser origins must match `AUTH_URL` or
  `MCP_ALLOWED_ORIGINS`; the demo guest account is always refused (403).
- **Demo mode**: guests use the assistant only with their own key (see AI features). Previews and executions
  go through `requireOffice`, which narrows the guest exactly like the UI (`demo/mode.ts`): sample offices
  editable, guest-created offices manageable, offices created by other accounts read-only, rechecked inside the
  execution transaction; `list_offices` reports `canManage` by the same rule.

See [office-import-and-assistant.md](office-import-and-assistant.md) (Chinese) for usage and MCP setup.

## Deployment notes

- **Subpath hosting** needs four pieces to agree, all already wired: `NEXT_BASE_PATH` at build time,
  `AUTH_URL` ending in `<base path>/api/auth`, the Auth.js handler wrapper that restores the base path
  (`src/lib/auth/handlers.ts`), and the client fetch patch for `/api/...` calls (`src/lib/api-client.ts`).
- **Offline friendly**: fonts come from the `geist` package, 3D furniture is procedural, and nothing is
  fetched from a CDN at runtime. Only the optional AI features call out.
- **Container image**: `output: "standalone"` in `next.config.ts`; the Docker image runs
  `prisma migrate deploy` on start, then `node server.js`.

## Tests

`pnpm test` runs vitest over the pure modules: import parsing and diffing, employee keys, permissions,
layout diffing, decor migration, rectilinear geometry, wall derivation, rooms, snapping, batch operations
and renumbering, room fill, LLM JSON extraction, floor-plan normalization, workstation recognition and
tiling, the object DSL and the built-in library (every item's spec, size, 2D glyph and mounting rules,
workstation dressing), stairs / elevator fixtures, 3D building, the assistant's previews and execution
(permissions, expiry, tampering, replays, the demo guest's office narrowing), the MCP transport through the
real SDK and the generated credentials, AI provider presets and key detection, key encryption, the
database-over-env precedence, the guest refusals on the AI settings routes, guest bring-your-own-key (SSRF
guard, the key never reaching the database / audit / logs / responses, the server model never used for guests,
the hourly rate limit) and the floating window's geometry. Tests need no database.
