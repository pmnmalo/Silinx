// The VHDL to Verilog translator loaded on first use (#10009, core/translate-lazy.js), from the MCP server's tools that
// read a circuit's module themselves: a project's link made and opened, a module's live links, an exercise's reference from
// the project. Each from a cold start (the translator not loaded, a chip not translated before): as if it had always been
// there. The other paths: test/translate-lazy.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { msiBench } from './circuit-helpers.mjs';
import { translatorLoaded } from '../core/translate-lazy.js';
import { PARTS } from '../core/circuit-parts.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-mcp-lazy-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
const cold = () => { delete globalThis[Symbol.for('silinx.translator')]; delete globalThis[Symbol.for('silinx.circuitHdl')]; assert.equal(translatorLoaded(), false); };

// a Verilog project whose top is a circuit of the chip `type`, its HDL file not made
async function project(name, type) {
  assert.ok(PARTS[type].core?.vhdl && !PARTS[type].core.verilog, `the ${type} is translated`);
  await P.createProject({ name, template: 'empty', board: 'basys2' });
  await P.updateProject(name, (pj) => ({ ...pj, preferredLanguage: 'verilog' }));
  await P.writeFile(name, 'src/one_chip.circ.json', JSON.stringify({ ...msiBench(type), name: 'one_chip', lang: 'verilog' }));
  cold();
}
const BASE = 'http://localhost:3000/';

test('link: a circuit\'s Try it, made then opened, each from a cold start', async () => {
  await project('lz_link', '7442');
  const { data } = await ok('link', { action: 'make', project: 'lz_link', view: 'try', top: 'one_chip', base: BASE });
  assert.equal(translatorLoaded(), true);
  assert.match(data.link, /&top=one_chip&view=try$/);
  cold();
  const o = await ok('link', { action: 'open', link: data.link, name: 'lz_open' });
  assert.deepEqual([o.data.view, o.data.top, o.data.warnings], ['try', 'one_chip', []]);
});

test('share_project status: a circuit\'s module asked for on a project not shared; one it has not, refused by name', async () => {
  await project('lz_share', '7446');
  const r = await call('share_project', { project: 'lz_share', top: 'nothere' });
  assert.deepEqual([r.isError, r.content[0].text], [true, 'share_project: top: the design has no module \'nothere\'']);
  assert.equal(translatorLoaded(), true);
});

test('grade: the exercise\'s reference from a project drawn as a circuit: its Verilog written in', async () => {
  await project('lz_grade', '7449');
  const ex = { silinxExercise: 1, title: 't', top: 'one_chip', ports: [{ name: 'a', dir: 'in', width: 1 }], tests: [] };
  await P.writeFile('lz_grade', 'x.exercise.json', JSON.stringify(ex));
  cold();
  await ok('grade', { project: 'lz_grade', action: 'reference' });
  const [f] = JSON.parse(await P.readFile('lz_grade', 'x.exercise.json')).reference.files;
  assert.match(f.text ?? await P.readFile('lz_grade', f.path), /module one_chip_sn74ls49_core\b/);
});
