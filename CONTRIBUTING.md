# Contributing

Thanks for helping improve employee-seats. Issues and pull requests are welcome in Chinese or English.
Read [docs/architecture.md](docs/architecture.md) first; it explains how the map, editor, 3D view and
import pipeline fit together.

## Development setup

Requirements: Node.js 22 (pnpm 11 needs ≥ 22.13), pnpm 11, PostgreSQL 16 or newer.

```bash
pnpm install
cp .env.example .env.local        # set DATABASE_URL and AUTH_SECRET
pnpm db:migrate                   # create tables (schema employee_seats)
pnpm db:seed                      # optional sample offices (re-runnable; --remove removes them)
pnpm dev                          # http://localhost:3000
```

For a quick local login, set `ENABLE_DEV_LOGIN=true`, `AUTH_LOCAL=false` and
`SUPER_ADMIN_EMAILS=admin@example.com` in `.env.local`, then use the development login with
`admin@example.com` (super admin) or any other email (plain user). Browse as `http://<name>.localhost:<port>`
when several checkouts run at once: cookies on plain `localhost` are shared across ports.

No local PostgreSQL? Start a throwaway one:

```bash
docker run -d --name seats-pg -e POSTGRES_PASSWORD=seats -p 5432:5432 postgres:17-alpine
# DATABASE_URL="postgresql://postgres:seats@localhost:5432/postgres?schema=employee_seats"
```

The AI features are optional. Without `LLM_*` variables the floor-plan and photo buttons fall back to
manual flows, so you can work on everything else without an API key.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Next.js dev server |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint (Next.js config, including the React Compiler rules) |
| `pnpm test` / `pnpm test:watch` | vitest; no database needed |
| `pnpm build` | `prisma generate` + `next build` (standalone output) |
| `pnpm db:migrate` | create and apply a migration in development |
| `pnpm db:deploy` | apply pending migrations (production) |
| `pnpm db:seed` | load demo data (refuses to run with `NODE_ENV=production` unless `--force`) |
| `pnpm db:studio` | Prisma Studio |
| `pnpm preflight` | pre-deployment checks for environment, database and build |

Before opening a pull request, run `pnpm typecheck && pnpm lint && pnpm test`.

## Conventions

- **Language.** The UI is bilingual (Chinese and English). Never hard-code UI text: add the key to
  `src/i18n/messages/zh/<ns>.ts` and `en/<ns>.ts` and read it with `useT()` / `getT()` — see the i18n section of
  `CLAUDE.md`. `pnpm i18n:check` fails when a directory gains Chinese string literals. Code comments are mostly
  Chinese; English is fine for new ones.
- **API routes** live in `src/app/api/**/route.ts`. Every handler is
  `try { await gateApi(...); … } catch (e) { return apiError(e) }`. Permission checks belong in
  `src/lib/auth/guards.ts` and the role lattice in `src/lib/permissions.ts`.
- **Client requests** go through `src/lib/api-client.ts` so subpath deployments keep working. Never call
  `fetch("/api/...")` directly.
- **The edge proxy** (`src/proxy.ts`) must not authenticate; it only forwards the path.
- **Map geometry** is integer centimetres with y down; rectangles rotate around their centre. Put geometry
  in pure functions under `src/lib/map/` with tests, and route editor transforms through `transform.ts`.
- **Decor changes** need a schema update in `src/lib/map/schema.ts` and a migration path in `migrate.ts`.
  An old floor must never load as empty.
- **Database changes** need a Prisma migration (`pnpm db:migrate --name <change>`); keep migrations additive
  when you can.
- **Editor state**: drags write transient overrides and commit once with `patchMany`, so one gesture is one
  undo step.
- **React Compiler lint rules**: do not call `setState` synchronously inside an effect (derive the value or
  use `useSyncExternalStore`), and do not read `ref.current` during render.
- **No network at runtime.** No CDN scripts or web fonts, no drei `<Text>` default font (use canvas
  textures); 3D furniture is procedural (`object-specs.ts`), so there are no model files to fetch.
- **LLM replies** are parsed with `extractJsonObject`; do not rely on `response_format`. Unconfigured AI
  returns `503 ai_not_configured`, model failures `502 ai_failed`.
- **Privacy.** Never commit real names, employee numbers, emails, floor plans or photos of real offices.
  Use the seed data or invented examples in tests and screenshots.

## Testing tips

- Unit tests live in `tests/` and cover pure modules; add one next to any new geometry, import or parsing
  logic.
- Check UI changes in the browser in both light and dark themes. The 3D view only draws in a foreground tab:
  WebGL in a background tab renders nothing, which is not a bug in the app.

## Commits and pull requests

- Keep pull requests focused. Describe what changed, why, and how you tested it.
- Commit subjects follow `Area: summary`, for example `Editor: snap doors to wall segments` or
  `3D: instanced wall caps`.
- By contributing you agree that your contribution is licensed under the project's [MIT License](LICENSE).

## Reporting security issues

See [SECURITY.md](SECURITY.md). Please do not open public issues for vulnerabilities.
