// The words of a constraints file (#6512, core/constraints-words.js): the top's ports with their direction and width, the
// board's pins with the resource they are wired to (the iCEBreaker's, core/devices.js), the family's I/O standards, the
// format's keywords; each label once; none for a format that is not one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONSTRAINT_FORMATS, constraintsWords } from '../core/constraints-words.js';
import { resolveBoard } from '../core/devices.js';
import { editorLangOf } from '../core/editor-langs.js';
import { CONSTRAINTS_EXTS } from '../packages/silinx-fpga/src/constraints-formats.js';

const PORTS = [{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null }, { name: 'led_n', dir: 'out', width: 2, msb: 1, lsb: 0 }];

test('the formats: every constraints file\'s language and the SDC', () => {
  assert.deepEqual([...CONSTRAINT_FORMATS].sort(), ['ccf', 'cst', 'lpf', 'pcf', 'pdc', 'qsf', 'sdc', 'ucf', 'xdc']);
  for (const e of CONSTRAINTS_EXTS) assert.ok(CONSTRAINT_FORMATS.includes(editorLangOf(`top.${e.replace(/^\./, '')}`)), e);
  // (the Lattice Nexus's PDC, #9212: its commands and its -iobuf's keys)
  assert.deepEqual(constraintsWords('pdc').map((x) => x.label).slice(0, 4), ['ldc_set_location', 'ldc_set_port', 'ldc_set_sysconfig', 'create_clock']);
});

test('constraintsWords: ports, the board\'s pins and their resources, I/O standards, keywords; each label once', () => {
  const board = resolveBoard('icebreaker');
  const w = constraintsWords('pcf', { ports: PORTS, resources: board.resources, iostandards: ['SB_LVCMOS'] });
  assert.deepEqual(w.slice(0, 3), [
    { label: 'clk', type: 'port', detail: 'in' },
    { label: 'led_n', type: 'port', detail: 'out [1:0]' },
    { label: '35', type: 'pin', detail: 'clk · 12 MHz oscillator (CLK)' },
  ]);
  assert.deepEqual(w.find((x) => x.label === '27'), { label: '27', type: 'pin', detail: 'led[0] · Pmod LEDs LED2, LED3, LED5, LED4, LED1 (the snap-off part)' });
  assert.deepEqual(w.find((x) => x.label === 'SB_LVCMOS'), { label: 'SB_LVCMOS', type: 'constant', detail: '' });
  assert.deepEqual(w.filter((x) => x.type === 'keyword').map((x) => x.label), ['set_io', 'set_frequency', '-nowarn', '-pullup']);
  assert.equal(new Set(w.map((x) => x.label)).size, w.length);
  // (each board pin once: as many as the board's distinct pins)
  assert.equal(w.filter((x) => x.type === 'pin').length, new Set(board.resources.flatMap((r) => r.pins)).size);
  // (a format's own keywords)
  assert.ok(['NET', 'LOC', 'IOSTANDARD'].every((k) => constraintsWords('ucf').some((x) => x.label === k)));
  assert.ok(['set_property', 'PACKAGE_PIN', 'get_ports'].every((k) => constraintsWords('xdc').some((x) => x.label === k)));
  assert.ok(['LOCATE', 'COMP', 'SITE'].every((k) => constraintsWords('lpf').some((x) => x.label === k)));
  // (no data: the keywords only; another language: none)
  assert.deepEqual(constraintsWords('cst').map((x) => x.type), ['keyword', 'keyword', 'keyword', 'keyword', 'keyword']);
  assert.deepEqual(constraintsWords('vhdl', { ports: PORTS }), []);
  assert.deepEqual(constraintsWords('pcf', { ports: null, resources: null }).length, 4);
});
