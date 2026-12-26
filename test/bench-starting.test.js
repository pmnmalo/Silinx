// A node still starting when a run ends (#8606): a Pico's CircuitPython boots in about 270 ms, past Simulate Bench's 100 ms
// by default, and a run that ended before said nothing. Its engine says it (core/bench-sim-rp2040.js starting(): its
// firmware and the time it boots in, measured), the run's report says it (core/bench-run.js systemReport: a line and
// `starting`), with a length to run (startingText), in Portuguese too (web/js/i18n-bench.js); a node that has started,
// nothing. The firmware's files from the tests' shared folder (SILINX_RP2040_CACHE: downloaded once).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { loadRp2040 } from '../core/bench-sim-rp2040.js';
import { prepareSystem, systemReport, startingText } from '../core/bench-run.js';
import { engineOf } from '../core/bench-contract.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/rp2040-firmware.js'); await loadRp2040(['micropython', 'circuitpython']); });

const SYS = (runtime, board = 'pico') => ({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'pico', kind: 'mcu', board, lang: 'micropython', ...(runtime ? { runtime } : {}), firmware: runtime === 'circuitpython' ? 'pico/code.py' : 'pico/main.py', interfaces: [{ name: 'UART0', kind: 'uart', baud: 9600, frame: '8N1' }] },
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] }],
links: [{ id: 'serial', kind: 'uart', a: 'pico.UART0', b: 'term.serial' }] });
const PY = 'from busio import UART\nimport board, time\nu = UART(board.GP0, board.GP1, baudrate=9600)\nu.write(b"Hi")\nprint("sent")\ntime.sleep(1)\n';
const MP = 'from machine import UART, Pin\nu = UART(0, 9600, tx=Pin(0), rx=Pin(1))\nu.write(b"Hi")\nprint("sent")\n';
async function prepared(runtime, py, board) {
  const r = await prepareSystem(SYS(runtime, board), { firmware: async () => py, nodeFiles: async () => [] });
  assert.ok(!r.error, r.error);
  return r;
}
const TEXT = 'pico was still starting when the run ended at 100 ms (its CircuitPython firmware boots in about 270 ms): run it for 400 ms or more';

test('#8606 startingText: the node, the run\'s end, its firmware\'s boot time to 10 ms, a length to run in hundreds of ms past it', () => {
  assert.equal(startingText('pico', { firmware: 'CircuitPython', ms: 266 }, 100e9), TEXT);
  assert.equal(startingText('p2', { firmware: 'CircuitPython', ms: 282 }, 250e9), 'p2 was still starting when the run ended at 250 ms (its CircuitPython firmware boots in about 280 ms): run it for 400 ms or more');
  // (a boot time on a hundred: 100 ms more all the same)
  assert.equal(startingText('m', { firmware: 'MicroPython', ms: 300 }, 1e9), 'm was still starting when the run ended at 1 ms (its MicroPython firmware boots in about 300 ms): run it for 400 ms or more');
  // (an engine with no boot time measured)
  assert.equal(startingText('x', { firmware: 'X', ms: null }, 2e12), 'x was still starting when the run ended at 2 s: run it for longer');
});

test('#8606 regression: a Pico on CircuitPython run 100 ms: still starting, said by its engine and the report (a line, `starting`); at 400 ms started, its bytes sent, nothing said', async () => {
  const r = await prepared('circuitpython', PY);
  r.sim.run(100e9);
  const pico = engineOf(r.sim.nodes.get('pico'));
  assert.deepEqual(pico.starting(), { firmware: 'CircuitPython', ms: 266 });
  let rep = systemReport(r);
  assert.deepEqual(rep.starting, [{ node: 'pico', firmware: 'CircuitPython', boot_ms: 266, text: TEXT }]);
  assert.deepEqual(rep.lines, ['Simulate Bench: 100 ms simulated.', 'serial_pico (pico.GP0 → term.rx, 9600 8N1): 0 byte(s)', 'serial_term (term.tx → pico.GP1, 9600 8N1): 0 byte(s)', 'terminal pico.repl: ""', 'terminal term: ""', TEXT]);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  r.sim.run(400e9);
  rep = systemReport(r);
  assert.equal(pico.starting(), null);
  assert.deepEqual([rep.starting, rep.terminals.term, rep.lines.some(l => /still starting/.test(l))], [[], 'Hi', false]);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
});

test('#8606 a Pico on MicroPython boots in about 14 ms: still starting at 5 ms, started at 100 ms', async () => {
  const r = await prepared(null, MP);
  r.sim.run(5e9);
  assert.deepEqual(systemReport(r).starting.map(({ text, ...x }) => x), [{ node: 'pico', firmware: 'MicroPython', boot_ms: 14 }]);
  r.sim.run(100e9);
  const rep = systemReport(r);
  assert.deepEqual([rep.starting, rep.terminals.term], [[], 'Hi']);
});

test('#8606 the line in Portuguese, its run\'s name too', async () => {
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
  const { lateDictionaries, t } = await import('../web/js/i18n.js');
  await lateDictionaries;
  assert.equal(t(`Simulate Bench: ${TEXT}`), 'Simular a Bancada: pico ainda estava a arrancar quando a simulação terminou aos 100 ms (o seu firmware CircuitPython arranca em cerca de 270 ms): simule durante 400 ms ou mais');
  assert.equal(t('Simulate Device pico: pico was still starting when the run ended at 1 s: run it for longer'), 'Simular Dispositivo pico: pico ainda estava a arrancar quando a simulação terminou aos 1 s: simule durante mais tempo');
});

test('#8606 a Pico 2 on CircuitPython, its emulator\'s boot time (about 280 ms): still starting at 100 ms, started at 400 ms', { timeout: 300000 }, async () => {
  const r = await prepared('circuitpython', PY, 'pico2');
  r.sim.run(100e9);
  assert.deepEqual(systemReport(r).starting.map(({ text, ...x }) => x), [{ node: 'pico', firmware: 'CircuitPython', boot_ms: 282 }]);
  r.sim.run(400e9);
  assert.deepEqual(systemReport(r).starting, []);
});
