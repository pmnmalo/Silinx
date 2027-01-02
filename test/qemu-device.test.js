// A QEMU as a device of the bench's scheduler (#5501: server/qemu-device.js), with the small program that stands for QEMU
// (test/fake-qemu.mjs): its serial port cabled to a terminal's, both ways; stopped with the bench; a program that floods
// its serial port held back, nothing lost nor kept without end; its end said, the bench going on; ended with the bench. The
// bench's wall clock is the test's own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratchEnv, writeConfig, POSIX_ONLY } from './server-helpers.js';
import { SystemSim } from '../core/bench-sim.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { contractProblems } from '../core/bench-contract.js';
import { RealTimeClock, externalContract, ESP32_QEMU_FIDELITY } from '../core/bench-realtime.js';

const FAKE = fileURLToPath(new URL('./fake-qemu.mjs', import.meta.url));
const MS = 1e9, BAUD = 1e6;
// (a test that starts one: over in 30 s; every one started is ended after the tests, a failed one's too, whose process
// would keep this file's alive for ever)
const LIVE = { skip: POSIX_ONLY, timeout: 30000 }, nodes = [];
let tmp, P, D, log;
before(async () => {
  tmp = await scratchEnv('silinx-qemu-dev-');
  P = await import('../server/projects.js');
  D = await import('../server/qemu-device.js');
  log = path.join(tmp, 'qemu.log');
  await P.createProject({ name: 'q' });
  const flash = path.join(P.projectDir('q'), 'flash.bin');
  await fs.writeFile(flash, '');
  await fs.truncate(flash, 4 << 20);
});
after(async () => { for (const n of nodes) n.dispose(); await fs.rm(tmp, { recursive: true, force: true }); });

const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function until(fn, what) {
  for (let i = 0; i < 500; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 10)); }
  assert.fail(`never: ${what}`);
}
// a bench of a terminal and a fake QEMU of a mode; run(until): on by 1 ms of the bench's until it holds
async function bench(mode) {
  const bin = path.join(tmp, `qemu-${mode}`), q = s => `'${s.replaceAll('\'', '\'\\\'\'')}'`;
  await fs.writeFile(bin, `#!/bin/sh\nexec ${[process.execPath, FAKE, mode, '9.2.2 (esp_develop_9.2.2_20261109)', log].map(q).join(' ')} "$@"\n`, { mode: 0o755 });
  await writeConfig({ paths: { 'qemu-system-xtensa': bin } });
  let ms = 0;
  const clock = new RealTimeClock({ now: () => ms, wait: async d => { ms += d; await new Promise(r => setImmediate(r)); } });
  const channel = await D.qemuChannel({ project: 'q', machine: 'esp32', files: { flash: 'flash.bin' } });
  assert.equal(channel.version, '9.2.2');
  const node = externalContract({ baud: BAUD, volts: 3.3, clock, channel, fidelity: ESP32_QEMU_FIDELITY });
  if (mode === 'ok') await new Promise(r => setTimeout(r, 200));   // (its first bytes sent before the bench is built)
  channel.join(node.engine);
  nodes.push(node);
  const sim = new SystemSim(), pc = new TerminalNode({ baud: BAUD });
  sim.addNode('pc', pc);
  sim.addNode('esp', node);
  sim.link({ from: 'pc.tx', to: 'esp.rx', kind: 'uart', baud: BAUD });
  sim.link({ from: 'esp.tx', to: 'pc.rx', kind: 'uart', baud: BAUD });
  const { pid } = JSON.parse(await fs.readFile(log, 'utf8'));
  return { sim, pc, node, pid, clock, text: () => String.fromCharCode(...pc.received.map(b => b.byte)),
    run: (fn, what) => until(async () => { await sim.runAsync(sim.now + MS); return fn(); }, what) };
}

test('its console on the terminal, both ways, no warning; stopped with the bench and on again; ended with it', LIVE, async () => {
  const b = await bench('ok');
  assert.deepEqual(contractProblems(b.node), []);
  assert.deepEqual(b.node.ports.map(p => [p.name, p.dir, p.volts]), [['tx', 'out', 3.3], ['rx', 'in', 3.3]]);
  assert.equal(b.node.fidelity, ESP32_QEMU_FIDELITY);
  await b.run(() => b.text() === 'boot\n', 'its first bytes');
  b.pc.send([0x6f, 0x6b]);
  await b.run(() => b.text() === 'boot\nOK', 'its answer');
  b.node.engine.hold();   // (as the scheduler at a breakpoint)
  await b.run(() => true, 'on again');
  assert.deepEqual(b.sim.log, []);
  assert.deepEqual(b.clock.lag, { nowMs: 0, lostMs: 0, maxMs: 0 });
  b.node.dispose();
  await until(() => !alive(b.pid), 'its QEMU ended with the bench');
});

// ('early': its flood read before its answer that it runs, as Linux's larger socket buffers let it be)
for (const mode of ['flood', 'early']) test(`a program that floods its serial port: held back, what is kept bounded, nothing lost (${mode})`, LIVE, async () => {
  const b = await bench(mode), sent = async () => Number(await fs.readFile(`${log}.sent`, 'utf8').catch(() => 0));
  // (the bench not run: its program stops once the buffers are full)
  let last = -1;
  await until(async () => { const n = await sent(); await new Promise(r => setTimeout(r, 50)); const same = n > 0 && n === last; last = n; return same; }, 'its program held back');
  const most = () => assert.ok(b.node.engine.waiting <= 4096 + 65536, `${b.node.engine.waiting} bytes kept`);
  most();
  assert.ok(last < 1 << 23, `${last} bytes sent`);
  await b.run(() => { most(); return b.pc.received.length > 300; }, 'its bytes at the cable\'s pace');
  assert.match(b.text(), /^boot\nx+$/);
  assert.deepEqual(b.sim.log, []);
  b.node.dispose();
  await until(() => !alive(b.pid), 'ended');
});

test('a machine that ends on its own: an error, the bench on; refused as startQemu refuses', LIVE, async () => {
  const b = await bench('off');
  await b.run(() => b.text() === 'boot\n', 'its first bytes');
  b.pc.send([1]);
  await b.run(() => b.sim.log.length, 'its end said');
  assert.deepEqual(b.sim.log.map(m => [m.node, m.kind, m.text]), [['esp', 'error', 'no longer connected: the machine shut down']]);
  assert.equal(b.sim.finished, null);
  await assert.rejects(D.qemuChannel({ project: 'q', machine: 'pc', files: {} }), { status: 400, message: 'no QEMU machine \'pc\' (esp32, esp32c3, zynq-7000)' });
});
