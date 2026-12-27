// vga-fpga on the boards whose clock is slower than a pixel's, 25 MHz (#10609, core/example-clock.js): its pixels' clock made
// by the iCE40's PLL (the iCEBreaker + VGA, the iCEstick + VGA), the GateMate's (its evaluation board + VGA), the MachXO3's
// (its Starter Kit + VGA), the 7-series' MMCM (the Cmod A7, the Arty S7) and the Spartan-3A's and Spartan-6's DCM (the Elbert V2, the Cmod S6); on the Papilio One, whose 32 MHz clock is
// faster and no whole multiple of a pixel's (#11055), by the Spartan-3E's DCM; on the Tang boards of a 27 MHz clock by the Gowin's rPLL and on
// the OrangeCrab + VGA, whose 48 MHz halved is too slow, by the ECP5's (#11068); the project of every other board the example's, byte for byte. HSYNC measured on the
// simulation's waveform and by the Board Emulator's monitor, its picture pixel by pixel; the test bench with no warning; the
// board changed to and from such a one (change_device, set_design_properties), the example's files back; the user's own
// vga.vhd left alone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { scratchEnv } from './server-helpers.js';
import { example, exampleDesign, exampleUcf } from './examples-lib.mjs';
import { designOf } from './compiled-diff.js';
import { BOARDS } from '../core/boards.js';
import { resolveBoard } from '../core/devices.js';
import { topForBoard } from '../core/board-generics.js';
import { VGA_CLOCKS, clockForBoard, clockForBoardLine } from '../core/example-clock.js';
import { newProject } from '../core/project-create.js';
import { Simulator } from '../core/simulator.js';
import { CompiledSim, compileNetlist, netlistOf, portBit } from '../core/compiled-sim.js';
import { CompiledBoard } from '../core/emulate-compiled.js';
import { boardWiring, emulatorClocks } from '../core/emulate.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { LOCALES } from '../web/js/i18n.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-example-clock-'); });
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
const EX = example('vga-fpga'), TEXTS = Object.fromEntries(EX.sources.map((s) => [s.path, s.text]));
const MADE = { 'icebreaker-vga': 25.125, 'icestick-vga': 25.125, 'upduino-vga': 25.125, 'gatemate-evb-vga': 25.2, 'cmod-a7': 25.2, 'arty-s7': 25.2, 'machxo3-sk-vga': 25.2, 'elbert-v2': 25.2, 'cmod-s6': 25.143, 'papilio-one': 25.143, 'papilio-one-vga': 25.143,
  'orangecrab-vga': 25.2, 'tangnano9k-vga': 25.2, 'tangnano20k-vga': 25.2, 'tangprimer20k-vga': 25.2, 'tangnano1k-vga': 25.2 };

// vga-fpga's design on a board, its generics the board's
function onBoard(board) {
  const src = exampleDesign('vga-fpga', { board }).map((s) => ({ ...s })), t = topForBoard(src, 'vga', resolveBoard(board));
  src.find((s) => s.path === t.path).text = t.text;
  return src;
}

test('#10609 the boards whose pixels\' clock is made, and their frequencies: within 0.5 % of 25.175 MHz; every other board\'s project unchanged', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(VGA_CLOCKS).map(([k, v]) => [k, v.mhz])), MADE);
  for (const mhz of Object.values(MADE)) assert.ok(Math.abs(mhz / 25.175 - 1) < 0.005, String(mhz));
  for (const b of BOARDS) {
    const r = clockForBoard(EX.project, TEXTS, resolveBoard(b.id));
    if (!MADE[b.id]) { assert.equal(r, null, b.id); continue; }
    assert.deepEqual(Object.keys(r.files).sort(), ['src/vga.vhd', 'src/vga_clock.vhd', 'src/vga_sync.vhd'], b.id);
    assert.deepEqual(r.list.map((f) => f.path), ['src/vga_sync.vhd', 'src/vga_clock.vhd', 'src/vga.vhd', 'sim/tb_vga.vhd'], b.id);
    // (changed already: nothing more; back on the Basys2: the example's own text, the source dropped)
    const texts = { ...TEXTS, ...r.files }, project = { ...EX.project, files: r.list };
    assert.equal(clockForBoard(project, texts, resolveBoard(b.id)), null, b.id);
    const back = clockForBoard(project, texts, resolveBoard('basys2'));
    assert.deepEqual([back.files, back.list, back.drop], [{ 'src/vga.vhd': TEXTS['src/vga.vhd'], 'src/vga_sync.vhd': TEXTS['src/vga_sync.vhd'] }, EX.project.files, 'src/vga_clock.vhd'], b.id);
  }
  assert.equal(clockForBoard(EX.project, TEXTS, null), null);
});

test('#10609 a vga.vhd with Windows\' line ends keeps them; one whose lines the user changed there, or another design\'s, is left as it is', () => {
  const crlf = { ...TEXTS, 'src/vga.vhd': TEXTS['src/vga.vhd'].replace(/\n/g, '\r\n'), 'src/vga_sync.vhd': TEXTS['src/vga_sync.vhd'].replace(/\n/g, '\r\n') }, r = clockForBoard(EX.project, crlf, resolveBoard('icestick-vga'));
  assert.ok(Object.values(r.files).every((t) => !/[^\r]\n/.test(t)));
  assert.equal(clockForBoard(EX.project, { ...TEXTS, 'src/vga.vhd': TEXTS['src/vga.vhd'].replace('sync1 <= btnOn;', 'sync1 <= btn;') }, resolveBoard('icestick-vga')), null);
  assert.equal(clockForBoard(EX.project, { ...TEXTS, 'src/vga_sync.vhd': TEXTS['src/vga_sync.vhd'].replace('if hc = H_TOTAL - 1 then', 'if hc = 799 then') }, resolveBoard('icestick-vga')), null);
  assert.equal(clockForBoard(EX.project, { ...TEXTS, 'src/vga.vhd': 'entity vga is end;' }, resolveBoard('icestick-vga')), null);
});

for (const board of Object.keys(MADE)) {
  test(`#10609 on the ${board}: HSYNC at 31.5 kHz within 0.5 %, no warning (the event-driven simulator, the board's clock)`, () => {
    const design = designOf(onBoard(board), 'vga');
    assert.deepEqual(design.diags.map((d) => d.message), []);
    const sim = new Simulator(design, { maxWaveEvents: 1e6 }), hs = design.top.ports.find((p) => p.name === 'vga_hsync').sig;
    // (in reset until the clock is locked: vga_clock's rst, the counters at 0 and the pulses at rest while it is '1')
    const rst = design.signals.find((s) => /(^|[./:])rst$/i.test(s.name));
    const vs = design.top.ports.find((p) => p.name === 'vga_vsync').sig;
    for (const s of design.signals) if (![hs, vs, rst].includes(s)) s.wave = null;
    const r = resolveBoard(board), period = Math.round(parseFloat(r.resources.find((x) => x.name === 'clk').extra.period) * 1000);
    sim.addClock(design.top.ports.find((p) => p.name === 'clk').sig, { period });
    sim.run(200e6);
    assert.deepEqual(sim.log.filter((l) => l.kind !== 'note').map((l) => l.text), []);
    const up = rst.wave.v.map((v, i) => [Number(v.v), rst.wave.t[i]]).filter(([v]) => v === 0), free = up[0][1];
    assert.deepEqual([up.length, free > 0], [1, true]);
    assert.ok([hs, vs].every((s) => s.wave.t.every((t, i) => t > free || s.wave.v[i].v === 1n)));
    const falls = hs.wave.t.filter((t, i) => i && hs.wave.v[i].v === 0n && hs.wave.v[i - 1].v === 1n), line = (falls.at(-1) - falls[0]) / (falls.length - 1);
    assert.ok(falls.length >= 5);
    assert.ok(Math.abs(1e9 / line / 31.5 - 1) < 0.005, `${1e9 / line} kHz`);
    assert.ok(Math.abs(800e6 / line / MADE[board] - 1) < 0.0005, `${800e6 / line} MHz`);
  });

  test(`#10609 on the ${board}: the Board Emulator's monitor finds 640x480 at 60 Hz with no warning, the picture right pixel by pixel`, { timeout: 300000 }, async () => {
    const r = resolveBoard(board), b = { id: board, name: r.board.name, device: r.device, resources: r.resources }, design = designOf(onBoard(board), 'vga');
    const { json, top } = await netlistOf(design, { run: yosysNode });
    const wiring = boardWiring({ ports: design.top.ports, assignments: readPins(r.device, exampleUcf('vga-fpga', { board }).text).assignments, board: b });
    wiring.clocks = emulatorClocks(wiring, design.top.ports);
    const cb = new CompiledBoard({ json, top, design, wiring, clock: 'clk', period: wiring.clocks[0].period, board: b });
    // (the buttons and the switch at rest, at the board's level)
    const low = topForBoard(EX.design, 'vga', r).values;
    for (const [n, on] of [['btn', low.BTN_LOW], ['sw', low.SW_LOW]]) { const s = design.top.ports.find((p) => p.name === n).sig; cb.force(s, { v: on ? (1n << BigInt(s.t.w)) - 1n : 0n, x: 0n }); }
    cb.run(55e9);
    assert.equal(cb.finished, false, JSON.stringify(cb.log));
    const v = cb.vga();
    assert.deepEqual([v.status.warnings, Math.round(v.status.lines), v.status.frames >= 2], [[], 525, true]);
    assert.ok(Math.abs(1000 / v.status.lineUs / 31.5 - 1) < 0.005, String(v.status.lineUs));
    const BARS = [[7, 7, 3], [7, 7, 0], [0, 7, 3], [0, 7, 0], [7, 0, 3], [7, 0, 0], [0, 0, 3], [0, 0, 0]], wrong = [];
    for (let y = 0; y < 480; y++) for (let x = 0; x < 640; x++) {
      let c = BARS[Math.floor(x / 80)];
      if (x >= 304 && x < 336 && y >= 224 && y < 256) c = [7 - c[0], 7 - c[1], 3 - c[2]];
      if (x === 0 || x === 639 || y === 0 || y === 479) c = [7, 7, 3];
      const bits = v.widths.reduce(([n, at], w, i) => [n | ((c[i] >> ([3, 3, 2][i] - Math.min(w, [3, 3, 2][i]))) << at), at + w], [0, 0])[0];
      if (v.fb[y * 640 + x] !== bits) wrong.push([x, y, v.fb[y * 640 + x], bits]);
    }
    assert.deepEqual([wrong.length, wrong.slice(0, 3)], [0, []], JSON.stringify(v.widths));
  });
}

// (Try it again runs a large design in short calls, #10683: the monitor's cycle, a fraction of it too, goes on from one to the next)
test('#10609 the monitor in pieces of a few cycles of the board: every pixel and every measure as in one run, on a PLL faster than the board\'s clock and on a DCM slower than it', { timeout: 300000 }, async () => {
  const slow = `module vga(input clk, output reg vga_hsync = 1, vga_vsync = 1, output reg [7:0] rgb = 0); wire fx, c; reg [9:0] x = 0, y = 0;
    DCM_SP #(.CLKFX_MULTIPLY(2), .CLKFX_DIVIDE(4)) u (.CLKIN(clk), .RST(1'b0), .CLKFX(fx)); BUFG b (.I(fx), .O(c));
    always @(posedge c) begin if (x == 799) begin x <= 0; y <= y == 524 ? 0 : y + 1; end else x <= x + 1;
      vga_hsync <= ~(x >= 656 && x < 752); vga_vsync <= ~(y >= 490 && y < 492); rgb <= x < 640 && y < 480 ? x[7:0] ^ y[7:0] : 0; end endmodule`;
  for (const [design, cycles] of [[designOf(onBoard('gatemate-evb-vga'), 'vga'), 400000], [designOf([{ path: 'v.v', lang: 'verilog', text: slow }], 'vga'), 1800000]]) {
    const { json, top } = await netlistOf(design, { run: yosysNode }), bit = (n, i = 0) => portBit(json, top, n, i), out = design.top.ports.map((p) => p.name);
    const rgb = out.includes('rgb') ? [...Array(8).keys()].map((i) => bit('rgb', i)) : [['vga_red', 3], ['vga_green', 3], ['vga_blue', 2]].flatMap(([n, w]) => [...Array(w).keys()].map((i) => bit(n, i)));
    const made = () => new CompiledSim(compileNetlist(json, { top, watch: { vga: { hs: bit('vga_hsync'), vs: bit('vga_vsync'), rgb } } }));
    const whole = made(), pieces = made();
    // (looked at at each step only where a clock is faster than the board's: the others' code as it was)
    assert.equal(whole.model.code.includes('Math.floor(g_ct)'), cycles === 400000);
    whole.cycle(cycles);
    for (let done = 0, k = 0; done < cycles; k++) { const n = Math.min(1 + (k % 7), cycles - done); pieces.cycle(n); done += n; }
    assert.ok(new Set(whole.vga.fb).size >= 8);
    assert.deepEqual([...pieces.vga.state], [...whole.vga.state]);
    assert.equal(Buffer.compare(Buffer.from(pieces.vga.fb.buffer), Buffer.from(whole.vga.fb.buffer)), 0);
  }
});

test('#11055 the Papilio One\'s 32 MHz, no whole multiple of a pixel\'s: made under 37.5 MHz, the test bench\'s 50 MHz past it; from and to a slower board\'s, each its own limit; said, in Portuguese too', () => {
  const on = (texts, project, board) => { const r = clockForBoard(project, texts, resolveBoard(board)); return { r, texts: { ...texts, ...r.files }, project: { ...project, files: r.list } }; };
  const at = (x) => /made: if CLK_HZ < (\S+) generate[^]*own: if CLK_HZ >= (\S+) generate/.exec(x.texts['src/vga.vhd']).slice(1);
  const papilio = on(TEXTS, EX.project, 'papilio-one'), slower = on(papilio.texts, papilio.project, 'icebreaker-vga'), again = on(slower.texts, slower.project, 'papilio-one');
  assert.deepEqual([papilio, slower, again].map(at), [['37_500_000', '37_500_000'], ['25_000_000', '25_000_000'], ['37_500_000', '37_500_000']]);
  assert.deepEqual([again.texts, again.project], [papilio.texts, papilio.project]);
  assert.equal(slower.texts['src/vga_clock.vhd'], VGA_CLOCKS['icebreaker-vga'].text);
  assert.match(papilio.texts['src/vga.vhd'], /or, when a pixel's 25 MHz is no whole part of it, made from it/);
  assert.match(papilio.texts['src/vga_clock.vhd'], /CLKFX_MULTIPLY => 11, CLKFX_DIVIDE => 14, CLKIN_PERIOD => 31\.25,/);
  // (without it, 32 MHz taken whole: vga.vhd divides by one under 37.5 MHz)
  assert.match(TEXTS['src/vga.vhd'], /if hz < 37_500_000 then return 1;/);
  const back = on(again.texts, again.project, 'basys2');
  assert.deepEqual([back.texts['src/vga.vhd'], back.texts['src/vga_sync.vhd'], back.r.drop], [TEXTS['src/vga.vhd'], TEXTS['src/vga_sync.vhd'], 'src/vga_clock.vhd']);
  const line = clockForBoardLine(papilio.r, 'Gadget Factory Papilio One'), [re, to] = LOCALES.pt.patterns.find(([x]) => x.test(line));
  assert.equal(line, "src/vga.vhd: its pixels' clock, 25.143 MHz, made from the Gadget Factory Papilio One's, no whole multiple of a pixel's 25 MHz, by src/vga_clock.vhd.");
  assert.equal(line.replace(re, to), 'src/vga.vhd: o relógio dos seus píxeis, 25.143 MHz, feito a partir do da Gadget Factory Papilio One, que não é um múltiplo inteiro dos 25 MHz de um píxel, por src/vga_clock.vhd.');
});

test('#11056 the monitor looks at each step of the board\'s cycle for a clock faster than it or no whole part of it, once a cycle for one divided by a whole number', async () => {
  for (const [m, d, each] of [[11, 14, true], [2, 3, true], [2, 4, false], [2, 2, false], [2, 8, false], [4, 2, true]]) {
    const text = `module vga(input clk, output reg vga_hsync = 1, vga_vsync = 1, output reg [7:0] rgb = 0); wire fx, c;
      DCM_SP #(.CLKFX_MULTIPLY(${m}), .CLKFX_DIVIDE(${d})) u (.CLKIN(clk), .RST(1'b0), .CLKFX(fx)); BUFG b (.I(fx), .O(c));
      always @(posedge c) begin rgb <= rgb + 1; vga_hsync <= &rgb; vga_vsync <= ^rgb; end endmodule`;
    const { json, top } = await netlistOf(designOf([{ path: 'v.v', lang: 'verilog', text }], 'vga'), { run: yosysNode }), bit = (n, i = 0) => portBit(json, top, n, i);
    const sim = new CompiledSim(compileNetlist(json, { top, watch: { vga: { hs: bit('vga_hsync'), vs: bit('vga_vsync'), rgb: [...Array(8).keys()].map((i) => bit('rgb', i)) } } }));
    assert.equal(sim.model.code.includes('Math.floor(g_ct)'), each, `${m}/${d}`);
  }
});

test('#10609 New Project, on the server and in the browser edition: vga_clock.vhd in the project, the test bench passes with no warning', { timeout: 600000 }, async () => {
  const files = { ...TEXTS, 'constraints/vga.ucf': '' };
  const browser = await newProject({ name: 'v', example: { json: EX.project, files }, board: 'gatemate-evb-vga', device: null });
  assert.equal(browser.error, undefined);
  await ok('new_project_from_example', { example: 'vga-fpga', name: 'v', board: 'gatemate-evb-vga' });
  const pj = await P.readProject('v'), at = pj.files.map((f) => f.path);
  assert.deepEqual(at.map((f) => f.split('/').at(-1)), ['vga_sync.vhd', 'vga_clock.vhd', 'vga.vhd', 'tb_vga.vhd']);
  assert.deepEqual(browser.json.files, pj.files);
  for (const f of at) assert.equal(await P.readFile('v', f), browser.files[f], f);
  assert.match(await P.readFile('v', at[2]), /CLK_HZ  : integer := 10_000_000;/);
  // (a limit of its own: a slow machine takes more than simulate's own 60 s for the two frames)
  const s = await ok('simulate', { project: 'v', time_ns: 30e6, timeout_s: 500 });
  assert.match(s.text, /Simulation finished OK/);
  assert.doesNotMatch(s.text, /WARNING|ERROR/);
});

test('#10609 the board changed by change_device and by set_design_properties: the clock made, made again for another family, taken away; said, in Portuguese too', async () => {
  const t = (s) => { const [re, to] = LOCALES.pt.patterns.find(([x]) => x.test(s)) ?? []; return re && s.replace(re, to); };
  for (const [tool, args] of [['change_device', {}], ['set_design_properties', { update_constraints: true }]]) {
    const project = `c_${tool}`;
    await ok('new_project_from_example', { example: 'vga-fpga', name: project, board: 'basys2' });
    const file = async (n) => { const f = (await P.readProject(project)).files.find((x) => x.path.endsWith(`/${n}`)); return f && P.readFile(project, f.path); };
    const own = await file('vga.vhd'), sync = await file('vga_sync.vhd');
    assert.equal(await file('vga_clock.vhd'), undefined);
    const to = await ok(tool, { project, board: 'icebreaker-vga', ...args });
    assert.match(to.text, /vga\.vhd: its pixels' clock, 25\.125 MHz, made from the .+'s, slower than a pixel's 25 MHz, by \S+vga_clock\.vhd\./, tool);
    assert.equal(await file('vga_clock.vhd'), VGA_CLOCKS['icebreaker-vga'].text);
    await ok(tool, { project, board: 'gatemate-evb-vga', ...args });
    assert.equal(await file('vga_clock.vhd'), VGA_CLOCKS['gatemate-evb-vga'].text);
    const back = await ok(tool, { project, board: 'basys2', ...args });
    assert.match(back.text, /vga\.vhd: its pixels' clock from the .+'s own again; \S+vga_clock\.vhd taken away\./, tool);
    assert.equal(await file('vga.vhd'), own);
    assert.equal(await file('vga_sync.vhd'), sync);
    assert.equal(await file('vga_clock.vhd'), undefined);
    assert.ok(!(await P.fileTree(project)).some((f) => f.endsWith('vga_clock.vhd')));
  }
  const r = clockForBoard(EX.project, TEXTS, resolveBoard('icestick-vga'));
  assert.equal(t(clockForBoardLine(r, 'Lattice iCEstick + VGA')), 'src/vga.vhd: o relógio dos seus píxeis, 25.125 MHz, feito a partir do da Lattice iCEstick + VGA, mais lento do que os 25 MHz de um píxel, por src/vga_clock.vhd.');
  assert.equal(t(clockForBoardLine({ ...r, mhz: null, drop: r.clock }, 'Digilent Basys2')), 'src/vga.vhd: o relógio dos seus píxeis é de novo o da Digilent Basys2; src/vga_clock.vhd retirado.');
  assert.equal(t(clockForBoardLine({ ...r, mhz: null, drop: null }, 'Digilent Basys2')), 'src/vga.vhd: o relógio dos seus píxeis é de novo o da Digilent Basys2.');
});
