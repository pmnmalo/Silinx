// The simulated boards (#1830, scripts/rig/simulated.mjs), never a real one: listed with their serial numbers and ports, an
// ESP32 programmed by Program All and answering on its port through the server's own serial session, another of its kind
// left as it was, one that is absent not listed; the boards and the faults there are.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, POSIX_ONLY } from './server-helpers.js';
import { simulatedRig } from '../scripts/rig/simulated.mjs';

let tmp, sim;
before(async () => {
  tmp = await scratchEnv('silinx-simulated-');
  if (POSIX_ONLY) return;
  sim = simulatedRig(path.join(tmp, 'sim'), [{ id: 'esp-1', board: 'esp32-devkitc' }, { id: 'esp-2', board: 'esp32-devkitc' }, { id: 'gone', board: 'arduino-uno', fault: 'absent' }, { id: 'fpga', board: 'basys2' }]);
  Object.assign(process.env, sim.env);
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#1830 the simulated boards: only those whose programmer is simulated too; their faults', { skip: POSIX_ONLY }, () => {
  assert.throws(() => simulatedRig(path.join(tmp, 'no'), [{ id: 'n', board: 'nucleo-f401re' }]), /^Error: n: no simulated nucleo-f401re \(arduino-uno, /);
  assert.throws(() => simulatedRig(path.join(tmp, 'no'), [{ id: 'u', board: 'arduino-uno', fault: 'late' }]), { message: 'u: no fault \'late\' (wrong, silent, absent, hang)' });
});

test('#1830 the simulated boards listed as the server lists the real ones: a serial number each, a processor board\'s port', { skip: POSIX_ONLY }, async () => {
  const { listUsbDevices } = await import('../server/usb-devices.js');
  assert.deepEqual((await listUsbDevices()).map((d) => [d.serial, d.port ?? null, d.adept ?? null]).sort(),
    [['SIMULATED1', '/dev/simulated-esp-1', null], ['SIMULATED2', '/dev/simulated-esp-2', null], ['SIMULATED4', null, 0]]);
});

test('#1830 a simulated ESP32 programmed by Program All, then answering on its port as its program does; the other one not written', { skip: POSIX_ONLY, timeout: 180000 }, async () => {
  const P = await import('../server/projects.js');
  const { getJob } = await import('../server/jobs.js');
  const { startSystemProgram } = await import('../server/bench-program.js');
  const { serialSession } = await import('../server/serial-monitor.js');
  const pj = await P.createProject({ name: 'echo', template: 'uart-esp32' });
  const job = await startSystemProgram(pj.name, { node: 'esp32', chosen: { esp32: 'SIMULATED2' } });
  while (getJob(job.id).status === 'running') await new Promise((r) => setTimeout(r, 50));
  assert.equal(getJob(job.id).status, 'ok', job.lines.join('\n'));
  assert.deepEqual(job.lines.filter((l) => /^(WARNING|ERROR)/.test(l)).map((l) => l.replace(/by hand: .*/, 'by hand')), ['WARNING: esp32: its board chosen by hand']);
  const s = await serialSession({ port: '/dev/simulated-esp-2', link: { baud: 115200 }, send: [...Buffer.from('Hi\n')], listenMs: 25000, until: (bytes) => bytes.length >= 3 });
  assert.equal(s.bytes.map((b) => String.fromCharCode(b.byte)).join(''), 'Hi\n');
  assert.equal(sim.read('esp-1').files, undefined);
});
