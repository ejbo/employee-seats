# Third-party notices

employee-seats is released under the [MIT License](LICENSE). It ships a few third-party assets in this
repository and depends on open-source packages that are installed at build time. This file credits them.

Every npm package keeps its full license text in its own directory under `node_modules/` (and inside the
Docker image), which is where the authoritative terms live.

## Assets distributed in this repository or bundled into the build

| Component | License | Where | Notice |
|---|---|---|---|
| [three.js](https://threejs.org) | MIT | client bundle (3D view) | Copyright © 2010-2026 three.js authors |
| [Geist](https://vercel.com/font) and Geist Mono fonts (npm `geist`) | SIL Open Font License 1.1 | self-hosted font files in the build output | Copyright (c) 2023 Vercel, in collaboration with basement.studio |
| [shadcn/ui](https://ui.shadcn.com) | MIT | `src/components/ui/*` follow shadcn/ui's component patterns (adapted) | Copyright (c) 2023 shadcn |
| [LobeHub Icons](https://github.com/lobehub/lobe-icons) (`@lobehub/icons-static-svg` 1.102.0) | MIT | `public/providers/*.svg`, unmodified copies (renamed; see `public/providers/README.md` and `LICENSE` there) | Copyright (c) 2023 LobeHub. The marks belong to their owners and only identify which service a row connects to. |

## Licenses that deserve a second look

None of these restrict using, modifying or self-hosting this project. They are listed so packagers know
what they redistribute.

| Package | License | Why it is here | Notes |
|---|---|---|---|
| `@img/sharp-libvips-<platform>` | LGPL-3.0-or-later | prebuilt libvips binary for `sharp`, an optional dependency of Next.js image optimization | The app does not use `next/image`, but the binary is installed and copied into the Docker image. It is dynamically loaded and unmodified; libvips source is at <https://github.com/libvips/libvips>. |
| `elkjs` | EPL-2.0 | Prisma Studio (pulled in through the Prisma CLI) | Not used by the running app; present in the image only as part of the Prisma CLI used for `migrate deploy`. Unmodified. |
| `jszip` | MIT OR GPL-3.0-or-later | `.xlsx` parsing and `exceljs` | Used under the MIT option. |
| `caniuse-lite` | CC-BY-4.0 | browser-support data used at build time (browserslist) | Data by Alexis Deveria and caniuse.com contributors. |
| `buffers@0.1.1` | no license field | `exceljs` → `unzipper` → `binary` | Published by James Halliday without license metadata; his packages from that era are MIT/X11 (as `binary`, `chainsaw` and `traverse` in the same chain declare). |
| `big-integer`, `postgres`, `robust-predicates` | Unlicense | `exceljs` → `unzipper`; Prisma CLI; Prisma Studio charts (`d3-delaunay`) | Public-domain dedication. |

## npm packages (production dependency tree)

Generated with `pnpm licenses list --prod --json` against `pnpm-lock.yaml` on 2026-12-01. Platform-specific
binaries are shown as `<platform>`. Because `@prisma/client` declares the Prisma CLI as a peer dependency,
the tree includes the CLI and its tooling (Prisma Studio, PGlite, `mysql2`, …) even though the web app does
not load them. Regenerate this section when dependencies change.

| License | Packages |
|---|---:|
| MIT | 373 |
| ISC | 43 |
| Apache-2.0 | 33 |
| BSD-2-Clause | 2 |
| BSD-3-Clause | 6 |
| 0BSD | 1 |
| MIT/X11 | 2 |
| MIT AND ISC | 1 |
| MIT AND Zlib | 1 |
| Unlicense | 3 |
| MIT OR GPL-3.0-or-later (used under MIT) | 1 |
| OFL-1.1 | 1 |
| CC-BY-4.0 | 1 |
| EPL-2.0 | 1 |
| LGPL-3.0-or-later | 1 |
| No license metadata | 1 |
| **Total** | **471** |

### MIT (373)

`@babel/code-frame@7.29.7`, `@babel/compat-data@7.29.7`, `@babel/core@7.29.7`, `@babel/generator@7.29.8`, `@babel/helper-compilation-targets@7.29.7`, `@babel/helper-globals@7.29.7`, `@babel/helper-module-imports@7.29.7`, `@babel/helper-module-transforms@7.29.7`, `@babel/helper-string-parser@7.29.7`, `@babel/helper-validator-identifier@7.29.7`, `@babel/helper-validator-option@7.29.7`, `@babel/helpers@7.29.7`, `@babel/parser@7.29.8`, `@babel/runtime@7.29.7`, `@babel/template@7.29.7`, `@babel/traverse@7.29.8`, `@babel/types@7.29.8`, `@dnd-kit/accessibility@3.1.1`, `@dnd-kit/core@6.3.1`, `@dnd-kit/utilities@3.2.2`, `@fast-csv/format@4.3.5`, `@fast-csv/parse@4.3.6`, `@floating-ui/core@1.8.0`, `@floating-ui/dom@1.8.0`, `@floating-ui/react-dom@2.1.9`, `@floating-ui/utils@0.2.12`, `@hono/node-server@2.1.1`, `@img/colour@1.1.0`, `@jridgewell/gen-mapping@0.3.13`, `@jridgewell/remapping@2.3.5`, `@jridgewell/resolve-uri@3.1.2`, `@jridgewell/sourcemap-codec@1.6.0`, `@jridgewell/trace-mapping@0.3.31`, `@modelcontextprotocol/sdk@1.30.0`, `@monogrid/gainmap-js@3.4.0`, `@next/env@16.3.5`, `@next/swc-<platform>@16.3.5`, `@panva/hkdf@1.2.1`, `@radix-ui/number@1.1.3`, `@radix-ui/primitive@1.1.3/1.1.7`, `@radix-ui/react-arrow@1.1.15`, `@radix-ui/react-collection@1.1.15`, `@radix-ui/react-compose-refs@1.1.2/1.1.5`, `@radix-ui/react-context@1.2.2`, `@radix-ui/react-dialog@1.1.23`, `@radix-ui/react-direction@1.1.4`, `@radix-ui/react-dismissable-layer@1.1.19`, `@radix-ui/react-dropdown-menu@2.1.24`, `@radix-ui/react-focus-guards@1.1.6`, `@radix-ui/react-focus-scope@1.1.16`, `@radix-ui/react-id@1.1.4`, `@radix-ui/react-label@2.1.15`, `@radix-ui/react-menu@2.1.24`, `@radix-ui/react-popover@1.1.23`, `@radix-ui/react-popper@1.3.7`, `@radix-ui/react-portal@1.1.17`, `@radix-ui/react-presence@1.1.10`, `@radix-ui/react-primitive@2.1.10/2.1.3`, `@radix-ui/react-roving-focus@1.1.19`, `@radix-ui/react-scroll-area@1.2.18`, `@radix-ui/react-select@2.3.7`, `@radix-ui/react-separator@1.1.15`, `@radix-ui/react-slider@1.4.7`, `@radix-ui/react-slot@1.2.3/1.3.3`, `@radix-ui/react-switch@1.3.7`, `@radix-ui/react-tabs@1.1.21`, `@radix-ui/react-toggle@1.1.10/1.1.18`, `@radix-ui/react-toggle-group@1.1.19`, `@radix-ui/react-tooltip@1.2.16`, `@radix-ui/react-use-callback-ref@1.1.4`, `@radix-ui/react-use-controllable-state@1.2.2/1.2.6`, `@radix-ui/react-use-effect-event@0.0.2/0.0.5`, `@radix-ui/react-use-is-hydrated@0.1.3`, `@radix-ui/react-use-layout-effect@1.1.1/1.1.4`, `@radix-ui/react-use-previous@1.1.4`, `@radix-ui/react-use-rect@1.1.4`, `@radix-ui/react-use-size@1.1.4`, `@radix-ui/react-visually-hidden@1.2.11`, `@radix-ui/rect@1.1.3`, `@react-three/drei@10.7.8`, `@react-three/fiber@9.7.0`, `@standard-schema/spec@1.1.0`, `@tweenjs/tween.js@23.1.3`, `@types/d3-array@3.0.3`, `@types/d3-color@3.1.0`, `@types/d3-delaunay@6.0.1`, `@types/d3-format@3.0.1`, `@types/d3-geo@3.1.0`, `@types/d3-interpolate@3.0.1`, `@types/d3-path@3.1.1`, `@types/d3-scale@4.0.2`, `@types/d3-shape@3.1.7`, `@types/d3-time@3.0.0`, `@types/d3-time-format@2.1.0`, `@types/draco3d@1.4.10`, `@types/geojson@7946.0.16`, `@types/lodash@4.17.25`, `@types/node@14.18.63/22.20.3`, `@types/offscreencanvas@2019.7.3`, `@types/pg@8.23.1`, `@types/react@19.3.0`, `@types/react-dom@19.3.0`, `@types/react-reconciler@0.28.9`, `@types/stats.js@0.17.4`, `@types/three@0.186.0`, `@types/webxr@0.5.24`, `@use-gesture/core@10.3.1`, `@use-gesture/react@10.3.1`, `@visx/curve@4.0.1-alpha.0`, `@visx/event@4.0.1-alpha.0`, `@visx/grid@4.0.1-alpha.0`, `@visx/group@4.0.1-alpha.0`, `@visx/point@4.0.1-alpha.0`, `@visx/responsive@4.0.1-alpha.0`, `@visx/scale@4.0.1-alpha.0`, `@visx/shape@4.0.1-alpha.0`, `accepts@2.0.0`, `ajv@8.20.0`, `ajv-formats@3.0.1`, `archiver@5.3.2`, `archiver-utils@2.1.0/3.0.4`, `aria-hidden@1.2.6`, `async@3.2.6`, `aws-ssl-profiles@1.1.2`, `balanced-match@1.0.2`, `base64-js@1.5.1`, `better-result@2.10.0`, `bidi-js@1.1.0`, `binary@0.3.0`, `bl@4.1.0`, `bluebird@3.4.7`, `body-parser@2.3.0`, `brace-expansion@1.1.21/2.1.7`, `browserslist@4.29.0`, `buffer@5.7.1/6.0.3`, `buffer-crc32@0.2.13`, `buffer-indexof-polyfill@1.0.2`, `bytes@3.1.2`, `c12@3.3.4`, `call-bind-apply-helpers@1.0.2`, `call-bound@1.0.4`, `camera-controls@3.1.2`, `chokidar@5.0.0`, `classnames@2.5.1`, `client-only@0.0.1`, `clsx@2.1.1`, `compress-commons@4.1.2`, `concat-map@0.0.1`, `confbox@0.2.4/0.3.1`, `content-disposition@1.1.0`, `content-type@1.0.5/2.1.0`, `convert-source-map@2.0.0`, `cookie@0.7.2`, `cookie-signature@1.2.2`, `core-util-is@1.0.3`, `cors@2.8.6`, `crc32-stream@4.0.3`, `cross-env@7.0.3`, `cross-spawn@7.0.6`, `csstype@3.2.3`, `dayjs@1.11.23`, `debug@4.4.3`, `defu@6.1.7`, `depd@2.0.0`, `dequal@2.0.3`, `destr@2.0.5`, `detect-gpu@5.0.70`, `detect-node-es@1.1.0`, `dunder-proto@1.0.1`, `ee-first@1.1.1`, `effect@3.20.0`, `empathic@2.0.0`, `encodeurl@2.0.0`, `end-of-stream@1.4.5`, `env-paths@3.0.0`, `es-define-property@1.0.1`, `es-errors@1.3.0`, `es-object-atoms@1.1.2`, `escalade@3.2.0`, `escape-html@1.0.3`, `etag@1.8.1`, `eventsource@3.0.7`, `eventsource-parser@3.1.1`, `exceljs@4.4.0`, `express@5.2.1`, `express-rate-limit@8.7.0`, `exsolve@1.1.1`, `fast-check@3.23.2`, `fast-csv@4.3.6`, `fast-decode-uri-component@1.0.1`, `fast-deep-equal@3.1.3`, `fast-querystring@1.1.2`, `fflate@0.6.11/0.8.3`, `finalhandler@2.1.1`, `find-my-way@9.7.0`, `forwarded@0.2.0`, `framer-motion@12.43.0`, `fresh@2.0.0`, `fs-constants@1.0.0`, `function-bind@1.1.2`, `generate-function@2.3.1`, `gensync@1.0.0-beta.2`, `get-intrinsic@1.3.0`, `get-nonce@1.0.1`, `get-port-please@3.2.0`, `get-proto@1.0.1`, `giget@3.3.1`, `glsl-noise@0.0.0`, `gopd@1.2.0`, `grammex@3.1.13`, `graphmatch@1.1.1`, `has-symbols@1.1.0`, `hasown@2.0.4`, `hono@4.13.8`, `http-errors@2.0.1`, `iconv-lite@0.7.3`, `immediate@3.0.6`, `ip-address@10.7.2`, `ipaddr.js@1.9.1`, `is-promise@2.2.2/4.0.0`, `is-property@1.0.2`, `isarray@1.0.0`, `its-fine@2.0.0`, `jiti@2.7.0`, `jose@6.2.12`, `js-tokens@4.0.0`, `jsesc@3.1.0`, `json-schema-traverse@1.0.0`, `json5@2.2.3`, `lazystream@1.0.1`, `lie@3.3.0`, `lodash@4.18.1`, `lodash.defaults@4.2.0`, `lodash.difference@4.5.0`, `lodash.escaperegexp@4.1.2`, `lodash.flatten@4.4.0`, `lodash.groupby@4.6.0`, `lodash.isboolean@3.0.3`, `lodash.isequal@4.5.0`, `lodash.isfunction@3.0.9`, `lodash.isnil@4.0.0`, `lodash.isplainobject@4.0.6`, `lodash.isundefined@3.0.1`, `lodash.union@4.6.0`, `lodash.uniq@4.5.0`, `lru.min@1.1.5`, `maath@0.10.8`, `math-intrinsics@1.1.0`, `media-typer@1.1.1`, `merge-descriptors@2.0.0`, `meshline@3.3.1`, `meshoptimizer@1.1.1`, `mime-db@1.54.0`, `mime-types@3.0.2`, `minimist@1.2.8`, `mkdirp@0.5.6`, `motion-dom@12.43.0`, `motion-utils@12.39.0`, `ms@2.1.3`, `mysql2@3.15.3`, `named-placeholders@1.1.6`, `nanoid@3.3.19`, `negotiator@1.1.0`, `next@16.3.5`, `node-releases@2.0.55`, `normalize-path@3.0.0`, `oauth4webapi@3.8.8`, `object-assign@4.1.1`, `object-inspect@1.13.4`, `ohash@2.0.12`, `on-finished@2.4.1`, `parseurl@1.3.3`, `path-is-absolute@1.0.1`, `path-key@3.1.1`, `path-to-regexp@8.4.2`, `pathe@2.0.3`, `perfect-debounce@2.1.0`, `pg@8.23.0`, `pg-cloudflare@1.4.0`, `pg-connection-string@2.14.0`, `pg-pool@3.14.0`, `pg-protocol@1.16.0`, `pg-types@2.2.0`, `pgpass@1.0.5`, `pkce-challenge@5.0.1`, `pkg-types@2.3.3`, `postcss@8.5.23`, `postgres-array@2.0.0/3.0.4`, `postgres-bytea@1.0.1`, `postgres-date@1.0.7`, `postgres-interval@1.2.0`, `preact@10.24.3`, `preact-render-to-string@6.5.11`, `process-nextick-args@2.0.1`, `proper-lockfile@4.1.2`, `proxy-addr@2.0.8`, `pure-rand@6.1.0`, `range-parser@1.3.0`, `raw-body@3.0.2`, `rc9@3.1.0`, `react@19.2.4`, `react-dom@19.2.4`, `react-remove-scroll@2.7.2`, `react-remove-scroll-bar@2.3.8`, `react-style-singleton@2.2.3`, `react-use-measure@2.1.7`, `readable-stream@2.3.8/3.6.2`, `readdirp@5.1.1`, `remeda@2.33.4`, `require-from-string@2.0.2`, `ret@0.5.0`, `retry@0.12.0`, `router@2.2.0`, `safe-buffer@5.1.2/5.2.1`, `safe-regex2@5.1.1`, `safer-buffer@2.1.2`, `scheduler@0.27.0`, `send@1.2.1`, `seq-queue@0.0.5`, `serve-static@2.2.1`, `server-only@0.0.1`, `setimmediate@1.0.5`, `shebang-command@2.0.0`, `shebang-regex@3.0.0`, `side-channel@1.1.1`, `side-channel-list@1.0.1`, `side-channel-map@1.0.1`, `side-channel-weakmap@1.0.2`, `sonner@2.0.8`, `sqlstring@2.3.3`, `stats-gl@2.4.2`, `stats.js@0.17.0`, `statuses@2.0.2`, `std-env@3.10.0`, `string_decoder@1.1.1/1.3.0`, `styled-jsx@5.1.6`, `suspend-react@0.1.3`, `swr@2.5.1`, `tailwind-merge@3.7.0`, `tar-stream@2.2.0`, `three@0.186.0`, `three-mesh-bvh@0.8.3`, `three-stdlib@2.36.1`, `tmp@0.2.7`, `toidentifier@1.0.1`, `troika-three-text@0.52.5`, `troika-three-utils@0.52.5`, `troika-worker-utils@0.52.0`, `tunnel-rat@0.1.2`, `tw-animate-css@1.4.0`, `type-is@2.1.0`, `undici@8.10.2`, `undici-types@6.21.0`, `unpipe@1.0.0`, `unzipper@0.10.14`, `update-browserslist-db@1.3.3`, `use-callback-ref@1.3.3`, `use-sidecar@1.1.3`, `use-sync-external-store@1.7.0`, `util-deprecate@1.0.2`, `utility-types@3.11.0`, `uuid@8.3.2`, `valibot@1.4.2`, `vary@1.1.2`, `webgl-constants@1.1.1`, `webgl-sdf-generator@1.1.1`, `xmlchars@2.2.0`, `xtend@4.0.2`, `zeptomatch@2.1.0`, `zip-stream@4.1.1`, `zod@4.6.5`, `zundo@2.3.0`, `zustand@4.5.7/5.0.15`

### ISC (43)

`@auth/core@0.41.3`, `@prisma/dev@0.24.17`, `d3-array@3.2.1/3.2.4`, `d3-color@3.1.0`, `d3-delaunay@6.0.2`, `d3-format@3.1.0`, `d3-geo@3.1.0`, `d3-interpolate@3.0.1`, `d3-path@3.1.0`, `d3-scale@4.0.2`, `d3-shape@3.2.0`, `d3-time@3.1.0`, `d3-time-format@4.1.0`, `delaunator@5.1.0`, `electron-to-chromium@1.5.430`, `foreground-child@3.3.1`, `fs.realpath@1.0.0`, `fstream@1.0.12`, `glob@7.2.3`, `graceful-fs@4.2.11`, `inflight@1.0.6`, `inherits@2.0.4`, `internmap@2.0.3`, `isexe@2.0.0`, `listenercount@1.0.1`, `lru-cache@5.1.1`, `lucide-react@1.47.0`, `minimatch@3.1.5/5.1.9`, `next-auth@5.0.0-beta.32`, `once@1.4.0`, `pg-int8@1.0.1`, `picocolors@1.1.1`, `potpack@1.0.2`, `rimraf@2.7.1`, `saxes@5.0.1`, `semver@6.3.1/7.8.5`, `setprototypeof@1.2.0`, `signal-exit@3.0.7/4.1.0`, `split2@4.2.0`, `which@2.0.2`, `wrappy@1.0.2`, `yallist@3.1.1`, `zod-to-json-schema@3.25.2`

### Apache-2.0 (33)

`@dimforge/rapier3d-compat@0.12.0`, `@electric-sql/pglite@0.4.3`, `@electric-sql/pglite-socket@0.1.3`, `@electric-sql/pglite-tools@0.3.3`, `@img/sharp-<platform>@0.35.4`, `@mediapipe/tasks-vision@0.10.17`, `@prisma/adapter-pg@7.10.0`, `@prisma/client@7.10.0`, `@prisma/client-runtime-utils@7.10.0`, `@prisma/config@7.10.0`, `@prisma/debug@7.10.0/7.2.0`, `@prisma/driver-adapter-utils@7.10.0`, `@prisma/engines@7.10.0`, `@prisma/engines-version@7.10.0-4.0edf323efd1d98336f3f0a68684b56f689b900d3`, `@prisma/fetch-engine@7.10.0`, `@prisma/get-platform@7.10.0/7.2.0`, `@prisma/query-plan-executor@7.2.0`, `@prisma/streams-local@0.1.11`, `@prisma/studio-core@0.33.0`, `@swc/helpers@0.5.23`, `baseline-browser-mapping@2.11.24`, `class-variance-authority@0.7.1`, `crc-32@1.2.2`, `denque@2.1.0`, `detect-libc@2.1.2`, `draco3d@1.5.7`, `hls.js@1.7.3`, `long@5.3.2`, `prisma@7.10.0`, `promise-worker-transferable@1.0.4`, `readdir-glob@1.1.3`, `sharp@0.35.4`, `typescript@5.9.3`

### BSD-2-Clause (2)

`dotenv@17.4.2`, `json-schema-typed@8.0.2`

### BSD-3-Clause (6)

`deepmerge-ts@7.1.5`, `duplexer2@0.1.4`, `fast-uri@3.1.8`, `ieee754@1.2.1`, `qs@6.16.0`, `source-map-js@1.2.1`

### 0BSD (1)

`tslib@2.8.1`

### MIT/X11 (2)

`chainsaw@0.1.0`, `traverse@0.3.9`

### MIT AND ISC (1)

`@visx/vendor@4.0.0-alpha.0`

### MIT AND Zlib (1)

`pako@1.0.11`

### Unlicense (3)

`big-integer@1.6.52`, `postgres@3.4.7`, `robust-predicates@3.0.3`

### MIT OR GPL-3.0-or-later (used under MIT) (1)

`jszip@3.10.2`

### OFL-1.1 (1)

`geist@1.7.2`

### CC-BY-4.0 (1)

`caniuse-lite@1.0.30001810`

### EPL-2.0 (1)

`elkjs@0.11.1`

### LGPL-3.0-or-later (1)

`@img/sharp-libvips-<platform>@1.3.3`

### No license metadata (1)

`buffers@0.1.1`
