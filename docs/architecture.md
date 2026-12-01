# Architecture

employee-seats is a single Next.js application backed by PostgreSQL. Each office floor is an editable
map: rooms, walls, doors and furniture drawn like a blueprint, plus seats that employees are assigned to.
The same floor data drives a 2D SVG view, a 3D view and the editor. This document is the map of the code
for contributors; user-facing setup lives in the [README](../README.md) and [deploy guide](deploy.md).

Code comments and UI strings are in Chinese (the UI is Chinese-only, no i18n framework).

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
src/components/map3d/   3D scene (lighting, rooms and walls, instanced workstations, glTF props)
src/components/assign/  seat assignment mode
src/lib/auth/           Auth.js config, provisioning, guards
src/lib/map/            map types, zod schema, decor migration, geometry (rooms, walls, doors, snapping,
                        batch ops, renumbering, room fill), object catalog and 3D object DSL
src/lib/import/         roster import: parse → diff → apply
src/lib/llm/, src/lib/ai/  model providers and JSON extraction; floor-plan and photo-to-object prompts
src/stores/             zustand stores (editor, view, drag, clipboard, library)
prisma/                 schema and migrations
public/models/          bundled glTF furniture (Kenney, CC0)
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
  `ObjectSpec` is a footprint plus a list of parts (`box`, rounded box, `cylinder`, `sphere`) in cm with
  y up and the origin at the centre of the footprint on the floor. Colors are hex values or theme tokens
  (`$desk`, `$chair`, `$screen`, …) resolved at render time, so objects follow the theme and department
  colors. Built-in specs are in `object-specs.ts`.
- **Rendering** (`map3d/procedural-object.tsx`) batches every part on a floor into four instanced unit
  geometries, one per shape, so a full floor costs a handful of draw calls.
- **Props** use bundled Kenney glTF models (`lib/map/glb-props.ts`), compressed with meshopt. Draco is
  avoided on purpose because its decoder is fetched from a CDN. Objects without a model fall back to their
  procedural spec.
- **Labels** are drawn into canvas textures with system fonts; drei's `<Text>` is not used because its
  default font is downloaded at runtime.
- Lighting is a hemisphere light, one shadow-casting directional light fitted to the floor, a GPU-generated
  environment and baked contact shadows. Rooms get procedural floor textures by room type.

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

- **Providers** (`src/lib/llm`): Anthropic or any OpenAI-compatible endpoint, chosen by environment
  variables, with text and image message parts. Replies are parsed with `extractJsonObject` (strips
  reasoning blocks, finds the first parseable object) rather than provider-specific `response_format`,
  which self-hosted servers support unevenly. Calls go through a concurrency limiter with timeouts.
- **Floor-plan import** (`src/lib/ai/floorplan*.ts`, editor wizard): the image is downscaled in the
  browser, the model returns rooms, walls, doors and dimension hints in 0–1000 image coordinates, and the
  result is squared up into rectilinear rooms. The user reviews it on top of the image (vertices snap to
  detected image edges), calibrates the scale with a known distance, then the result becomes ordinary
  editable rooms, walls and doors.
- **Object builder** (`src/components/objects/object-studio.tsx`, `src/lib/map/object-builder.ts`): custom
  objects are assembled from parts (box, rounded box, cylinder, sphere) with live 3D and top-down previews,
  starting from a template, a blank object or a photo. With AI configured, a photo is turned into an
  `ObjectSpec` (`src/lib/ai/object-*.ts`) that is validated, fitted into its footprint and opened in the same
  builder for part-by-part edits; regenerating with feedback is supported. Saved objects become
  `ObjectType` rows that appear in the editor's library and can be edited later.

## Deployment notes

- **Subpath hosting** needs four pieces to agree, all already wired: `NEXT_BASE_PATH` at build time,
  `AUTH_URL` ending in `<base path>/api/auth`, the Auth.js handler wrapper that restores the base path
  (`src/lib/auth/handlers.ts`), and the client fetch patch for `/api/...` calls (`src/lib/api-client.ts`).
- **Offline friendly**: fonts come from the `geist` package, 3D models and the meshopt decoder ship with
  the app, and nothing is fetched from a CDN at runtime. Only the optional AI features call out.
- **Container image**: `output: "standalone"` in `next.config.ts`; the Docker image runs
  `prisma migrate deploy` on start, then `node server.js`.

## Tests

`pnpm test` runs vitest over the pure modules: import parsing and diffing, employee keys, permissions,
layout diffing, decor migration, rectilinear geometry, wall derivation, rooms, snapping, batch operations
and renumbering, room fill, LLM JSON extraction, floor-plan normalization and the object DSL. Tests need no
database.
