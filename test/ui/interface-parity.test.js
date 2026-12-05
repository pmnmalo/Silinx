// UI (#2450): every action one interface lets the user reach another does too, and the other way round: with a project
// open and each kind of editor open, the menus, the toolbars (and their "more" menus), the context menus of the panes
// and of the editors, the Processes and the command search's commands, compared by their label
// (test/ui/interface-actions.js); the differences are the allow-list's, each with its reason. Every command of the
// command search runs in each interface. Run in one interface, the others opened beside it. No warnings. Since the ISE
// style interface was retired (#6331) the Silinx one is the only one (test/ui/interface.js UI_INTERFACES): the
// comparison waits for a second interface, the commands run in this one.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newPetri } from '../../core/petri.js';
import { newTable } from '../../core/logic.js';
import { newModel } from '../../core/asm.js';
import { newDoc } from '../../core/schdoc.js';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { actionKey, collectActions, paletteCommands, runCommands } from './interface-actions.js';
import { UI_INTERFACES } from './interface.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FILES = {
  'basys2/src/net.pn.json': JSON.stringify(newPetri('net')),
  'basys2/src/maj.tt.json': JSON.stringify(newTable('maj', ['a', 'b', 'c'], ['f'])),
  'basys2/src/ctrl.asm.json': JSON.stringify(newModel('ctrl')),
  'basys2/src/glue.sch.json': JSON.stringify(newDoc('glue')),
  'basys2/src/isqrt.c': fs.readFileSync(`${ROOT}/examples/isqrt-fpga/src/isqrt.c`, 'utf8'),
};
// a document of each kind of editor: FSM, Boolean algebra, Petri net, truth table, ASM, schematic, C, VHDL, Verilog,
// UCF, test bench; the Design Summary, iMPACT and the pin planner
const OPEN = ['basys2/src/traffic.fsm.json', 'basys2/src/lamps.bool.json', 'basys2/src/net.pn.json', 'basys2/src/maj.tt.json', 'basys2/src/ctrl.asm.json',
  'basys2/src/glue.sch.json', 'basys2/src/isqrt.c', 'basys2/src/traffic.vhd', 'basys2/src/sevenseg.v', 'basys2/constraints/traffic.ucf', 'basys2/sim/tb_traffic.vhd',
  { open: 'openSummary' }, { open: 'openImpact' }, { open: 'openPinPlanner' }];

// the same action under another label in another interface: [its key there, the key it is reached by here] (the ISE style
// interface's, retired, #6331, gone with it)
const SAME = [];

// the differences that are an interface's own: [the interface that alone has it, its key, why]
const ALLOW = [];

const ui = () => process.env.SILINX_UI_INTERFACE || 'silinx';
// the interfaces beside this one: none while the Silinx one is the only one
const others = () => UI_INTERFACES.filter((x) => x !== ui());
const keys = (list) => {
  const m = new Map();
  for (const a of list) { const k = actionKey(a.label); if (k) m.set(k, [...(m.get(k) || []), a.where]); }
  return m;
};
/** Another page of another interface, booted, its project open. */
async function otherPage(name, other) {
  const p = await env.newPage(undefined, { ui: other });
  await p.booted({ startup: true });
  await p.setViewport(1440, 900);
  await p.openProject(name);
  return p;
}
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text);

uiTest('#2450 every action of one interface reachable in the others, but the allow-list\'s', E, async (page) => {
  await makeProject(env, { name: 'Parity', template: 'traffic-fpga', files: FILES });
  await page.setViewport(1440, 900);
  await page.openProject('Parity');
  const sets = { [ui()]: keys([...await collectActions(page, OPEN), ...await paletteCommands(page)]) };
  assert.ok(sets[ui()].size > 200, `${ui()}: ${sets[ui()].size} actions`);   // (enough found: the menus, the toolbars, the editors' and the panes' menus, the processes)
  for (const o of others()) {
    const other = await otherPage('Parity', o);
    try {
      sets[o] = keys([...await collectActions(other, OPEN), ...await paletteCommands(other)]);
      assert.equal(await other.eval(() => document.documentElement.dataset.ui), o);
      assert.deepEqual(warnings(other), []);
    } finally { await other.close(); }
  }
  assert.equal(await page.eval(() => document.documentElement.dataset.ui), ui());
  // (an action and its other label: one key)
  for (const m of Object.values(sets)) for (const [a, b] of SAME) if (m.has(a) && !m.has(b)) m.set(b, m.get(a));
  for (const m of Object.values(sets)) for (const [a] of SAME) m.delete(a);
  for (const [u, set] of Object.entries(sets)) {
    for (const [o, there] of Object.entries(sets)) {
      if (o === u) continue;
      const only = [...set.keys()].filter((k) => !there.has(k)).sort();
      const allowed = ALLOW.filter(([x]) => x === u).map(([, k]) => k).sort();
      assert.deepEqual(only.filter((k) => !allowed.includes(k)).map((k) => `${k} (${set.get(k).slice(0, 2).join(' | ')})`), [], `in the ${u} interface only, missing in the ${o} one`);
      assert.deepEqual(allowed.filter((k) => !only.includes(k)), [], `allowed in the ${u} interface only but no longer a difference`);
    }
  }
  assert.deepEqual(warnings(page), []);
}, { timeout: 300000 });

uiTest('#2450 every command of the command search runs, in each interface', E, async (page) => {
  await makeProject(env, { name: 'ParityRun', template: 'traffic-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('ParityRun');
  const ran = [];
  for (const o of [null, ...others()]) {
    const p = o ? await otherPage('ParityRun', o) : page;
    try {
      const r = await runCommands(p);
      ran.push(r.ran.filter((c) => !/^Window › (?!Close All Documents$)/.test(c)).sort());   // (the Window menu's documents: the ones open)
      assert.ok(r.ran.length > 25, `${r.ran.length} commands run`);
      assert.deepEqual(r.failed, [], 'the commands that failed');
      assert.deepEqual(p.errors, []);
      assert.deepEqual(warnings(p), []);
    } finally { if (o) await p.close(); }
  }
  // (the same commands in each)
  for (const r of ran.slice(1)) assert.deepEqual(r, ran[0]);
}, { timeout: 300000 });
