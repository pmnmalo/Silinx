// The constraints formats' registry (#6070, the architecture audit #5902's single registry): every family's format and
// the UCF, each with its extension, label, pin command, keywords and bus names as the toolchain writes them (today's
// values, written out here as the reference); the tool descriptors' formats its views.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONSTRAINTS_FORMATS, constraintsFormat, FAMILY_INFO } from '../packages/silinx-fpga/src/parts.js';
import * as TOOLS from '../core/tool-descriptors.js';

test('#6070 the formats: the UCF and every family\'s, each once, its extension and label', () => {
  const ids = CONSTRAINTS_FORMATS.map(f => f.id);
  assert.deepEqual(ids, ['ucf', 'pcf', 'lpf', 'cst', 'ccf', 'xdc', 'qsf', 'pdc']);
  assert.deepEqual([...new Set(Object.values(FAMILY_INFO).map(f => f.constraints ?? 'ucf'))].filter(id => !ids.includes(id)), [], 'a family\'s format not in the registry');
  for (const f of CONSTRAINTS_FORMATS) assert.deepEqual([f.ext, f.label], [`.${f.id}`, f.id.toUpperCase()], f.id);
  assert.equal(constraintsFormat('xdc'), CONSTRAINTS_FORMATS[5]);
  assert.equal(constraintsFormat('sdc'), null);
  assert.ok(Object.isFrozen(CONSTRAINTS_FORMATS) && CONSTRAINTS_FORMATS.every(Object.isFrozen));
});

test('#6070 each format\'s pin command, its messages\' keywords and its bus names', () => {
  assert.deepEqual(Object.fromEntries(CONSTRAINTS_FORMATS.map(f => [f.id, [f.pinCommand, f.keys, f.names]])), {
    ucf: [null, null, 'model'],
    pcf: ['set_io', null, 'nextpnr'],
    lpf: ['LOCATE COMP', { iostandard: 'IO_TYPE', drive: 'DRIVE', slew: 'SLEWRATE' }, 'nextpnr'],
    cst: ['IO_LOC', { iostandard: 'IO_TYPE', drive: 'DRIVE' }, 'nextpnr'],
    ccf: ['NET', { drive: 'DRIVE', slew: 'SLEW' }, 'nextpnr'],
    xdc: ['get_ports', { iostandard: 'IOSTANDARD', drive: 'DRIVE', slew: 'SLEW' }, 'model'],
    qsf: ['set_location_assignment', { iostandard: 'IO_STANDARD' }, 'model'],
    pdc: ['ldc_set_location', { iostandard: 'IO_TYPE', drive: 'DRIVE', slew: 'SLEWRATE' }, 'nextpnr'],
  });
});

test('#6070 the tool descriptors\' constraints: the registry\'s format, extension and label', () => {
  const tools = Object.values(TOOLS).filter(t => t && typeof t === 'object' && t.constraints);
  assert.ok(tools.length >= 10, `${tools.length} tools`);
  for (const t of tools) {
    const f = constraintsFormat(t.constraints.format);
    assert.deepEqual(t.constraints, { format: f.id, ext: f.ext, label: f.label }, t.id);
  }
  assert.deepEqual([TOOLS.SILINX, TOOLS.SILINX_ICE40, TOOLS.SILINX_ECP5, TOOLS.SILINX_GOWIN, TOOLS.SILINX_GATEMATE, TOOLS.SILINX_XC7, TOOLS.SILINX_MISTRAL, TOOLS.SILINX_NEXUS].map(t => t.constraints.format),
    ['ucf', 'pcf', 'lpf', 'cst', 'ccf', 'xdc', 'qsf', 'pdc']);
});
