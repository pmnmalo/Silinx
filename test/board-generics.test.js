// An example's top made for another board (#3710, core/board-generics.js): the board's clock (CLK_HZ) and its buttons'
// and switches' levels (BTN_LOW, SW_LOW) from its pin table; the defaults of a top's generics rewritten in VHDL and in
// Verilog, a default already of that value, a default that is an expression and a missing generic left as written, the
// comments kept in their column; every clocked example's top for the Mimas V2 (100 MHz, active-low inputs) and the
// Nexys3 elaborated with them, its counters sized for them, with no error or warning; the clock example made for the
// Mimas V2 simulated: a second is CLK_HZ cycles, its reset and 24-hour switches OFF read 1, a pressed button is a 0.
// The display's digit enables' level (AN_LOW, #3884): every example with a display made for a board whose enables are
// active high (the EDGE Spartan 6's pin table), elaborated, and its display simulated at both levels (from a Verilog test
// bench, and the stopwatch's from a VHDL one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardGenericValues, setGenericDefaults, topFileOf, topForBoard, topForBoardText } from '../core/board-generics.js';
import { resolveBoard } from '../server/devices.js';
import { BOARDS } from '../server/boards.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { EXAMPLES, example } from './examples-lib.mjs';

test('#3710 the board\'s values: its clock in Hz (whole kHz), its buttons\', switches\' and LEDs\' levels', () => {
  const v = id => boardGenericValues(resolveBoard(id));
  assert.deepEqual(v('basys2'), { CLK_HZ: 50_000_000, BTN_LOW: false, SW_LOW: false, LED_LOW: false, AN_LOW: true });
  assert.deepEqual(v('nexys3'), { CLK_HZ: 100_000_000, BTN_LOW: false, SW_LOW: false, LED_LOW: false, AN_LOW: true });
  assert.deepEqual(v('mimas-v2'), { CLK_HZ: 100_000_000, BTN_LOW: true, SW_LOW: true, LED_LOW: false, AN_LOW: true });
  // (its DIP switches are "dip": the board's Switches, as boardAutoAssign finds them)
  assert.deepEqual(v('elbert-v2'), { CLK_HZ: 12_000_000, BTN_LOW: true, SW_LOW: true, LED_LOW: false, AN_LOW: true });
  assert.deepEqual(v('icebreaker'), { CLK_HZ: 12_000_000, BTN_LOW: false, SW_LOW: false, LED_LOW: false, AN_LOW: true });
  // (no switches: no SW_LOW; no display: no AN_LOW; the EDGE's digit enables active high, #3884)
  assert.deepEqual(v('cmod-s6'), { CLK_HZ: 8_000_000, BTN_LOW: false, LED_LOW: false });
  assert.deepEqual(v('edge-spartan6'), { CLK_HZ: 50_000_000, BTN_LOW: false, SW_LOW: false, LED_LOW: false, AN_LOW: false });
  // (#8479, #8481, #9792: the board's own buttons, switches and LEDs, active low, first for a top with the generics: their level)
  assert.deepEqual(v('tangnano9k'), { CLK_HZ: 27_000_000, BTN_LOW: true, SW_LOW: false, LED_LOW: true, AN_LOW: true });
  assert.deepEqual(v('tangprimer20k'), { CLK_HZ: 27_000_000, BTN_LOW: true, SW_LOW: true, LED_LOW: true, AN_LOW: true });
  assert.deepEqual(v('tangprimer25k'), { CLK_HZ: 50_000_000, BTN_LOW: false, SW_LOW: false, LED_LOW: false, AN_LOW: true });
  assert.deepEqual(v('machxo3-sk'), { CLK_HZ: 12_000_000, BTN_LOW: true, SW_LOW: true, LED_LOW: true, AN_LOW: true });
  assert.deepEqual(v('gatemate-evb'), { CLK_HZ: 10_000_000, BTN_LOW: true, SW_LOW: false, LED_LOW: true, AN_LOW: true });
  assert.deepEqual(boardGenericValues(null), {});
  for (const b of BOARDS) assert.ok(Number.isInteger(v(b.id).CLK_HZ) && v(b.id).CLK_HZ > 0, b.id);
});

test('#3710 the defaults rewritten: VHDL and Verilog literals, the comments in their column; the others left as written', () => {
  const vhd = [
    '    Generic ( CLK_HZ  : integer := 50_000_000;     -- the clock',
    '              TICK    : integer := CLK_HZ;         -- an expression',
    '              BTN_LOW : boolean := false;          -- the buttons',
    '              SW_LOW  : boolean := false );        -- the switches'].join('\n');
  const r = setGenericDefaults(vhd, 'vhdl', { CLK_HZ: 100_000_000, BTN_LOW: true, SW_LOW: false, TICK: 5, NONE: 1 });
  assert.deepEqual(r.changed, ['CLK_HZ', 'BTN_LOW']);
  assert.deepEqual([r.before, r.kept], [{ CLK_HZ: 50_000_000, BTN_LOW: false }, { TICK: 'CLK_HZ' }]);   // (#9804)
  assert.equal(r.text, [
    '    Generic ( CLK_HZ  : integer := 100_000_000;    -- the clock',
    '              TICK    : integer := CLK_HZ;         -- an expression',
    '              BTN_LOW : boolean := true;           -- the buttons',
    '              SW_LOW  : boolean := false );        -- the switches'].join('\n'));
  assert.deepEqual(setGenericDefaults(r.text, 'vhdl', { SW_LOW: true }).text.split('\n')[3], '              SW_LOW  : boolean := true );         -- the switches');
  const v = [
    '    parameter CLK_HZ  = 50000000,             // the clock',
    '    parameter TICK    = CLK_HZ / 8,           // an expression',
    '    parameter SW_LOW  = 0                     // the switches'].join('\n');
  const w = setGenericDefaults(v, 'verilog', { CLK_HZ: 12_000_000, TICK: 3, SW_LOW: true });
  assert.deepEqual(w.changed, ['CLK_HZ', 'SW_LOW']);
  assert.equal(w.text, [
    '    parameter CLK_HZ  = 12000000,             // the clock',
    '    parameter TICK    = CLK_HZ / 8,           // an expression',
    '    parameter SW_LOW  = 1                     // the switches'].join('\n'));
  // (a default already of that value: kept as written, nothing changed)
  assert.deepEqual(setGenericDefaults(vhd, 'vhdl', { CLK_HZ: 50_000_000, BTN_LOW: false }), { text: vhd, changed: [], before: {}, kept: {} });
  assert.deepEqual(setGenericDefaults(v, 'verilog', { SW_LOW: false }), { text: v, changed: [], before: {}, kept: {} });
});

test('#3710 the top\'s file, by its entity or module; none for a name no file declares', () => {
  const sources = [{ path: 'a.vhd', lang: 'vhdl', text: 'entity sub is end;\nentity Top is\nend;' }, { path: 'b.v', lang: 'verilog', text: 'module top2 (input a);\nendmodule' }];
  assert.equal(topFileOf(sources, 'top').path, 'a.vhd');
  assert.equal(topFileOf(sources, 'top2').path, 'b.v');
  assert.equal(topFileOf(sources, 'top3'), null);
  assert.equal(topFileOf(sources, ''), null);
  assert.equal(topForBoard(sources, 'top3', resolveBoard('mimas-v2')), null);
});

// the counters' widths of a design: { signal name: bits } for the names asked
const widths = (des, names) => Object.fromEntries(names.map(n => [n, des.signals.find(s => s.path === `${des.top.name}.${n}`)?.t?.w]));

test('#3710 every clocked example\'s top for the Mimas V2 and the Nexys3: the board\'s values, elaborated with no error or warning', () => {
  // (isqrt and micro80 have switches only, uart a button only; gates, a combinational schematic, none of
  // them)
  const ALL = ['CLK_HZ', 'BTN_LOW', 'SW_LOW'];
  const MIMAS = { 'traffic-fpga': ALL, 'blinky-fpga': ALL, 'pong-fpga': ALL, 'stopwatch-fpga': ALL, 'clock-fpga': ALL, 'vga-fpga': ALL, 'isqrt-fpga': ['CLK_HZ', 'SW_LOW'], 'uart-fpga': ['CLK_HZ', 'BTN_LOW'], 'micro80-fpga': ['CLK_HZ', 'SW_LOW'], 'lock-fpga': ALL, 'selftest-fpga': ALL };
  for (const name of EXAMPLES) {
    const ex = example(name);
    for (const board of ['mimas-v2', 'nexys3']) {
      const top = topForBoard(ex.design, ex.project.top, resolveBoard(board));
      if (name === 'gates-fpga') { assert.equal(top, null, `${name} on ${board}`); continue; }
      assert.deepEqual(top.changed, board === 'nexys3' ? ['CLK_HZ'] : MIMAS[name], `${name} on ${board}`);
      const sources = ex.design.map(s => (s.path === top.path ? { ...s, text: top.text } : s));
      const lib = compile(sources);
      const des = elaborate(lib, ex.project.top);
      assert.deepEqual([...lib.errors, ...des.diags].map(d => `${d.severity}: ${d.message}`), [], `${name} on ${board}`);
    }
  }
});

test('#3710 the Verilog counters sized by the clock: the Basys2\'s widths at 50 MHz, wider at 100 MHz', () => {
  const ex = example('clock-fpga');
  const lib = compile(ex.design);
  // (digital_clock's tick, the debouncers' count, the display's count)
  const at = g => widths(elaborate(lib, 'digital_clock', { generics: g }), ['tick', 'db0.count', 'display.count']);
  assert.deepEqual(at({}), { tick: 26, 'db0.count': 20, 'display.count': 16 });
  assert.deepEqual(at({ CLK_HZ: 100_000_000 }), { tick: 27, 'db0.count': 21, 'display.count': 17 });
  assert.deepEqual(at({ CLK_HZ: 12_000_000 }), { tick: 24, 'db0.count': 18, 'display.count': 14 });
  const pong = example('pong-fpga');
  const p = g => widths(elaborate(compile(pong.design), 'pong', { generics: g }), ['period', 'timer', 'beatCount']);
  assert.deepEqual(p({}), { period: 23, timer: 23, beatCount: 23 });
  assert.deepEqual(p({ CLK_HZ: 100_000_000 }), { period: 24, timer: 24, beatCount: 24 });
});

// the clock example made for the Mimas V2, run with a 1 kHz "board clock" (a second = 1000 cycles): SW0 ON (a 0) resets
// it, OFF (a 1) lets it run, its seconds count on LD5..LD0; a press (a 0) of BTN2 adds a minute
test('#3710 the clock made for the Mimas V2: a second is CLK_HZ cycles, its active-low switches and buttons', () => {
  const ex = example('clock-fpga');
  const top = topForBoard(ex.design, 'digital_clock', resolveBoard('mimas-v2'));
  const fast = top.text.replace('parameter CLK_HZ  = 100000000,', 'parameter CLK_HZ  = 1000,     ');
  const tb = `\`timescale 1ns / 1ps
module tb;
    reg clk = 1'b0;
    reg [1:0] sw = 2'b10;                     // SW0 ON (a 0): in reset
    reg [3:0] btn = 4'b1111;
    wire [7:0] led; wire [6:0] seg; wire [3:0] an; wire dp;
    digital_clock uut (.clk(clk), .sw(sw), .btn(btn), .led(led), .seg(seg), .an(an), .dp(dp));
    always #10 clk = ~clk;
    initial begin
        repeat (5) @(posedge clk);
        sw[0] = 1'b1;                         // SW0 OFF: the clock runs
        repeat (3500) @(posedge clk);
        if (led[5:0] !== 6'd3) $display("ERROR: seconds %0d, expected 3", led[5:0]);
        if (uut.min !== 6'd0) $display("ERROR: minutes %0d, expected 0", uut.min);
        btn[2] = 1'b0;
        repeat (100) @(posedge clk);
        btn[2] = 1'b1;
        repeat (100) @(posedge clk);
        if (uut.min !== 6'd1) $display("ERROR: minutes %0d after BTN2, expected 1", uut.min);
        sw[0] = 1'b0;
        repeat (10) @(posedge clk);
        if (led[5:0] !== 6'd0 || uut.min !== 6'd0) $display("ERROR: SW0 ON: not in reset");
        $display("Simulation finished OK");
        $finish;
    end
endmodule
`;
  const all = [...ex.design.map(s => (s.path === top.path ? { ...s, text: fast } : s)), { path: 'tb.v', lang: 'verilog', role: 'sim', text: tb }];
  const lib = compile(all);
  const des = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...des.diags].map(d => d.message), []);
  const sim = new Simulator(des, { files: new Map(all.map(s => [s.path, s.text])) });
  for (const s of des.signals) s.wave = null;
  sim.run(1e9);
  const log = sim.log.map(e => e.text);
  assert.deepEqual(log.filter(l => /ERROR/.test(l)), []);
  assert.ok(log.includes('Simulation finished OK'), log.slice(-3).join('\n'));
});

// a board whose digit enables are active high (#3884): the EDGE Spartan 6's pin table (PR 3874) as the test's own, its
// segments and decimal point active low as every board's
const EDGE = { resources: [
  { name: 'clk', pins: ['P84'], dir: 'in', group: 'Clock', extra: { period: '20 ns' } },
  { name: 'sw', pins: ['P22', 'P21'], dir: 'in', group: 'Switches' },
  { name: 'btn', pins: ['P40', 'P41'], dir: 'in', group: 'Buttons', extra: { activeHigh: true } },
  { name: 'seg', pins: ['P143', 'P142', 'P141', 'P140', 'P139', 'P138', 'P137'], dir: 'out', group: '7-segment', extra: { activeLow: true } },
  { name: 'dp', pins: ['P134'], dir: 'out', group: '7-segment', extra: { activeLow: true } },
  { name: 'an', pins: ['P127', 'P131', 'P132', 'P133'], dir: 'out', group: '7-segment', extra: { activeHigh: true } }] };

test('#3884 the digit enables\' level: AN_LOW false where the board says activeHigh, else true; none with no display', () => {
  assert.deepEqual(boardGenericValues(EDGE), { CLK_HZ: 50_000_000, BTN_LOW: false, SW_LOW: false, AN_LOW: false });
  const an = extra => boardGenericValues({ resources: [{ name: 'an', pins: ['A1'], dir: 'out', group: '7-segment', extra }] });
  assert.deepEqual(an(undefined), { AN_LOW: true });
  assert.deepEqual(an({ activeLow: true }), { AN_LOW: true });
  assert.deepEqual(an({ activeHigh: true }), { AN_LOW: false });
  // (the segments are not the enables: no AN_LOW)
  assert.equal(boardGenericValues({ resources: EDGE.resources.filter(r => r.name !== 'an') }).AN_LOW, undefined);
  for (const b of BOARDS) {
    const r = resolveBoard(b.id);
    const an = r.resources.find(x => x.name === 'an');
    assert.equal(boardGenericValues(r).AN_LOW, an ? !an.extra?.activeHigh : undefined, b.id);
    // (every board's segments and decimal point are active low: no SEG_LOW needed)
    for (const x of r.resources.filter(x => x.name === 'seg' || x.name === 'dp')) assert.ok(x.extra?.activeLow, `${b.id} ${x.name}`);
  }
});

test('#3884 every example with a display made for the EDGE: AN_LOW false, in VHDL and Verilog, elaborated with no error or warning', () => {
  const WITH = ['traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga'];
  for (const name of EXAMPLES) {
    const ex = example(name);
    const top = topForBoard(ex.design, ex.project.top, EDGE);
    if (!WITH.includes(name)) { assert.equal(top, null, name); continue; }
    assert.deepEqual(top.changed, ['AN_LOW'], name);
    assert.match(top.text, top.lang === 'verilog' ? /parameter AN_LOW\s+= 0 / : /AN_LOW\s+: boolean := false \);/, name);
    assert.match(topForBoardText(top, 'EDGE Spartan 6'), /, the EDGE Spartan 6's clock, inputs and display \(the defaults of its generics\)\.$/);
    const sources = ex.design.map(s => (s.path === top.path ? { ...s, text: top.text } : s));
    const lib = compile(sources);
    const des = elaborate(lib, ex.project.top);
    assert.deepEqual([...lib.errors, ...des.diags].map(d => `${d.severity}: ${d.message}`), [], name);
  }
});


// a top (its text) with a test bench run for 8 digits' time: { warnings, log lines }
function displayRun(ex, topPath, topText, tb) {
  const all = [...ex.design.map(s => (s.path === topPath ? { ...s, text: topText } : s)), { path: tb.path, lang: tb.lang, role: 'sim', text: tb.text }];
  const lib = compile(all);
  const des = elaborate(lib, 'tb');
  const diags = [...lib.errors, ...des.diags];
  assert.deepEqual(diags.filter(d => d.severity === 'error').map(d => d.message), []);
  const sim = new Simulator(des, { files: new Map(all.map(s => [s.path, s.text])) });
  for (const s of des.signals) s.wave = null;
  sim.run(5e6);
  return { warnings: diags.filter(d => d.severity === 'warning').map(d => d.message), log: sim.log.map(e => e.text) };
}

// every example's display (REFRESH: 8 cycles) from a Verilog test bench, its digit enables shown once a digit; only the
// clock connected, the inputs left open (the display does not read them)
const enablesTb = top => ({ path: 'tb.v', lang: 'verilog', text: `\`timescale 1ns / 1ps
module tb;
    reg clk = 1'b0;
    wire [3:0] an;
    integer i;
    ${top} #(.REFRESH(8)) uut (.clk(clk), .an(an));
    always #10 clk = ~clk;
    initial begin
        #85;
        for (i = 0; i < 8; i = i + 1) begin
            $display("an=%b", an);
            #160;
        end
        $finish;
    end
endmodule
` });

test('#3884 every example\'s display at both levels: AN_LOW true (the Basys2), a digit on at 0; false (the EDGE), at 1', () => {
  const OPEN = { 'traffic-fpga': ['sw', 'btn'], 'blinky-fpga': ['sw', 'btn'], 'pong-fpga': ['sw', 'btn'], 'stopwatch-fpga': ['sw', 'btn'], 'clock-fpga': ['sw', 'btn'], 'isqrt-fpga': ['sw'], 'uart-fpga': ['rx', 'btn'], 'micro80-fpga': ['sw'], 'lock-fpga': ['sw', 'btn'], 'selftest-fpga': ['sw', 'btn'] };
  const turns = values => [...values, ...values].map(v => `an=${v}`);
  for (const [name, open] of Object.entries(OPEN)) {
    const ex = example(name);
    const top = topForBoard(ex.design, ex.project.top, EDGE);
    for (const [text, an, board] of [[ex.design.find(s => s.path === top.path).text, ['1110', '1101', '1011', '0111'], 'the Basys2'], [top.text, ['0001', '0010', '0100', '1000'], 'the EDGE']]) {
      const { warnings, log } = displayRun(ex, top.path, text, enablesTb(ex.project.top));
      assert.deepEqual(warnings, open.map(p => `input port '${p}' of 'uut' is not connected`), `${name} on ${board}`);
      assert.deepEqual(log.filter(l => /^an=/.test(l)), turns(an), `${name} on ${board}`);
    }
  }
});

// the stopwatch from a VHDL test bench: its digit enables sampled once a digit, each a single digit on at the level
// (high: '1' lights it), the four in turn
const vhdlTb = high => ({ path: 'tb.vhd', lang: 'vhdl', text: `library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
entity tb is
end tb;
architecture sim of tb is
    signal clk : STD_LOGIC := '0';
    signal sw  : STD_LOGIC_VECTOR (0 downto 0) := "0";
    signal btn : STD_LOGIC_VECTOR (3 downto 0) := "0000";
    signal led : STD_LOGIC_VECTOR (7 downto 0);
    signal seg : STD_LOGIC_VECTOR (6 downto 0);
    signal dp  : STD_LOGIC;
    signal an  : STD_LOGIC_VECTOR (3 downto 0);
begin
    uut: entity work.stopwatch generic map ( CS => 1000, STABLE => 2, REFRESH => 8 )
        port map ( clk => clk, sw => sw, btn => btn, led => led, seg => seg, dp => dp, an => an );
    clk <= not clk after 10 ns;
    process
        variable lit, seen : STD_LOGIC_VECTOR (3 downto 0) := "0000";
    begin
        wait for 85 ns;
        for i in 0 to 7 loop
            lit := ${high ? 'an' : 'not an'};
            if lit /= "0001" and lit /= "0010" and lit /= "0100" and lit /= "1000" then
                report "ERROR: not a single digit on" severity error;
            end if;
            seen := seen or lit;
            wait for 160 ns;
        end loop;
        if seen = "1111" then report "Simulation finished OK" severity note;
        else report "ERROR: not every digit on in turn" severity error; end if;
        wait;
    end process;
end sim;
` });

test('#3884 the stopwatch\'s display from a VHDL test bench, on the Basys2 and the EDGE: a single digit on at the board\'s level', () => {
  const ex = example('stopwatch-fpga');
  const top = topForBoard(ex.design, 'stopwatch', EDGE);
  for (const [text, high, board] of [[ex.design.find(s => s.path === top.path).text, false, 'the Basys2'], [top.text, true, 'the EDGE']]) {
    const { warnings, log } = displayRun(ex, top.path, text, vhdlTb(high));
    assert.deepEqual(warnings, [], board);
    assert.deepEqual(log.filter(l => /ERROR/.test(l)), [], board);
    assert.ok(log.some(l => /Simulation finished OK/.test(l)), `${board}: ${log.slice(-3).join('\n')}`);
    // (sampled at the other level: never a single digit on)
    assert.ok(displayRun(ex, top.path, text, vhdlTb(!high)).log.some(l => /ERROR: not a single digit on/.test(l)), `${board}, the other level`);
  }
});

// (#8481) the LEDs' level, LED_LOW: the board's own LEDs' where they come first for a top with it (active low; the header
// at their level), else the led resource's; every example with LEDs made for the Tang Nano 20K elaborated with it, and its
// LEDs simulated at both levels: the one the complement of the other, at every sample
test('#8481 the LEDs\' level: LED_LOW true on the boards whose own LEDs come first, active low; the led resource\'s on every board', () => {
  const LOW = ['tangnano9k', 'tangnano9k-vga', 'tangnano1k', 'upduino', 'upduino-vga', 'orangecrab', 'orangecrab-vga', 'colorlight-i5', 'step-mxo2', 'step-mxo2-vga', 'machxo3-sk', 'machxo3-sk-vga', 'tangnano20k', 'tangnano20k-vga', 'tangprimer20k', 'tangprimer20k-vga', 'gatemate-evb', 'gatemate-evb-vga', 'crosslink-nx-evn', 'crosslink-nx-evn-vga', 'certus-nx-versa', 'certus-nx-versa-vga'];
  // (the Tang Nano 4K's and the Tang Primer 25K Dock's, first too, active high, #10299, #9792)
  const HIGH = ['tangnano4k', 'tangnano4k-vga', 'tangprimer25k', 'tangprimer25k-vga'];
  for (const b of BOARDS) {
    const r = resolveBoard(b.id), led = r.resources.find(x => x.name === 'led');
    if (!led) continue;
    assert.equal(boardGenericValues(r).LED_LOW, LOW.includes(b.id), b.id);
    // (the board's own LEDs it puts first active low but those, the header active high as it is, a top without LED_LOW's;
    // but one that comes after them, `at`, the OrangeCrab + VGA's: at their level for any top, #10934)
    if (led.at) assert.deepEqual([r.resources.find(x => x.name === led.first).extra, led.extra], [{ activeLow: true }, { activeLow: true }], b.id);
    else if (led.first) assert.deepEqual([r.resources.find(x => x.name === led.first).extra.activeLow, led.extra.activeHigh], [HIGH.includes(b.id) ? undefined : true, true], b.id);
  }
  assert.deepEqual(BOARDS.filter(b => resolveBoard(b.id).resources.find(x => x.name === 'led')?.first).map(b => b.id).sort(), [...LOW, ...HIGH].sort());
  assert.deepEqual(boardGenericValues({ resources: [{ name: 'led', pins: ['A1'], dir: 'out', group: 'LEDs', extra: { activeLow: true } }] }), { LED_LOW: true });
  assert.deepEqual(boardGenericValues({ resources: [{ name: 'led', pins: ['A1'], dir: 'out', group: 'LEDs' }] }), { LED_LOW: false });
});

// the examples with LEDs (vga-fpga has none; gates-fpga, a schematic, takes no generic)
const WITH_LEDS = ['traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga'];

test('#8481 every example with LEDs made for the Tang Nano 20K: LED_LOW true, in VHDL and Verilog, elaborated with no error or warning', () => {
  const nano = resolveBoard('tangnano20k');
  for (const name of EXAMPLES) {
    const ex = example(name);
    const top = topForBoard(ex.design, ex.project.top, nano);
    if (name === 'gates-fpga') { assert.equal(top, null, name); continue; }
    assert.equal(top.changed.includes('LED_LOW'), WITH_LEDS.includes(name), name);
    if (!WITH_LEDS.includes(name)) continue;
    assert.match(top.text, top.lang === 'verilog' ? /parameter LED_LOW\s+= 1,/ : /LED_LOW : boolean := true;/, name);
    assert.match(topForBoardText(top, 'Sipeed Tang Nano 20K'), /, LED_LOW = (true|1)(?:, LED_COUNT = 6)?, the Sipeed Tang Nano 20K's clock, inputs and LEDs \(the defaults of its generics\)\.$/, name);
    const sources = ex.design.map(s => (s.path === top.path ? { ...s, text: top.text } : s));
    const lib = compile(sources);
    const des = elaborate(lib, ex.project.top);
    assert.deepEqual([...lib.errors, ...des.diags].map(d => `${d.severity}: ${d.message}`), [], name);
  }
});

// a Verilog test bench of an example's top: its LEDs' width (isqrt-fpga's 2), its inputs at 0 (uart's rx idle, 1), its LEDs shown 8 times, 25 cycles apart (displayRun: 5 us)
const ledsTb = (top, inputs, width) => ({ path: 'tb.v', lang: 'verilog', text: `\`timescale 1ns / 1ps
module tb;
    reg clk = 1'b0;
    wire [${width - 1}:0] led;
    integer i;
    ${top} #(.REFRESH(8)) uut (.clk(clk), ${inputs.map(p => `.${p}(${p === 'rx' ? "1'b1" : '0'})`).join(', ')}, .led(led));
    always #10 clk = ~clk;
    initial begin
        for (i = 0; i < 8; i = i + 1) begin
            #500;
            $display("led=%b", led);
        end
        $finish;
    end
endmodule
` });

test('#8481 every example\'s LEDs at both levels: LED_LOW false (the Basys2), an LED lit at 1; true (the Tang Nano 20K), the same at 0', () => {
  const INPUTS = { 'traffic-fpga': ['sw', 'btn'], 'blinky-fpga': ['sw', 'btn'], 'pong-fpga': ['sw', 'btn'], 'stopwatch-fpga': ['sw', 'btn'], 'clock-fpga': ['sw', 'btn'], 'isqrt-fpga': ['sw'], 'uart-fpga': ['rx', 'btn'], 'micro80-fpga': ['sw'], 'lock-fpga': ['sw', 'btn'], 'selftest-fpga': ['sw', 'btn'] };
  assert.deepEqual(Object.keys(INPUTS), WITH_LEDS);
  const flip = l => l.replace(/[01]/g, b => (b === '1' ? '0' : '1'));
  for (const [name, inputs] of Object.entries(INPUTS)) {
    const ex = example(name), f = topFileOf(ex.design, ex.project.top);
    const low = setGenericDefaults(f.text, f.lang, { LED_LOW: true });
    assert.deepEqual(low.changed, ['LED_LOW'], name);
    const leds = text => {
      const { warnings, log } = displayRun(ex, f.path, text, ledsTb(ex.project.top, inputs, name === 'isqrt-fpga' ? 2 : 8));
      // (the outputs it leaves open: the display's)
      assert.deepEqual(warnings, [], name);
      return log.filter(l => /^led=/.test(l));
    };
    const high = leds(f.text), lowLog = leds(low.text);
    assert.equal(high.length, 8, name);
    // (every bit a 0 or a 1, but a register not yet set (clock-fpga's tick, unknown until its first second), and at the
    // other level its complement)
    for (const l of high) assert.match(l, name === 'isqrt-fpga' ? /^led=[01x]{2}$/ : /^led=[01x]{8}$/, name);
    assert.ok(high.every(l => /[01]/.test(l)), `${name}: ${high.join(' ')}`);
    assert.deepEqual(lowLog, high.map(l => `led=${flip(l.slice(4))}`), name);
  }
});

test('#9804 topForBoardText\'s line in Portuguese, with and with no LEDs and display', async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const { LOCALES, lateDictionaries } = await import('../web/js/i18n.js');
  const { topForBoardText } = await import('../core/board-generics.js');
  await lateDictionaries;
  const pt = (r) => { const s = topForBoardText({ path: 'a/top.vhd', lang: 'vhdl', ...r }, 'Numato Mimas V2'); const [re, to] = LOCALES.pt.patterns.find(([x]) => x.test(s)); return s.replace(re, to); };
  assert.equal(pt({ changed: ['CLK_HZ', 'BTN_LOW'], values: { CLK_HZ: 100000000, BTN_LOW: true } }), 'a/top.vhd: CLK_HZ = 100_000_000, BTN_LOW = true, o relógio e as entradas da Numato Mimas V2 (os valores por omissão dos seus genéricos).');
  assert.equal(pt({ changed: ['LED_LOW', 'AN_LOW'], values: { LED_LOW: true, AN_LOW: false } }), 'a/top.vhd: LED_LOW = true, AN_LOW = false, o relógio, as entradas, os LEDs e o mostrador da Numato Mimas V2 (os valores por omissão dos seus genéricos).');
});
