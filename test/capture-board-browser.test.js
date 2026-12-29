// The browser edition's logic analyzer capture of an FPGA of a bench of several devices (#11281, web/js/api-local.js): read from
// that device's own board, the one stored for it in this browser, under its new name once renamed; one whose board is asked for again
// (#11362: the names changed outside Silinx, as a pull does) never from the only board this browser may use, nor the project's
// serial number's: from the one chosen now. The browser's USB is a stand-in: two boards that say they were opened, and no more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { memStorage } from './fixtures/mem-storage.js';

registerHooks({ resolve: (s, c, next) => {
  if (s === 'silinx-examples') return { url: 'data:text/javascript,export default {}', shortCircuit: true };
  return next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c);
} });
globalThis.localStorage ??= memStorage();
let opened = [], choosers = 0, granted = ['AAA', 'BBB'], choice = null;
const board = (serialNumber) => ({ vendorId: 0x1443, productId: 0x0007, productName: 'Basys2', serialNumber, configuration: null, close: async () => {},
  open: async () => { opened.push(serialNumber); throw new Error(`the stand-in ${serialNumber}`); } });
const usb = { getDevices: async () => granted.map(board),
  requestDevice: async () => { choosers++; if (choice) return board(choice); throw Object.assign(new Error('No device selected.'), { name: 'NotFoundError' }); }, addEventListener() {} };
Object.defineProperty(globalThis, 'navigator', { value: { usb }, configurable: true });
const { api } = await import('../web/js/api-local.js');

const BENCH = 'bench.circ.json';
const part = (id, label, i, usbId) => ({ id, type: 'fpga-basys2', x: i * 300, y: 0, label, module: 'top', constraints: `${label}/top.ucf`, ...(usbId ? { usb: { serial: usbId } } : {}) });
const bench = (...parts) => api.writeFile('Pair', BENCH, JSON.stringify({ name: 'bench', parts, wires: [] }));
// a capture of the device `node`: { the boards opened, the browser's lists shown }
async function capture(node, more = {}) {
  opened = []; choosers = 0;
  const { job } = await api.capture('Pair', { spec: { family: 'spartan3e', probes: [] }, probes: [], top: 'top', clock: 'clk', node, board: 'basys2', ...more });
  let j = await api.job(job, 0);
  for (let k = 0; k < 400 && j.status === 'running'; k++) { await new Promise((r) => setTimeout(r, 5)); j = await api.job(job, 0); }
  assert.equal(j.status, 'error');
  return { opened: [...new Set(opened)], choosers };
}

test('#11281 its own board\'s, by the one stored for it; renamed, the same; asked for again, never one taken silently', async () => {
  await api.createProject({ name: 'Pair', start: 'multi' });
  await bench(part('N1', 'aa', 0), part('N2', 'bb', 1));
  await api.rememberBoard('Pair', 'aa', 'AAA');
  await api.rememberBoard('Pair', 'bb', 'BBB');
  assert.deepEqual([await capture('aa'), await capture('bb')], [{ opened: ['AAA'], choosers: 0 }, { opened: ['BBB'], choosers: 0 }]);
  // (renamed, and the other given its name)
  await bench(part('N1', 'left', 0), part('N2', 'aa', 1));
  assert.deepEqual(await api.boardSerials('Pair'), { serials: { left: 'AAA', aa: 'BBB' }, ask: [] });
  assert.deepEqual([await capture('left'), await capture('aa')], [{ opened: ['AAA'], choosers: 0 }, { opened: ['BBB'], choosers: 0 }]);
  // (the names exchanged outside Silinx: each one's kept with the other's part)
  const kept = JSON.parse(localStorage.getItem('silinx.boardSerials'));
  kept.Pair = { left: kept.Pair.aa, aa: kept.Pair.left };
  localStorage.setItem('silinx.boardSerials', JSON.stringify(kept));
  assert.deepEqual((await api.boardSerials('Pair')).ask.sort(), ['aa', 'left']);
  granted = ['BBB'];   // (the only one this browser may use)
  assert.deepEqual([await capture('left'), await capture('left', { serial: 'BBB' })], [{ opened: [], choosers: 1 }, { opened: [], choosers: 1 }]);
  // (chosen at the click, before the capture: that one; whether the click opened the list)
  choice = 'AAA';
  assert.equal(api.usbPick({ op: 'capture', ask: true }), true);
  assert.deepEqual(await capture('left'), { opened: ['AAA'], choosers: 0 });
});
