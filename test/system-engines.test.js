// A bench's FPGA's engine and timing in Try it (#8051, phase 1b; core/system-engines.js): the compiled engine by default,
// the event-driven one chosen or (Try it's fallback) when the design cannot be compiled, said; the timing generics divided
// by the scale (none with the compiled engine, the automatic one with the event-driven engine). An event-driven node on a
// lone Basys2, through the System's run (systemInputs, emulationBoards, withBoards, systemFromInputs, boardStates), shows
// what the Board Emulator's event-driven engine shows (test/emulate-lib.js: the simulator's waveforms through boardOutputs),
// window by window; its LCD on the Spartan-3E Starter Kit. No warnings but the fallback's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { example, exampleUcf } from './examples-lib.mjs';
import { designOf } from './compiled-diff.js';
import { boardOf, round, powerUpZero } from './emulate-lib.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { nodeTiming, eventDesign, ENGINES } from '../core/system-engines.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/system-emu.js';
import { systemInputs, systemFromInputs } from '../core/system-run.js';
import { normalizeSystem } from '../core/system-doc.js';
import { parseUcf } from '../packages/silinx-fpga/src/ucf.js';
import { timingGenerics, autoTimeScale, scaledGenerics, boardWiring, emulatorClocks, boardOutputs } from '../core/emulate.js';

// the Board Emulator's event-driven reading of a design on its board, its clock at the System's phase
function eventRef({ sources, top, generics, ucf, board }) {
  const design = designOf(sources, top, { generics });
  const wiring = boardWiring({ ports: design.top.ports, assignments: parseUcf(ucf, { ports: design.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) }).assignments, board });
  wiring.clocks = emulatorClocks(wiring, design.top.ports);
  const period = wiring.clocks[0]?.period || 20000;
  const sim = new Simulator(design, { maxWaveEvents: 1e9 });
  powerUpZero(design);
  for (const s of design.signals) s.wave = null;
  for (const c of wiring.clocks) sim.addClock(c.sig, { period: c.period, offset: c.period / 2 });
  sim.run(0);
  const outs = new Set(wiring.bits.filter((b) => b.dir !== 'in').map((b) => b.sig));
  let prev = null;
  return {
    period,
    force(name, value) { const p = design.top.ports.find((x) => x.name === name); sim.force(p.sig, V.fromInt(value, p.sig.t.w, false)); },
    window(n) {
      const t0 = sim.now;
      for (const s of outs) s.wave = { t: [sim.now], v: [s.val] };
      sim.run(sim.now + n * period);
      return (prev = boardOutputs(wiring, t0, sim.now, prev));
    },
  };
}
const pinsOf = (ucf) => Object.fromEntries([...ucf.matchAll(/NET "([^"]+)"\s+LOC = "([^"]+)"/g)].map((m) => [m[1], m[2]]));
const portsOf = (d) => d.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w }));
// a lone board's System, its FPGA `fpga` on the event-driven engine: what Try it runs (web/js/system-open.js prepareHere)
async function lone({ sources, top, board, variant = null, ucf, gen = null, netlist = () => { throw new Error('no netlist here'); } }) {
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'lone', nodes: [{ id: 'fpga', kind: 'fpga', module: top, board, ...(variant ? { variant } : {}), pins: pinsOf(ucf), interfaces: [] }], links: [] });
  const notes = [];
  const ins = await systemInputs(sys, { ports: { [top]: portsOf(designOf(sources, top)) }, netlist, firmware: () => '', engines: { fpga: 'event' }, generics: gen ? { fpga: gen } : {}, rtl: () => ({ sources, top }) });
  assert.equal(ins.error, undefined);
  notes.push(...ins.notes);
  const boards = emulationBoards(ins.system, ins);
  const r = systemFromInputs(ins.system, withBoards(ins, boards));
  assert.equal(r.error, undefined);
  watchBoards(r.sim, boards);
  return { ins, boards, r, notes };
}

test('#8051 nodeTiming: none divided with the compiled engine, the automatic scale with the event-driven one, a scale given kept', () => {
  const d = designOf(example('clock-fpga').design, example('clock-fpga').project.top);
  const gens = timingGenerics(d.top.params);
  assert.deepEqual([gens.map((g) => g.name), autoTimeScale(gens)], [['TICK', 'STABLE', 'REFRESH'], 10000], 'clock-fpga\'s dividers');
  assert.deepEqual(ENGINES, ['compiled', 'event']);
  assert.deepEqual(nodeTiming(d.top.params), { gens, scale: 1, generics: {} });
  assert.deepEqual(nodeTiming(d.top.params, { engine: 'event' }), { gens, scale: autoTimeScale(gens), generics: scaledGenerics(gens, autoTimeScale(gens)) });
  assert.deepEqual(nodeTiming(d.top.params, { engine: 'event', scale: 10 }).generics, scaledGenerics(gens, 10));
  assert.deepEqual(nodeTiming(d.top.params, { scale: 1 }).scale, 1);
  assert.throws(() => eventDesign({ sources: [], top: 'nothing' }));
});

for (const name of ['stopwatch-fpga', 'traffic-fpga', 'clock-fpga']) {
  test(`#8051 ${name} on a lone Basys2, the event-driven engine: the System's run shows what the Board Emulator's event-driven engine shows`, async () => {
    const ex = example(name);
    const gens = timingGenerics(designOf(ex.design, ex.project.top).top.params);
    const generics = gens.length ? scaledGenerics(gens, autoTimeScale(gens) * 50) : undefined;
    const { text } = exampleUcf(name, { board: 'basys2', variant: '250' });
    // the reference: the Board Emulator's event-driven reading (as web/js/emulator.js reads it: the waveforms through
    // boardOutputs), the simulator's clock rising at whole periods as the System's nodes' (core/system-sim-event.js)
    const ref = eventRef({ sources: ex.design, top: ex.project.top, generics, ucf: text, board: boardOf('basys2') });
    const { boards, r, notes } = await lone({ sources: ex.design, top: ex.project.top, board: 'basys2', variant: '250', ucf: text, gen: generics });
    assert.deepEqual(notes, []);
    const b = boards[0];
    const btn = b.inputs.find((x) => x.res === 'btn' && x.idx === 0);
    let prev = {}, t = 0, lit = 0;
    for (let k = 0; k < 30; k++) {
      if (k === 2 || k === 4) {
        const on = k === 2 ? 1 : 0;
        setBoardInput(r.sim, b, btn.pin, on);
        const port = btn.pin.replace(/\[\d+\]$/, ''), bit = /\[(\d+)\]/.exec(btn.pin)?.[1];
        ref.force(port, on ? (bit != null ? 1n << BigInt(bit) : 1n) : 0n);
      }
      r.sim.run(t + 2000 * ref.period);
      prev = boardStates(r.sim, boards, t, r.sim.now, prev, { more: true });
      t = r.sim.now;
      const st = ref.window(2000);
      assert.deepEqual(round({ leds: prev.fpga.leds, digits: prev.fpga.digits }), round({ leds: st.leds, digits: st.digits }), `window ${k}`);
      lit += prev.fpga.leds.filter((x) => x > 0).length + prev.fpga.digits.filter(Boolean).length;
    }
    assert.ok(lit > 10, `${lit} LEDs / digits lit`);
    assert.deepEqual(r.sim.nodes.get('fpga').engine?.messages?.() ?? [], []);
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

test('#8051 the Starter Kit\'s LCD on the event-driven engine: HI once SW0 is on, through the System\'s run', async () => {
  const sources = [{ path: 's3e.vhd', lang: 'vhdl', role: 'design', text: S3E }];
  const { boards, r } = await lone({ sources, top: 's3e', board: 's3e-starter', ucf: S3E_UCF });
  r.sim.run(50 * 20000);
  let shown = boardStates(r.sim, boards, 0, r.sim.now, {}, { more: true });
  assert.equal(shown.fpga.lcd, null, 'the LCD off');
  setBoardInput(r.sim, boards[0], boards[0].inputs.find((x) => x.res === 'sw').pin, 1);
  const t = r.sim.now;
  r.sim.run(t + 200 * 20000);
  shown = boardStates(r.sim, boards, t, r.sim.now, shown, { more: true });
  assert.deepEqual(shown.fpga.lcd.map((row) => String.fromCharCode(...row).trimEnd()), ['HI', '']);
  assert.equal('serial' in shown.fpga || 'vga' in shown.fpga, false, 'no serial port nor VGA of the event-driven engine\'s');
});

// (#8051 phase 6: a netlist made but refused by the compiled engine, a combinational loop's, as the Board Emulator did)
const LOOP_VHD = `library ieee; use ieee.std_logic_1164.all;
entity lp is port (clk : in std_logic; sw : in std_logic; led : out std_logic); end lp;
architecture rtl of lp is signal a, b : std_logic; begin a <= sw and b; b <= a or sw; led <= a; end rtl;
`;
const LOOP_NETLIST = { json: { modules: { lp: { attributes: { top: 1 }, ports: { clk: { direction: 'input', bits: [5] }, sw: { direction: 'input', bits: [2] }, led: { direction: 'output', bits: [3] } },
  cells: { a: { type: '$and', parameters: { A_WIDTH: 1, B_WIDTH: 1, Y_WIDTH: 1, A_SIGNED: 0, B_SIGNED: 0 }, connections: { A: [2], B: [4], Y: [3] } },
    b: { type: '$or', parameters: { A_WIDTH: 1, B_WIDTH: 1, Y_WIDTH: 1, A_SIGNED: 0, B_SIGNED: 0 }, connections: { A: [3], B: [2], Y: [4] } } },
  netnames: { a: { bits: [3], hide_name: 0 }, b: { bits: [4], hide_name: 0 }, clk: { bits: [5] }, sw: { bits: [2] }, led: { bits: [3] } } } } }, top: 'lp' };

test('#8051 phase 6 the fallback: a netlist the compiled engine refuses (a combinational loop) runs on the event-driven engine in Try it, said; elsewhere left to the run', async () => {
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'loop', nodes: [{ id: 'fpga', kind: 'fpga', module: 'lp', board: 'basys2', variant: '250', pins: { clk: 'B8', sw: 'P11', led: 'M5' }, interfaces: [] }], links: [] });
  const how = { ports: { lp: [{ name: 'clk', dir: 'in', width: 1 }, { name: 'sw', dir: 'in', width: 1 }, { name: 'led', dir: 'out', width: 1 }] }, netlist: async () => LOOP_NETLIST, firmware: () => '', rtl: () => ({ sources: [{ path: 'lp.vhd', text: LOOP_VHD }], top: 'lp' }) };
  const tried = await systemInputs(sys, { ...how, fallback: true });
  assert.deepEqual([tried.error, tried.notes, tried.plan.fpga[0].engine], [undefined, ["fpga: the event-driven engine runs it: its module lp does not compile for the compiled engine (combinational loop through 'a': not compiled)"], 'event']);
  // (no fallback: the netlist taken as it is, the compiled engine's error said by the run)
  const plain = await systemInputs(sys, how);
  assert.deepEqual([plain.error, plain.notes, plain.netlists.fpga === LOOP_NETLIST], [undefined, [], true]);
  assert.equal(systemFromInputs(plain.system, plain).error, "fpga: combinational loop through 'a': not compiled");
});

test('#8051 the fallback: a module the compiled engine cannot take runs on the event-driven engine in Try it, said; refused elsewhere', async () => {
  const ex = example('blinky-fpga');
  const { text } = exampleUcf('blinky-fpga', { board: 'basys2', variant: '250' });
  const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'lone', nodes: [{ id: 'fpga', kind: 'fpga', module: ex.project.top, board: 'basys2', variant: '250', pins: pinsOf(text), interfaces: [] }], links: [] });
  const how = { ports: { [ex.project.top]: portsOf(designOf(ex.design, ex.project.top)) }, netlist: () => { throw new Error('Yosys: out of memory'); }, firmware: () => '', rtl: () => ({ sources: ex.design, top: ex.project.top }) };
  const tried = await systemInputs(sys, { ...how, fallback: true });
  assert.deepEqual([tried.error, tried.notes, tried.plan.fpga[0].engine], [undefined, [`fpga: the event-driven engine runs it: its module ${ex.project.top} does not compile for the compiled engine (Yosys: out of memory)`], 'event']);
  assert.deepEqual(await systemInputs(sys, how), { error: `fpga: its module ${ex.project.top} does not compile: Yosys: out of memory` });
  const r = systemFromInputs(tried.system, tried);
  assert.equal(r.error, undefined);
  r.sim.run(1e9);
});
