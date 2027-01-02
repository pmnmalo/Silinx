// The QEMU of a device of the page's bench (#9773): the local server's WebSocket (server/qemu-socket.js), its page's end
// (web/js/bench-qemu.js, web/js/bench-real-ports.js) and the bench in its worker's host (core/bench-host.js), with the small
// program that stands for QEMU (test/fake-qemu.mjs). Who may open it: this server's page and token alone, not the relay's
// key nor its origins; a project not trusted, no image, no QEMU: why; its bytes both ways, held with the bench; a flood
// held back, nothing lost; a program that does not read; its end, the socket's, the page's before it runs: no QEMU left.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { scratchEnv, writeConfig, startApp, POSIX_ONLY } from './server-helpers.js';
import { QEMU_PATH, QEMU_PROTOCOL } from '../core/qemu-wire.js';
import { SUBPROTOCOL } from '../core/collab-client.js';
import { openQemu } from '../web/js/bench-qemu.js';
import { joinPorts } from '../web/js/bench-real-ports.js';
import { hostSystemRun } from '../core/bench-host.js';
import { withRealDevices, qemuOldText } from '../core/bench-real.js';
import { systemInputs } from '../core/bench-run.js';

const FAKE = fileURLToPath(new URL('./fake-qemu.mjs', import.meta.url)), MS = 1e9, IMAGE = 'esp/flash.bin';
const LIVE = { skip: POSIX_ONLY, timeout: 60000 };
let tmp, app, at, log, P;
const sockets = [];
before(async () => {
  tmp = await scratchEnv('silinx-qemu-ws-');
  log = path.join(tmp, 'qemu.log');
  P = await import('../server/projects.js');
  app = await startApp({ token: 'the-token', relay: { key: 'relay-key', origins: ['https://site.example'], relays: [] } });
  at = app.origin;
  await P.createProject({ name: 'q' });
  const flash = path.join(P.projectDir('q'), IMAGE);
  fs.mkdirSync(path.dirname(flash), { recursive: true });
  fs.writeFileSync(flash, '');
  fs.truncateSync(flash, 4 << 20);
});
after(async () => { for (const s of sockets) s.terminate(); await app.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const socket = (token = 'the-token') => { const s = new WebSocket(`${at.replace(/^http/, 'ws')}${QEMU_PATH}`, [QEMU_PROTOCOL, ...(token ? [`token.${token}`] : [])]); sockets.push(s); return s; };
async function fake(mode, release = '20261109') {
  fs.rmSync(log, { force: true });
  const bin = path.join(tmp, `qemu-${mode}`), q = s => `'${s.replaceAll('\'', '\'\\\'\'')}'`;
  fs.writeFileSync(bin, `#!/bin/sh\nexec ${[process.execPath, FAKE, mode, `9.2.2 (esp_develop_9.2.2_${release})`, log].map(q).join(' ')} "$@"\n`, { mode: 0o755 });
  await writeConfig({ paths: { 'qemu-system-xtensa': bin } });
}
const until = async (f, what) => { for (let i = 0; i < 2000; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail(`not in 20 s: ${what}`); };
const up = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pid = () => { try { return JSON.parse(fs.readFileSync(log, 'utf8')).pid; } catch { return null; } };
const gone = async () => { assert.ok(pid()); await until(() => !up(pid()), 'its QEMU ended'); };
const text = list => Buffer.concat(list.map(b => Buffer.from(b))).toString('latin1');
const DEVICE = { project: 'q', machine: 'esp32', flash: IMAGE };

test('#9773 who may open it: the host, the origin and the token checked; not the relay\'s key, nor its origins', async () => {
  const upgrade = (protocols, headers = {}, where = QEMU_PATH) => new Promise(ok => {
    const s = new WebSocket(`${at.replace(/^http/, 'ws')}${where}`, protocols, { headers });
    s.on('open', () => { ok('open'); s.terminate(); });
    s.on('unexpected-response', (_, r) => { ok(r.statusCode); s.terminate(); });
    s.on('error', () => {});
  });
  const mine = [QEMU_PROTOCOL, 'token.the-token'];
  assert.equal(await upgrade(mine), 'open');
  assert.equal(await upgrade(mine, { Origin: at }), 'open');
  assert.equal(await upgrade([QEMU_PROTOCOL]), 403);
  assert.equal(await upgrade([QEMU_PROTOCOL, 'token.other']), 403);
  assert.equal(await upgrade([QEMU_PROTOCOL, 'token.relay-key']), 403);
  assert.equal(await upgrade(mine, { Origin: 'https://site.example' }), 403);
  assert.equal(await upgrade(mine, { Origin: 'https://evil.example' }), 403);
  assert.equal(await upgrade(mine, { Host: 'evil.example' }), 403);
  // (the relay's as before)
  assert.equal(await upgrade([SUBPROTOCOL], { Origin: 'https://site.example' }, '/api/collab/follow'), 'open');
  assert.equal(await upgrade([SUBPROTOCOL], {}, '/api/other'), 404);
});

test('#9773 what is no device\'s message: closed, no QEMU started', LIVE, async () => {
  await fake('ok');
  for (const [first, why] of [['x', 'not a message'], ['null', 'not a message'], ['{"project":"q"}', 'no device named'], [Buffer.from([1]), 'bytes before its QEMU runs']]) {
    const s = socket(), end = new Promise(ok => { s.on('close', (code, reason) => ok([code, String(reason)])); });
    s.on('open', () => s.send(first));
    assert.deepEqual(await end, [1008, why]);
  }
  const { qemuSockets } = await import('../server/qemu-socket.js');
  assert.equal(qemuSockets().upgrade({ url: '/api/collab/share', headers: {} }), false);
  assert.equal(pid(), null);
});

test('#9773 its page\'s end: why it cannot run; its bytes both ways, held; its release; its end; closed: no QEMU left', LIVE, async () => {
  const open = (d = DEVICE, on = {}) => { const heard = [], ended = []; return openQemu(socket(), d, { onBytes: b => heard.push(b), onEnd: w => ended.push(w), ...on }).then(q => ({ q, heard, ended })); };
  await fake('ok');
  // no image, no such machine, a file out of the project
  await assert.rejects(open({ ...DEVICE, flash: 'none.bin' }), { message: 'flash image none.bin: no such file' });
  await assert.rejects(open({ ...DEVICE, flash: '../x.bin' }), { message: 'flash image ../x.bin: not a file of the project' });
  await assert.rejects(open({ ...DEVICE, machine: 'pdp11' }), /^Error: no QEMU machine 'pdp11'/);
  await assert.rejects(open({ ...DEVICE, project: 'nobody' }), /nobody/);
  assert.equal(pid(), null);
  // not trusted: refused by the server too, whatever its page says
  const file = path.join(P.projectDir('q'), 'silinx.json'), was = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(was), trusted: false }));
  await assert.rejects(open(), { message: 'project \'q\' came from outside (imported): QEMU runs only once you trust it (Trust Project, in the console when the project opens)' });
  assert.equal(pid(), null);
  fs.writeFileSync(file, was);
  // run
  const a = await open();
  assert.deepEqual([a.q.version, a.q.old], ['9.2.2', null]);
  await until(() => text(a.heard) === 'boot\n', 'its boot message');
  a.q.tell({ hold: true });
  a.q.tell({ hold: false });
  a.q.write(Uint8Array.from([97, 98]));
  await until(() => text(a.heard) === 'boot\nAB', 'its answer');
  a.q.close();
  await gone();
  assert.deepEqual(a.ended, [], 'closed by the run: not gone');
  // an older one; its machine shutting itself down
  await fake('off', '20260417');
  const b = await open();
  assert.equal(b.q.old, '20260417');
  b.q.write(Uint8Array.from([1]));
  await until(() => b.ended.length, 'its end');
  assert.deepEqual(b.ended, ['the machine shut down']);
  await gone();
  // the run over while it starts, and before: no QEMU left
  await fake('hang');
  const late = new AbortController(), starting = open(DEVICE, { signal: late.signal });
  await until(pid, 'started');
  late.abort();
  await assert.rejects(starting, { message: 'the run is over' });
  await gone();
  await assert.rejects(open(DEVICE, { signal: AbortSignal.abort() }), { message: 'the run is over' });
  // no server
  await assert.rejects(openQemu(new WebSocket(`${at.replace(/^http/, 'ws')}${QEMU_PATH}`, [QEMU_PROTOCOL]).on('error', () => {}), DEVICE, {}), { message: 'the Silinx server closed its connection' });
});

test('#9773 a program that floods its UART: no more sent than what is taken; one that does not read: said', LIVE, async () => {
  await fake('flood');
  let got = 0;
  const q = await openQemu(socket(), DEVICE, { onBytes: b => { got += b.length; }, onEnd() {} });
  const still = async () => { let was = -1; await until(async () => { const same = got === was; was = got; await new Promise(r => setTimeout(r, 150)); return same && got; }, 'held back'); return got; };
  const first = await still();
  assert.ok(first >= 1 << 15 && first < 1 << 18, `${first} bytes sent, none taken`);
  q.tell({ took: first });
  await until(() => got > first, 'on once taken');
  await still();
  const before = got;
  q.tell({ flow: false });
  q.tell({ took: before - first });
  await new Promise(r => setTimeout(r, 300));
  assert.equal(got, before, 'not wanted: none sent');
  q.tell({ flow: true });
  await until(() => got > before, 'on once wanted');
  q.close();
  await gone();
  await fake('unread');
  const lost = [], u = await openQemu(socket(), DEVICE, { onBytes() {}, onEnd() {}, onUnread: n => lost.push(n) });
  for (let i = 0; i < 200 && !lost.length; i++) { u.write(new Uint8Array(1 << 15)); await new Promise(r => setTimeout(r, 5)); }
  await until(() => lost.length, 'lost, said');
  assert.equal(lost[0], 1 << 15);
  u.close();
  await gone();
});

// the bench in its worker's host, its device's QEMU this server's: as web/js/bench-remote.js joins them
const uart = name => ({ name, kind: 'uart', baud: 115200, frame: '8N1' });
const SYS = { format: 'silinx-system', version: 2, name: 'loop', nodes: [{ id: 'pc', kind: 'terminal', interfaces: [uart('uart')], x: 0, y: 0 },
  { id: 'esp', kind: 'mcu', board: 'esp32-devkitc', interfaces: [uart('UART2')], x: 0, y: 0 }], links: [{ id: 'serial', kind: 'uart', a: 'esp.UART2', b: 'pc.uart' }] };
async function bench(t) {
  const sys = withRealDevices(SYS, [], { esp: IMAGE }), ins = await systemInputs(sys, {});
  assert.deepEqual([ins.error, ins.plan.real.map(r => [r.id, r.qemu])], [undefined, [['esp', IMAGE]]]);
  const { port1, port2 } = new MessageChannel(), got = [], told = [], over = new AbortController();
  hostSystemRun(port2);
  t.after(() => { over.abort(); port1.close(); port2.close(); });
  let boards = null;
  port1.onmessage = e => { const m = e.data; got.push(m); if (m.type === 'real') boards.write(m.node, m.bytes); if (m.type === 'tell') { told.push(m.tell); boards?.tell(m.node, m.tell); } };
  const state = async (id, to) => { port1.postMessage({ type: 'run', id, until: to }); await until(() => got.some(m => m.id === id), `run ${id}`); return got.find(m => m.id === id); };
  port1.postMessage({ type: 'init', system: ins.system, inputs: ins });
  await until(() => got.length, 'ready');
  assert.equal(got[0].type, 'ready', JSON.stringify(got[0]));
  boards = await joinPorts(ins.plan.real, new Map(), { sys, project: { name: 'q' }, qemuSocket: async () => socket(), signal: over.signal,
    onBytes: (node, bytes) => port1.postMessage({ type: 'heard', node, bytes }), onEnd: (node, why) => port1.postMessage({ type: 'gone', node, why }), onUnread: (node, bytes) => port1.postMessage({ type: 'unread', node, bytes }) });
  return { boards, state, told, over, post: m => port1.postMessage(m) };
}
const problems = s => [...s.report.warnings, ...s.report.errors].filter(l => !/the bench is slower than real time/.test(l));

test('#9773 on the bench: its boot message and its answer on its cable; paused with it; an older release warned of; its end', LIVE, async (t) => {
  await fake('ok', '20260417');
  const b = await bench(t);
  assert.deepEqual(b.boards.said, [`esp runs ${IMAGE} in QEMU 9.2.2, its UART0 on the cable serial (115200 baud, 8N1): the bench runs in real time`]);
  assert.deepEqual(b.boards.warned, [qemuOldText('esp', '20260417')]);
  await b.state(1, 0);
  b.post({ type: 'send', node: 'pc', bytes: [97, 98] });
  const s = await b.state(2, 300 * MS);
  assert.equal(s.report.terminals.pc.text, 'boot\nAB');
  assert.deepEqual(problems(s), []);
  assert.equal(b.told.reduce((n, m) => n + (m.took ?? 0), 0), 7, 'its bytes said taken');
  b.post({ type: 'hold' });
  await until(() => b.told.some(m => m.hold === true), 'held');
  await b.state(3, 310 * MS);
  assert.deepEqual(b.told.filter(m => 'hold' in m).map(m => m.hold), [true, false]);
  process.kill(pid());
  await until(() => !up(pid()), 'killed');
  const end = await b.state(4, 900 * MS);
  assert.equal(end.report.errors.length, 1);
  assert.match(end.report.errors[0], /^esp: no longer connected: QEMU ended/);
});

test('#9773 on the bench: a flood carried at its cable\'s baud, none lost, nor any warning; refused where there is no server', LIVE, async (t) => {
  await fake('flood');
  const b = await bench(t);
  await b.state(1, 0);
  const s = await b.state(2, 500 * MS);
  assert.match(s.report.terminals.pc.text, /^boot\nx+$/);
  assert.deepEqual(problems(s), []);
  assert.ok(b.told.some(m => m.flow === false), 'told to wait');
  b.over.abort();
  await gone();
  const sys = withRealDevices(SYS, [], { esp: IMAGE });
  await assert.rejects(joinPorts([{ id: 'esp', link: 'serial', baud: 9600, frame: '8N1', qemu: IMAGE }], new Map(), { sys, project: { name: 'q' } }), { message: 'esp: QEMU runs on the local server only' });
});
