// One engine for every Try it (#8051, phase 1): a bench's FPGA node shows what the Board Emulator shows. The examples on
// the Basys2, as Try it runs a lone board: the Board Emulator's compiled board (core/emulate-compiled.js CompiledBoard, the
// reference) and the System's FPGA node on the same netlist (core/system-sim-compiled.js CompiledNode with its board,
// core/emulate-board-watch.js), window by window on the same inputs: the LEDs and digits, the VGA monitor's frame, the
// serial port's bytes; an LCD design on the Spartan-3E Starter Kit; then through the System's run (core/system-emu.js
// emulationBoards, withBoards, boardStates) as the System Emulator's worker runs it. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, example, exampleUcf } from './examples-lib.mjs';
import { designOf, rng } from './compiled-diff.js';
import { boardOf, lcdLines, round } from './emulate-lib.js';
import * as V from '../core/values.js';
import { parseUcf } from '../packages/silinx-fpga/src/ucf.js';
import { boardWiring, emulatorClocks, lcdState, timingGenerics, autoTimeScale, scaledGenerics } from '../core/emulate.js';
import { netlistOf } from '../core/compiled-sim.js';
import { CompiledBoard } from '../core/emulate-compiled.js';
import { CompiledNode, compiledNodeModel } from '../core/system-sim-compiled.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/system-emu.js';
import { systemPlan } from '../core/system-build.js';
import { systemFromInputs } from '../core/system-run.js';
import { normalizeSystem } from '../core/system-doc.js';
import { hostSystemRun } from '../core/system-host.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

// the two on `board`, its pins the UCF's: the Board Emulator's compiled board and the System's node, on one netlist
async function both({ sources, top, generics, ucf, board }) {
  const design = designOf(sources, top, { generics });
  const { json, top: ntop } = await netlistOf(design, { run: yosysNode });
  const wiring = boardWiring({ ports: design.top.ports, assignments: parseUcf(ucf, { ports: design.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) }).assignments, board });
  wiring.clocks = emulatorClocks(wiring, design.top.ports);
  const clock = wiring.clocks[0]?.port || null, period = wiring.clocks[0]?.period || 20000;
  const cb = new CompiledBoard({ json, top: ntop, design, wiring, clock, period, board });
  const node = new CompiledNode({ ...compiledNodeModel(json, { top: ntop, clock, pins: [], board: { wiring, res: board } }), period });
  const st = { cb: { prev: null, lcd: lcdState() }, node: { prev: null, lcd: lcdState() } };
  return {
    design, cb, node, period, wiring,
    force(name, value) {
      const p = design.top.ports.find((x) => x.name === name);
      cb.force(p.sig, V.fromInt(value, p.sig.t.w, false));
      node.setPin(name, value);
    },
    window(n) {
      const c0 = cb.now;
      cb.run(cb.now + n * period);
      st.cb.prev = cb.outputs(c0, Math.max(cb.now, c0 + 1), st.cb.prev);
      cb.lcd(st.cb.lcd);
      const n0 = node.now;
      node.advanceTo(node.now + n * period);
      st.node.prev = node.board.outputs(n0, Math.max(node.now, n0 + 1), st.node.prev);
      node.board.lcd(st.node.lcd);
      return st;
    },
  };
}
const shownOf = (s) => round({ leds: s.prev.leds, digits: s.prev.digits, lcd: lcdLines(s.lcd) });

for (const name of EXAMPLES) {
  test(`#8051 example ${name} on the Basys2: the bench's FPGA node shows what the Board Emulator shows, window by window`, async () => {
    const ex = example(name);
    const gens = timingGenerics(designOf(ex.design, ex.project.top).top.params);
    const generics = gens.length ? scaledGenerics(gens, autoTimeScale(gens) * 50) : undefined;
    const { text } = exampleUcf(name, { board: 'basys2', variant: '250' });
    const b = await both({ sources: ex.design, top: ex.project.top, generics, ucf: text, board: boardOf('basys2') });
    const ins = b.design.top.ports.filter((p) => p.dir === 'in' && p.name !== 'clk');
    const r = rng(7);
    let lit = 0, bytes = 0;
    for (let k = 0; k < 80; k++) {
      if (k % 7 === 0) for (const p of ins) b.force(p.name, BigInt(Math.floor(r() * 2 ** p.sig.t.w)));
      const st = b.window(1 + Math.floor(r() * 400));
      assert.deepEqual(shownOf(st.node), shownOf(st.cb), `window ${k}`);
      assert.equal(b.node.now, b.cb.now);
      const sc = b.cb.serial(), sn = b.node.board.serial();
      assert.deepEqual(sn, sc, `window ${k}: the serial port's bytes`);
      bytes += sc.length;
      lit += st.cb.prev.leds.filter((x) => x > 0).length + st.cb.prev.digits.filter(Boolean).length;
    }
    const vc = b.cb.vga(), vn = b.node.board.vga();
    assert.equal(!!vn, name === 'vga-fpga', 'a VGA monitor where the UCF wires the connector');
    if (vn) {
      assert.deepEqual([vn.status, vn.palette], [vc.status, vc.palette]);
      assert.ok(Buffer.from(vn.fb.buffer).equals(Buffer.from(vc.fb.buffer)), 'the VGA frame, pixel by pixel');
    } else assert.ok(lit > 30, `${lit} LEDs / digits lit`);
    // (a serial port's TX decoded where the constraints put the design's on the board's: the uart example's)
    assert.equal(!!b.node.board.decoder, !!b.cb.board.decoder);
    assert.equal(!!b.node.board.decoder, name === 'uart-fpga');
    if (!b.node.board.decoder) assert.equal(bytes, 0);
    assert.deepEqual([b.node.messages(), b.node.warnings, b.cb.log], [[], [], []]);
  });
}

// (test/compiled-emulate.test.js's S3E: the LCD shows HI once SW0 is on)
const S3E = `library ieee; use ieee.std_logic_1164.all;
entity s3e is
  port (clk : in std_logic; sw : in std_logic_vector(0 downto 0);
        lcd_e, lcd_rs, lcd_rw : out std_logic; lcd_d : out std_logic_vector(3 downto 0));
end s3e;
architecture rtl of s3e is
  type rom_t is array (0 to 6) of std_logic_vector(4 downto 0);
  constant ROM : rom_t := ("00010", "00000", "01100", "10100", "11000", "10100", "11001");
  signal step : integer range 0 to 7 := 0;
  signal ph : integer range 0 to 2 := 0;
begin
  process (clk) begin
    if rising_edge(clk) then
      if sw(0) = '1' and step < 7 then
        if ph = 2 then ph <= 0; step <= step + 1; else ph <= ph + 1; end if;
      end if;
    end if;
  end process;
  lcd_rw <= '0';
  lcd_e  <= '1' when ph = 1 and step < 7 else '0';
  lcd_rs <= ROM(step)(4) when step < 7 else '0';
  lcd_d  <= ROM(step)(3 downto 0) when step < 7 else "0000";
end rtl;
`;
const S3E_UCF = `NET "clk" LOC = "C9"; NET "sw<0>" LOC = "L13";
NET "lcd_e" LOC = "M18"; NET "lcd_rs" LOC = "L18"; NET "lcd_rw" LOC = "L17";
NET "lcd_d<0>" LOC = "R15"; NET "lcd_d<1>" LOC = "R16"; NET "lcd_d<2>" LOC = "P17"; NET "lcd_d<3>" LOC = "M15";`;

test('#8051 the Spartan-3E Starter Kit\'s LCD: the bench\'s FPGA node reads it as the Board Emulator, HI once SW0 is on', async () => {
  const b = await both({ sources: [{ path: 's3e.vhd', lang: 'vhdl', role: 'design', text: S3E }], top: 's3e', ucf: S3E_UCF, board: boardOf('s3e-starter') });
  let st = b.window(50);
  assert.deepEqual(lcdLines(st.node.lcd), lcdLines(st.cb.lcd));
  b.force('sw', 1n);
  st = b.window(100);
  assert.deepEqual(shownOf(st.node), shownOf(st.cb));
  assert.deepEqual(lcdLines(st.node.lcd), ['HI', '']);
  assert.ok(b.node.board.w.watch.edges.length, 'its LCD\'s E watched');
});

// a lone Basys2 on its bench, as Try it runs it (the System Emulator's worker: core/system-host.js): stopwatch-fpga, its
// display counting once BTN0 starts it; what the board shows the Board Emulator's (CompiledBoard on the same netlist)
test('#8051 a lone Basys2 on its bench: the System\'s run shows what the Board Emulator shows (stopwatch-fpga), its button through the board', async () => {
  const ex = example('stopwatch-fpga');
  const gens = timingGenerics(designOf(ex.design, ex.project.top).top.params);
  const generics = scaledGenerics(gens, autoTimeScale(gens) * 50);
  const { text } = exampleUcf('stopwatch-fpga', { board: 'basys2', variant: '250' });
  const b = await both({ sources: ex.design, top: ex.project.top, generics, ucf: text, board: boardOf('basys2') });
  const pins = Object.fromEntries([...text.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map((m) => [m[1], m[2]]));
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'lone', nodes: [{ id: 'fpga', kind: 'fpga', module: ex.project.top, board: 'basys2', variant: '250', pins, interfaces: [] }], links: [] });
  const ports = { [ex.project.top]: b.design.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) };
  const ins = { plan: systemPlan(sys, { ports }), netlists: { fpga: await netlistOf(b.design, { run: yosysNode }) }, firmware: {} };
  assert.deepEqual([ins.plan.errors, ins.plan.fpga[0].clock], [[], { port: 'clk', period: b.period, hz: 1e12 / b.period }]);
  const boards = emulationBoards(sys, ins);
  const r = systemFromInputs(sys, withBoards(ins, boards));
  assert.equal(r.error, undefined);
  watchBoards(r.sim, boards);
  const btn = boards[0].inputs.find((x) => x.res === 'btn' && x.idx === 0);
  const press = (on) => { setBoardInput(r.sim, boards[0], btn.pin, on); b.force(btn.pin.replace(/\[\d+\]$/, ''), on ? (btn.pin.endsWith(']') ? 1n << BigInt(/\[(\d+)\]/.exec(btn.pin)[1]) : 1n) : 0n); };
  let prev = {}, t = 0, digits = new Set();
  for (let k = 0; k < 40; k++) {
    if (k === 2) press(1);
    if (k === 4) press(0);
    const n = 30000;
    r.sim.run(t + n * b.period);
    prev = boardStates(r.sim, boards, t, r.sim.now, prev, { more: true, vga: true });
    const st = b.window(n);
    t = r.sim.now;
    assert.deepEqual(round({ leds: prev.fpga.leds, digits: prev.fpga.digits }), round({ leds: st.cb.prev.leds, digits: st.cb.prev.digits }), `window ${k}`);
    digits.add(JSON.stringify(prev.fpga.digits));
    assert.deepEqual(['lcd', 'vga', 'serial'].filter((k) => k in prev.fpga), [], 'no LCD, VGA or serial port of its');
  }
  assert.ok(digits.size > 1, `the display changed: ${digits.size} patterns`);
});

// the Starter Kit's LCD on its bench through the System Emulator's worker (core/system-host.js, #8051 phase 3a): each state
// its rows' character codes and its CGRAM (its custom characters' dots), as the System Emulator draws them; a VGA frame
// asked of a board with no VGA connector: none; a baud rate for a board with no serial port: nothing to set, no error
test('#8051 phase 3a the host: the Starter Kit\'s LCD in its states (rows, CGRAM), no VGA frame where no connector, a baud for no serial port ignored', async () => {
  const design = designOf([{ path: 's3e.vhd', lang: 'vhdl', role: 'design', text: S3E }], 's3e');
  const pins = Object.fromEntries([...S3E_UCF.matchAll(/NET "([^"]+)"\s+LOC = "([^"]+)"/g)].map((m) => [m[1], m[2]]));
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'lcd', nodes: [{ id: 'fpga', kind: 'fpga', module: 's3e', board: 's3e-starter', pins, interfaces: [] }], links: [] });
  const ports = { s3e: design.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) };
  const ins = { plan: systemPlan(sys, { ports }), netlists: { fpga: await netlistOf(design, { run: yosysNode }) }, firmware: {} };
  const { port1, port2 } = new MessageChannel();
  hostSystemRun(port2);
  const got = [];
  port1.onmessage = (e) => got.push(e.data);
  const next = () => new Promise((ok) => { const t = setInterval(() => { if (got.length) { clearInterval(t); ok(got.shift()); } }, 5); });
  try {
    port1.postMessage({ type: 'init', system: sys, inputs: ins, emulate: true });
    const ready = await next();
    assert.equal(ready.type, 'ready', JSON.stringify(ready));
    port1.postMessage({ type: 'baud', node: 'fpga', baud: 19200 });
    port1.postMessage({ type: 'run', id: 1, until: 50 * ins.plan.fpga[0].clock.period, vga: true });
    let s = await next();
    assert.deepEqual([s.type, ['lcd', 'cgram', 'vga', 'serial'].filter((k) => k in s.boards.fpga), s.boards.fpga.cgram.length], ['state', ['lcd', 'cgram'], 64]);
    const sw = ready.boards[0].inputs.find((x) => x.res === 'sw' && x.idx === 0);
    port1.postMessage({ type: 'set', node: 'fpga', pin: sw.pin, value: 1 });
    port1.postMessage({ type: 'run', id: 2, until: 200 * ins.plan.fpga[0].clock.period });
    s = await next();
    assert.deepEqual(s.boards.fpga.lcd.map((r) => String.fromCharCode(...r).trimEnd()), ['HI', '']);
  } finally { port1.close(); }
});
