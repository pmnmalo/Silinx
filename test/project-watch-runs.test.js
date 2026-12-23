// #10113 The server's own writes of its runs, told to no page as another program's: a version kept, Implement for real
// (blinky-fpga on the Basys2), an Arduino's firmware and Build of every device (a stand-in for arduino-cli), a Zynq's PS
// program compiled and run (stand-ins for arm-none-eabi-gcc and OpenOCD), a Raspberry Pi Pico's C built, its .uf2 made by
// Program and taken away by the next build. Each asked by its route, as a page asks it, its project looked at all the
// while; a file another program writes during it told, and nothing else.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { scratchEnv, startApp, waitJob, writeConfig, ROOT } from './server-helpers.js';

const fixture = f => path.join(ROOT, 'test/fixtures', f);
const WIN = process.platform === 'win32' ? 'the stand-ins are scripts run by their #! line, not on Windows' : false;
let tmp, app, P, jobs;
before(async () => {
  tmp = await scratchEnv('silinx-watch-runs-');
  await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': fixture('arduino-cli-stub/arduino-cli'), 'arm-none-eabi-gcc': fixture('arm-gcc-stub/arm-none-eabi-gcc'), openocd: fixture('openocd-stub/openocd') } });
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  app = await startApp();
});
after(async () => { await app?.close(); await fs.rm(tmp, { recursive: true, force: true }); });

let n = 0;
/** The request `route` of the page A, and the job it starts, on the project `name`: what page A was told, the build's
 *  summary and marks aside (told by the run's end), is the file another program wrote meanwhile alone. */
async function asked(name, route, body = {}, { job = true } = {}) {
  const w = app.app.locals.watcher, seen = [], theirs = `theirs${++n}.txt`;
  const off = w.subscribe(name, ev => seen.push(...ev.changes.map(c => `${c.kind} ${c.path}`)), { client: 'A' });
  await w.check(name);
  let looking = true;
  const looks = (async () => { while (looking) { await w.check(name); await new Promise(r => setTimeout(r, 20)); } })();
  try {
    const r = await app.call('POST', `/projects/${name}/${route}`, body, { 'X-Silinx-Client': 'A' });
    assert.equal(r.status, 200, `${route}: ${JSON.stringify(r.body)}`);
    await fs.writeFile(path.join(P.projectDir(name), theirs), 'x');
    if (job) { const j = await waitJob(jobs, r.body.job, { timeoutMs: 400000 }); assert.equal(j.status, 'ok', `${route}: ${j.lines.join('\n')}`); }
  } finally { looking = false; await looks; }
  await w.check(name);
  await w.check(name);
  off();
  assert.deepEqual(seen.filter(x => !/ build\//.test(x)), [`created ${theirs}`], route);
}

test('#10113 a version kept, and Implement for real: the other program\'s file told, nothing of the server\'s', { timeout: 420000 }, async () => {
  await P.createProject({ name: 'fpga', template: 'blinky-fpga', board: 'basys2' });
  await asked('fpga', 'versions', { label: 'one' }, { job: false });
  await asked('fpga', 'implement', { steps: ['synth', 'translate', 'map', 'par', 'bitgen'] });
});

test('#10113 an Arduino\'s firmware, and Build of every device: nothing of the server\'s told', { skip: WIN, timeout: 420000 }, async () => {
  await P.createProject({ name: 'uno', template: 'uart-avr' });
  await asked('uno', 'firmware', { node: 'uno' });
  await P.writeFile('uno', 'uno/hello.ino', 'void setup() {}\nvoid loop() {}\n');
  await asked('uno', 'build', { node: '*' });
});

test('#10113 a Zynq\'s PS program compiled and run: nothing of the server\'s told', { skip: WIN }, async () => {
  await P.createProject({ name: 'zynq', template: 'empty', board: 'zybo-z7' });
  await P.writeFile('zynq', 'zybo_z7/ps/main.c', 'int main(void) { for (;;) { } }\n');
  await asked('zynq', 'ps');
  await asked('zynq', 'ps-run');
});

test('#10113 a Pico\'s C: its .hex, its .uf2 made by Program, then taken away by a build: nothing of the server\'s told', { timeout: 200000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); };
  await call('set_device_languages', { languages: { python: 'c' } });
  await call('new_project', { name: 'pico', board: 'pico' });
  await P.trustProject('pico');
  const uf2 = P.safeJoin(P.projectDir('pico'), 'pico/build/pico.uf2'), there = () => fs.stat(uf2).then(() => true, () => false);
  await asked('pico', 'firmware', { node: 'pico' });
  await asked('pico', 'program-system', { node: 'pico' });
  assert.equal(await there(), true);
  await asked('pico', 'firmware', { node: 'pico' });
  assert.equal(await there(), false);
});
