// The Board Emulator on the boards of the 7-series (the Basys 3, the Nexys A7), the ECP5 (the ULX3S, the Colorlight i5), the Gowin (the
// Tang Nano 9K) and the GateMate (Cologne Chip's evaluation board, #2431: drawn as rows of parts), #3704: the emulator runs the HDL on the board's pins, read from the constraints in the family's format
// (XDC, LPF, CST, CCF: web/js/constraints-format.js readPins) as from a UCF; the examples' constraints as the New Project wizard
// writes them, their warnings (the ports with no pin on the board) asserted; what the board shows from both engines, the
// switches and the buttons driving the LEDs and the display.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { EXAMPLES, XC7_TARGETS, ECP5_TARGETS, GOWIN_TARGETS, GATEMATE_TARGETS, example, exampleDesign, exampleUcf, exampleBoard } from './examples-lib.mjs';
import { designOf, rng } from './compiled-diff.js';
import { engines, boardOf, shown, ucfPort } from './emulate-lib.js';
import { timingGenerics, autoTimeScale, scaledGenerics } from '../core/emulate.js';
import { constraintsDiagnostics } from '../core/constraints-check.js';
import { constraintsFormatOf } from '../packages/silinx-fpga/src/family.js';

const { readPins } = await import('../web/js/constraints-format.js');

// (a board once: the Arty A7's two variants one board, #6635)
const TARGETS = [...XC7_TARGETS, ...ECP5_TARGETS, ...GOWIN_TARGETS, ...GATEMATE_TARGETS];
const BOARDS = [...new Set(TARGETS.map((t) => t.board))];
// (the examples a board takes: the Tang Nano 20K's all but vga, #6641)
const takes = (board, name) => TARGETS.some((t) => t.board === board && (!t.examples || t.examples.includes(name)));
// the ports with no pin on the board, as the wizard warns them (exampleUcf's unmatched, the wiring's unmapped): the ULX3S's
// four switches (sw<4..7> of isqrt and micro80); the OrangeCrab's (#6639: led<3..7>, btn<2..3>, sw<4..7>, the UART); none elsewhere
const down = (p, hi, lo) => Array.from({ length: hi - lo + 1 }, (_, i) => `${p}<${hi - i}>`);
const SW4 = [down('sw', 7, 4), ['sw[4..]']], LED3 = [down('led', 7, 3), ['led[3..]']];
const BTN_LED = [[...down('btn', 3, 2), ...down('led', 7, 3)], ['btn[2..]', 'led[3..]']];
const UNMAPPED = { 'ulx3s isqrt-fpga': SW4, 'ulx3s micro80-fpga': SW4,
  'orangecrab traffic-fpga': LED3, 'orangecrab blinky-fpga': LED3, 'orangecrab pong-fpga': BTN_LED,
  'orangecrab stopwatch-fpga': BTN_LED, 'orangecrab clock-fpga': BTN_LED, 'orangecrab isqrt-fpga': SW4,
  'orangecrab uart-fpga': [['rx', 'tx', ...down('led', 7, 3)], ['rx', 'tx', 'led[3..]']], 'orangecrab micro80-fpga': [[...down('sw', 7, 4), ...down('led', 7, 3)], ['sw[4..]', 'led[3..]']],
  'orangecrab lock-fpga': [['btn<2>', ...down('led', 7, 3)], ['btn[2..]', 'led[3..]']], 'ulx3s selftest-fpga': SW4,
  'orangecrab selftest-fpga': [[...down('sw', 7, 4), ...down('btn', 3, 2), ...down('led', 7, 3)], ['sw[4..]', 'btn[2..]', 'led[3..]']] };
// and the LPF's check says so (core/constraints-check.js): the line of the last LOCATE
const LPF_WARNING = { 'isqrt-fpga': [26, 'isqrt_top'], 'micro80-fpga': [32, 'micro80_top'], 'selftest-fpga': [40, 'selftest'] };
// (the OrangeCrab's, #6639: its warning's line, its top, its bits)
const up = (p, lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => `${p}[${lo + i}]`);
const crab = (line, top, bits) => [line, top, `${bits.length} port bit(s) of '${top}' have no pin (LOCATE COMP): ${bits.join(', ')}`];
const LEDS = up('led', 3, 7), BTNS = [...up('btn', 2, 3), ...LEDS];
Object.assign(LPF_WARNING, {
  'orangecrab traffic-fpga': crab(25, 'top', LEDS), 'orangecrab blinky-fpga': crab(31, 'top', LEDS),
  'orangecrab pong-fpga': crab(27, 'pong', BTNS), 'orangecrab stopwatch-fpga': crab(25, 'stopwatch', BTNS), 'orangecrab clock-fpga': crab(27, 'digital_clock', BTNS),
  'orangecrab isqrt-fpga': crab(26, 'isqrt_top', up('sw', 4, 7)), 'orangecrab uart-fpga': crab(21, 'uart', ['rx', 'tx', ...LEDS]),
  'orangecrab micro80-fpga': crab(27, 'micro80_top', [...up('sw', 4, 7), ...LEDS]), 'orangecrab lock-fpga': crab(31, 'top', ['btn[2]', ...LEDS]),
  // (selftest's 11: the first ten named, #7983)
  'orangecrab selftest-fpga': [31, 'selftest', `11 port bit(s) of 'selftest' have no pin (LOCATE COMP): ${[...up('sw', 4, 7), ...BTNS].slice(0, 10).join(', ')}, …`],
});
// what both engines show, alike to 1e-4: the Tang Nano 9K's 27 MHz clock is 37037 ps, its halves 18519 and 18518 ps in the
// event-driven engine (a rising edge 1 ps off the compiled engine's cycle boundary), the brightness of an LED or a segment up to 2e-5 apart
const near = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-4
  : a && b && typeof a === 'object' ? Object.keys({ ...a, ...b }).every((k) => near(a[k], b[k])) : a === b);
function alike(st, msg) {
  const c = shown(st.cb), e = shown(st.ev);
  if (!near(c, e)) assert.deepEqual(c, e, msg);
}

/** An example on a board, as the emulator opens it: its constraints the wizard's, read as web/js/viewers.js openEmulator reads them. */
async function emulated(name, board, generics) {
  const t = exampleBoard(name, { board });
  const ex = example(name);
  const { text, device, unmatched } = exampleUcf(name, t);
  const b = await engines({ sources: exampleDesign(name, t), top: ex.project.top, generics, assignments: readPins(device, text).assignments, board: boardOf(t.board) });
  const ports = b.design.top.ports.map(ucfPort);
  const diags = constraintsDiagnostics(constraintsFormatOf(device), text, { ports, top: ex.project.top, device, board: boardOf(t.board) });
  return { ...b, text, device, unmatched, diags };
}

// gates' two LEDs as they light, the board's own or its header's (#9792)
const gatesLeds = (b, st) => b.wiring.bits.filter((x) => x.port === 'led').sort((x, y) => x.bit.localeCompare(y.bit)).map((x) => st.ev.prev.leds[x.led]);
// the display as it reads, AN3 (the leftmost digit) first: each digit's 7-segment pattern (seg[0] = a … seg[6] = g, lit = 1), its point
const DIGITS = { '0000000': ' ', '1111110': '0', '0110000': '1', '1101101': '2', '1111001': '3', '0110011': '4', '1011011': '5', '1011111': '6', '1110000': '7', '1111111': '8', '1111011': '9' };
const digitsOf = (st) => st.prev.digits.map((d) => (d ? (DIGITS[d.seg.map(Math.round).join('')] ?? '?') + (Math.round(d.dp) ? '.' : '') : ' ')).reverse().join('');

for (const board of BOARDS) {
  test(`#3704 gates on the ${board}: its ${{ ulx3s: 'LPF', 'colorlight-i5': 'LPF', tangnano9k: 'CST', tangnano20k: 'CST', tangnano4k: 'CST', tangnano1k: 'CST', 'gatemate-evb': 'CCF' }[board] || 'XDC'}'s pins, no warning; SW3..SW0 light LD0 and LD1 for a prime, on both engines`, async () => {
    const b = await emulated('gates-fpga', board);
    assert.deepEqual([b.unmatched, b.wiring.unmapped, b.diags], [[], [], []]);
    assert.deepEqual(b.wiring.bits.map((x) => [x.bit, x.kind]).sort(), [['led<0>', 'led'], ['led<1>', 'led'], ['sw<0>', 'sw'], ['sw<1>', 'sw'], ['sw<2>', 'sw'], ['sw<3>', 'sw']]);
    assert.equal(b.cb.clock, null);
    // (led<0> the Tang Nano 4K's own LED, its number after the breadboard's eight, #10299)
    if (board === 'tangnano4k') assert.deepEqual(b.wiring.bits.filter((x) => x.kind === 'led').map((x) => [x.bit, x.led]).sort(), [['led<0>', 8], ['led<1>', 1]]);
    for (let n = 0; n < 16; n++) {
      b.force('sw', BigInt(n));
      const st = b.window(4);
      const prime = [2, 3, 5, 7, 11, 13].includes(n) ? 1 : 0;
      assert.deepEqual(gatesLeds(b, st), [prime, prime], `${n}: the event-driven engine`);
      alike(st, `${n}: the compiled engine`);
    }
    assert.deepEqual(b.cb.log, []);
  });
}

// (#10299) the Tang Nano 4K's LED (pin 10, active high) and the 1K's RGB LED (pins 9, 11 and 10, active low), each on a display's
// line too: lit by what the pin carries, whatever the port's name. Before, a display's point or digits alone
const OUT = (port, w, value, more = '', body = '') => `library ieee; use ieee.std_logic_1164.all;
entity d is port (${more}${port} : out std_logic_vector(${w - 1} downto 0)); end d;
architecture rtl of d is begin ${port} <= "${value}"; ${body} end rtl;
`;
const pinned = (port, locs) => locs.map((p, i) => [`${port}<${i}>`, { loc: p }]);
for (const [board, pins, res, low] of [['tangnano4k', ['10'], 'led_board', 0], ['tangnano4k-vga', ['10'], 'led_board', 0], ['tangnano1k', ['9', '11', '10'], 'rgb_n', 1], ['tangnano1k-vga', ['9', '11', '10'], 'rgb_n', 1]]) {
  test(`#10299 the ${board}: a port of any name on its own LED's pins lights it, each at its level, on both engines`, async () => {
    const w = pins.length;
    for (const port of ['count', 'led', res]) for (let v = 0; v < 1 << w; v++) {
      const value = v.toString(2).padStart(w, '0'), what = `${port} ${value}`;
      const b = await engines({ sources: [{ path: 'd.vhd', text: OUT(port, w, value) }], top: 'd', board: boardOf(board), assignments: Object.fromEntries(pinned(port, pins)) });
      assert.deepEqual(b.wiring.unmapped, [], what);
      const own = b.wiring.bits.filter((x) => x.kind === 'led').sort((x, y) => x.led - y.led);
      assert.deepEqual(own.map((x) => [x.bit, x.res.name, x.idx]), pins.map((_, i) => [`${port}<${i}>`, res, i]), what);
      // (no display in the design: no digit, no point)
      assert.deepEqual(b.wiring.bits.filter((x) => x.kind === 'an' || x.kind === 'dp'), [], what);
      const st = b.window(4);
      assert.deepEqual(own.map((x) => st.ev.prev.leds[x.led]), pins.map((_, i) => (v >> i & 1) ^ low), what);
      alike(st, what);
    }
  });
}

test('#10299 a display on the Tang Nano 4K and 1K, as in a project made before: its digits and points the same, the board\'s own LEDs lit by its lines', async () => {
  // [the board, seg's pins, dp's, an's, the anodes' and the point's levels, what it shows, its own LEDs]
  for (const [board, seg, dp, an, digits, point, shows, own] of [
    ['tangnano4k', ['44', '46', '43', '42', '41', '40', '39'], '10', ['35', '34', '32', '31'], '1110', '0', '   0.', [0]],
    ['tangnano4k', ['44', '46', '43', '42', '41', '40', '39'], '10', ['35', '34', '32', '31'], '1110', '1', '   0', [1]],
    ['tangnano1k', ['16', '17', '18', '22', '23', '24', '27'], '45', ['9', '11', '10', '15'], '1110', '1', '   0', [1, 0, 0]],
    ['tangnano1k', ['16', '17', '18', '22', '23', '24', '27'], '45', ['9', '11', '10', '15'], '1011', '1', ' 0  ', [0, 0, 1]],
  ]) for (const [s, p, a] of [['seg', 'dp', 'an'], ['cath', 'point', 'dig']]) {
    const what = `${board} ${s} ${p} ${a} ${digits} ${point}`;
    const text = OUT(s, 7, '1000000', `${p} : out std_logic; ${a} : out std_logic_vector(3 downto 0); `, `${p} <= '${point}'; ${a} <= "${digits}";`);
    const b = await engines({ sources: [{ path: 'd.vhd', text }], top: 'd', board: boardOf(board), assignments: Object.fromEntries([...pinned(s, seg), [p, { loc: dp }], ...pinned(a, an)]) });
    assert.deepEqual(b.wiring.unmapped, [], what);
    const st = b.window(4);
    assert.equal(digitsOf(st.ev), shows, what);
    assert.deepEqual(b.wiring.bits.filter((x) => x.kind === 'led').sort((x, y) => x.led - y.led).map((x) => st.ev.prev.leds[x.led]), own, what);
    alike(st, what);
  }
});

// (#8481, #8479's regression) gates, a schematic with no level generic, on the boards whose own parts come first only for a
// top with one: its switches the header's, active high as they are; its LEDs the board's own, active low, by its inverter
// (#9792); each switch on at its pin's level, a prime lights both (#8479 had put its switches on the board's own, active
// low: the opposite read)
for (const board of ['tangprimer20k', 'machxo3-sk', 'tangnano20k', 'gatemate-evb']) {
  test(`#8481 gates on the ${board}: its switches the header's, active high, its LEDs the board's own, active low; a switch on reads 1, a prime lights both`, async () => {
    const b = await emulated('gates-fpga', board);
    assert.deepEqual([b.unmatched, b.wiring.unmapped, b.diags], [[], [], []]);
    assert.deepEqual(b.wiring.bits.map((x) => [x.bit, x.res.name, !!x.res.extra?.activeLow]).sort(), [['led<0>', 'led_n', true], ['led<1>', 'led_n', true],
      ['sw<0>', 'sw', false], ['sw<1>', 'sw', false], ['sw<2>', 'sw', false], ['sw<3>', 'sw', false]]);
    // (the switches' pins as the board drives them: on, at their level)
    const low = b.wiring.bits.filter((x) => x.port === 'sw').reduce((m, x) => m | (x.res.extra?.activeLow ? 1 << Number(/<(\d+)>/.exec(x.bit)[1]) : 0), 0);
    for (let n = 0; n < 16; n++) {
      b.force('sw', BigInt(n ^ low));
      const st = b.window(4);
      const prime = [2, 3, 5, 7, 11, 13].includes(n) ? 1 : 0;
      assert.deepEqual(gatesLeds(b, st), [prime, prime], `${n}: the event-driven engine`);
      alike(st, `${n}: the compiled engine`);
    }
  });
}

// (#8481) the examples, whose tops declare LED_LOW, BTN_LOW and SW_LOW, on those boards: their LEDs, buttons and switches
// the board's own first, then the header's, every bit at the own parts' level, active low (one polarity per bus)
test('#8481 blinky and traffic on the boards whose own parts come first: theirs first, then the header\'s at their level', async () => {
  for (const [name, board] of [['blinky-fpga', 'tangprimer20k'], ['traffic-fpga', 'machxo3-sk'], ['blinky-fpga', 'tangnano20k'], ['traffic-fpga', 'gatemate-evb']]) {
    const b = await emulated(name, board), res = boardOf(board).resources;
    for (const port of ['led', 'sw', 'btn']) {
      const bits = b.wiring.bits.filter((x) => x.port === port);
      const header = res.find((r) => r.name === port), own = header?.first && res.find((r) => r.name === header.first);
      if (!own || !bits.length) continue;
      const want = bits.map((x) => [x.bit, Number(/<(\d+)>/.exec(x.bit)[1]) < own.pins.length ? own.name : port, true]);
      assert.deepEqual(bits.map((x) => [x.bit, x.res.name, !!x.res.extra?.activeLow]), want, `${name} ${board} ${port}`);
      assert.ok(bits.some((x) => x.res.name === own.name), `${name} ${board} ${port}: its own parts`);
    }
  }
});

// (#8770) the Tang Nano 20K's six LEDs, active low on pins 15 to 20, by what the pins carry: ports of any name (the
// reporter's design's), or led_n, or an (its display's anodes there before). Before, only the first two lit.
const six = (port) => ({ sources: [{ path: 'six.vhd', text: `library ieee; use ieee.std_logic_1164.all;
entity six is port (sw : in std_logic_vector(5 downto 0); ${port} : out std_logic_vector(5 downto 0)); end six;
architecture rtl of six is begin ${port} <= not sw; end rtl;
` }], top: 'six', board: boardOf('tangnano20k'),
  assignments: Object.fromEntries([['55', '49', '86', '72', '71', '53'].map((p, i) => [`sw<${i}>`, { loc: p }]), ['15', '16', '17', '18', '19', '20'].map((p, i) => [`${port}<${i}>`, { loc: p }])].flat()) });
for (const port of ['count', 'led_n', 'an']) {
  test(`#8770 the Tang Nano 20K: a port ${port} on pins 15 to 20 lights its six LEDs, each when its pin is low, on both engines`, async () => {
    const b = await engines(six(port));
    assert.deepEqual(b.wiring.unmapped, []);
    // (no display in the design: its anodes no digits)
    assert.deepEqual(b.wiring.bits.filter((x) => x.port === port).map((x) => [x.bit, x.loc, x.res.name, x.led]).sort(), [0, 1, 2, 3, 4, 5].map((i) => [`${port}<${i}>`, String(15 + i), 'led_n', 8 + i]));
    for (const n of [0b111111, 0, ...[0, 1, 2, 3, 4, 5].map((i) => 1 << i)]) {
      b.force('sw', BigInt(n));
      const st = b.window(4);
      assert.deepEqual(st.ev.prev.leds.slice(8), [0, 1, 2, 3, 4, 5].map((i) => n >> i & 1), `${n.toString(2)}: the event-driven engine`);
      alike(st, `${n.toString(2)}: the compiled engine`);
    }
    assert.deepEqual(b.cb.log, []);
  });
}

// its display's anodes on J5 (the example's, a design's of other names), and where they were in a project made before, on
// LED3..LED5's lines: its digits the same, LED3..LED5 lit with them only there
test('#8770 a design with a display on the Tang Nano 20K: its digits, on its anodes\' pins now and before; its own LEDs apart', async () => {
  const seg = ['73', '74', '75', '85', '77', '27', '28'], now = ['42', '41', '56', '54'], before = ['18', '19', '20', '17'];
  const own = ['15', '16', '17', '18', '19', '20'];
  // [its digit enables' name and pins, its LEDs' name and pins, their levels, what LED0..LED5 show, the breadboard's LEDs on the design]
  for (const [dig, an, led, leds, bits, want, header] of [
    ['an', now, 'led', [...own, '51', '48'], '10101010', [1, 0, 1, 0, 1, 0], [6, 7]],
    ['dig', now, 'lights', own, '101010', [1, 0, 1, 0, 1, 0], [2, 3, 4, 5]],
    ['an', before, 'led', ['15', '16', ...now, '51', '48'], '10101010', [1, 0, 0, 1, 0, 0], [2, 3, 4, 5, 6, 7]],
    ['dig', before, 'led', ['15', '16', ...now, '51', '48'], '10101010', [1, 0, 0, 1, 0, 0], [2, 3, 4, 5, 6, 7]],
  ]) {
    const n = leds.length, what = `${dig} on ${an}, ${led} on ${leds}`;
    const text = `library ieee; use ieee.std_logic_1164.all;
entity d is port (seg : out std_logic_vector(6 downto 0); ${dig} : out std_logic_vector(3 downto 0); ${led} : out std_logic_vector(${n - 1} downto 0)); end d;
architecture rtl of d is begin seg <= "1000000"; ${dig} <= "1110"; ${led} <= "${bits}"; end rtl;
`;
    const pins = (port, locs) => locs.map((p, i) => [`${port}<${i}>`, { loc: p }]);
    const b = await engines({ sources: [{ path: 'd.vhd', text }], top: 'd', board: boardOf('tangnano20k'), assignments: Object.fromEntries([...pins('seg', seg), ...pins(dig, an), ...pins(led, leds)]) });
    assert.deepEqual(b.wiring.unmapped, [], what);
    const st = b.window(4);
    assert.equal(digitsOf(st.ev), '   0', what);
    assert.deepEqual(st.ev.prev.leds.slice(8), want, `${what}: LED0..LED5`);
    assert.deepEqual([...new Set(b.wiring.bits.filter((x) => x.kind === 'led' && x.led < 8).map((x) => x.led))].sort(), header, `${what}: the breadboard's`);
    alike(st, what);
  }
});

// (#8770: before, the light on LED0 and LED1 alone, the display's digits on the other four)
test('#8770 blinky on the Tang Nano 20K: its light crosses LED0..LED5 from the left, then J5\'s two, one at a time, and back; the display counts apart', async () => {
  const b = await emulated('blinky-fpga', 'tangnano20k', { DIV: 4, DEBOUNCE: 3, REFRESH: 4, LED_LOW: 1 });
  assert.deepEqual([b.unmatched, b.wiring.unmapped, b.diags], [[], [], []]);
  // (LED0..LED5 the numbers 8 to 13, J5's LD6 and LD7 6 and 7; a step every 4 x 32 cycles)
  const order = [8, 9, 10, 11, 12, 13, 6, 7], seen = [], shows = new Set();
  b.force('sw', 0n);
  b.force('btn', 0n);
  for (let k = 0; k < 60; k++) {
    const st = b.window(32);
    alike(st, `window ${k}`);
    const lit = order.map((n, i) => (st.ev.prev.leds[n] > 0.99 ? i : -1)).filter((i) => i >= 0);
    assert.ok(order.filter((n) => st.ev.prev.leds[n] > 0).length <= 2, `window ${k}: one LED, two as it moves`);
    if (lit.length === 1 && lit[0] !== seen.at(-1)) seen.push(lit[0]);
    shows.add(digitsOf(st.ev));
  }
  assert.deepEqual(seen.slice(0, 12), [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3]);
  assert.ok(shows.has('0000') && shows.has('0009') && shows.has('0010'), [...shows].join(' '));
  assert.deepEqual(b.cb.log, []);
});

// each board's clock (ps): 100 MHz, the Cmod A7's 12 MHz (#6636: its BTN0 its own, the display on its DIP pins), the Arty
// S7's 12 MHz (#6842: its display on its Pmods)
const CLOCK_PS = { 'cmod-a7': 83330, 'arty-s7': 83333 };
for (const board of new Set(XC7_TARGETS.map((t) => t.board))) {
  test(`#3704 stopwatch on the ${board}: its ${Math.round(1e6 / (CLOCK_PS[board] ?? 10000))} MHz clock; BTN0 starts and stops it on the display, SW0 resets it`, async () => {
    const b = await emulated('stopwatch-fpga', board, { CS: 20, STABLE: 4, REFRESH: 4 });
    assert.deepEqual([b.unmatched, b.wiring.unmapped, b.diags], [[], [], []]);
    assert.deepEqual([b.cb.clock, b.period], ['clk', CLOCK_PS[board] ?? 10000]);
    const show = (n) => { const st = b.window(n); alike(st); return digitsOf(st.ev); };
    b.force('sw', 0n);
    b.force('btn', 0n);
    assert.equal(show(400), ' 0.00', 'at rest: 0.00');
    assert.equal(show(400), ' 0.00', 'not started: still 0.00');
    const press = (bit) => { b.force('btn', 1n << BigInt(bit)); b.window(40); b.force('btn', 0n); b.window(40); };
    press(0);   // (BTN0, the centre button BTNC: btn[0] on the 7-series' boards)
    const a = show(400), c = show(400);
    assert.match(a, /^[ \d]\d\.\d\d$/);
    assert.ok(Number(c) > Number(a), `running: ${a} then ${c}`);
    press(0);
    const s = show(400);
    assert.equal(show(400), s, 'stopped: the time stays');
    b.force('sw', 1n);
    b.window(40);
    b.force('sw', 0n);
    assert.equal(show(400), ' 0.00', 'SW0: reset');
    assert.deepEqual(b.cb.log, []);
  });
}

for (const board of BOARDS) {
  for (const name of EXAMPLES.filter((n) => takes(board, n))) {
    test(`#3704 example ${name} on the ${board}: the compiled engine shows what the event-driven one shows, its warnings the wizard's`, async () => {
      const ex = example(name);
      const gens = timingGenerics(designOf(ex.design, ex.project.top).top.params);
      const generics = gens.length ? scaledGenerics(gens, autoTimeScale(gens) * 50) : undefined;
      const b = await emulated(name, board, generics);
      const [unmapped, unmatched] = UNMAPPED[`${board} ${name}`] || [[], []];
      assert.deepEqual(b.wiring.unmapped.map((u) => u.bit), unmapped);
      assert.deepEqual(b.unmatched, unmatched);
      const w = LPF_WARNING[`${board} ${name}`] ?? (board === 'ulx3s' && LPF_WARNING[name]);
      assert.deepEqual(b.diags, w ? [{ severity: 'warning', line: w[0], message: w[2] ?? `4 port bit(s) of '${w[1]}' have no pin (LOCATE COMP): sw[4], sw[5], sw[6], sw[7]` }] : []);
      assert.equal(b.cb.clock, name === 'gates-fpga' ? null : 'clk');
      const ins = b.design.top.ports.filter((p) => p.dir === 'in' && p.name !== 'clk');
      const r = rng(5);
      const vgaPorts = name === 'vga-fpga' ? b.design.top.ports.filter((p) => p.name.startsWith('vga_')) : [];
      const pins = (get) => vgaPorts.map((p) => { const v = get(p); return `${p.name}=${v.v}/${v.x}`; });
      let lit = 0, changes = 0, last = null;
      for (let k = 0; k < 60; k++) {
        if (k % 7 === 0) for (const p of ins) b.force(p.name, BigInt(Math.floor(r() * 2 ** p.sig.t.w)));
        const st = b.window(1 + Math.floor(r() * 400));
        alike(st, `window ${k}`);
        lit += st.ev.prev.leds.filter((x) => x > 0).length + st.ev.prev.digits.filter(Boolean).length;
        const ev = pins((p) => p.sig.val), cb = pins((p) => b.cb.value(b.cdesign.top.ports.find((q) => q.name === p.name).sig));
        assert.deepEqual(cb, ev, `window ${k}: the VGA pins`);
        if (last && ev.join() !== last) changes++;
        last = ev.join();
      }
      if (name === 'vga-fpga') assert.ok(changes > 25, `the VGA pins changed after ${changes} windows`);
      // (fewer on a board with fewer LEDs: the OrangeCrab's two)
      else assert.ok(lit > (unmapped.some((u) => u.startsWith('led')) ? 15 : 25), `${lit} LEDs / digits lit`);
      assert.deepEqual(b.cb.log, []);
    });
  }
}
