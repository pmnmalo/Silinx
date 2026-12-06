// A device deleted from the bench (#7570, core/device-remove.js, the maintainer's decision): its folder's sources out of
// silinx.json (an HDL file's entry, a drawing excluded), the Library's and another device's untouched; placed again, they
// come back; its top its folder's one root; the messages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceSources, removeDeviceSources, addDeviceSourcesBack, folderTop, removedText, addedBackText } from '../core/device-remove.js';

const TREE = ['bench.circ.json', 'fpga/uart.vhd', 'fpga/uart_rx.vhd', 'fpga/uart.ucf', 'fpga/fsm.fsm.json', 'fpga/notes.txt', 'lib/debounce.vhd', 'uno/hello.asm', 'uno/hello.hex', 'fpga2/top.v'];
const pj = () => ({ name: 'p', files: [{ path: 'fpga/uart.vhd', lang: 'vhdl', role: 'design' }, { path: 'fpga/uart_rx.vhd', lang: 'vhdl', role: 'design' }, { path: 'lib/debounce.vhd', lang: 'vhdl', role: 'design' }, { path: 'fpga2/top.v', lang: 'verilog', role: 'design' }], excluded: [] });

test('#7570 a device\'s sources: its folder\'s listed HDL and its drawings, not its other files, nor the Library\'s, nor another folder\'s', () => {
  assert.deepEqual(deviceSources(pj(), TREE, 'fpga'), ['fpga/uart.vhd', 'fpga/uart_rx.vhd', 'fpga/fsm.fsm.json']);
  assert.deepEqual(deviceSources(pj(), TREE, 'fpga2'), ['fpga2/top.v']);
  assert.deepEqual(deviceSources(pj(), TREE, 'uno'), []);
  // (a drawing excluded already: not the project's)
  assert.deepEqual(deviceSources({ ...pj(), excluded: ['fpga/fsm.fsm.json'] }, TREE, 'fpga'), ['fpga/uart.vhd', 'fpga/uart_rx.vhd']);
});

test('#7570 deleted: its sources out of the project (the drawing excluded), the others kept, the project given unchanged; placed again: back', () => {
  const p0 = pj(), r = removeDeviceSources(p0, TREE, ['fpga', 'uno']);
  assert.deepEqual(r.removed, [{ id: 'fpga', files: ['fpga/uart.vhd', 'fpga/uart_rx.vhd', 'fpga/fsm.fsm.json'] }]);
  assert.deepEqual(r.pj.files.map((f) => f.path), ['lib/debounce.vhd', 'fpga2/top.v']);
  assert.deepEqual(r.pj.excluded, ['fpga/fsm.fsm.json']);
  assert.deepEqual(p0, pj(), 'the project given unchanged');
  const b = addDeviceSourcesBack(r.pj, TREE, 'fpga');
  assert.deepEqual(b.files, ['fpga/uart.vhd', 'fpga/uart_rx.vhd', 'fpga/fsm.fsm.json']);
  assert.deepEqual([b.pj.files.map((f) => f.path).sort(), b.pj.excluded], [[...p0.files.map((f) => f.path)].sort(), []]);
  // (nothing out of the project: nothing back)
  assert.deepEqual(addDeviceSourcesBack(pj(), TREE, 'fpga').files, []);
});

test('#7570 its top found again: its folder\'s one root, none when several or none', () => {
  const file = { uart: 'fpga/uart.vhd', top: 'fpga2/top.v', other: 'fpga/other.vhd', lone: 'src/lone.vhd' };
  assert.equal(folderTop(['uart', 'top', 'lone'], (m) => file[m], 'fpga'), 'uart');
  assert.equal(folderTop(['uart', 'other'], (m) => file[m], 'fpga'), null);
  assert.equal(folderTop(['top'], (m) => file[m], 'fpga'), null);
});

test('#7570 the messages', () => {
  assert.equal(removedText({ id: 'fpga', files: ['fpga/uart.vhd'] }), 'fpga: its sources fpga/uart.vhd leave the project; its folder fpga/ stays on the disk and in the Files view (Add to Project, or a device named fpga placed again, brings them back)');
  assert.equal(addedBackText('fpga', ['fpga/uart.vhd'], 'uart'), 'fpga: its folder\'s sources fpga/uart.vhd back in the project, uart its top module');
  assert.equal(addedBackText('fpga', ['fpga/uart.vhd'], null), 'fpga: its folder\'s sources fpga/uart.vhd back in the project');
});
