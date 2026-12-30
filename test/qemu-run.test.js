// A bench device's QEMU on the local server (#5501: server/qemu-find.js, qemu-machines.js, qemu-qmp.js, qemu-run.js,
// qemu-guard.js), with a small program that speaks QEMU's protocol in its place (test/fake-qemu.mjs; no QEMU is installed
// nor needed): one that answers, one missing, one that exits, one that hangs, one that ends on its own; its arguments, its
// trust, its files' folders, its end with the server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { scratchEnv, writeConfig, POSIX_ONLY } from './server-helpers.js';
import { QEMU_MACHINES, optionPath, qemuArgs } from '../server/qemu-machines.js';
import { Qmp } from '../server/qemu-qmp.js';

const FAKE = fileURLToPath(new URL('./fake-qemu.mjs', import.meta.url));
const ESP = '9.2.2 (esp_develop_9.2.2_20261109)';
// (a test that starts one: over in 30 s; every one started is ended after the tests, a failed one's too, whose process
// would keep this file's alive for ever)
const LIVE = { skip: POSIX_ONLY, timeout: 30000 }, runs = [];
let tmp, P, R, F, log, images;
const flash = 'esp/flash.bin';

before(async () => {
  tmp = await scratchEnv('silinx-qemu-');
  P = await import('../server/projects.js');
  R = await import('../server/qemu-run.js');
  F = await import('../server/qemu-find.js');
  log = path.join(tmp, 'qemu.log');
  images = path.join(tmp, 'images');
  await fs.mkdir(images);
  await P.createProject({ name: 'q' });
  await fs.mkdir(path.join(P.projectDir('q'), 'esp'), { recursive: true });
  for (const f of [path.join(P.projectDir('q'), flash), path.join(images, 'big, one.bin')]) { await fs.writeFile(f, ''); await fs.truncate(f, 4 << 20); }
});
after(async () => { await Promise.all(runs.map(r => r.stop())); await fs.rm(tmp, { recursive: true, force: true }); });

// a fake QEMU of a mode as the user's qemu-system-xtensa, config.json's
const q = s => `'${s.replaceAll('\'', '\'\\\'\'')}'`;
async function fake(mode, { version = ESP, qemu = undefined } = {}) {
  const bin = path.join(tmp, `qemu-${mode}`);
  await fs.writeFile(bin, `#!/bin/sh\nexec ${[process.execPath, FAKE, mode, version, log].map(q).join(' ')} "$@"\n`, { mode: 0o755 });
  await fs.rm(log, { force: true });
  await writeConfig({ paths: { 'qemu-system-xtensa': bin }, ...(qemu ? { qemu } : {}) });
  return bin;
}
const started = async () => JSON.parse(await fs.readFile(log, 'utf8'));
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function until(fn, what) {
  for (let i = 0; i < 500; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 10)); }
  assert.fail(`never: ${what}`);
}
const start = async (o = {}) => { const r = await R.startQemu({ project: 'q', machine: 'esp32', files: { flash }, ...o }); runs.push(r); return r; };

test('the arguments: Silinx\'s table\'s alone, stopped at the start, no network, the images not written, a path\'s commas doubled', () => {
  assert.equal(optionPath('/a,b/c'), '/a,,b/c');
  const common = ['-nodefaults', '-no-user-config', '-display', 'none', '-nic', 'none', '-snapshot', '-S', '-chardev', 'stdio,id=qmp,signal=off', '-mon', 'chardev=qmp,mode=control'];
  assert.deepEqual(qemuArgs('esp32', { flash: '/p/a,b.bin' }, '/t/uart'),
    [...common, '-chardev', 'socket,id=uart,path=/t/uart,server=off', '-serial', 'chardev:uart', '-machine', 'esp32', '-drive', 'file=/p/a,,b.bin,if=mtd,format=raw']);
  assert.deepEqual(qemuArgs('esp32c3', { flash: '/p/c3.bin' }, '/t/uart'),
    [...common, '-chardev', 'socket,id=uart,path=/t/uart,server=off', '-serial', 'chardev:uart', '-machine', 'esp32c3', '-drive', 'file=/p/c3.bin,if=mtd,format=raw']);
  // (a kernel's path an argument of its own: as it is; the console Linux's ttyPS0, the second UART)
  assert.deepEqual(qemuArgs('zynq-7000', { kernel: '/p/u,I', dtb: '/p/z.dtb', sd: '/p/s,d.img' }, '/t/uart'),
    [...common, '-chardev', 'socket,id=uart,path=/t/uart,server=off', '-serial', 'null', '-serial', 'chardev:uart', '-machine', 'xilinx-zynq-a9', '-m', '1G',
      '-kernel', '/p/u,I', '-dtb', '/p/z.dtb', '-append', 'console=ttyPS0,115200 root=/dev/mmcblk0p2 rw rootwait', '-drive', 'file=/p/s,,d.img,if=sd,format=raw']);
  assert.throws(() => qemuArgs('pc', {}, '/t/uart'), { message: 'no QEMU machine \'pc\' (esp32, esp32c3, zynq-7000)' });
  assert.equal(QEMU_MACHINES['zynq-7000'].files.sd.sizeProblem(128 << 20), null);
  assert.equal(QEMU_MACHINES['zynq-7000'].files.sd.sizeProblem(100), 'an SD card image whose size is a power of two (qemu-img resize)');
});

test('QMP: a refusal\'s text, an answer that does not come, what is no message, a message without end', { timeout: 30000 }, async () => {
  const open = (o = {}) => { const out = new PassThrough(), into = new PassThrough(), events = []; const m = new Qmp(out, into, { onEvent: e => events.push(e), timeoutMs: 40, ...o }); return { out, into, m, events }; };
  let a = open();
  a.into.on('data', d => { const c = JSON.parse(d); a.out.write(c.execute === 'qmp_capabilities' ? `{"return":{},"id":${c.id}}\r\n` : c.execute === 'cont' ? `{"error":{"class":"GenericError","desc":"no"},"id":${c.id}}\r\n` : ''); });
  a.out.write('{"QMP":{"version":{"qemu":{"major":9,');   // (a message in two pieces)
  a.out.write('"minor":2,"micro":2}}}}\r\n{"event":"STOP"}\r\n');
  await a.m.start();
  assert.equal(a.m.version, '9.2.2');
  assert.deepEqual(a.events, [{ event: 'STOP', data: {} }]);
  await assert.rejects(a.m.execute('cont'), { message: 'QEMU refused cont: no' });
  await assert.rejects(a.m.execute('stop'), { message: 'QEMU did not answer stop in 0.04 s' });
  a.out.end();
  await until(() => a.m.failed, 'its end seen');
  await assert.rejects(a.m.execute('stop'), { message: 'QEMU\'s monitor closed' });
  a = open(); a.out.write('hello\n');
  await assert.rejects(a.m.start(), { message: 'QEMU\'s monitor sent what is no message: hello' });
  a = open(); a.out.write('x'.repeat((1 << 20) + 1));
  await assert.rejects(a.m.start(), { message: 'QEMU\'s monitor sent a message without end' });
  await assert.rejects(open().m.start(), { message: 'QEMU\'s monitor said nothing in 0.04 s' });
});

test('on Windows: refused, said', { timeout: 30000 }, async () => {
  await assert.rejects(start({ platform: 'win32' }), { status: 400, message: 'a QEMU device runs on macOS and Linux only for now: its serial port is a Unix socket' });
});

test('found: config.json\'s, Espressif\'s in its tools\' folder (the newest), one that is not Espressif\'s, one missing', LIVE, async () => {
  const m = QEMU_MACHINES.esp32, install = 'Espressif\'s QEMU: idf_tools.py install qemu-xtensa';
  const bin = await fake('ok');
  assert.deepEqual(await F.findQemu(m), { available: true, path: bin, version: '9.2.2', reason: 'qemu-system-xtensa 9.2.2, Espressif\'s' });
  // (#11695: a release from before its interrupts' correction found too, said; one whose text has no release not judged)
  await fake('ok', { version: '9.2.2 (esp_develop_9.2.2_20260417)' });
  assert.deepEqual(await F.findQemu(m), { available: true, path: bin, version: '9.2.2', old: '20260417', reason: 'qemu-system-xtensa 9.2.2, Espressif\'s' });
  await fake('ok', { version: '10.0.0 (esp_develop_10.0.0_20270115)' });
  assert.equal((await F.findQemu(m)).old, undefined);
  await fake('ok', { version: '9.2.2 (esp-develop-g1a2b3c)' });
  assert.equal((await F.findQemu(m)).old, undefined);
  await fake('ok', { version: '11.2.0' });
  assert.deepEqual(await F.findQemu(m), { available: false, path: null, version: null, reason: `qemu-system-xtensa 11.2.0 found (${bin}) is not Espressif's: it has no ESP32 (install ${install})` });
  assert.equal((await F.findQemu(m, { cfg: { paths: { 'qemu-system-xtensa': 'qemu-ok' } } })).reason, 'qemu-system-xtensa: config.json\'s path (paths["qemu-system-xtensa"]) is no program\'s absolute path');
  await fake('ok');
  const idf = path.join(tmp, 'idf');
  for (const v of ['esp_develop_9.2.2_20260417', 'esp_develop_10.0.0_20261109']) {
    const dir = path.join(idf, 'tools', 'qemu-xtensa', v, 'qemu', 'bin');
    await fs.mkdir(dir, { recursive: true });
    await fs.copyFile(bin, path.join(dir, 'qemu-system-xtensa'));
  }
  assert.equal((await F.findQemu(m, { cfg: {}, env: { IDF_TOOLS_PATH: idf } })).path, path.join(idf, 'tools', 'qemu-xtensa', 'esp_develop_10.0.0_20261109', 'qemu', 'bin', 'qemu-system-xtensa'));
  // the ESP32-C3's is a program of its own, without that fault: found by its name, no release said old
  const c3 = QEMU_MACHINES.esp32c3, old = path.join(tmp, 'c3-old');
  await fake('ok', { version: '9.2.2 (esp_develop_9.2.2_20260417)' });
  await fs.copyFile(bin, old);
  await fs.chmod(old, 0o755);
  assert.deepEqual(await F.findQemu(c3, { cfg: { paths: { 'qemu-system-riscv32': old } } }), { available: true, path: old, version: '9.2.2', reason: 'qemu-system-riscv32 9.2.2, Espressif\'s' });
  await fake('ok');
  assert.deepEqual(await F.findQemu({ program: 'qemu-system-none' }, { cfg: {} }), { available: false, path: null, version: null, reason: 'qemu-system-none not found (install QEMU from qemu.org/download)' });
});

test('one that answers: its first bytes not lost, bytes both ways, paused and resumed, stopped, nothing of it left', LIVE, async () => {
  await fake('ok');
  process.env.SILINX_SECRET_FOR_TEST = 'x';
  let text = '';
  const run = await start({ onBytes: b => { text += Buffer.from(b); } });
  delete process.env.SILINX_SECRET_FOR_TEST;
  const { pid, args, env } = await started();
  assert.equal(run.version, '9.2.2');
  await until(() => text === 'boot\n', 'its first bytes');
  run.write([0x6f, 0x6b]);
  await until(() => text === 'boot\nOK', 'its answer');
  assert.equal(await run.status(), 'running');
  await run.pause();
  assert.equal(await run.status(), 'paused');
  await run.resume();
  assert.equal(await run.status(), 'running');
  // (its arguments the table's, its environment none of Silinx's own, its socket in a folder of the user's alone)
  const socket = /path=(.*),server=off$/.exec(args.find(a => a.startsWith('socket,id=uart')))[1], dir = path.dirname(socket);
  assert.deepEqual(args, qemuArgs('esp32', { flash: await fs.realpath(path.join(P.projectDir('q'), flash)) }, socket));
  assert.deepEqual(env.filter(k => /SILINX/.test(k)), []);
  assert.equal((await fs.stat(dir)).mode & 0o777, 0o700);
  assert.deepEqual(await run.stop(), { why: 'stopped', asked: true });
  assert.equal(alive(pid), false);
  await assert.rejects(fs.stat(dir), { code: 'ENOENT' });
  run.write([1]);   // (after its end: nothing, no error)
});

test('one that exits at once, that hangs, that joins no serial port, that speaks another protocol: each said, its process gone', LIVE, async () => {
  for (const [mode, message] of [
    ['exit', 'ESP32 (Espressif\'s QEMU): QEMU ended (exit code 1): qemu: could not load the image'],
    ['hang', 'ESP32 (Espressif\'s QEMU): QEMU\'s monitor said nothing in 1.5 s'],
    ['mute', 'ESP32 (Espressif\'s QEMU): QEMU did not open its serial port in 1.5 s'],
    ['garbage', 'ESP32 (Espressif\'s QEMU): QEMU\'s monitor sent what is no message: hello'],
  ]) {
    await fake(mode);
    await assert.rejects(start({ startMs: 1500 }), { message }, mode);
    assert.equal(alive((await started()).pid), false, mode);
  }
});

test('one that ends on its own: why, not asked; one that never answers quit: killed', LIVE, async () => {
  await fake('crash');
  let run = await start();
  run.write([1, 2]);
  assert.deepEqual(await run.ended, { why: 'QEMU ended (exit code 3): qemu: internal error', asked: false });
  await fake('off');
  run = await start();
  run.write([1]);
  assert.deepEqual(await run.ended, { why: 'the machine shut down', asked: false });
  await fake('deaf');
  run = await start({ stopMs: 100 });
  const { pid } = await started();
  assert.deepEqual(await run.stop(), { why: 'stopped', asked: true });
  assert.equal(alive(pid), false);
});

test('the server killed (SIGKILL, no code of it run): its QEMU ends too', LIVE, async () => {
  await fake('ok');
  const code = `const { startQemu } = await import(${JSON.stringify(new URL('../server/qemu-run.js', import.meta.url).href)}); await startQemu({ project: 'q', machine: 'esp32', files: { flash: '${flash}' } }); console.log('started');`;
  const server = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, fail) => { server.stdout.once('data', ok); server.once('exit', c => fail(new Error(`ended (${c})`))); });
  const { pid } = await started();
  assert.equal(alive(pid), true);
  server.kill('SIGKILL');
  await until(() => !alive(pid), 'QEMU ended with its server');
});

test('refused before anything starts: an untrusted project, a file out of its folders, hidden, missing, of a wrong size, a machine or a file not in the table', LIVE, async () => {
  await fake('ok');
  const dir = P.projectDir('q'), size = n => async f => { await fs.writeFile(f, ''); await fs.truncate(f, n); };
  await size(4 << 20)(path.join(tmp, 'outside.bin'));
  await fs.symlink(path.join(tmp, 'outside.bin'), path.join(dir, 'esp', 'link.bin'));
  await size(4 << 20)(path.join(dir, '.hidden.bin'));
  await size(1000)(path.join(dir, 'esp', 'small.bin'));
  const outside = f => `flash image ${f}: not a file of the project`;
  for (const [o, message] of [
    [{ files: { flash: '../../outside.bin' } }, outside('../../outside.bin')],
    [{ files: { flash: 'esp/link.bin' } }, outside('esp/link.bin')],
    [{ files: { flash: '.hidden.bin' } }, outside('.hidden.bin')],
    [{ files: { flash: 'esp' } }, 'flash image esp: no such file'],
    [{ files: { flash: 'esp/none.bin' } }, 'flash image esp/none.bin: no such file'],
    [{ files: { flash: 'esp/small.bin' } }, 'flash image esp/small.bin: ESP32 (Espressif\'s QEMU) takes a flash image of 2, 4, 8 or 16 MB (esptool.py merge_bin --fill-flash-size), not one of 1000 bytes'],
    [{ files: {} }, 'ESP32 (Espressif\'s QEMU) needs its flash image'],
    [{ files: { flash, args: '-nic user' } }, 'ESP32 (Espressif\'s QEMU) takes no \'args\' file (flash)'],
    [{ files: { flash: path.join(tmp, 'outside.bin') } }, `flash image ${path.join(tmp, 'outside.bin')}: a file out of the project needs the folder of your images, qemu.images in config.json`],
    [{ machine: 'constructor' }, 'no QEMU machine \'constructor\' (esp32, esp32c3, zynq-7000)'],
  ]) await assert.rejects(start(o), { status: 400, message });
  await P.createProject({ name: 'outside' });
  await P.updateProject('outside', pj => ({ ...pj, trusted: false, madeBy: 'mcp' }));
  await assert.rejects(start({ project: 'outside' }), { status: 403, message: 'project \'outside\' was made through the MCP server (by an assistant): QEMU runs only once you trust it (Trust Project, in the console when the project opens)' });
  await assert.rejects(fs.stat(log), { code: 'ENOENT' });   // (never started)
});

test('an image of the folder the user chose (config.json\'s qemu.images, never the API\'s), and none beside it', LIVE, async () => {
  await fake('ok', { qemu: { images } });
  const file = path.join(images, 'big, one.bin');
  const run = await start({ files: { flash: file } });
  assert.ok((await started()).args.includes(`file=${optionPath(await fs.realpath(file))},if=mtd,format=raw`));
  await run.stop();
  const beside = path.join(tmp, 'outside.bin');
  await assert.rejects(start({ files: { flash: beside } }), { status: 400, message: `flash image ${beside}: not a file of the folder of your images (qemu.images in config.json)` });
  const { saveConfig } = await import('../server/toolchain.js');
  await assert.rejects(saveConfig({ qemu: { images: '/' } }, { fromApi: true }), { status: 403 });
});

test('what takes its bytes throws: that QEMU ends, said, the server goes on', LIVE, async () => {
  await fake('ok');
  let n = 0;
  const run = await start({ onBytes: () => { if (++n === 2) throw new Error('no room'); } });
  await until(() => n === 1, 'its first bytes');
  const { pid } = await started();
  run.write([1]);
  assert.deepEqual(await run.ended, { why: 'what it sent could not be taken: no room', asked: false });
  assert.equal(alive(pid), false);
  assert.equal(n, 2);
});

test('one that reads nothing: what is kept for it bounded, what is over it refused', LIVE, async () => {
  await fake('unread');
  const run = await start(), chunk = new Uint8Array(4096);
  let kept = 0;
  // (the system's own buffers fill first, then the 64 KiB kept here)
  while (kept < 1 << 24 && run.write(chunk)) { kept += chunk.length; if (kept % (1 << 16) === 0) await new Promise(r => setTimeout(r, 1)); }
  assert.ok(kept >= 1 << 16 && kept < 1 << 23, `${kept} bytes taken`);
  assert.equal(run.write(chunk), false);
  assert.equal(await run.status(), 'running');
  await run.stop();
});

test('at most four at once', LIVE, async () => {
  await fake('ok');
  const runs = [];
  try {
    for (let i = 0; i < R.MAX_QEMUS; i++) runs.push(await start());
    await assert.rejects(start(), { status: 409, message: '4 QEMUs run already: stop one first' });
  } finally { for (const r of runs) await r.stop(); }
  await (await start()).stop();   // (one ended: another may start)
});
