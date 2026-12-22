// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The browser edition's note on programming a board (#8519, core/usb-program-note.js): by the board's USB as the browser
// drives it, never the Basys2 / Nexys2's Adept note for every board; each line translated into Portuguese (web/js/i18n.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS } from '../core/boards.js';
import { browserProgramNote } from '../core/usb-program-note.js';
import { notDrivenText } from '../core/usb-program.js';

const board = (id) => BOARDS.find((b) => b.id === id);
const udev = (lines) => lines.find((l) => l.startsWith('• Linux'))?.match(/idVendor}=="(\w+)"/)?.[1];
const WEBUSB = 'with WebUSB: Chrome or Edge, not Firefox or Safari, nor any browser on an iPad or iPhone (all run on Safari\'s engine there).';

test('an Adept board (the Basys2, the Atlys, no board): the Adept\'s note, its Zadig, udev 1443, its PROM', () => {
  for (const b of [board('basys2'), board('atlys'), null]) {
    const n = browserProgramNote(b);
    assert.equal(n[0], `The browser programs the FPGA through the board's own USB port (its Digilent Adept USB), ${WEBUSB}`);
    assert.equal(udev(n), '1443');
    assert.ok(n.some((l) => /Digilent Adept is installed/.test(l)) && n.some((l) => /Platform Flash \(PROM\)/.test(l)), b?.id);
    assert.equal(n.length, 6);
  }
});

test('an FTDI board: its chip named, FTDI\'s driver and udev 0403, no Adept nor PROM', () => {
  for (const [id, chip] of [['basys3', 'FT2232H'], ['icebreaker', 'FT2232H'], ['ulx3s', 'FT231X'], ['tangnano9k', 'BL702']]) {
    const n = browserProgramNote(board(id));
    assert.equal(n[0], `The browser programs the FPGA through the board's own USB port (its ${chip}), ${WEBUSB}`, id);
    assert.equal(udev(n), '0403', id);
    assert.ok(n.some((l) => /FTDI's driver holds the board/.test(l)), id);
    assert.ok(!n.some((l) => /Adept|PROM|1443/.test(l)), `${id}: ${n.join(' | ')}`);
  }
});

test('the OrangeCrab: its DFU bootloader, udev 1209, no Windows driver line', () => {
  const n = browserProgramNote(board('orangecrab'));
  assert.match(n[0], /\(its DFU bootloader\)/);
  assert.equal(udev(n), '1209');
  assert.ok(!n.some((l) => l.startsWith('• Windows')));
});

test('a board the browser does not drive (the S3E Starter): its refusal alone, as Program says it (#8494)', () => {
  const b = board('s3e-starter');
  assert.deepEqual(browserProgramNote(b), [`This browser does not drive the ${b.name}'s USB: program it from the local server.`]);
  assert.match(notDrivenText(b), /^this browser does not drive/);
});

test('every board\'s note in Portuguese, line by line (web/js/i18n.js patterns)', async () => {
  globalThis.localStorage ??= { getItem: () => 'pt', setItem() {}, removeItem() {} };
  globalThis.navigator ??= { language: 'pt-PT' };
  const { CIRCUIT_PT_PATTERNS } = await import('../web/js/i18n-circuit.js');
  const pt = (line) => { const p = CIRCUIT_PT_PATTERNS.find(([re]) => re.test(line)); return p && line.replace(p[0], p[1]); };
  for (const b of [null, ...BOARDS]) {
    for (const line of browserProgramNote(b)) assert.ok(pt(line), `${b?.id}: ${line}`);
  }
  assert.equal(pt(browserProgramNote(board('basys3'))[0]), 'O navegador programa a FPGA pela porta USB da própria placa (o seu FT2232H), com WebUSB: Chrome ou Edge, não Firefox nem Safari, nem nenhum navegador num iPad ou iPhone (aí todos usam o motor do Safari).');
  assert.equal(pt(browserProgramNote(board('basys2'))[0]).includes('o seu USB Digilent Adept'), true);
  assert.equal(pt(browserProgramNote(board('s3e-starter'))[0]), 'Este navegador não controla o USB da Xilinx Spartan-3E Starter Kit (Digilent, rev D): programe-a a partir do servidor local.');
});
