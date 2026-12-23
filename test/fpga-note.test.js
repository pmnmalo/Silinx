// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA board's note in a run (#8496, core/fpga-note.js; the Board Emulator's line under its board before): its clock
// (wired, assumed, a manual one, none) and the parts its design uses that the run does not show; its LCD when its drawing
// writes it, its VGA monitor when shown, its serial port's lines its terminal's; the boards whose bench drawing writes
// their LCD (BOARD_ART's lcd); a connector a cable or the bench's circuit is wired to (#10218). Compared against the Board Emulator's text (web/js/emulator-board.js before #8496).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fpgaNote } from '../core/fpga-note.js';
import { BOARDS } from '../core/boards.js';
import { BOARD_ART } from '../core/circuit-boards.js';

// (Portuguese: the bench's console line, web/js/i18n-bench.js)
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const I = await import('../web/js/i18n.js');

const board = BOARDS.find((b) => b.id === 's3e-starter');
const res = (name) => board.resources.find((r) => r.name === name);
// a bit of the design on the board's resource `name`, its index, its direction and its kind (core/emulate.js's)
const bit = (name, idx = 0, dir = 'out', kind = null) => ({ port: name, bit: `${name}<${idx}>`, res: res(name), idx, dir, kind });
const vga = ['vga_hsync', 'vga_vsync', 'vga_red', 'vga_green', 'vga_blue'].map((n) => bit(n));
const lcd = ['lcd_e', 'lcd_rs', 'lcd_rw'].map((n) => bit(n)).concat([0, 1, 2, 3].map((k) => bit('lcd_d', k)));
const wiring = (bits, clocks = [{ port: 'clk' }]) => ({ bits: [bit('led', 0, 'out', 'led'), ...bits], clocks });

test('#8496 fpgaNote: its clock wired at the board\'s period, nothing else to say', () => {
  assert.equal(fpgaNote({ board, wiring: wiring([]), period: 20000 }), 'Clock clk: 50 MHz on the board');
  assert.equal(fpgaNote({ board, wiring: wiring([], [{ port: 'clk' }, { port: 'clk2' }]), period: 30000 }), 'Clock clk, clk2: 33.333 MHz on the board');
  // (assumed: a clk… input its constraints do not wire, core/emulate.js emulatorClocks)
  assert.equal(fpgaNote({ board, wiring: wiring([], [{ port: 'clk', guessed: true }]), period: 20000 }), 'Clock clk: 50 MHz on the board (not in the UCF: assumed)');
});

test('#8496 fpgaNote: a manual clock, no clock; the parts not shown after them', () => {
  assert.equal(fpgaNote({ board, wiring: wiring([], []), period: 20000, manual: [{ port: 'clk', res: res('btn_north') }] }), 'Manual clock clk (BTN_NORTH): one edge per press');
  assert.equal(fpgaNote({ board, wiring: wiring([bit('ps2_clk', 0, 'in'), bit('ps2_data', 0, 'in')], []), period: 20000 }), 'No clock input found · not emulated: ps2_clk, ps2_data');
});

test('#8496 fpgaNote: its LCD when its drawing writes it, its VGA monitor when shown, its serial port its terminal\'s', () => {
  const w = wiring([...lcd, ...vga, bit('rs232_dce_rxd', 0, 'in'), bit('rs232_dce_txd'), bit('ps2_clk', 0, 'in')]);
  assert.equal(fpgaNote({ board, wiring: w, period: 20000 }), 'Clock clk: 50 MHz on the board · not emulated: ps2_clk, lcd_e, lcd_rs, lcd_rw, lcd_d');
  assert.equal(fpgaNote({ board, wiring: w, period: 20000, lcd: true }), 'Clock clk: 50 MHz on the board · not emulated: ps2_clk');
  assert.equal(fpgaNote({ board, wiring: w, period: 20000, lcd: true, vga: false }), 'Clock clk: 50 MHz on the board · not emulated: vga_red, vga_green, vga_blue, vga_hsync, vga_vsync, ps2_clk');
  // (its VGA monitor needs both syncs: one alone is no monitor's, not emulated)
  assert.equal(fpgaNote({ board, wiring: wiring([bit('vga_hsync')]), period: 20000 }), 'Clock clk: 50 MHz on the board · not emulated: vga_hsync');
});

test('#10218 fpgaNote: a connector on a wire of the run is emulated; one partly on wires said by its pins that are not', () => {
  const nexys2 = BOARDS.find((b) => b.id === 'nexys2'), ja = nexys2.resources.find((r) => r.name === 'ja'), pins = ['cs', 'sck', 'dbg'];
  const w = { bits: pins.map((port, idx) => ({ port, bit: port, res: ja, idx, dir: 'out', kind: null, loc: ja.pins[idx] })), clocks: [{ port: 'clk' }] };
  const note = (...on) => fpgaNote({ board: nexys2, wiring: w, period: 20000, run: (b) => on.includes(b.port) });
  assert.equal(note(), 'Clock clk: 50 MHz on the board · not emulated: ja');
  assert.equal(note('cs', 'sck', 'dbg'), 'Clock clk: 50 MHz on the board');
  assert.equal(note('cs'), 'Clock clk: 50 MHz on the board · not emulated: JA2, JA3');
  assert.equal(note('cs', 'sck'), 'Clock clk: 50 MHz on the board · not emulated: JA3');
  // (a part of the board with no name of its silkscreen's, by its resource's: an LCD's data)
  assert.equal(fpgaNote({ board, wiring: wiring(lcd.filter((b) => b.res === res('lcd_d'))), period: 20000, run: (b) => b.idx < 2 }), 'Clock clk: 50 MHz on the board · not emulated: lcd_d<2>, lcd_d<3>');
});

test('#8496 the boards whose bench drawing writes their character LCD: those with an LCD', () => {
  assert.deepEqual(Object.keys(BOARD_ART).filter((id) => BOARD_ART[id].lcd).sort(), ['de2-115', 's3a-starter', 's3e-starter']);
  for (const id of ['de2-115', 's3a-starter', 's3e-starter']) assert.ok(BOARDS.find((b) => b.id === id).resources.some((r) => r.group === 'LCD'), id);
});

test('#8496 the bench\'s console line in Portuguese: its clock, a manual one, none, what is not shown', async () => {
  await I.lateDictionaries;
  assert.equal(I.t('Try it: bench: s3e: Clock clk: 50 MHz on the board · not emulated: ps2_clk, ps2_data'), 'Experimentar: bancada: s3e: Relógio clk: 50 MHz na placa · não emulado: ps2_clk, ps2_data');
  assert.equal(I.t('Try it: bench: d2: Clock clk: 50 MHz on the board (not in the UCF: assumed)'), 'Experimentar: bancada: d2: Relógio clk: 50 MHz na placa (não está no UCF: assumido)');
  assert.equal(I.t('Try it: bench: b: Manual clock clk (BTN0): one edge per press'), 'Experimentar: bancada: b: Relógio manual clk (BTN0): um flanco em cada pressão');
  assert.equal(I.t('Try it: bench: fpga: Clock clk: 50 MHz on the board · not emulated: JA2, JA3'), 'Experimentar: bancada: fpga: Relógio clk: 50 MHz na placa · não emulado: JA2, JA3');
  assert.equal(I.t('Try it: bench: fpga: No clock input found · not emulated: tx'), 'Experimentar: bancada: fpga: Nenhuma entrada de relógio encontrada · não emulado: tx');
});
