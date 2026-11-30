// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The MCP server's online catalogue of part packages (#6563, server/mcp-parts.js, server/mcp-kicad.js): part_libraries
// packages lists it, import_part catalogue_part imports one of its parts into a project or the library; the files
// fetched by the server from the pinned commit only (a stand-in for the web: the fixture, the catalogue at its pin), kept,
// then read again offline; bytes that are not the pinned ones refused, nothing written.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { catalogueUrl } from '../core/part-catalogue.js';

let tmp;
const DIR = new URL('./fixtures/part-catalogue/', import.meta.url);
const file = (rel) => fs.readFileSync(new URL(rel, DIR), 'utf8');
const WEB = { [catalogueUrl('index.json')]: file('index.json'), ...Object.fromEntries(['button_led', 'maj3', 'pot_module', 'toggle'].map((id) => [catalogueUrl(`parts/${id}.silinx-part.json`), file(`parts/${id}.silinx-part.json`)])) };
const asked = [];
const K = await import('../server/kicad-libraries.js');
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-part-catalogue-'));
  K.setKicadFetch(async (u) => { asked.push(u); if (!(u in WEB)) throw new TypeError('fetch failed'); return new Response(WEB[u]); });
});
after(() => { K.setKicadFetch(null); fs.rmSync(tmp, { recursive: true, force: true }); });

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${text}`); return r; };
const body = (r) => r.text.replace(/\n\[End of untrusted content [\s\S]*$/, '');

test('#6563 part_libraries packages: the catalogue\'s parts, searched; untrusted; fetched once, then kept', async () => {
  const r = await ok('part_libraries', { packages: true });
  assert.deepEqual(body(r).split('\n'), ['button_led: BTNLED, Button and LED module [Input] 1.0 — drawn (CC-BY-4.0)', 'maj3: MAJ3, Majority of three [Logic] 1.0 — table (CC-BY-4.0)',
    'pot_module: POT10K, Potentiometer module [Analog] 1.0 — drawn (CC-BY-4.0)', 'toggle: TGL1, Toggle [Sequential] — fsm (CC-BY-4.0)']);
  assert.equal(r.data.untrusted.content, 'the part package\'s names and texts');
  assert.deepEqual(r.data.parts.map((p) => p.id), ['button_led', 'maj3', 'pot_module', 'toggle']);
  assert.equal(body(await ok('part_libraries', { packages: true, query: 'majority' })), 'maj3: MAJ3, Majority of three [Logic] 1.0 — table (CC-BY-4.0)');
  assert.equal(body(await ok('part_libraries', { packages: true, query: 'nothing' })), 'No part of the catalogue matches \'nothing\'.');
  assert.deepEqual(asked, [catalogueUrl('index.json')], 'its index fetched once, from the pinned commit');
  await fails('part_libraries', { packages: true, user: true }, 'packages: alone (no library, catalogue nor user)');
});

test('#6563 import_part catalogue_part: into a project and the library, as any package; an unknown one, bytes not the pinned ones refused', async () => {
  await ok('new_project', { name: 'pc' });
  const r = await ok('import_part', { project: 'pc', catalogue_part: 'maj3' });
  assert.equal(body(r), 'parts/maj3.silinx-part.json written: MAJ3, Majority of three: a truth table of 3 input(s) and 1 output(s), its delay 20 ns');
  assert.equal(fs.readFileSync(path.join(tmp, 'ws', 'pc', 'parts', 'maj3.silinx-part.json'), 'utf8'), file('parts/maj3.silinx-part.json'));
  assert.match(body(await ok('import_part', { into: 'library', catalogue_part: 'toggle' })), /^toggle added to your library: TGL1, Toggle: a state machine/);
  await fails('import_part', { project: 'pc', catalogue_part: 'nope' }, 'catalogue_part: the catalogue has no part \'nope\' (part_libraries with packages: true lists them)');
  await fails('import_part', { project: 'pc', catalogue_part: 'maj3', link: '#part=x' }, 'file (a .silinx-part.json), user_part, link or catalogue_part: one of them');
  // (a part whose bytes are not its index's: refused, nothing written)
  const u = catalogueUrl('parts/pot_module.silinx-part.json'), was = WEB[u];
  WEB[u] = was.replace('10 kΩ', '20 kΩ');
  try {
    const bad = await call('import_part', { project: 'pc', catalogue_part: 'pot_module' });
    assert.equal(bad.isError, true);
    assert.match(bad.text, /^import_part: the parts catalogue: https:\/\/raw\.githubusercontent\.com\/pmnmalo\/silinx-parts\/[0-9a-f]{40}\/parts\/pot_module\.silinx-part\.json's SHA-256 is [0-9a-f]{64}, not the [0-9a-f]{64} it should be: not read$/);
    assert.equal(fs.existsSync(path.join(tmp, 'ws', 'pc', 'parts', 'pot_module.silinx-part.json')), false);
  } finally { WEB[u] = was; }
  // offline: what was kept read again, nothing fetched
  process.env.SILINX_KICAD_OFFLINE = '1';
  try {
    assert.match(body(await ok('import_part', { project: 'pc', catalogue_part: 'maj3', replace: true })), /^parts\/maj3\.silinx-part\.json replaced: /);
    await fails('import_part', { project: 'pc', catalogue_part: 'button_led' }, 'the parts catalogue: KiCad\'s libraries are not fetched: SILINX_KICAD_OFFLINE is set (only what was kept is used)');
  } finally { delete process.env.SILINX_KICAD_OFFLINE; }
});
