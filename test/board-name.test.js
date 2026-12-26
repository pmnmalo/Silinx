// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's short name, as the hierarchy shows it (#6903, core/devices.js): its maker left out, against a table of
// the test's own for every board of the database; a name no maker starts kept; the edge cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardShortName } from '../core/devices.js';
import { BOARDS } from '../core/boards.js';

// every board's short name, written by hand (a board added: its line here)
const SHORT = {
  's3e-starter': 'Spartan-3E Starter Kit (Digilent, rev D)', basys2: 'Basys2', nexys2: 'Nexys2', nexys3: 'Nexys3', atlys: 'Atlys',
  'mimas-v2': 'Mimas V2', 'edge-spartan6': 'EDGE Spartan 6 (allaboutfpga.com)', 'cmod-s6': 'Cmod S6', 's3a-starter': 'Spartan-3A Starter Kit',
  's3-starter': 'Spartan-3 Starter Board', 'papilio-one': 'Papilio One', 'papilio-one-vga': 'Papilio One + VGA', 'elbert-v2': 'Elbert V2', basys3: 'Basys 3', 'nexys-a7': 'Nexys A7',
  'arty-a7': 'Arty A7', 'cmod-a7': 'Cmod A7', 'arty-s7': 'Arty S7', 'zybo-z7': 'Zybo Z7', 'arty-z7': 'Arty Z7', 'pynq-z1': 'PYNQ-Z1', 'pynq-z2': 'PYNQ-Z2', 'cora-z7': 'Cora Z7', boolean: 'Boolean Board',
  urbana: 'Urbana', icebreaker: 'iCEBreaker', 'icebreaker-vga': 'iCEBreaker + PmodVGA', icestick: 'iCEstick', 'icestick-vga': 'iCEstick + VGA',
  upduino: 'UPduino v3', 'upduino-vga': 'UPduino v3 + VGA', ulx3s: 'ULX3S', 'ulx3s-vga': 'ULX3S + VGA', orangecrab: 'OrangeCrab', 'orangecrab-vga': 'OrangeCrab + VGA',
  'colorlight-i5': 'i5', 'step-mxo2': 'STEP-MXO2 V1.1', 'machxo3-sk': 'MachXO3LF Starter Kit', tangnano9k: 'Tang Nano 9K', tangnano20k: 'Tang Nano 20K', 'tangnano20k-vga': 'Tang Nano 20K + VGA', tangnano4k: 'Tang Nano 4K', tangnano1k: 'Tang Nano 1K',
  tangprimer20k: 'Tang Primer 20K', 'gatemate-evb': 'GateMate FPGA Evaluation Board', 'de10-lite': 'DE10-Lite', 'de0-cv': 'DE0-CV', 'de1-soc': 'DE1-SoC',
  'de10-nano': 'DE10-Nano', 'de0-nano': 'DE0-Nano', 'de2-115': 'DE2-115',
};

test('#6903 every board\'s short name: its maker left out (whole, a shared one\'s, its first word, its initials), a name with none kept', () => {
  const got = Object.fromEntries(BOARDS.filter((b) => b.id in SHORT).map((b) => [b.id, boardShortName(b)]));
  assert.deepEqual(got, SHORT);
  // (every other board: its name less its maker's, never empty, never starting with its vendor)
  for (const b of BOARDS) {
    const s = boardShortName(b);
    assert.ok(s && b.name.endsWith(s), `${b.id}: ${s}`);
    if (b.vendor && !b.vendor.includes('/')) assert.ok(!s.toLowerCase().startsWith(`${b.vendor.toLowerCase()} `), `${b.id}: ${s}`);
  }
  assert.equal(boardShortName(BOARDS.find((b) => b.id === 'tangnano9k')), 'Tang Nano 9K');
  assert.equal(boardShortName(BOARDS.find((b) => b.id === 'de10-lite')), 'DE10-Lite');
});

test('#6903 the edge cases: a maker in another case, the maker alone (no name after it), no vendor, no name', () => {
  assert.equal(boardShortName({ name: 'digilent Basys2', vendor: 'Digilent' }), 'Basys2');
  assert.equal(boardShortName({ name: 'Digilent', vendor: 'Digilent' }), 'Digilent');
  assert.equal(boardShortName({ name: 'Digilent Basys2' }), 'Digilent Basys2');
  assert.equal(boardShortName({ id: 'x' }), 'x');
  assert.equal(boardShortName(null), '');
});
