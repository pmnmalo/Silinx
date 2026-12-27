// The check for updates at start-up (web/js/wizards.js, #488) asks GitHub at most once an hour, as About says: the
// release and its changelog (#11358). The module real, core/ real, its page modules stubbed; GitHub's answers stubbed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { REPOSITORY, VERSION } from '../core/version.js';

const ROOT = new URL('../', import.meta.url).href, MODULE = new URL('web/js/wizards.js', ROOT);
// the names the module takes from each page module
const names = {};
for (const [, list, from] of fs.readFileSync(MODULE, 'utf8').matchAll(/(?:import|export)\s*\{([^}]*)\}\s*from\s*'(\.\/[^']+)'/g)) {
  (names[from] ||= new Set());
  for (const n of list.split(',')) if (n.trim()) names[from].add(n.trim().split(/\s+as\s+/)[0]);
}
registerHooks({ resolve(spec, ctx, next) {
  if (/^\/(core|packages)\//.test(spec)) return next(new URL(spec.slice(1), ROOT).href, ctx);
  if (ctx.parentURL !== MODULE.href || !names[spec] || spec === './release-url.js') return next(spec, ctx);
  const body = [...names[spec]].map((n) => `export const ${n} = globalThis.__page.${n} ?? (() => {});`).join('\n');
  return { url: `data:text/javascript,${encodeURIComponent(`${body}\n// ${spec}`)}`, shortCircuit: true };
} });

const NEWER = 'v99.0.0', API = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const RAW = `https://raw.githubusercontent.com/${REPOSITORY}/${NEWER}/CHANGELOG.md`;
let asked = [], log = [], shown = '', tag = NEWER, changelog = null, body = '';
const store = new Map();
// (an element: its text, the dialog's read after it is filled)
const h = (_, attrs, ...kids) => ({ kids, append(...k) { this.kids.push(...k); }, replaceChildren(...k) { this.kids = k; } });
const textOf = (n) => (n == null ? '' : typeof n === 'object' ? n.kids.map(textOf).join('') : String(n));
let box = null;
globalThis.__page = { h, prefKey: (k) => k, appLog: (s) => log.push(s), dialog: (o) => { box = o.body; return Promise.resolve(true); } };
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.fetch = async (u) => {
  asked.push(String(u));
  if (String(u) === API) return new Response(JSON.stringify({ tag_name: tag, name: tag, html_url: `https://github.com/${REPOSITORY}/releases/tag/${tag}`, body, assets: [] }), { status: 200 });
  return new Response(changelog ?? '', { status: changelog == null ? 404 : 200 });
};
const { checkUpdatesOnStart, checkUpdatesDialog } = await import(MODULE.href);
const run = async (what) => { asked = []; log = []; box = null; await what(); shown = textOf(box); return asked; };
const fresh = () => { store.clear(); tag = NEWER; changelog = '# Changelog\n\n## 99.0.0\n\n- **Faster:** twice.\n'; body = ''; };

test('#11358 a newer release: the changelog asked once an hour with the release, the dialog the same at each start', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  fresh();
  assert.deepEqual(await run(checkUpdatesOnStart), [API, RAW]);
  assert.match(shown, /A new version is available: Silinx 99\.0\.0.*What's new:Silinx 99\.0\.0Faster: twice\./s);
  const first = shown;
  t.mock.timers.setTime(1_800_000_000_000 + 59 * 60e3);
  assert.deepEqual(await run(checkUpdatesOnStart), []);
  assert.equal(shown, first);
  // (the hour is the release's: the changelog kept later does not make it longer)
  t.mock.timers.setTime(1_800_000_000_000 + 61 * 60e3);
  assert.deepEqual(await run(checkUpdatesOnStart), [API, RAW]);
  // by hand: asked now, whatever is kept
  assert.deepEqual(await run(checkUpdatesDialog), [API, RAW]);
  assert.equal(shown, first);
});

test('#11358 no changelog in the release: not asked again within the hour either; the release\'s own text kept', async () => {
  fresh(); changelog = null;
  assert.deepEqual(await run(checkUpdatesOnStart), [API, RAW]);
  assert.doesNotMatch(shown, /What's new/);
  assert.deepEqual(await run(checkUpdatesOnStart), []);
  assert.match(shown, /A new version is available: Silinx 99\.0\.0/);
  fresh(); changelog = null; body = '## What\'s new in 99.0.0\n\n- Smaller.\n';
  assert.deepEqual(await run(checkUpdatesOnStart), [API, RAW]);
  assert.match(shown, /What's new:Silinx 99\.0\.0Smaller\./);
  const first = shown;
  assert.deepEqual(await run(checkUpdatesOnStart), []);
  assert.equal(shown, first);
});

test('an answer kept by an earlier version, with no changelog: asked once, then kept; the version running the latest: none asked', async () => {
  fresh();
  store.set('silinx.updateCheck', JSON.stringify({ at: Date.now(), rel: { tag_name: NEWER, name: NEWER, assets: [] } }));
  assert.deepEqual(await run(checkUpdatesOnStart), [RAW]);
  assert.deepEqual(await run(checkUpdatesOnStart), []);
  fresh(); tag = `v${VERSION}`;
  assert.deepEqual(await run(checkUpdatesOnStart), [API]);
  assert.deepEqual(log, [`Silinx ${VERSION} is up to date (latest release on GitHub: ${VERSION}).`]);
  assert.deepEqual(await run(checkUpdatesOnStart), []);
  assert.equal(box, null);
});
