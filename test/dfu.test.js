// The OrangeCrab's DFU bootloader driven over WebUSB (#6639, core/dfu.js), against a simulated DFU device: the .bit in blocks of
// the device's transfer size, each polled to dfuDNLOAD-IDLE, the zero-length block and the manifestation; the transfer size
// read from the functional descriptor (or the default); a device left in dfuERROR cleared, one mid-download aborted; a
// refused block; a device that resets at the end; no DFU interface (the board not in its bootloader).
import test from 'node:test';
import assert from 'node:assert/strict';
import { programDfu, dfuTransferSize } from '../core/dfu.js';
import { DFU_FILTERS } from '../core/usb-program.js';
import { dfuBoard } from './fixtures/dfu-sim.js';

const data = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 7) & 0xff);
const join = (blocks) => Uint8Array.from(blocks.flatMap(b => [...b]));
const opts = (lines) => ({ log: l => lines.push(l), wait: async () => {} });

test('the OrangeCrab\'s bootloader: its USB', () => {
  assert.deepEqual(DFU_FILTERS, [{ vendorId: 0x1209, productId: 0x5af0 }]);
});

test('the transfer size from a configuration\'s DFU functional descriptor; none: null', () => {
  assert.equal(dfuTransferSize(Uint8Array.from([9, 2, 27, 0, 1, 1, 0, 0x80, 50, 9, 4, 0, 0, 0, 0xfe, 1, 2, 0, 9, 0x21, 0x0d, 0xff, 0, 0x00, 0x04, 0x10, 0x01])), 1024);
  assert.equal(dfuTransferSize(Uint8Array.from([9, 2, 18, 0, 1, 1, 0, 0x80, 50, 9, 4, 0, 0, 0, 0xfe, 1, 2, 0])), null);
  assert.equal(dfuTransferSize(new Uint8Array(0)), null);
});

test('a .bit downloaded in blocks of 4096, each polled until dfuDNLOAD-IDLE, then the end and the manifestation', async () => {
  const { usb, st } = dfuBoard({ busy: 2 }), lines = [], bit = data(10000);
  assert.deepEqual(await programDfu(usb, bit, opts(lines)), { bytes: 10000, blocks: 3 });
  assert.deepEqual(join(st.blocks), bit);
  assert.deepEqual(st.blocks.map(b => b.length), [4096, 4096, 1808]);
  assert.deepEqual(st.requests.filter(r => r.startsWith('DNLOAD')), ['DNLOAD 0 4096', 'DNLOAD 1 4096', 'DNLOAD 2 1808', 'DNLOAD 3 0']);
  assert.equal(st.requests.filter(r => r === 'GETSTATUS').length, 1 + 3 * 3 + 2);
  assert.equal(st.manifested, true);
  assert.deepEqual([st.claimed, st.closed], [null, true]);
  assert.deepEqual(lines, ['DFU download: 10000 bytes in 3 blocks of 4096', 'DFU download done: the board boots its new bitstream']);
});

test('the transfer size the device says; none said: 4096', async () => {
  const a = dfuBoard({ transferSize: 1024 });
  assert.deepEqual(await programDfu(a.usb, data(3000), opts([])), { bytes: 3000, blocks: 3 });
  const b = dfuBoard({ descriptor: false });
  assert.deepEqual(await programDfu(b.usb, data(5000), opts([])), { bytes: 5000, blocks: 2 });
});

test('a device left in dfuERROR cleared, one mid-download aborted; a device that resets at the end: done', async () => {
  const e = dfuBoard({ startState: 10 });
  await programDfu(e.usb, data(100), opts([]));
  assert.equal(e.st.requests[1], 'CLRSTATUS');
  const m = dfuBoard({ startState: 5 });
  await programDfu(m.usb, data(100), opts([]));
  assert.equal(m.st.requests[1], 'ABORT');
  const r = dfuBoard({ resetOnManifest: true });
  assert.deepEqual(await programDfu(r.usb, data(100), opts([])), { bytes: 100, blocks: 1 });
  assert.equal(r.st.manifested, true);
});

test('a refused block: an error, the interface released; no DFU interface: the bootloader asked for', async () => {
  const { usb, st } = dfuBoard({ refuseBlock: 1 });
  await assert.rejects(programDfu(usb, data(9000), opts([])), /^Error: DFU USB: block 1 refused \(status 10, state dfuERROR\)$/);
  assert.deepEqual([st.claimed, st.closed], [null, true]);
  const none = dfuBoard();
  none.usb.selectConfiguration = async () => { none.usb.configuration = { interfaces: [{ interfaceNumber: 0, alternates: [{ alternateSetting: 0, interfaceClass: 0xff, interfaceSubclass: 0 }] }] }; };
  await assert.rejects(programDfu(none.usb, data(10), opts([])), /^Error: DFU USB: no DFU interface: is the board in its bootloader\? \(hold its button while plugging it in\)$/);
});
