// vga-fpga's pixel enable (#12183, examples/vga-fpga/src/vga_sync.vhd): no flip-flop where a pixel is every clock cycle (DIV = 1: one
// constant but for its first value, or from it, is a warning of ISE's, Xst:1426, 2404); for DIV of 2 or more every output as it was,
// edge by edge. In VHDL and in the Verilog made from it, no message. Where the pixels' clock is made
// (core/example-clock.js) the flip-flop starts at '0', as its reset leaves it, a project made before the change too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { translateSource } from '../core/translate.js';
import { clockForBoard } from '../core/example-clock.js';
import { resolveBoard } from '../core/devices.js';
import { example } from './examples-lib.mjs';

const EX = example('vga-fpga'), TEXTS = Object.fromEntries(EX.sources.map((s) => [s.path, s.text])), SYNC = 'src/vga_sync.vhd';
const ZERO = "    signal half : STD_LOGIC := '0';\n    signal pace : integer range 0 to DIV - 1 := 0;\n";
// the file as it was: the one a made clock's project has, its reset taken away
const MADE = clockForBoard(EX.project, TEXTS, resolveBoard('papilio-one')).files[SYNC];
const BEFORE = MADE.replace(/ {11}rst {4}: in {2}STD_LOGIC; .*\n/, '').replace(/if rst = '1' then\n[^]*?elsif half = '1' then/, () => "if half = '1' then");

const wrap = (div) => `library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
entity w is
    port ( clk : in STD_LOGIC; pixel, active, frame, hsync, vsync : out STD_LOGIC; x : out integer range 0 to 799; y : out integer range 0 to 524 );
end w;
architecture a of w is
begin
    u: entity work.vga_sync generic map ( DIV => ${div} ) port map ( clk, pixel, x, y, active, frame, hsync, vsync );
end a;
`;
// every output's changes over two lines and a quarter: { name: [[ps, value], …] }; no message of any kind
function waves(text, lang, div) {
  const lib = compile([{ path: lang === 'vhdl' ? 's.vhd' : 's.v', lang, text }, { path: 'w.vhd', lang: 'vhdl', text: wrap(div) }]), e = elaborate(lib, 'w');
  assert.deepEqual([...lib.errors, ...e.diags], [], `${lang}, DIV ${div}`);
  const sim = new Simulator(e, { maxWaveEvents: 1e6 });
  sim.addClock(e.top.ports.find((p) => p.name === 'clk').sig, { period: 10000 });
  sim.run(1800 * div * 10000);
  assert.deepEqual(sim.log, [], `${lang}, DIV ${div}`);
  return Object.fromEntries(e.top.ports.filter((p) => p.name !== 'clk').map(({ name, sig }) => [name, sig.wave.t.map((t, i) => [Number(t), Number(sig.wave.v[i].v)])]));
}
const inVerilog = (text) => { const r = translateSource(text, { path: 'vga_sync.vhd', to: 'verilog' }); assert.deepEqual(r.errors, []); return r.text; };

test('#12183 a pixel every cycle: its enable \'1\' from the start, never another value, the picture one cycle earlier, in VHDL and in Verilog', () => {
  assert.ok(BEFORE.includes(ZERO) && !/rst|generate/.test(BEFORE));
  assert.ok(TEXTS[SYNC].includes('each: if DIV = 1 generate'));
  const was = waves(BEFORE, 'vhdl', 1);
  assert.deepEqual(was.pixel, [[0, 0], [5000, 1]]);
  for (const [lang, text] of [['vhdl', TEXTS[SYNC]], ['verilog', inVerilog(TEXTS[SYNC])]]) {
    const now = waves(text, lang, 1);
    assert.deepEqual(now.pixel, [[0, 1]], lang);
    for (const n of ['x', 'hsync', 'active']) {
      const moved = was[n].map(([t, v]) => [t && t - 10000, v]);
      assert.ok(moved.length > 2, n);
      assert.deepEqual(now[n].slice(0, moved.length), moved, `${lang} ${n}`);
    }
  }
});

test('#12183 a pixel every 2 to 5 cycles: every output as before, edge by edge, in VHDL and in Verilog', () => {
  for (const div of [2, 3, 4, 5]) {
    const was = waves(BEFORE, 'vhdl', div);
    assert.deepEqual(was.pixel[0], [0, 0]);
    assert.deepEqual(waves(TEXTS[SYNC], 'vhdl', div), was, `VHDL, DIV ${div}`);
    assert.deepEqual(waves(inVerilog(TEXTS[SYNC]), 'verilog', div), was, `Verilog, DIV ${div}`);
  }
});

test('#12183 the pixels\' clock made: the flip-flop\'s first value the one its reset gives; a project from before the change is given its clock too, and takes the example\'s line when it goes back', () => {
  for (const sync of [TEXTS[SYNC], BEFORE]) {
    const texts = { ...TEXTS, [SYNC]: sync }, r = clockForBoard(EX.project, texts, resolveBoard('papilio-one'));
    assert.ok(r.files[SYNC].includes(ZERO) && !/each:|some:/.test(r.files[SYNC]));
    assert.equal(r.files[SYNC], MADE);
    assert.match(r.files[SYNC], /if rst = '1' then\n\s+pace <= 0;\n\s+half <= '0';/);
    const made = { ...texts, ...r.files };
    assert.equal(clockForBoard({ ...EX.project, files: r.list }, made, resolveBoard('papilio-one')), null);
    assert.equal(clockForBoard({ ...EX.project, files: r.list }, made, resolveBoard('basys2')).files[SYNC], TEXTS[SYNC]);
  }
  // (an enable the user wrote otherwise: left as it is, no half of it changed)
  assert.equal(clockForBoard(EX.project, { ...TEXTS, [SYNC]: TEXTS[SYNC].replace('if pace = DIV - 2 then', 'if pace = 0 then') }, resolveBoard('papilio-one')), null);
  // (the same in a project with its clock made, going back: its enable left whole)
  const own = MADE.replace('if pace = DIV - 1 then', 'if pace >= DIV - 1 then'), was = { ...TEXTS, ...clockForBoard(EX.project, TEXTS, resolveBoard('papilio-one')).files, [SYNC]: own };
  const back = clockForBoard(EX.project, was, resolveBoard('basys2')).files[SYNC];
  assert.ok(back.includes('if pace >= DIV - 1 then') && back.includes(ZERO) && !/each:|some:|rst/.test(back));
  // (a board with its own pixels' clock: the file of a project from before is left alone)
  assert.equal(clockForBoard(EX.project, { ...TEXTS, [SYNC]: BEFORE }, resolveBoard('panologic-g2-parts')), null);
});
