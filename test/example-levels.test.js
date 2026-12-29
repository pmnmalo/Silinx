// gates-fpga on a board whose switches read '0' when on, or whose LEDs light at '0' (#9753, core/example-levels.js,
// server/example-levels.js): its drawing with an inverter after the port sw on the Mimas V2, the Elbert V2 and the Certus-NX
// Versa only, and with one before the port led on the boards whose own LEDs, its first, light at '0' (#9792), in VHDL and in Verilog; the board emulated, its LEDs lit for the primes with each number set on its switches; its own test bench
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
import { netlist, normalizeDoc, portBox, symbolBox, symbolDef } from '../core/schdoc.js';
import { busNames } from '../core/schbusname.js';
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
const LOW = ['mimas-v2', 'elbert-v2', 'icestick', 'icestick-vga', 'upduino', 'upduino-vga', 'certus-nx-versa', 'certus-nx-versa-vga'];
// (every board whose own LEDs, active low, are its `led`'s first, #9792; the OrangeCrab + VGA's and the Tang Nano 1K + VGA's RGB LEDs their whole, #10299)
const LEDS_LOW = ['upduino', 'upduino-vga', 'orangecrab', 'orangecrab-vga', 'colorlight-i5', 'step-mxo2', 'step-mxo2-vga', 'machxo3-sk', 'machxo3-sk-vga', 'crosslink-nx-evn', 'crosslink-nx-evn-vga',
  'certus-nx-versa', 'certus-nx-versa-vga', 'tangnano9k', 'tangnano9k-vga', 'tangnano20k', 'tangnano20k-vga', 'tangprimer20k', 'tangprimer20k-vga', 'tangnano1k', 'tangnano1k-vga', 'gatemate-evb', 'gatemate-evb-vga'];
const levelsOf = (board) => ({ sw: LOW.includes(board), led: LEDS_LOW.includes(board) });
const SWITCHES = { sw: true, led: false }, LEDS = { sw: false, led: true }, NONE = { sw: false, led: false };
const PRIMES = [2, 3, 5, 7, 11, 13];
const SW = PROJECT.stimuli.gates.inputs.sw, FLIPPED = [...SW].reverse();   // (0..15 inverted: 15..0)

test('#9753 the switches\' inverter on the Mimas V2, the Elbert V2, the iCEstick, the UPduino and the Certus-NX Versa only, the LEDs\' on the boards whose own LEDs light at \'0\' only (#9792), of all the boards', async () => {
  const sw = [], led = [];
  for (const b of BOARDS) {
    const r = await gatesForBoard(PROJECT, FILES, resolveBoard(b.id));
    if (r?.changed.sw) sw.push(b.id);
    if (r?.changed.led) led.push(b.id);
  }
  assert.deepEqual(sw, LOW);
  assert.deepEqual(led, LEDS_LOW);
  assert.equal(await gatesForBoard(PROJECT, FILES, null), null);
});

test('#9753 the drawing: the inverter in the example\'s own layout, nothing over it, no diagnostic; the nets as before, on its output', () => {
  const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const [levels, k, name, width] of [[SWITCHES, 'sw', 'inv_sw', 4], [LEDS, 'led', 'inv_led', 2]]) {
    const { model: m, changed } = gatesDrawing(DRAWING, levels), inv = m.symbols.at(-1), box = symbolBox(inv, {}), port = m.ports.find((p) => p.name === k);
    assert.deepEqual(changed, { [k]: true });
    assert.deepEqual([inv.name, inv.type, inv.params.width, k === 'sw' ? port.y < box.y : port.x > box.x + box.w], [name, 'inv', width, true]);
    for (const [n, b] of [...m.symbols.slice(0, -1).map((s) => [s.name, symbolBox(s, {})]), ...m.ports.map((p) => [p.name, portBox(p)])]) assert.ok(!over(box, b), n);
    assert.ok(m.ports.every((p) => portBox(p).x >= 0));
    assert.deepEqual(netlist(normalizeDoc(m)).diagnostics ?? [], []);
    // (the rest where it was: the symbols, and every wire but the port's)
    assert.deepEqual(m.symbols.slice(0, -1), DRAWING.symbols);
    assert.equal(m.wires.slice(0, -1).filter((w, i) => JSON.stringify(w) !== JSON.stringify(DRAWING.wires[i])).length, k === 'sw' ? 1 : 0);
    assert.equal(gatesDrawing(m, levels), null);
    assert.deepEqual(gatesDrawing(m, NONE), { model: DRAWING, changed: { [k]: false } });
  }
  assert.equal(gatesDrawing(DRAWING, NONE), null);
  // (both, and one of them taken away: each on its own)
  const both = gatesDrawing(DRAWING, { sw: true, led: true });
  assert.deepEqual(both.changed, { sw: true, led: true });
  assert.deepEqual(netlist(normalizeDoc(both.model)).diagnostics ?? [], []);
  assert.deepEqual(gatesDrawing(both.model, LEDS).changed, { sw: false });
  assert.deepEqual(gatesDrawing(both.model, NONE).model, DRAWING);
});

// (what the Schematic editor draws of a drawing, each a box: its symbols, markers and wires, and its texts, their width the
// widest their font gives, web/css/sch-editor.css; the sheet's frame is 10 inside it, web/js/sch-render.js)
async function drawnBoxes(m) {
  const { portSvg, symbolSvg } = await import('../web/js/sch-svg.js');
  const doc = normalizeDoc(structuredClone(m)), out = [], text = (what, x, y, s, w, anchor = 'start') => {
    const l = s.length * w;
    out.push([what, { x: anchor === 'end' ? x - l : anchor === 'middle' ? x - l / 2 : x, y: y - 12, w: l, h: 14 }]);
  };
  const texts = (svg, cls, w) => { for (const [, x, y, a, s] of svg.matchAll(new RegExp(`<text class="${cls}" x="([-\\d.]+)" y="([-\\d.]+)" text-anchor="(\\w+)">([^<]*)<`, 'g'))) text(s, +x, +y, s, w, a); };
  for (const s of doc.symbols) { out.push([s.name, symbolBox(s, {})]); texts(symbolSvg(s, symbolDef(s, {})), 'iname', 6.5); }
  for (const p of doc.ports) { const n = out.length; texts(portSvg(p), 'ioname', 6.5); assert.equal(out.length, n + 1, `${p.name}'s name`); }
  const at = busNames(doc.wires);
  for (const w of doc.wires) {
    const xs = w.points.map((p) => p.x), ys = w.points.map((p) => p.y);
    out.push([w.id, { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }]);
    const p = w.bus && at(w, 'led(1:0)', { marked: true });
    if (p) text(`${w.id}'s name`, p.x, p.y, 'led(1:0)', 6);
  }
  for (const l of doc.labels) text(l.net, l.x + 2, l.y - 4, `${l.net}(3:0)`, 6);
  doc.description.split('\n').forEach((l, i) => text(`description ${i + 1}`, 30, 40 + 16 * i, l, 7));
  return { out, sheet: doc.sheet };
}

test('#10112 nothing of the drawing over the sheet\'s frame, its texts too, on every board of the table and with both inverters', async () => {
  const drawings = new Map([['both', gatesDrawing(DRAWING, { sw: true, led: true }).model]]);
  for (const b of BOARDS) {
    const r = await gatesForBoard(PROJECT, FILES, resolveBoard(b.id));
    drawings.set(r ? JSON.stringify(r.changed) : 'plain', r ? JSON.parse(r.files[r.path]) : DRAWING);
  }
  assert.deepEqual([...drawings.keys()].sort(), ['both', 'plain', '{"led":true}', '{"sw":true,"led":true}', '{"sw":true}']);
  for (const [name, m] of drawings) {
    const { out, sheet } = await drawnBoxes(m);
    const past = out.filter(([, b]) => b.x < 10 || b.y < 10 || b.x + b.w > sheet.w - 10 || b.y + b.h > sheet.h - 10).map(([what]) => what);
    assert.deepEqual(past, [], name);
  }
  // (the layout of before: the port moved left, its name over the frame)
  const was = gatesDrawing(DRAWING, SWITCHES).model;
  Object.assign(was.ports.find((p) => p.name === 'sw'), { x: 70, y: 260 });
  assert.deepEqual((await drawnBoxes(was)).out.filter(([, b]) => b.x < 10).map(([what]) => what), ['sw(3:0)']);
});

test('#9753 on the board, in VHDL and in Verilog: the LEDs lit for the primes with each number set on the switches; without the switches\' inverter, not', async () => {
  for (const lang of ['vhdl', 'verilog']) {
    for (const board of ['mimas-v2', 'elbert-v2', 'icestick', 'upduino', 'certus-nx-versa']) {
      const { text, device } = exampleUcf('gates-fpga', { board });
      const lit = async (drawing) => {
        const r = viewHdl('src/gates.sch.json', JSON.stringify({ ...drawing, lang, generatedFile: undefined }));
        assert.deepEqual(r.errors, []);
        const b = await engines({ sources: [{ path: r.path, name: r.path, lang: r.lang, role: 'design', text: r.text }], top: 'gates', assignments: readPins(device, text).assignments, board: boardOf(board) });
        const on = [[], []], at = b.wiring.bits.filter((x) => x.kind === 'led').sort((x, y) => x.bit.localeCompare(y.bit)).map((x) => x.led);   // (led<0>'s and led<1>'s, the board's own or the header's)
        for (let n = 0; n < 16; n++) {
          b.force('sw', BigInt(15 - n));   // (a switch on reads '0')
          const l = b.window(4).ev.prev.leds;
          for (const k of [0, 1]) if (l[at[k]] > 0.5) on[k].push(n);
        }
        return on;
      };
      assert.deepEqual(await lit(gatesDrawing(DRAWING, levelsOf(board)).model), [PRIMES, PRIMES], `${board} ${lang}`);
      assert.notDeepEqual(await lit(DRAWING), [PRIMES, PRIMES], `${board} ${lang}: the fault of before`);
    }
  }
});

test('#9753 the LEDs\' inverter: led \'0\' for the primes and \'1\' for the others, in VHDL and in Verilog; without it, the other way round', async () => {
  for (const board of LEDS_LOW) for (const lang of ['vhdl', 'verilog']) {
    const { text, device } = exampleUcf('gates-fpga', { board });
    const low = async (drawing) => {
      const r = viewHdl('src/gates.sch.json', JSON.stringify({ ...drawing, lang, generatedFile: undefined }));
      assert.deepEqual(r.errors, []);
      const b = await engines({ sources: [{ path: r.path, name: r.path, lang: r.lang, role: 'design', text: r.text }], top: 'gates', assignments: readPins(device, text).assignments, board: boardOf(board) });
      const at0 = [];
      for (let n = 0; n < 16; n++) {
        b.force('sw', BigInt(n));
        b.window(4);
        const { v, x } = b.design.top.ports.find((p) => p.name === 'led').sig.val;
        assert.equal(x, 0n);
        if (v === 0n) at0.push(n); else assert.equal(v, 3n, `${lang} ${n}`);
      }
      return at0;
    };
    assert.deepEqual(await low(gatesDrawing(DRAWING, LEDS).model), PRIMES, `${board} ${lang}`);
    assert.deepEqual(await low(DRAWING), [...Array(16).keys()].filter((n) => !PRIMES.includes(n)), `${board} ${lang}: the fault of before`);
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

test('#9753 the boards whose own LEDs light at \'0\' (#9792): New Project in VHDL and in Verilog, its test bench passes, the LEDs expected inverted; the OrangeCrab + VGA\'s board changed to the Mimas V2 and the Basys2', async () => {
  const EXPECTED = PROJECT.stimuli.gates.expected.led, OFF = EXPECTED.map((v) => (v === '00' ? '11' : '00'));
  for (const board of LEDS_LOW) for (const language of ['vhdl-2008', 'verilog']) {
    const name = `${board === 'orangecrab-vga' ? 'o' : board.replace(/\W/g, '_')}_${language.replace(/\W/g, '')}`;
    await ok('new_project_from_example', { name, example: 'gates-fpga', board, language });
    const hdl = await P.readFile(name, `${board.replace(/-/g, '_')}/src/gates.${language === 'verilog' ? 'v' : 'vhd'}`);
    assert.match(hdl, language === 'verilog' ? /assign led = ~led_on;/ : /led <= not led_on;/);
    const st = (await P.readProject(name)).stimuli.gates;
    assert.deepEqual([st.inputs.sw, st.expected.led], [LOW.includes(board) ? FLIPPED : SW, OFF], name);
    const s = await ok('simulate', { project: name, time_ns: 200, signals: [] });
    assert.match(s.text, /Simulation finished OK/);
    assert.doesNotMatch(s.text, /ERROR|WARNING/);
  }
  const lines = (r) => r.text.split('\n').filter((l) => /inverter/.test(l));
  const to = await ok('change_device', { project: 'o_vhdl2008', board: 'mimas-v2' });
  assert.deepEqual(lines(to), ["mimas_v2/src/gates.sch.json: an inverter, inv_sw, after the switches, which read '0' when on on the Numato Mimas V2; its test bench and its stimuli inverted with it.",
    "mimas_v2/src/gates.sch.json: its inverter inv_led taken away, the Numato Mimas V2's LEDs light at '1'; its test bench and its stimuli as the example's."]);
  assert.equal(await P.readFile('o_vhdl2008', 'mimas_v2/sim/tb_gates.vhd'), await P.readFile('m_vhdl2008', 'mimas_v2/sim/tb_gates.vhd'));
  assert.match((await ok('simulate', { project: 'o_vhdl2008', time_ns: 200, signals: [] })).text, /Simulation finished OK/);
  await ok('change_device', { project: 'o_vhdl2008', board: 'basys2' });
  assert.equal(await P.readFile('o_vhdl2008', 'basys2/sim/tb_gates.vhd'), FILES['sim/tb_gates.vhd']);
  assert.deepEqual((await P.readProject('o_vhdl2008')).stimuli, PROJECT.stimuli);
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
  assert.equal(gatesDrawing(moved, SWITCHES), null);
  assert.deepEqual(gatesDrawing(moved, { sw: true, led: true }).changed, { led: true });
  assert.equal(gatesDrawing({ ...DRAWING, description: 'mine' }, SWITCHES), null);
  assert.equal(gatesDrawing({}, SWITCHES), null);
  assert.equal(await gatesForBoard(PROJECT, { 'src/gates.sch.json': 'Logic gates: a 4-bit prime-number detector. {' }, resolveBoard('mimas-v2')), null);
  assert.equal(gatesBench('sw <= "0000";', { sw: true, led: true }), null);
  assert.ok(example('gates-fpga').sim.some((f) => gatesBench(f.text, { sw: true })));
  const tb = FILES['sim/tb_gates.vhd'], both = gatesBench(tb, { sw: true, led: true });
  assert.equal(gatesBench(both, { sw: false, led: false }), tb);
  assert.equal(gatesBench(tb, { sw: false, led: false }), null);
});

test('#9753 the console\'s four lines in Portuguese', async () => {
  const { LOCALES, lateDictionaries } = await import('../web/js/i18n.js');
  const { gatesForBoardLines } = await import('../core/example-levels.js');
  await lateDictionaries;
  const t = (s) => { const [re, to] = LOCALES.pt.patterns.find(([r]) => r.test(s)); return s.replace(re, to); };
  const pt = (changed, board) => gatesForBoardLines({ path: 'a/gates.sch.json', changed }, board).map(t);
  assert.deepEqual(pt({ sw: true, led: true }, 'Numato Mimas V2'),
    ["a/gates.sch.json: um inversor, inv_sw, a seguir aos interruptores, que na Numato Mimas V2 dão '0' quando ligados; a sua bancada de teste e os seus estímulos invertidos com ele.",
      "a/gates.sch.json: um inversor, inv_led, antes dos LEDs, que na Numato Mimas V2 acendem com '0'; a sua bancada de teste e os seus estímulos invertidos com ele."]);
  assert.deepEqual(pt({ sw: false, led: false }, 'Digilent Basys2'),
    ["a/gates.sch.json: o seu inversor inv_sw retirado, os interruptores da Digilent Basys2 dão '1' quando ligados; a sua bancada de teste e os seus estímulos como os do exemplo.",
      "a/gates.sch.json: o seu inversor inv_led retirado, os LEDs da Digilent Basys2 acendem com '1'; a sua bancada de teste e os seus estímulos como os do exemplo."]);
});
