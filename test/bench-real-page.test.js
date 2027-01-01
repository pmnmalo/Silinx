// A bench's real boards in the page (#9248: web/js/bench-real-ports.js, core/bench-host.js), no browser nor board: fake Web
// Serial ports, the bench's host on a MessageChannel. A project not trusted refused before a port is asked for; the ports
// chosen once, kept, asked for again when forgotten or gone; opened at the cable's settings, an Arduino waited for, closed
// before opened again, and when the run is over early (its view closed, its worker failed); a port that does not open, one that fails; the board's bytes both ways while the bench runs, the
// lag, the pause not counted, the board gone; the console's lines in Portuguese.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { noTimersLeft } from './timers-left.js';
import { choosePorts, forgetPort, joinPorts } from '../web/js/bench-real-ports.js';
import { startSystemRun } from '../web/js/bench-remote.js';
import { hostSystemRun } from '../core/bench-host.js';
import { withRealDevices } from '../core/bench-real.js';
import { systemInputs } from '../core/bench-run.js';

after(() => noTimersLeft());   // (a run over early ends the wait for its board's start, #11478)

const MS = 1e9;
const uart = name => ({ name, kind: 'uart', baud: 19200, frame: '7E1' });
const PC = { id: 'pc', kind: 'terminal', interfaces: [uart('uart')], x: 0, y: 0 };
const UNO = { id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [uart('Serial')], x: 0, y: 0 };
const PICO = { id: 'pico', kind: 'mcu', board: 'pico', interfaces: [uart('UART0')], x: 0, y: 0 };
const SYS = { format: 'silinx-system', version: 2, name: 'loop', nodes: [PC, UNO, PICO], links: [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'pc.uart' }] };
const PLAN = { id: 'uno', link: 'serial', baud: 19200, frame: '7E1' };
const until = async (f, what) => { for (let i = 0; i < 1000; i++) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } assert.fail(`not in 5 s: ${what}`); };

// a Web Serial port in memory
function fakePort({ fail = null } = {}) {
  let ctl = null;
  const p = { options: null, written: [], opened: 0, closed: 0, order: [], readable: null, writable: null,
    async open(o) { p.order.push('open'); if (fail) throw new Error(fail); if (p.readable) throw new Error('The port is already open.'); p.opened++; p.options = o; p.readable = new ReadableStream({ start(c) { ctl = c; } }); p.writable = new WritableStream({ write(b) { if (p.broken) throw new Error('write failed'); p.written.push(...b); } }); },
    async close() { await new Promise(r => setTimeout(r, 20)); p.order.push('close'); p.closed++; p.readable = null; },
    getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x0043 }),
    push: b => ctl.enqueue(Uint8Array.from(b)), lose: () => ctl.error(new Error('The device has been lost.')) };
  return p;
}
const browser = (...ports) => { const asked = []; return { asked, serial: { async requestPort(o) { asked.push(o); const p = ports.shift(); if (p instanceof Error) throw p; return p; } } }; };
const named = (name, message = name) => Object.assign(new Error(message), { name });

test('#9248 the ports: a project not trusted refused before one is asked for; chosen once, kept; forgotten, asked again', async () => {
  const one = fakePort(), two = fakePort(), nav = browser(one, two);
  const project = { name: 'P' };
  const no = await choosePorts(SYS, ['uno'], { project: { ...project, trusted: false, madeBy: 'mcp' }, nav });
  assert.deepEqual(no, { error: 'project \'P\' was made through the MCP server (by an assistant): a real board on the bench runs only once you trust it (Trust Project, in the console when the project opens)' });
  assert.equal(nav.asked.length, 0);
  assert.deepEqual([...(await choosePorts(SYS, [], { project, nav })).ports], []);
  assert.deepEqual(await choosePorts(SYS, ['uno'], { project, nav: {} }), { error: 'uno: Web Serial is not in this browser: a real board\'s serial port needs Chrome or Edge (not Safari, nor the iPad)' });
  assert.equal((await choosePorts(SYS, ['uno'], { project, nav })).ports.get('uno'), one);
  assert.deepEqual(nav.asked[0].filters[0], { usbVendorId: 0x2341, usbProductId: 0x0043 });
  assert.equal((await choosePorts(SYS, ['uno'], { project, nav })).ports.get('uno'), one);
  assert.equal(nav.asked.length, 1, 'kept');
  forgetPort(project, 'uno');
  assert.equal((await choosePorts(SYS, ['uno'], { project, nav })).ports.get('uno'), two);
  forgetPort(project, 'uno');
});

test('#9248 the ports: none chosen, the click too long ago, one port for two devices', async () => {
  const project = { name: 'Q' }, same = fakePort();
  assert.equal(await choosePorts(SYS, ['uno'], { project, nav: browser(named('NotFoundError')) }), null);
  assert.deepEqual(await choosePorts(SYS, ['uno'], { project, nav: browser(named('SecurityError')) }), { error: 'uno: the browser asks for its serial port only right after a click: run it again' });
  assert.deepEqual(await choosePorts(SYS, ['uno'], { project, nav: browser(named('Other', 'odd')) }), { error: 'uno: odd' });
  const nav = browser(same, same, fakePort());
  assert.deepEqual(await choosePorts(SYS, ['uno', 'pico'], { project, nav }), { error: 'pico: its serial port is another device\'s: run it again and choose its own' });
  assert.equal((await choosePorts(SYS, ['uno', 'pico'], { project, nav })).ports.size, 2);
  assert.equal(nav.asked.length, 3, 'the first one\'s kept');
});

test('#9248 a port opened at its cable\'s settings, an Arduino waited for; closed before it is opened again; refused, gone', async () => {
  const project = { name: 'R' }, p = fakePort(), heard = [], ended = [];
  const on = { sys: SYS, project, bootMs: 60, onBytes: (id, b) => heard.push([id, ...b]), onEnd: (id, why) => ended.push([id, why]) };
  const t0 = performance.now(), a = await joinPorts([PLAN], new Map([['uno', p]]), on);
  assert.ok(performance.now() - t0 >= 55);
  assert.deepEqual(p.options, { baudRate: 19200, dataBits: 7, parity: 'even', stopBits: 1 });
  assert.deepEqual(a.said, ['uno is the real board on USB 2341:0043 (19200 baud, 7E1): the bench runs in real time']);
  p.push([72, 105]);
  // (two writes at once: one after another)
  a.write('uno', [1]); a.write('uno', [2, 3]);
  await until(() => p.written.length === 3 && heard.length, 'the bytes');
  assert.deepEqual([p.written, heard], [[1, 2, 3], [['uno', 72, 105]]]);
  a.close();
  const b = await joinPorts([PLAN], new Map([['uno', p]]), on);
  assert.deepEqual(p.order, ['open', 'close', 'open']);
  assert.deepEqual(ended, [], 'closed by the run: not gone');
  // a write that fails, once; the port lost after it, not said twice
  p.broken = true;
  b.write('uno', [4]);
  await until(() => ended.length, 'the failed write');
  assert.deepEqual(ended, [['uno', 'write failed']]);
  p.lose();
  await until(() => p.closed === 2, 'closed');
  assert.equal(ended.length, 1);
  // refused: the first one closed
  const good = fakePort(), bad = fakePort({ fail: 'Failed to open serial port.' });
  await assert.rejects(joinPorts([PLAN, { ...PLAN, id: 'pico' }], new Map([['uno', good], ['pico', bad]]), on), { message: 'pico: USB 2341:0043 did not open: Failed to open serial port.' });
  assert.equal(good.closed, 1);
  await assert.rejects(joinPorts([PLAN], new Map(), on), { message: 'uno: its real board is not connected' });
});

test('#9248 the bench\'s host: a real board\'s bytes both ways during a run, the lag, a pause not counted, the board gone', async (t) => {
  const sys = withRealDevices({ ...SYS, nodes: [PC, UNO] }, ['uno']), ins = await systemInputs(sys, {});
  assert.deepEqual([ins.error, ins.plan.real], [undefined, [{ ...PLAN, unjoined: [] }]]);
  const { port1, port2 } = new MessageChannel(), got = [];
  hostSystemRun(port2);
  t.after(() => { port1.close(); port2.close(); });
  port1.onmessage = e => { const m = e.data; got.push(m); if (m.type === 'real') port1.postMessage({ type: 'heard', node: m.node, bytes: [...m.bytes].map(b => b + 1) }); };
  const state = async (id, to) => { port1.postMessage({ type: 'run', id, until: to }); await until(() => got.some(m => m.id === id), `run ${id}`); return got.find(m => m.id === id); };
  port1.postMessage({ type: 'init', system: ins.system, inputs: ins });
  await until(() => got.length, 'ready');
  assert.equal(got[0].type, 'ready', JSON.stringify(got[0]));
  port1.postMessage({ type: 'heard', node: 'uno', bytes: [72] });   // (before the run starts: kept)
  await state(1, 0);
  port1.postMessage({ type: 'send', node: 'pc', bytes: [65] });
  // (one run message, its answer heard while it goes on)
  const s = await state(2, 200 * MS);
  assert.deepEqual(got.filter(m => m.type === 'real').map(m => [m.node, ...m.bytes]), [['uno', 65]]);
  assert.equal(s.report.terminals.pc.text, 'HB');
  assert.match(s.lag, /^the bench was at most \d+ ms behind real time/);
  assert.deepEqual(s.report.errors, []);
  // (paused for longer than a bench catches up on: held, not a lag)
  const lost = m => +(/, (\d+) ms of it not caught up/.exec(m.lag)?.[1] ?? 0);
  port1.postMessage({ type: 'hold' });
  await new Promise(r => setTimeout(r, 1500));
  assert.ok(lost(await state(3, 210 * MS)) - lost(s) < 1000);
  port1.postMessage({ type: 'gone', node: 'uno', why: 'The device has been lost.' });
  assert.deepEqual((await state(4, 220 * MS)).report.errors, ['uno: no longer connected: The device has been lost.']);
});

test('#9248 the run over before its board is ready: its port closed at once, free for the next run', async () => {
  const project = { name: 'T' }, on = signal => ({ sys: SYS, project, bootMs: 60000, signal, onBytes() {}, onEnd: (id, why) => assert.fail(why) });
  // while the Arduino starts
  const p = fakePort(), one = new AbortController(), waiting = joinPorts([PLAN], new Map([['uno', p]]), on(one.signal));
  await until(() => p.opened === 1, 'open');
  one.abort();
  const again = joinPorts([PLAN], new Map([['uno', p]]), { ...on(null), bootMs: 1 });   // (the bench run again meanwhile)
  await assert.rejects(waiting, { message: 'uno: the run is over' });
  const b = await again;
  assert.deepEqual(p.order, ['open', 'close', 'open']);
  b.close();
  await until(() => p.closed === 2, 'closed');
  // while the port itself opens; and before it does
  const slow = fakePort(), open = slow.open, two = new AbortController();
  slow.open = async o => { await new Promise(r => setTimeout(r, 40)); return open(o); };
  const opening = joinPorts([PLAN], new Map([['uno', slow]]), on(two.signal));
  await new Promise(r => setTimeout(r, 10));
  two.abort();
  await assert.rejects(opening, { message: 'uno: the run is over' });
  await until(() => slow.closed === 1, 'closed once open');
  await assert.rejects(joinPorts([PLAN], new Map([['uno', slow]]), on(two.signal)), { message: 'uno: the run is over' });
  assert.deepEqual(slow.order, ['open', 'close']);
});

test('#9248 the run closed, its view closed, its worker failed: its real boards\' ports closed, the worker\'s end said', async (t) => {
  // (a worker in memory: ready at its init, silent after)
  const workers = [], was = globalThis.Worker;
  globalThis.location = new URL('http://localhost/');   // (a page's address: the worker's script its own)
  globalThis.Worker = class { constructor() { workers.push(this); this.ended = 0; } postMessage(m) { if (m.type === 'init') queueMicrotask(() => this.onmessage({ data: { type: 'ready', nodes: ['uno'], wires: [], terminals: [], boards: null } })); } terminate() { this.ended++; } };
  t.after(() => { globalThis.Worker = was; delete globalThis.location; });
  const start = (port, { signal = null, bootMs = 1 } = {}) => startSystemRun({ ...SYS }, {}, { signal, joinReal: on => joinPorts([PLAN], new Map([['uno', port]]), { sys: SYS, project: { name: 'U' }, bootMs, ...on }) });
  const closed = fakePort(), a = await start(closed);
  assert.equal(a.said.length, 1);
  a.close();
  await until(() => closed.closed === 1, 'closed by close()');
  // its worker failing during a run: the run's error, the port closed
  const failed = fakePort(), b = await start(failed), run = b.run(1);
  workers.at(-1).onerror({ message: 'out of memory' });
  await assert.rejects(run, { message: 'out of memory' });
  await until(() => failed.closed === 1, 'closed by the failure');
  // failing, then its view closed, while the board starts
  const early = fakePort(), c = start(early, { bootMs: 60000 });
  await until(() => early.opened === 1, 'open');
  workers.at(-1).onerror({ message: 'out of memory' });
  assert.deepEqual(await c, { error: 'out of memory' });
  await until(() => early.closed === 1, 'closed');
  const gone = fakePort(), view = new AbortController(), d = start(gone, { signal: view.signal, bootMs: 60000 });
  await until(() => gone.opened === 1, 'open');
  view.abort();
  assert.deepEqual(await d, { error: 'uno: the run is over' });
  await until(() => gone.closed === 1, 'closed with the view');
  assert.equal(workers.at(-1).ended, 1);
});
