// gates-fpga on a board whose switches read '0' when on (#9753, core/example-levels.js, server/example-levels.js): its
// drawing with an inverter after the port sw on the Mimas V2, the Elbert V2 and the Certus-NX Versa only, in VHDL and in
// Verilog; the board emulated, its LEDs lit for the primes with each number set on its switches; its own test bench
// passing, its Try it stimuli inverted; the board changed to and from such a one (change_device, set_design_properties),
// the example's files back byte for byte; the browser edition's project the server's; the user's own drawing left alone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './ui/core-hooks.js';
import { scratchEnv, ROOT } from './server-helpers.js';
import { example, exampleProject, exampleUcf } from './examples-lib.mjs';
import { engines, boardOf } from './emulate-lib.js';
import { BOARDS } from '../core/boards.js';
import { resolveBoard } from '../core/devices.js';
import { gatesBench, gatesDrawing, gatesForBoard } from '../core/example-levels.js';
import { netlist, normalizeDoc, portBox, symbolBox } from '../core/schdoc.js';
import { viewHdl } from '../core/view-hdl.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-example-levels-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { readPins } = await import('../web/js/constraints-format.js');
let id = 0;
async function ok(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
}
const DIR = path.join(ROOT, 'examples', 'gates-fpga');
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const FILES = { 'src/gates.sch.json': read('src/gates.sch.json'), 'src/gates.vhd': read('src/gates.vhd'), 'sim/tb_gates.vhd': read('sim/tb_gates.vhd') };
const PROJECT = JSON.parse(read('silinx.json')), DRAWING = JSON.parse(FILES['src/gates.sch.json']);
const LOW = ['mimas-v2', 'elbert-v2', 'certus-nx-versa', 'certus-nx-versa-vga'];
const PRIMES = [2, 3, 5, 7, 11, 13];
const SW = PROJECT.stimuli.gates.inputs.sw, FLIPPED = [...SW].reverse();   // (0..15 inverted: 15..0)

test('#9753 the inverter on the Mimas V2, the Elbert V2 and the Certus-NX Versa only, of all the boards', async () => {
  const changed = [];
  for (const b of BOARDS) if (await gatesForBoard(PROJECT, FILES, resolveBoard(b.id))) changed.push(b.id);
  assert.deepEqual(changed, LOW);
  assert.equal(await gatesForBoard(PROJECT, FILES, null), null);
});

test('#9753 the drawing: the inverter in the example\'s own layout, nothing over it, no diagnostic; the nets as before, on its output', () => {
  const m = gatesDrawing(DRAWING, true), inv = m.symbols.at(-1), box = symbolBox(inv, {});
  assert.deepEqual([inv.name, inv.type, inv.params.width, m.ports[0].x < box.x], ['inv_sw', 'inv', 4, true]);
  const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const [name, b] of [...m.symbols.slice(0, -1).map((s) => [s.name, symbolBox(s, {})]), ...m.ports.map((p) => [p.name, portBox(p)])]) assert.ok(!over(box, b), name);
  assert.ok(m.ports.every((p) => portBox(p).x >= 0));
  assert.deepEqual(netlist(normalizeDoc(m)).diagnostics ?? [], []);
  // (the rest where it was: the symbols, and every wire but the port's)
  assert.deepEqual(m.symbols.slice(0, -1), DRAWING.symbols);
  assert.deepEqual(m.wires.slice(1, -1), DRAWING.wires.slice(1));
  assert.equal(gatesDrawing(m, true), null);
  assert.deepEqual(gatesDrawing(m, false), DRAWING);
  assert.equal(gatesDrawing(DRAWING, false), null);
});

test('#9753 on the board, in VHDL and in Verilog: the LEDs lit for the primes with each number set on the switches; without the inverter, not', async () => {
  for (const lang of ['vhdl', 'verilog']) {
    for (const board of LOW.slice(0, 3)) {
      const { text, device } = exampleUcf('gates-fpga', { board });
      const lit = async (drawing) => {
        const r = viewHdl('src/gates.sch.json', JSON.stringify({ ...drawing, lang, generatedFile: undefined }));
        assert.deepEqual(r.errors, []);
        const b = await engines({ sources: [{ path: r.path, name: r.path, lang: r.lang, role: 'design', text: r.text }], top: 'gates', assignments: readPins(device, text).assignments, board: boardOf(board) });
        const on = [[], []];
        for (let n = 0; n < 16; n++) {
          b.force('sw', BigInt(15 - n));   // (a switch on reads '0')
          const l = b.window(4).ev.prev.leds;
          for (const k of [0, 1]) if (l[k] > 0.5) on[k].push(n);
        }
        return on;
      };
      assert.deepEqual(await lit(gatesDrawing(DRAWING, true)), [PRIMES, PRIMES], `${board} ${lang}`);
      assert.notDeepEqual(await lit(DRAWING), [PRIMES, PRIMES], `${board} ${lang}: the fault of before`);
    }
  }
});

test('#9753 New Project: on the Mimas V2 in VHDL and in Verilog, its test bench passes with no warning, its stimuli inverted; on the Basys2 as the example', async () => {
  for (const language of ['vhdl-2008', 'verilog']) {
    const name = `m_${language.replace(/\W/g, '')}`;
    await ok('new_project_from_example', { name, example: 'gates-fpga', board: 'mimas-v2', language });
    const m = JSON.parse(await P.readFile(name, 'mimas_v2/src/gates.sch.json')), hdl = await P.readFile(name, `mimas_v2/src/gates.${language === 'verilog' ? 'v' : 'vhd'}`);
    assert.equal(m.symbols.filter((s) => s.name === 'inv_sw').length, 1);
    assert.match(hdl, language === 'verilog' ? /assign sw_on = ~sw;/ : /sw_on <= not sw;/);
    const pj = await P.readProject(name);
    assert.deepEqual([pj.stimuli.gates.inputs.sw, pj.stimuli.gates.expected], [FLIPPED, PROJECT.stimuli.gates.expected]);
    const syntax = await ok('check_syntax', { project: name });
    assert.doesNotMatch(syntax.text, /WARNING|ERROR/);
    const s = await ok('simulate', { project: name, time_ns: 200, signals: [] });
    assert.match(s.text, /Simulation finished OK/);
    assert.doesNotMatch(s.text, /ERROR|WARNING/);
  }
  await ok('new_project_from_example', { name: 'b2', example: 'gates-fpga' });
  assert.equal(await P.readFile('b2', 'basys2/sim/tb_gates.vhd'), FILES['sim/tb_gates.vhd']);
  assert.ok(!(await P.readFile('b2', 'basys2/src/gates.sch.json')).includes('inv_sw'));
});

test('#9753 change_device and set_design_properties: the inverter drawn on a board of switches active low, taken away on another, kept between two; said', async () => {
  for (const [tool, args] of [['change_device', {}], ['set_design_properties', { update_constraints: true }]]) {
    const project = `c_${tool.slice(0, 3)}`, at = async (dir, f) => P.readFile(project, `${dir}/${f}`);
    await ok('new_project_from_example', { name: project, example: 'gates-fpga' });
    const [sch, hdl, tb] = [await at('basys2', 'src/gates.sch.json'), await at('basys2', 'src/gates.vhd'), await at('basys2', 'sim/tb_gates.vhd')];
    const to = await ok(tool, { project, board: 'elbert-v2', ...args });
    const lines = to.text.split('\n').filter((l) => /inverter/.test(l));
    assert.deepEqual(lines, ["elbert_v2/src/gates.sch.json: an inverter, inv_sw, after the switches, which read '0' when on on the Numato Elbert V2; its test bench and its stimuli inverted with it."]);
    assert.match(await at('elbert_v2', 'src/gates.vhd'), /sw_on <= not sw;/);
    assert.deepEqual((await P.readProject(project)).stimuli.gates.inputs.sw, FLIPPED);
    const s = await ok('simulate', { project, time_ns: 200, signals: [] });
    assert.match(s.text, /Simulation finished OK/);
    const same = await ok(tool, { project, board: 'mimas-v2', ...args });
    assert.doesNotMatch(same.text, /inverter/);
    assert.equal(JSON.parse(await at('mimas_v2', 'src/gates.sch.json')).symbols.filter((x) => x.name === 'inv_sw').length, 1);
    const back = await ok(tool, { project, board: 'basys2', ...args });
    assert.deepEqual(back.text.split('\n').filter((l) => /inverter/.test(l)), ["basys2/src/gates.sch.json: its inverter inv_sw taken away, the Digilent Basys2's switches read '1' when on; its test bench and its stimuli as the example's."]);
    assert.deepEqual(JSON.parse(await at('basys2', 'src/gates.sch.json')), JSON.parse(sch));
    assert.deepEqual([await at('basys2', 'src/gates.vhd'), await at('basys2', 'sim/tb_gates.vhd')], [hdl, tb]);
    assert.deepEqual((await P.readProject(project)).stimuli, PROJECT.stimuli);
  }
});

test('#9753 the browser edition\'s New Project and the tests\' project the server\'s; a drawing changed by the user there, or not the example\'s, left alone', async () => {
  const { projectOps, browserStore } = await import('../web/js/project-store.js');
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
  const store = browserStore(() => storage), ops = projectOps(() => store, { 'gates-fpga': { json: PROJECT, files: { ...FILES, 'constraints/gates.ucf': read('constraints/gates.ucf') } } });
  await ops.create({ name: 'web', template: 'gates-fpga', board: 'mimas-v2', device: resolveBoard('mimas-v2').device });
  const web = await store.load('web');
  for (const f of ['src/gates.vhd', 'sim/tb_gates.vhd']) assert.equal(web.files[`mimas_v2/${f}`], await P.readFile('m_vhdl2008', `mimas_v2/${f}`), f);
  assert.deepEqual(web.json.stimuli.gates.inputs.sw, FLIPPED);
  const { dir, project } = exampleProject('gates-fpga', { board: 'mimas-v2' }, tmp);
  assert.match(fs.readFileSync(path.join(dir, 'src/gates.vhd'), 'utf8'), /sw_on <= not sw;/);
  assert.deepEqual(project.stimuli.gates.inputs.sw, FLIPPED);
  // (left alone)
  const moved = structuredClone(DRAWING);
  moved.ports[0].y += 10;
  assert.equal(gatesDrawing(moved, true), null);
  assert.equal(gatesDrawing({ ...DRAWING, description: 'mine' }, true), null);
  assert.equal(gatesDrawing({}, true), null);
  assert.equal(await gatesForBoard(PROJECT, { 'src/gates.sch.json': 'Logic gates: a 4-bit prime-number detector. {' }, resolveBoard('mimas-v2')), null);
  assert.equal(gatesBench('sw <= "0000";', true), null);
  assert.ok(example('gates-fpga').sim.some((f) => gatesBench(f.text, true)));
});

test('#9753 the console\'s two lines in Portuguese', async () => {
  const { LOCALES, lateDictionaries } = await import('../web/js/i18n.js');
  const { gatesForBoardText } = await import('../core/example-levels.js');
  await lateDictionaries;
  const t = (s) => { const [re, to] = LOCALES.pt.patterns.find(([r]) => r.test(s)); return s.replace(re, to); };
  assert.equal(t(gatesForBoardText({ path: 'a/gates.sch.json', low: true }, 'Numato Mimas V2')),
    "a/gates.sch.json: um inversor, inv_sw, a seguir aos interruptores, que na Numato Mimas V2 dão '0' quando ligados; a sua bancada de teste e os seus estímulos invertidos com ele.");
  assert.equal(t(gatesForBoardText({ path: 'a/gates.sch.json', low: false }, 'Digilent Basys2')),
    "a/gates.sch.json: o seu inversor inv_sw retirado, os interruptores da Digilent Basys2 dão '1' quando ligados; a sua bancada de teste e os seus estímulos como os do exemplo.");
});
