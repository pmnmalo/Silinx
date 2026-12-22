// ELK loaded at its first use (#9577, web/js/elk.js): its script asked for once, however many ask; one ELK for all; a
// load that failed tried again; the standalone page's own global, with no script; every user of the page's waits for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';

const added = [];
globalThis.location = { href: 'http://localhost/' };   // (the page's address, which its scripts' are checked against)
globalThis.document = { createElement: (tag) => ({ tag, remove() { this.removed = true; } }), head: { appendChild: (s) => added.push(s) } };
class Elk { layout(g) { return Promise.resolve({ ...g, by: this }); } }
let fresh = 0;
const module = () => import(`../web/js/elk.js?${++fresh}`);

test('#9577 the first layout loads ELK\'s script, once for all that ask; none before', async () => {
  const { elkLayout, loadElk } = await module();
  assert.equal(added.length, 0, 'the module alone loads nothing');
  const asked = [elkLayout(), elkLayout(), loadElk()];
  assert.equal(added.length, 1);
  assert.deepEqual([added[0].tag, String(added[0].src)], ['script', 'http://localhost/vendor/elk/elk.bundled.js']);
  assert.equal(added[0].integrity, undefined, 'the local server\'s own file');
  globalThis.ELK = Elk; added[0].onload();
  globalThis.ELK = class { constructor() { throw new Error('elk-api.js: no worker'); } };   // (the global set again since: not read)
  const [a, b, elk] = await Promise.all(asked);
  assert.equal((await a({ id: 'g' })).id, 'g');
  assert.ok((await a({})).by === elk && (await b({})).by === elk, 'one ELK');
  assert.ok((await (await elkLayout())({})).by === elk);
  assert.equal(added.length, 1);
});

test('#9577 a load that failed: no layout (the symbols in columns), said in the browser\'s console, tried again by the next', async (t) => {
  const { elkLayout } = await module(), warned = [];
  t.mock.method(console, 'warn', (x) => warned.push(x));
  added.length = 0;
  const first = elkLayout(); added[0].onerror();
  assert.equal(await first, undefined);
  assert.equal(added[0].removed, true);
  assert.deepEqual(warned, ['[schematic] cannot load http://localhost/vendor/elk/elk.bundled.js: laid out without ELK']);
  const next = elkLayout();
  assert.equal(added.length, 2);
  globalThis.ELK = Elk; added[1].onload();
  assert.equal(typeof await next, 'function');
  assert.equal(warned.length, 1);
});

test('#9577 the standalone page: its inlined ELK, no script asked for', async (t) => {
  const { elkLayout } = await module();
  added.length = 0; globalThis.SILINX_STANDALONE = true; globalThis.ELK = Elk;
  t.after(() => { delete globalThis.SILINX_STANDALONE; });
  assert.ok((await (await elkLayout())({})).by instanceof Elk);
  assert.equal(added.length, 0);
});

test('#9577 the site\'s page, with no ELK inlined: its asset of the edition\'s folder, by its SHA-256', async (t) => {
  const { elkLayout } = await module(), was = globalThis.location;
  added.length = 0; delete globalThis.ELK;
  Object.assign(globalThis, { SILINX_STANDALONE: true, location: { href: 'https://pmnmalo.github.io/Silinx/dev/?project=x' },
    SILINX_ASSET_LAYOUT: { elk: 'vendor/elk/0.12.2/', site: 'https://pmnmalo.github.io/Silinx/dev/', integrity: { 'vendor/elk/0.12.2/elk.bundled.js': 'sha256-abc=' } } });
  t.after(() => { globalThis.location = was; delete globalThis.SILINX_STANDALONE; delete globalThis.SILINX_ASSET_LAYOUT; });
  const asked = elkLayout();
  assert.deepEqual(added.map((s) => [String(s.src), s.integrity]), [['https://pmnmalo.github.io/Silinx/dev/assets/vendor/elk/0.12.2/elk.bundled.js', 'sha256-abc=']]);
  globalThis.ELK = Elk; added[0].onload();
  assert.ok((await (await asked)({})).by instanceof Elk);
});

test('#9577 no module of the page reads the global ELK but its loader and the RTL viewer\'s own', () => {
  const dir = new URL('../web/js/', import.meta.url);
  const users = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && /\b(?:window|globalThis)\.ELK\b/.test(fs.readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(users, ['elk.js', 'schematic-view.js']);
});
