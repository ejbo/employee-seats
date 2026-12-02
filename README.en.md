# employee-seats

[中文](README.md)

An open-source, self-hosted office seat map. Every floor is an editable blueprint: draw rooms, place desks,
import your roster and drag people onto seats. The same data powers a 2D floor plan and a 3D view, and
anyone who signs in can search for a colleague and see where they sit.

The interface is in Chinese and English.

![Overview](docs/screenshots/overview.png)

| 2D floor plan | 3D view |
|---|---|
| ![2D floor plan](docs/screenshots/floor-2d.png) | ![3D view](docs/screenshots/floor-3d.png) |

| Editor | Roster import |
|---|---|
| ![Editor](docs/screenshots/editor.png) | ![Import](docs/screenshots/import.png) |

## Features

- **Browse and search**: region → city → office → floor; global search by name, employee number or seat
  code with a fly-to animation; department-tinted zones with a filterable legend; `?seat=A12` deep links;
  export to PNG, SVG and Excel.
- **Blueprint editor**: drag out rooms, pull edges and corners, combine rectangles into L-shapes. Walls are
  derived from room outlines, so neighbouring rooms share one wall. Doors snap to walls and slide along
  them. Smart snapping with guides, dimensions and rulers; align, distribute, rotate, mirror, renumber, fill
  a room with desks, copy and paste across floors; undo and redo, autosave, and conflict protection when
  several people edit.
- **Object library**: 80+ procedural objects — standing desks, sectional sofas, lounge chairs, café booths, a
  kitchen island, coffee machines, meeting TVs, glass partitions, focus pods, plants of all sizes, pendant
  lights, a logo wall, a table-tennis table… with 3D thumbnails; drag them in or stamp them. Tabletop items
  (lamps, coffee machines) sit on the table below them, and rugs and pendant lights can overlap furniture.
  "Custom object" builds new objects from geometric parts with a live 3D preview; saved objects are available
  on every floor and stay editable.
- **Seat assignment**: drag unseated employees onto seats; move, swap and release; leavers free their seat.
- **3D view and 3D editing**: procedural workstations (chair colour by department, screens lit when
  occupied, and every desk dressed a little differently with plants, lamps, mugs or dual monitors), parametric furniture, stairs and elevators, floor materials by room type, instanced rendering
  for whole floors; low, full-height or hidden walls; pan, orbit, Q/E to turn. Edit mode works in 3D too —
  drag out rooms and zones, place library items — sharing autosave and undo with the 2D editor.
- **Display styles**: plain blueprint, 「图纸」 (the uploaded drawing underneath, with seats on top) and
  「渲染」 (materials, top-down furniture, animated elevators), in 2D, 3D and the editor.
- **Roster import**: Excel, CSV or pasted tables. Headers are recognised automatically and can be mapped by
  hand when they aren't. Preview every change (new, updated, seated, moved, released, left) before applying;
  rows with problems say how to fix them; merge or full replace.
- **Floor-plan import**: trace rooms over an uploaded floor plan, calibrate the scale and get editable rooms,
  walls and doors — or just use the image as a background. With AI configured, a vision model reads rooms,
  desk areas and every desk's code and facing (optionally in overlapping high-resolution tiles); after review
  everything is generated in one step and a roster can seat people by seat code. The review can be saved as a
  package and continued on another machine.
- **AI assistant and MCP** (needs AI): the 「AI 助手」 in the bottom-right corner opens a floating window that
  never blocks the page (drag, resize, minimise; position remembered per browser). It answers questions about
  people and free seats, changes employee details, moves a department or a list of people to another floor and
  exports seat tables. Every change is shown as a preview first and only applied, with an audit trail, once
  confirmed. The same tools are available to external agents such as Claude or Cursor over MCP (`/api/mcp`). See
  [office-import-and-assistant.md](docs/office-import-and-assistant.md) (Chinese).
- **Photo to 3D object** (needs AI): turn a photo of a piece of furniture into a parametric 3D model, refine
  it with feedback, then adjust it part by part in the object builder.
- **Demo offices and a short guide**: load four sample offices (7 floors, 100+ rooms, almost 900 pieces of
  furniture, 300+ people: a lobby with a logo wall, a café with a kitchen island, game rooms, a reading corner,
  focus pods) in one click; first-time users get a few pointers on the floor page, which they can replay from the user menu.
- **中 / EN**: switch languages from the top bar or the sign-in page; the choice is remembered per browser, and
  the first visit follows the browser's language. Office, employee and department names show as entered.
- **Roles and audit**: super admin → admin → office manager → seat editor → employee; every change is
  logged.
- **Works offline**: fonts ship with the app, 3D furniture is procedural and nothing is loaded from a CDN.
  Only the optional AI features and the Jboo integration talk to external services.

## Quick start

### Docker Compose

```bash
git clone https://github.com/ejbo/employee-seats.git
cd employee-seats
echo "AUTH_SECRET=$(openssl rand -base64 32)" >> .env
docker compose up -d --build                         # http://localhost:3000
```

The first visit asks you to create the super-admin account. To see it in action, open 管理 (Admin) and
choose 加载示例办公室 (load sample offices), or run `docker compose --profile demo run --rm seed`.

The app container applies database migrations on start. Database files and uploads live in the
`db-data` and `uploads` volumes. To serve under a subpath such as `https://example.com/seats`, set
`NEXT_BASE_PATH=/seats` and `AUTH_URL=https://example.com/seats/api/auth` in `.env`, then run
`docker compose up -d --build` again.

### Local development

Requires Node.js 22, pnpm 11 and PostgreSQL 16 or newer.

```bash
pnpm install
cp .env.example .env.local     # set DATABASE_URL and AUTH_SECRET
pnpm db:migrate
pnpm db:seed                   # optional: sample offices (re-runnable; --remove removes them)
pnpm dev                       # http://localhost:3000, create the super admin on first visit
```

To skip account creation locally, set `ENABLE_DEV_LOGIN=true`, `AUTH_LOCAL=false` and
`SUPER_ADMIN_EMAILS=admin@example.com` in `.env.local` and use the development login with
`admin@example.com`. See [CONTRIBUTING.md](CONTRIBUTING.md) for conventions and tests.

## Configuration

Everything is configured through environment variables; [`.env.example`](.env.example) lists all of them.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string with `?schema=employee_seats` |
| `AUTH_SECRET` | session secret (`openssl rand -base64 32`); keep it stable |
| `AUTH_URL` | public URL of the app; under a subpath it ends in `/api/auth` |
| `NEXT_BASE_PATH` | subpath such as `/seats`; build-time, so rebuild after changing it |
| `UPLOAD_DIR` | where floor-plan backgrounds and other uploads are stored |
| `FRAME_ANCESTORS` | sites allowed to embed the app in an iframe (space- or comma-separated origins) |
| `DEMO_MODE` | public demo mode (see below), off by default |

**Sign-in** (several methods can be enabled at once; the login page shows only those)

| Method | Variables |
|---|---|
| Local accounts (email and password, on by default) | `AUTH_LOCAL`; `AUTH_ALLOW_SIGNUP` for self-service sign-up (off by default); `AUTH_ALLOWED_EMAIL_DOMAINS` |
| OpenID Connect (Keycloak, Authentik, Okta, Microsoft Entra ID, Google Workspace…) | `OIDC_ISSUER` `OIDC_CLIENT_ID` `OIDC_CLIENT_SECRET` `OIDC_DISPLAY_NAME`, optional `OIDC_EMPLOYEE_NO_CLAIM` |
| Jboo (see below) | `JBOO_URL` `JBOO_APP_ID`, optional `JBOO_SECRET_KEY` |
| Development login (local only, ignored in production) | `ENABLE_DEV_LOGIN=true` |
| Emails that become super admin | `SUPER_ADMIN_EMAILS` (comma-separated) |

Signed-in accounts are linked to roster employees by employee number or email.

**AI (optional)** is configured in exactly one place: the 「AI 模型」 button in the top bar, next to the theme
toggle. An admin picks a provider there and pastes an API key; no config files, no restart. Other signed-in users
see the same dialog read-only (which provider and model are in use, never the address or key). The list leads with OpenAI, Claude, Gemini, DeepSeek, Qwen (通义千问), Zhipu GLM, Kimi
and Doubao (豆包); 「更多」 adds Grok, OpenRouter, Mistral, Groq, Z.ai, MiniMax, SiliconFlow (硅基流动), Meta and
local Ollama / LM Studio / vLLM, and any OpenAI- or Anthropic-compatible endpoint can be added as custom. A key
pasted under the wrong provider connects to the one it belongs to. Besides the main model you can set a separate
vision model for floor-plan and photo recognition (it defaults to the main model, and the dialog says so when the
main model is known not to read images). Keys are stored encrypted (AES-256-GCM, key derived from
`AUTH_SECRET`) and only their last four characters are ever shown.

Without settings in that dialog the environment variables are used; the dialog wins when both exist:

| Provider | Example |
|---|---|
| OpenAI | `LLM_PROVIDER=openai-compatible` `OPENAI_API_KEY=…` (`LLM_MODEL` defaults to `gpt-5.6-sol`) |
| Anthropic | `LLM_PROVIDER=anthropic` `ANTHROPIC_API_KEY=…` |
| Any OpenAI-compatible server (vLLM, Ollama, LiteLLM, model gateways) | `LLM_PROVIDER=openai-compatible` `LLM_BASE_URL=…/v1` `LLM_API_KEY=…` `LLM_MODEL=<a vision model>` |

With neither, floor plans and objects use the manual flows. Every place that needs AI (the assistant window,
floor-plan recognition, 「从照片生成」) shows a single line pointing to the top-bar 「AI 模型」 (clicking it opens
that dialog). Old `/admin/ai` links land back in the app with the dialog open.

**MCP (optional)** is configured in code / environment, not in the UI. In the deployment directory run

```bash
pnpm mcp:token -- --user admin@example.com            # add --existing to merge an existing MCP_CREDENTIALS
```

It prints a new token (shown once), the `MCP_CREDENTIALS` value to set (SHA-256 hashes mapped to user ids, never
the token itself) and ready-to-paste configuration for Claude Code (`claude mcp add --transport http …`), Claude
Desktop and Cursor; restart after setting it. A token acts as the chosen user with that account's current
permissions; revoke it by removing its entry. Without `MCP_CREDENTIALS` the endpoint is off (404); clients that
send a browser `Origin` also need `MCP_ALLOWED_ORIGINS`. See
[office-import-and-assistant.md](docs/office-import-and-assistant.md#mcp).

## Running inside Jboo

The app can also run as an app on [Jboo](https://jboo.ca): opened in Jboo's desktop or web version it signs
people in silently and follows Jboo's theme, and the app's own site gets a "Sign in with Jboo" button. One
command registers the app and writes the configuration:

```bash
JBOO_PASSWORD=<developer password> pnpm jboo:setup --jboo https://jboo.example.com --login <developer account>
```

Without `JBOO_*` nothing changes. Details (in Chinese): [docs/jboo.md](docs/jboo.md).

## Public demo

`DEMO_MODE=true` turns an instance into a public demo with no sign-in: visitors land as a shared guest who can
browse, assign seats, edit layouts, import rosters and create offices and custom objects (manual floor-plan
tracing and generation, editing and seat assignment run in the browser and stay available), while account and
permission management, the server's AI settings, MCP and deleting the sample offices are refused on the server.

`DEMO_AI` decides what guests get from AI:

- `off` (default): the public demo runs no AI. Guests still see the top-bar 「AI 模型」, the assistant launcher and
  the AI buttons, which explain in one line that the demo doesn't run AI and link to this repository to self-host;
  every AI route, recognition, assistant call and MCP refuses guests on the server, and guest keys are never read.
- `byok`: guests paste their own key in the top-bar 「AI 模型」 (and only there). It stays in that browser and
  travels with each AI request in a header; the server uses it for that request and never stores or logs it, only
  talks to the preset providers' official addresses, never lends the server's own model to guests, limits guest
  AI calls per IP (`DEMO_AI_CALLS_PER_HOUR`, default 30 an hour) and caps how many run at once across the site
  (`DEMO_AI_MAX_CONCURRENT`, default 2; extra calls get a friendly "busy, try again later").

Guest requests are
rate-limited per IP, uploads, imports and the number of things guests create are capped, and
`pnpm demo:reset` (run it nightly) removes what guests created and restores the sample offices. The owner
signs in with a local account at `/auth/login?owner`. `FRAME_ANCESTORS` lets other sites embed the app in an
iframe. Details (in Chinese): [deployment guide](docs/deploy.md#9-演示模式公开展示).

## Roster import template

On a floor page choose "导入" → "下载名单模板". Columns (any order; differently named headers can be mapped
during import):
`座位编号` seat code, `工号` employee number, `姓名` name, `部门` department, `备注` note, `楼层` floor,
`团队` team, `职位` title, `邮箱` email, `电话` phone, `状态` status. English headers such as `seat`,
`name` and `department` are recognised too. The employee number is the identity; fill in the floor only
when a seat code exists on several floors; `状态=离职` marks a leaver and frees the seat; a row with only a
seat code clears that seat. Exports use the same headers, so export → edit → import round-trips.

## Documentation

- [Deployment guide](docs/deploy.md): reverse proxy, subpath, HTTPS, upgrades
- [Architecture](docs/architecture.md): data model, map conventions, editor, 3D, AI, assistant and MCP design
- [Floor-plan quick import, AI assistant and MCP](docs/office-import-and-assistant.md) (Chinese)
- [Jboo integration](docs/jboo.md) (Chinese)
- [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md)

## Tech stack

Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · Prisma 7 + PostgreSQL · Auth.js v5 · SVG editor
(zustand + zundo) · react-three-fiber / three.js · exceljs

## License

[MIT](LICENSE). Third-party components and assets (the Geist font under OFL, three.js and the MCP
TypeScript SDK under MIT, and others) are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
