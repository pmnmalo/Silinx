// RealDigital's Boolean Board and Urbana (#6643, core/boards-vivado.js): Spartan-7 XC7S50 (CSGA324) boards, AMD Vivado's and
// the Silinx toolchain's 7-series flow's (#6842: test/open-flow-spartan7-server.test.js); their pins from RealDigital's XDCs (the Boolean's Pmods and
// the Urbana's JB2 from their schematics), the Urbana's switches, buttons and displays at 2.5 V; every example's ports on
// their own parts (vga on their Pmods), the XDC Vivado reads back; their two 4-digit displays, DISP2 the emulator's digits
// 4..7 (core/emulate.js), the same on both engines.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import * as dev from '../server/devices.js';
import { BOARDS } from '../server/boards.js';
import { EXAMPLES, VIVADO_TARGETS, example, exampleBoard, exampleUcf, exampleProject } from './examples-lib.mjs';
import { XDC, experimentalDevice, vivadoDevice, openFlowDevice, boardAutoAssign } from '../packages/silinx-fpga/src/parts.js';
import { compile, elaborate } from '../core/compile.js';
import { boardGenericValues } from '../core/board-generics.js';
import { ledNumbers } from '../core/emulate.js';
import { engines, shown } from './emulate-lib.js';
import { loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-boards-realdigital-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const board = id => BOARDS.find(b => b.id === id);
const pins = (b, name) => b.resources.find(r => r.name === name).pins;
const IDS = ['boolean', 'urbana'];

test('#6643 the Boolean and the Urbana: an XC7S50 (CSGA324, -1 and -2), AMD Vivado\'s and the Silinx toolchain\'s (#6842), RealDigital\'s XDCs their source, programmed over their FT2232HQ', () => {
  assert.deepEqual(VIVADO_TARGETS.filter(t => IDS.includes(t.board)), [{ board: 'boolean' }, { board: 'urbana' }]);
  for (const [id, speed, url] of [['boolean', '-1', '8d5c167add28c014173edcf51db78bb9'], ['urbana', '-2', '1f07b1146ec59e165634a5b6c782a17d']]) {
    const b = board(id);
    assert.deepEqual([b.vendor, b.device, b.variants], ['RealDigital', { family: 'spartan7', part: 'xc7s50', package: 'csga324', speed }, undefined], id);
    assert.deepEqual(dev.validateDevice(b.device), [], id);
    assert.deepEqual([experimentalDevice(b.device), vivadoDevice(b.device), openFlowDevice(b.device)], [true, true, true], id);
    assert.equal(b.sourceUrl, `https://www.realdigital.org/downloads/${url}.txt`);
    assert.deepEqual(b.programmer.tools.openFPGALoader, { cable: 'digilent', usb: 'FT2232H', webusb: 'digilent', onboard: true, verified: false, note: 'The on-board USB-JTAG (FTDI FT2232HQ), the PROG UART micro-USB.' });
    assert.deepEqual([b.flash.sizeMbit, b.jtagChain], [128, [{ name: 'xc7s50', role: 'fpga' }]]);
    // every pin once, a CSGA324's ball, transcribed (verified)
    const all = b.resources.flatMap(r => r.pins);
    assert.equal(new Set(all).size, all.length, `${id}: a pin twice`);
    for (const r of b.resources) assert.ok(r.verified && r.pins.every(p => /^[A-V]\d{1,2}$/.test(p)), `${id} ${r.name}`);
    assert.deepEqual(b.resources.map(r => r.name), ['clk', 'led', 'sw', 'btn', 'rgb0', 'rgb1', 'seg', 'dp', 'an', 'seg_d1', 'dp_d1', 'an_d1', 'uart_rx', 'uart_tx',
      ...(id === 'boolean' ? ['ja', 'jb', 'jc', 'jd'] : ['ja', 'jb', 'jab'])]);
    // the examples' generics: 100 MHz, the buttons and switches active high, the anodes active low
    assert.deepEqual(boardGenericValues(dev.resolveBoard(id)), { CLK_HZ: 100_000_000, BTN_LOW: false, SW_LOW: false, LED_LOW: false, AN_LOW: true });
    // the LEDs: LD0..LD15, then RGB0's and RGB1's three
    assert.deepEqual(ledNumbers(b), { led: 0, rgb0: 16, rgb1: 19 });
  }
  // their configuration: the XDCs' (the Urbana's quad-SPI flash)
  assert.deepEqual(board('boolean').xdc.config, { CONFIG_VOLTAGE: '3.3', CFGBVS: 'VCCO' });
  assert.deepEqual(board('urbana').xdc.config, { CONFIG_VOLTAGE: '3.3', CFGBVS: 'VCCO', 'BITSTREAM.CONFIG.SPI_BUSWIDTH': '4' });
});

test('#6643 the Boolean\'s resources against its XDC and its schematic: the clock, LEDs, switches, buttons, RGB LEDs, both displays, the UART, the Pmods', () => {
  const b = board('boolean');
  assert.deepEqual([pins(b, 'clk'), b.resources[0].extra.period], [['F14'], '10 ns']);
  assert.deepEqual(pins(b, 'led'), ['G1', 'G2', 'F1', 'F2', 'E1', 'E2', 'E3', 'E5', 'E6', 'C3', 'B2', 'A2', 'B3', 'A3', 'B4', 'A4']);
  assert.deepEqual(pins(b, 'sw'), ['V2', 'U2', 'U1', 'T2', 'T1', 'R2', 'R1', 'P2', 'P1', 'N2', 'N1', 'M2', 'M1', 'L1', 'K2', 'K1']);
  assert.deepEqual([pins(b, 'btn'), pins(b, 'rgb0'), pins(b, 'rgb1')], [['J2', 'J5', 'H2', 'J1'], ['V6', 'V4', 'U6'], ['U3', 'V3', 'V5']]);
  // DISP1 (the XDC's D0, the schematic's SSEG0): CA..CG, DP, AN0..AN3; DISP2 (D1, SSEG1)
  assert.deepEqual([pins(b, 'seg'), pins(b, 'dp'), pins(b, 'an')], [['D7', 'C5', 'A5', 'B7', 'A7', 'D6', 'B5'], ['A6'], ['D5', 'C4', 'C7', 'A8']]);
  assert.deepEqual([pins(b, 'seg_d1'), pins(b, 'dp_d1'), pins(b, 'an_d1')], [['F4', 'J3', 'D2', 'C2', 'B1', 'H4', 'D1'], ['C1'], ['H3', 'J4', 'F3', 'E4']]);
  // (the schematic's UART_TXD_IN into the FPGA, UART_RXD_OUT out of it)
  assert.deepEqual([pins(b, 'uart_rx'), pins(b, 'uart_tx')], [['V12'], ['U11']]);
  // the Pmods: JA1_P, JA1_N, JA2_P, JA2_N, then the pairs 3 and 4
  assert.deepEqual([pins(b, 'ja'), pins(b, 'jd')], [['B13', 'A13', 'B14', 'A14', 'E12', 'D12', 'C13', 'C14'], ['R4', 'T3', 'N5', 'N4', 'L5', 'M4', 'K4', 'L4']]);
  assert.deepEqual([pins(b, 'jb')[0], pins(b, 'jc')[0]], ['B15', 'T6']);
  for (const r of b.resources) assert.equal(r.iostandard, 'LVCMOS33', r.name);
  for (const n of ['seg', 'dp', 'an', 'seg_d1', 'dp_d1', 'an_d1']) assert.equal(b.resources.find(r => r.name === n).extra.activeLow, true, n);
  assert.equal(b.resources.find(r => r.name === 'an_d1').extra.digit0, 4);
});

test('#6643 the Urbana\'s resources against its XDC: bank 35\'s at 2.5 V, the UART the FTDI\'s names, JB2 as its schematic has it, JAB', () => {
  const u = board('urbana');
  assert.deepEqual([pins(u, 'clk'), u.resources[0].extra.period], [['N15'], '10 ns']);
  assert.deepEqual(pins(u, 'led'), ['C13', 'C14', 'D14', 'D15', 'D16', 'F18', 'E17', 'D17', 'C17', 'B18', 'A17', 'B17', 'C18', 'D18', 'E18', 'G17']);
  assert.deepEqual(pins(u, 'sw'), ['G1', 'F2', 'F1', 'E2', 'E1', 'D2', 'D1', 'C2', 'B2', 'A4', 'A5', 'A6', 'C7', 'A7', 'B7', 'A8']);
  assert.deepEqual([pins(u, 'btn'), pins(u, 'rgb0'), pins(u, 'rgb1')], [['J2', 'J1', 'G2', 'H2'], ['C9', 'A9', 'A10'], ['A11', 'C10', 'B11']]);
  assert.deepEqual([pins(u, 'seg'), pins(u, 'dp'), pins(u, 'an')], [['E6', 'B4', 'D5', 'C5', 'D7', 'D6', 'C4'], ['B5'], ['G6', 'H6', 'C3', 'B3']]);
  assert.deepEqual([pins(u, 'seg_d1'), pins(u, 'dp_d1'), pins(u, 'an_d1')], [['F3', 'G5', 'J3', 'H4', 'F4', 'H3', 'E5'], ['J4'], ['E4', 'E3', 'F5', 'H5']]);
  assert.deepEqual([pins(u, 'uart_rx'), pins(u, 'uart_tx')], [['B16'], ['A16']]);
  assert.deepEqual([pins(u, 'ja'), pins(u, 'jb'), pins(u, 'jab')], [['F14', 'F15', 'H13', 'H14', 'J13', 'J14', 'E14', 'E15'], ['H18', 'G18', 'K14', 'J15', 'H16', 'H17', 'K16', 'J16'], ['D11', 'C12', 'E16', 'G16', 'C11', 'D10']]);
  const at25 = u.resources.filter(r => r.iostandard === 'LVCMOS25').map(r => r.name);
  assert.deepEqual(at25, ['sw', 'btn', 'seg', 'dp', 'an', 'seg_d1', 'dp_d1', 'an_d1']);
  assert.ok(u.resources.every(r => at25.includes(r.name) || r.iostandard === 'LVCMOS33'));
});

test('#6842 the Boolean\'s, the Urbana\'s and the Arty S7\'s pins in Project X-Ray\'s bit database of the XC7S50 CSGA324 (-1, -2): each an IOB, the Urbana\'s 2.5 V ones bank 35\'s', () => {
  // (an independent check of the pins transcribed from the XDCs: prjxray-db's spartan7, its package pins and I/O banks)
  const banksOf = (id, part) => {
    const db = loadBitDbXc7(part), banks = {};
    for (const r of board(id).resources) for (const p of r.pins) {
      assert.ok(db.pins[p], `${id} ${part} ${r.name} ${p}: not an IOB`);
      (banks[db.tileBank.get(db.pins[p][0])] ||= new Set()).add(r.name);
    }
    return Object.fromEntries(Object.entries(banks).map(([k, v]) => [k, [...v]]));
  };
  assert.deepEqual(banksOf('boolean', 'xc7s50csga324-1'), { 14: ['uart_rx', 'uart_tx'], 15: ['clk', 'ja', 'jb'], 34: ['sw', 'rgb0', 'rgb1', 'jc', 'jd'],
    35: ['led', 'btn', 'seg', 'dp', 'an', 'seg_d1', 'dp_d1', 'an_d1'] });
  assert.deepEqual(banksOf('urbana', 'xc7s50csga324-2'), { 14: ['clk'], 15: ['led', 'uart_rx', 'uart_tx', 'ja', 'jb', 'jab'], 16: ['rgb0', 'rgb1', 'jab'],
    35: ['sw', 'btn', 'seg', 'dp', 'an', 'seg_d1', 'dp_d1', 'an_d1'] });
  assert.deepEqual(banksOf('arty-s7', 'xc7s50csga324-1'), { 14: ['uart_rx', 'uart_tx', 'ja', 'jb', 'jc', 'jd'], 15: ['clk', 'led', 'led0_rgb', 'led1_rgb', 'sw', 'btn'] });
  // (the Urbana's bank 35 at 2.5 V, its resources LVCMOS25, and those alone)
  assert.deepEqual(board('urbana').resources.filter(r => r.iostandard === 'LVCMOS25').map(r => r.name), banksOf('urbana', 'xc7s50csga324-2')[35]);
  // (the two speed grades' databases the same but for the part's name)
  const [one, two] = ['xc7s50csga324-1', 'xc7s50csga324-2'].map(loadBitDbXc7);
  assert.deepEqual([one.part, two.part, one.device, one.fabric, one.idcode], ['xc7s50csga324-1', 'xc7s50csga324-2', 'xc7s50', 'xc7s50', 0x362f093]);
  assert.deepEqual([Object.keys(one.pins).length, one.tiles().length], [Object.keys(two.pins).length, two.tiles().length]);
});

test('#6643 every example on the Boolean and the Urbana: each port on their own parts (vga on the Pmods), the XDC Vivado reads back', () => {
  for (const id of IDS) for (const name of EXAMPLES) {
    const t = exampleBoard(name, { board: id }), b = board(id);
    const ex = example(name);
    const ports = elaborate(compile(ex.design), ex.project.top).top.ports;
    const bits = ports.reduce((n, p) => n + (p.sig.t.w || 1), 0);
    const { text, unmatched } = exampleUcf(name, t);
    assert.deepEqual(unmatched, [], `${name} ${id}`);
    const m = XDC.read(text);
    assert.equal(Object.keys(m.assignments).length, bits, `${name} ${id}`);
    const locs = Object.values(m.assignments).map(a => a.loc);
    assert.equal(new Set(locs).size, locs.length, `${name} ${id}: a pin twice`);
    // each bit's I/O standard its resource's (the Urbana's 2.5 V bank), no pull-down (none on a Pmod but vga's outputs)
    const ofPin = new Map(b.resources.flatMap(r => r.pins.map(p => [p, r])));
    for (const [net, a] of Object.entries(m.assignments)) {
      assert.equal(a.iostandard, ofPin.get(a.loc).iostandard, `${name} ${id} ${net}`);
      assert.ok(!a.pull, `${name} ${id} ${net}`);
      assert.equal(ofPin.get(a.loc).group === 'Headers', name === 'vga-fpga' && /^vga_/.test(net), `${name} ${id} ${net}`);
    }
    if (name !== 'gates-fpga') assert.deepEqual(m.clocks.map(c => [c.net, c.period]), [['clk', 10]], `${name} ${id}`);
    assert.deepEqual(m.config, b.xdc.config, `${name} ${id}`);
  }
  // stopwatch's display on DISP1
  const sw = XDC.read(exampleUcf('stopwatch-fpga', { board: 'urbana' }).text).assignments;
  assert.deepEqual(['an<0>', 'an<3>', 'seg<0>', 'seg<6>', 'dp'].map(n => [sw[n].loc, sw[n].iostandard]), [['G6', 'LVCMOS25'], ['B3', 'LVCMOS25'], ['E6', 'LVCMOS25'], ['C4', 'LVCMOS25'], ['B5', 'LVCMOS25']]);
});

test('#6643 an example\'s project on the Urbana: its device the board\'s (-2), its constraints the XDC with its configuration', () => {
  const { dir, project } = exampleProject('blinky-fpga', { board: 'urbana' }, tmp);
  assert.deepEqual([project.device, project.constraints], [{ family: 'spartan7', part: 'xc7s50', package: 'csga324', speed: '-2' }, 'constraints/top.xdc']);
  const text = fs.readFileSync(path.join(dir, project.constraints), 'utf8');
  assert.equal(text.split('\n')[0], '# XDC for top \'top\' on RealDigital Urbana (xc7s50-2-csga324), generated by Silinx');
  assert.match(text, /set_property BITSTREAM\.CONFIG\.SPI_BUSWIDTH 4 \[current_design\]\n/);
});

// the 8 digits scanned: digit k shows k, DISP1's AN0..AN3 the emulator's digits 0..3, DISP2's 4..7
const SCAN = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity scan8 is
  port (clk : in std_logic; seg, seg_d1 : out std_logic_vector(6 downto 0); dp, dp_d1 : out std_logic;
        an, an_d1 : out std_logic_vector(3 downto 0));
end scan8;
architecture rtl of scan8 is
  type pats is array (0 to 7) of std_logic_vector(6 downto 0);   -- gfedcba
  constant P : pats := ("0111111", "0000110", "1011011", "1001111", "1100110", "1101101", "1111101", "0000111");
  signal k : unsigned(2 downto 0) := (others => '0');
begin
  process (clk) begin if rising_edge(clk) then k <= k + 1; end if; end process;
  seg <= not P(to_integer(k)) when k < 4 else (others => '1');
  seg_d1 <= not P(to_integer(k)) when k >= 4 else (others => '1');
  dp <= '1'; dp_d1 <= '0' when k = 7 else '1';
  gen: for i in 0 to 3 generate
    an(i) <= '0' when to_integer(k) = i else '1';
    an_d1(i) <= '0' when to_integer(k) = 4 + i else '1';
  end generate;
end rtl;
`;
const ON = { 0: [1, 1, 1, 1, 1, 1, 0], 1: [0, 1, 1, 0, 0, 0, 0], 2: [1, 1, 0, 1, 1, 0, 1], 3: [1, 1, 1, 1, 0, 0, 1], 4: [0, 1, 1, 0, 0, 1, 1], 5: [1, 0, 1, 1, 0, 1, 1], 6: [1, 0, 1, 1, 1, 1, 1], 7: [1, 1, 1, 0, 0, 0, 0] };

test('#6643 the Board Emulator\'s 8 digits: DISP1 digits 0..3, DISP2 (seg_d1, dp_d1, an_d1) digits 4..7, the same on both engines', async () => {
  for (const id of IDS) {
    const b = board(id);
    const e = await engines({ sources: [{ path: 'scan8.vhd', lang: 'vhdl', text: SCAN }], top: 'scan8', board: b, assignments: ports => boardAutoAssign(ports, b).assignments });
    const st = e.window(4000);
    const ev = shown(st.ev), cb = shown(st.cb);
    assert.deepEqual(cb.digits, ev.digits, id);
    assert.equal(ev.digits.length, 8, id);
    for (let k = 0; k < 8; k++) {
      assert.deepEqual(ev.digits[k].seg.map(Math.round), ON[k], `${id} digit ${k}`);   // (of the time its anode is on)
      assert.equal(Math.round(ev.digits[k].dp), k === 7 ? 1 : 0, `${id} digit ${k}'s point`);
    }
  }
});
