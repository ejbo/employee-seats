#!/usr/bin/env node
// 把「座位图」登记为某个 Jboo 实例上的应用：走开发者控制台自己的 HTTP 接口（控制台页面调用的那些），
// 预览库重置后一条命令就能重来，之后在生产上也一样。可以反复运行：按应用地址找到已有的应用并更新，不会重复建。
//
//   JBOO_PASSWORD=... node scripts/jboo-setup.mjs --jboo http://localhost:5426 --login alice \
//     [--app-url http://127.0.0.1:3225/] [--tester bob] [--release] [--out .env.local]
//
// Node 22，无依赖。密钥只写进 --out 文件，不打印（只显示前 8 个字符，即 jboo_sk_ 前缀）。
// See docs/jboo.md.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const HELP = `Register 座位图 (employee-seats) on a Jboo instance.

  node scripts/jboo-setup.mjs --jboo <url> --login <email or username> [options]

  --jboo <url>          Jboo's address, e.g. http://localhost:5426 or https://jboo.example.com
  --login <login>       The developer account to sign in as
  --password-env <var>  Environment variable holding its password (default JBOO_PASSWORD)
  --app-url <url>       Where this app is served, e.g. https://seats.example.com/ or https://www.example.com/seats/
                        (default: AUTH_URL from the env file, without its /api/auth)
  --app-id <id>         Update this app (e.g. to move it to a new address) instead of finding it by address
  --dev-name <name>     Developer name, only when the account has none yet (default "座位图")
  --public-client       Make no secret key: Sign in with Jboo runs as a public client (PKCE only)
  --tester <username>   Add this account as a tester (repeatable; an email is read as its part before @)
  --release             Release the app after setting it up
  --out <file>          Env file to update (default .env.local in the repo root)
  --verify-tries <n>    Tries at address verification (default 6, 10 s apart)
  --help                This text`;

// ---------------------------------------------------------------------------
// What the app is on Jboo
// ---------------------------------------------------------------------------
const DESCRIPTION = `## 办公室座位图

按办公室、楼层查看平面图与每个人的座位：搜索同事，一眼找到他坐在哪；拖拽分配、换座、批量导入花名册；
平面图编辑器画房间、墙、门和家具，也能切到 3D 视图。

- 在 Jboo 里打开即登录，不用另设密码
- 主题跟随 Jboo 的浅色 / 深色
- 好友能看到你正在看哪个办公室、哪一层

座位图是开源、可自托管的应用，数据存在部署方自己的服务器上。`;

const STORE_PAGE = {
  title: '座位图',
  tagline: '办公室座位图：查座位、找同事、排工位。',
  description: DESCRIPTION,
  subject: 'productivity',
  tags: ['办公', '座位', '工位', '平面图', '3D'],
  price: 0,
  // 免费应用：所有路径都免费。
  sections: [],
  rest: 'free',
  capabilities: { desktopSupported: true, webEmbed: true, webgl: true, fullscreen: true, multiplayerRooms: false },
};

const KEY_NAME = 'employee-seats server';
/** How long a key this script replaces goes on working, so a server still using it has time to get the new one. */
const KEY_OVERLAP_SECONDS = 86_400;

// ---------------------------------------------------------------------------
// Talking to Jboo as the console does: a session cookie from signing in, JSON both ways
// ---------------------------------------------------------------------------
class JbooError extends Error {
  constructor(method, url, status, body, text) {
    const said = body?.error ?? body?.message ?? (text ? text.slice(0, 300) : '(no body)');
    const extra = Array.isArray(body?.details) && body.details.length ? ` [${body.details.join('; ')}]` : '';
    super(`${method} ${url} answered ${status}: ${typeof said === 'string' ? said : JSON.stringify(said)}${extra}`);
    this.status = status;
    this.body = body;
  }
}

class Jboo {
  constructor(base) {
    this.base = base.replace(/\/+$/, '');
    this.origin = new URL(this.base).origin;
    this.cookies = new Map();
  }

  async call(method, url, body) {
    const headers = { accept: 'application/json', origin: this.origin };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    let res;
    try {
      res = await fetch(this.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    } catch (e) {
      throw new Error(`${method} ${url}: could not reach ${this.base} (${e.cause?.code ?? e.message})`);
    }
    for (const line of res.headers.getSetCookie()) {
      const pair = line.split(';')[0];
      const at = pair.indexOf('=');
      if (at > 0) this.cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : {}; } catch { /* not JSON */ }
    if (!res.ok) {
      const err = new JbooError(method, url, res.status, json, text);
      const wait = res.headers.get('retry-after');
      if (wait) err.message += ` (retry after ${wait} s)`;
      throw err;
    }
    if (json === null) throw new Error(`${method} ${url} answered ${res.status} with something that is not JSON: ${text.slice(0, 200)}`);
    return json;
  }
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const say = (line = '') => console.log(line);
const note = (line) => console.log(`    ${line}`);
const mask = (secret) => (secret ? `${secret.slice(0, 8)}...` : '(none)');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** JSON with object keys sorted, so two values compare equal whatever order their keys came back in. */
function canon(value) {
  if (Array.isArray(value)) return `[${value.map(canon).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canon(value[k])}`).join(',')}}`;
  return JSON.stringify(value ?? null);
}
const same = (a, b) => canon(a) === canon(b);

/** Two spellings of one place: the same origin and path, whatever the trailing slash. */
function sameAddress(a, b) {
  try {
    const x = new URL(a);
    const y = new URL(b);
    return x.origin === y.origin && x.pathname.replace(/\/+$/, '') === y.pathname.replace(/\/+$/, '');
  } catch { return false; }
}

const isLocalOrigin = (url) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(new URL(url).origin);

/** A dotenv-style file: the value of each KEY=VALUE line. */
function parseVars(text) {
  const out = new Map();
  for (const line of (text ?? '').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out.set(m[1], v);
  }
  return out;
}

/** Replaces the lines of the keys given, in place, and adds the ones that are missing. Every other line stays. */
function updateVars(text, updates) {
  const left = new Map(Object.entries(updates).filter(([, v]) => v !== undefined && v !== null));
  const lines = (text ?? '').split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const next = lines.map((line) => {
    const key = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)?.[1];
    if (!key || !left.has(key)) return line;
    const value = left.get(key);
    left.delete(key);
    return `${key}=${value}`;
  });
  if (left.size && !next.some((l) => /^#.*Jboo/.test(l))) next.push('', '# ── Jboo（scripts/jboo-setup.mjs 写入）──');
  for (const [key, value] of left) next.push(`${key}=${value}`);
  return `${next.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------
let opts;
try {
  opts = parseArgs({
    options: {
      jboo: { type: 'string' },
      'app-url': { type: 'string' },
      'app-id': { type: 'string' },
      login: { type: 'string' },
      'password-env': { type: 'string', default: 'JBOO_PASSWORD' },
      'dev-name': { type: 'string', default: '座位图' },
      'public-client': { type: 'boolean', default: false },
      tester: { type: 'string', multiple: true },
      release: { type: 'boolean', default: false },
      out: { type: 'string' },
      'verify-tries': { type: 'string', default: '6' },
      help: { type: 'boolean', default: false },
    },
    strict: true,
  }).values;
} catch (e) {
  console.error(`${e.message}\n\n${HELP}`);
  process.exit(2);
}
if (opts.help) { say(HELP); process.exit(0); }
for (const need of ['jboo', 'login']) {
  if (!opts[need]) { console.error(`--${need} is required.\n\n${HELP}`); process.exit(2); }
}
const password = process.env[opts['password-env']];
if (!password) { console.error(`Put the password of ${opts.login} in the environment variable ${opts['password-env']}.`); process.exit(2); }

const OUT = path.resolve(opts.out ?? path.join(ROOT, '.env.local'));
let varsText = null;
async function loadVars() {
  try { varsText = await readFile(OUT, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; varsText = null; }
  return parseVars(varsText);
}
async function saveVars(updates) {
  await loadVars();
  varsText = updateVars(varsText, updates);
  await writeFile(OUT, varsText, { mode: 0o600 });
  return Object.keys(updates).filter((k) => updates[k] !== undefined && updates[k] !== null);
}

// The app's address: --app-url, else AUTH_URL from the env file (a subpath deploy's ends in /api/auth).
let rawAppUrl = opts['app-url'];
if (!rawAppUrl) {
  const authUrl = (await loadVars()).get('AUTH_URL');
  if (!authUrl) { console.error(`--app-url is required (no AUTH_URL in ${OUT}).\n\n${HELP}`); process.exit(2); }
  rawAppUrl = authUrl.replace(/\/api\/auth\/?$/, '');
}
const appBase = new URL(rawAppUrl);
appBase.hash = '';
appBase.search = '';
if (!appBase.pathname.endsWith('/')) appBase.pathname += '/';
const APP_URL = appBase.toString();
// Auth.js callback of the `jboo` provider, under the deploy's basePath.
const REDIRECT_URI = new URL('api/auth/callback/jboo', APP_URL).toString();
const WELL_KNOWN = `${appBase.origin}/.well-known/jboo-app.txt`;
const VERIFY_TRIES = Math.max(1, Number.parseInt(opts['verify-tries'], 10) || 6);

const jboo = new Jboo(opts.jboo);
const api = (method, url, body) => jboo.call(method, url, body);
const dev = (url) => `/api/developer${url}`;
const con = (url) => `/api/developer/connect/apps/${state.id}${url}`;

const state = { id: null, product: null, secretKey: null };
const report = [];
const STEPS = 8;
let stepNo = 0;

async function step(name, fn) {
  stepNo += 1;
  say(`\n[${stepNo}/${STEPS}] ${name}`);
  try {
    const result = await fn();
    if (result) report.push(`${name}: ${result}`);
  } catch (e) {
    console.error(`\nStep ${stepNo} (${name}) failed.\n  ${e.message}`);
    process.exit(1);
  }
}

say(`Jboo     ${jboo.base}`);
say(`App      ${APP_URL}`);
say(`Env file ${OUT}`);

await step('Sign in', async () => {
  const { user } = await api('POST', '/api/auth/login', { login: opts.login, password });
  if (!jboo.cookies.size) throw new Error('Signing in answered without a session cookie.');
  note(`signed in as @${user.username}`);
  return `@${user.username}`;
});

await step('Developer account', async () => {
  const me = await api('GET', dev('/me'));
  if (me.developer) {
    note(`already a developer: ${me.developer.name}; left as it is`);
    if (me.reviewed) note('this instance has reviewers: a release may wait for one');
    return `kept "${me.developer.name}"`;
  }
  const { developer } = await api('PUT', dev('/me'), { name: opts['dev-name'], agree: true });
  note(`opened developer account ${developer.name}`);
  return `created "${developer.name}"`;
});

await step('App and store page', async () => {
  const { products } = await api('GET', dev('/summary'));
  const matches = opts['app-id']
    ? [(await api('GET', dev(`/products/${encodeURIComponent(opts['app-id'])}`))).product]
    : products.filter((p) => p.status !== 'removed' && p.appUrl && sameAddress(p.appUrl, APP_URL));
  let product = matches[0];
  let how;
  if (matches.length > 1) note(`warning: ${matches.length} apps have this address (${matches.map((p) => p.id).join(', ')}); using ${product.id}`);
  if (product) {
    how = 'found';
    note(`found the app: ${product.id} (${product.status})`);
  } else {
    try {
      product = (await api('POST', dev('/products/from-address'), { url: APP_URL })).product;
      how = 'drafted from its address';
      note(`drafted from the address: ${product.id}`);
    } catch (e) {
      if (e.status === 401 || e.status === 403 || e.status === 429) throw e;
      note(`drafting from the address failed (${e.message}); making the draft from the fields instead`);
      product = (await api('POST', dev('/products'), { ...STORE_PAGE, appUrl: APP_URL })).product;
      how = 'created from fields';
      note(`created: ${product.id}`);
    }
  }
  state.id = product.id;

  const patch = { ...STORE_PAGE };
  if (!product.appUrl || !sameAddress(product.appUrl, APP_URL)) {
    if (product.status === 'listed') note(`the app is live at ${product.appUrl}: moving it to ${APP_URL} needs a revision in the console`);
    else patch.appUrl = APP_URL;
  }
  if (product.status === 'listed') {
    // What a live app runs (capabilities, parts) changes through a revision in the console.
    const wanted = { ...product.capabilities, ...STORE_PAGE.capabilities };
    if (!same(wanted, product.capabilities)) note(`the app is live: capabilities differ (${canon(product.capabilities)}) and need a revision in the console; left as they are`);
    if (product.rest !== STORE_PAGE.rest) note(`the app is live: "Everything else" is ${product.rest} and needs a revision; left as it is`);
    delete patch.capabilities;
    delete patch.rest;
    delete patch.sections;
  }
  const differs = Object.keys(patch).filter((k) => (k === 'capabilities'
    ? !same({ ...product.capabilities, ...patch.capabilities }, product.capabilities)
    : k === 'appUrl' || !same(patch[k], product[k])));
  if (differs.length) {
    product = (await api('PATCH', dev(`/products/${state.id}`), patch)).product;
    note(`store page saved (${differs.join(', ')})`);
  } else {
    note('store page already up to date');
  }
  state.product = product;
  const written = await saveVars({ JBOO_URL: jboo.base, JBOO_APP_ID: state.id });
  note(`app id ${state.id} written to ${path.basename(OUT)} (${written.join(', ')})`);
  return `${state.id}, ${how}, ${product.status}`;
});

await step('Address verification', async () => {
  // What the app serves right now (it reads JBOO_APP_ID at start: restart it after the first run).
  const line = `jboo-app=${state.id}`;
  try {
    const res = await fetch(WELL_KNOWN, { redirect: 'manual' });
    const body = res.ok ? await res.text() : '';
    note(body.split(/\r?\n/).includes(line)
      ? `${WELL_KNOWN} serves ${line}`
      : `${WELL_KNOWN} answered ${res.status}${body ? ` "${body.trim().slice(0, 60)}"` : ''}: set JBOO_URL and JBOO_APP_ID on the app and restart it`);
  } catch (e) {
    note(`could not read ${WELL_KNOWN} (${e.cause?.code ?? e.message})`);
  }
  let product = state.product;
  if (product.verified) {
    note(isLocalOrigin(APP_URL) ? 'counts as yours already: a localhost address needs no proof on a development instance' : 'already verified');
    return 'already verified';
  }
  for (let attempt = 1; ; attempt++) {
    try {
      product = (await api('POST', dev(`/products/${state.id}/verify`))).product;
      break;
    } catch (e) {
      if (e.status !== 400 || attempt >= VERIFY_TRIES) throw e;
      note(`try ${attempt}/${VERIFY_TRIES}: ${e.message}`);
      note('trying again in 10 s');
      await sleep(10_000);
    }
  }
  state.product = product;
  note(product.verified ? 'verified' : 'Jboo answered, but the app still does not count as verified');
  return product.verified ? 'verified' : 'not verified';
});

await step('Sign in with Jboo', async () => {
  const { client } = await api('GET', con(''));
  const origin = appBase.origin;
  const redirectUris = client.redirectUris.includes(REDIRECT_URI) ? client.redirectUris : [...client.redirectUris, REDIRECT_URI].slice(-10);
  const origins = client.impliedOrigins.includes(origin) || client.origins.includes(origin) ? client.origins : [...client.origins, origin].slice(-10);
  if (same(redirectUris, client.redirectUris) && same(origins, client.origins)) {
    note(`redirect URI already ${REDIRECT_URI}`);
  } else {
    await api('PUT', con('/client'), { redirectUris, origins, joinUrl: client.joinUrl ?? null });
    note(`redirect URI ${REDIRECT_URI}`);
  }
  note(client.impliedOrigins.includes(origin) ? `${origin} is the app's own address: allowed without listing` : `listed ${origin} as an allowed origin`);
  return REDIRECT_URI;
});

await step('Secret key', async () => {
  if (opts['public-client']) {
    note('--public-client: no key; Sign in with Jboo runs as a public client (PKCE only)');
    return 'none (public client)';
  }
  const vars = await loadVars();
  const stored = vars.get('JBOO_SECRET_KEY') ?? '';
  const { keys } = await api('GET', con('/keys'));
  const named = keys.filter((k) => k.name === KEY_NAME && k.state === 'active');
  const kept = stored.startsWith('jboo_sk_') ? named.find((k) => stored.endsWith(k.hint)) : null;
  if (kept) {
    state.secretKey = stored;
    note(`kept key ${kept.id} (${path.basename(OUT)} holds it: ${mask(stored)})`);
    return 'kept';
  }
  if (named.length) {
    // A key is shown once. One this machine does not hold is replaced; the old one keeps working for a day.
    const old = named[0];
    const made = await api('POST', con(`/keys/${old.id}/replace`), { keepSeconds: KEY_OVERLAP_SECONDS });
    state.secretKey = made.secret;
    note(`replaced key ${old.id} with ${made.made.id} (${mask(made.secret)}); the old one stops in ${KEY_OVERLAP_SECONDS / 3600} h`);
    return 'replaced';
  }
  const made = await api('POST', con('/keys'), { name: KEY_NAME });
  state.secretKey = made.secret;
  note(`made key ${made.made.id} "${KEY_NAME}" (${mask(made.secret)})`);
  return 'made';
});

await step('Testers', async () => {
  const wanted = opts.tester ?? [];
  if (!wanted.length) { note('no --tester given'); return null; }
  const done = [];
  for (const raw of wanted) {
    const value = raw.trim();
    const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
    const username = email ? value.split('@')[0] : value.replace(/^@/, '');
    if (email) note(`Jboo adds testers by username; trying "${username}" for ${value}`);
    const { testers } = await api('GET', con('/testers'));
    if (testers.some((t) => t.user.username.toLowerCase() === username.toLowerCase())) {
      note(`@${username} is already a tester`);
      done.push(`@${username} (already)`);
      continue;
    }
    try {
      await api('POST', con('/testers'), { username, ent: 'owned' });
    } catch (e) {
      if (e.status === 404 && email) e.message += ' Pass the account\'s username with --tester.';
      throw e;
    }
    note(`added @${username} as a tester`);
    done.push(`@${username}`);
  }
  return done.join(', ');
});

await step('Release', async () => {
  let product = (await api('GET', dev(`/products/${state.id}`))).product;
  if (!opts.release) { note(`no --release given; the app is ${product.status}`); return `not asked (${product.status})`; }
  if (product.status === 'listed') { note('already live'); return 'already live'; }
  if (product.status === 'in_review') { note('already waiting for a reviewer'); return 'already in review'; }
  product = (await api('POST', dev(`/products/${state.id}/release`))).product;
  const word = product.status === 'listed' ? (product.reviewed ? 'live' : 'live, not looked at by a reviewer yet') : product.status === 'in_review' ? 'in review' : product.status;
  note(`released: ${word}`);
  return word;
});

// Env file last: JBOO_URL and JBOO_APP_ID were written in step 3 already (the well-known file needs them).
const written = await saveVars({
  JBOO_URL: jboo.base,
  JBOO_APP_ID: state.id,
  JBOO_SECRET_KEY: state.secretKey ?? undefined,
});

say('\nDone.');
for (const line of report) say(`  ${line}`);
say(`\n  ${OUT}: wrote ${written.join(', ')}; other lines kept`);
if (opts['public-client'] && (await loadVars()).get('JBOO_SECRET_KEY')) say('  note: the file still has a JBOO_SECRET_KEY from before; remove it for a public client');
say(`\n  App ID        ${state.id}`);
say(`  Open in Jboo  ${jboo.base}/apps/${state.id}`);
say(`  Console       ${jboo.base}/developers/products/${state.id}  and  ${jboo.base}/developers/connect/${state.id}`);
say('\n  Restart the app so it picks up the JBOO_* variables.');
