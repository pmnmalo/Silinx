// The browser edition's flow runner (web/js/open-flow-browser.js) with a fake Web Worker: each run
// hears only its own messages, Stop terminates the worker, a failed worker is terminated and
// replaced (#397, #399); what a device's Implement needs, prepared in the background (#967).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';

class FakeWorker {
  static all = [];
  constructor(url, opts) { Object.assign(this, { url, opts, posted: [], terminated: false }); FakeWorker.all.push(this); }
  postMessage(m) { this.posted.push(m); }
  terminate() { this.terminated = true; }
  // a message from the worker's side
  send(data) { this.onmessage({ data }); }
}
globalThis.Worker = FakeWorker;
// (the page's address, which its Workers' addresses are of: core/trusted-types.js takes no other, #7168)
const PAGE = new URL('http://localhost:8080/');
globalThis.location = PAGE;
globalThis.SILINX_ASSETS = 'https://example.test/assets/';
const { runBrowserFlow, prepareBrowserFlow, browserOpenStatus } = await import('../web/js/open-flow-browser.js');

const project = { name: 'p', top: 'top', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, files: [{ path: 'top.v', lang: 'verilog', role: 'design' }] };
const files = { 'top.v': 'module top(input a, output y); assign y = a; endmodule\n' };
const start = (opts = {}) => {
  const lines = [], writes = [];
  const run = runBrowserFlow({ project, files, steps: ['synth'], onLine: l => lines.push(l), onWrite: (p, d) => writes.push([p, d]), ...opts });
  return { run, lines, writes };
};
// the live worker once it has n runs posted (a run checks the design's pins before it posts)
const live = () => FakeWorker.all.filter(w => !w.terminated).at(-1);
async function posts(n) {
  for (let i = 0; i < 400; i++) { const w = live(); if (w && w.posted.length >= n) return w; await new Promise(r => setTimeout(r, 5)); }
  throw new Error(`no worker with ${n} runs posted`);
}

test('two runs on the one worker: each hears only the messages with its own id', async () => {
  const a = start(), b = start();
  const w = await posts(2);
  const [ma, mb] = w.posted;
  assert.equal(FakeWorker.all.filter(x => !x.terminated).length, 1, 'one worker');
  assert.notEqual(ma.id, mb.id);
  w.send({ id: mb.id, line: 'b says' });
  w.send({ id: ma.id, line: 'a says' });
  w.send({ id: ma.id, write: 'build/open/x.txt', data: 'A' });
  w.send({ id: 999, line: 'nobody' });
  w.send({ id: mb.id, done: { ok: true, report: 'B' } });
  w.send({ id: ma.id, done: { ok: false, error: 'A failed' } });
  assert.deepEqual(await b.run, { ok: true, report: 'B' });
  assert.deepEqual(await a.run, { ok: false, error: 'A failed' });
  assert.ok(a.lines.includes('a says') && !a.lines.includes('b says') && !a.lines.includes('nobody'));
  assert.ok(b.lines.includes('b says') && !b.lines.includes('a says'));
  assert.deepEqual(a.writes, [['build/open/x.txt', 'A']]);
  assert.deepEqual(b.writes, []);
  // a message after a run's end is not heard
  w.send({ id: ma.id, line: 'late' });
  assert.ok(!a.lines.includes('late'));
});

test('Stop (the signal): the worker is terminated, the run rejects as cancelled, the next run gets a new worker', async () => {
  const ctl = new AbortController();
  const r = start({ signal: ctl.signal });
  const w = await posts(1);
  ctl.abort();
  await assert.rejects(r.run, e => e.cancelled === true && e.message === 'cancelled by user');
  assert.equal(w.terminated, true);
  // a stopped signal before the start: nothing posted
  const n = FakeWorker.all.length;
  await assert.rejects(start({ signal: AbortSignal.abort() }).run, e => e.cancelled === true);
  assert.equal(FakeWorker.all.length, n);
  const next = start();
  const w2 = await posts(1);
  assert.notEqual(w2, w);
  const [m] = w2.posted;
  w2.send({ id: m.id, done: { ok: true } });
  assert.deepEqual(await next.run, { ok: true });
});

test('a worker that fails: terminated, every run on it rejects, the next run starts a new one', async () => {
  const a = start(), b = start();
  const w = await posts(2);
  w.onerror({ message: 'boom' });
  for (const r of [a, b]) await assert.rejects(r.run, /^Error: the Silinx toolchain could not start in this browser: boom$/);
  assert.equal(w.terminated, true);
  const c = start();
  const w2 = await posts(1);
  assert.notEqual(w2, w);
  const [m] = w2.posted;
  w2.send({ id: m.id, done: { ok: true } });
  assert.deepEqual(await c.run, { ok: true });
});

test('#967 prepareBrowserFlow: the device\'s assets asked of the flow\'s worker once (with the cache\'s root and Yosys); none without Cache Storage, for a device not supported; again after a failed worker', async () => {
  const dev = { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' };
  // no Cache Storage (a page opened from a file, an insecure page): nothing asked, no worker
  const n = FakeWorker.all.length;
  assert.equal(await prepareBrowserFlow(dev), null);
  globalThis.caches = {};
  assert.equal(await prepareBrowserFlow(dev), null, 'not a secure context');
  globalThis.isSecureContext = true;
  assert.equal(await prepareBrowserFlow({ family: 'spartan6', part: 'xc6slx25', package: 'csg324' }), null, 'a device the Silinx toolchain does not support');
  assert.equal(FakeWorker.all.length, n);
  try {
    const p = prepareBrowserFlow(dev);
    const w = live(), m = w.posted.at(-1);
    assert.deepEqual(m.prepare, { graph: 'xc3s500efg320-4.json.gz', part: 'xc3s500efg320-4', family: 'spartan3e', device: 'xc3s500e', pkg: 'fg320', nextpnr: true });   // (nextpnr by default, #2136)
    assert.equal(m.assets, 'https://example.test/assets/');
    assert.equal(m.root, 'https://example.test/assets/', 'unbuilt: the assets folder itself');
    assert.equal(m.yosys, 'https://example.test/assets/vendor/yowasp-yosys/gen/bundle.js');
    assert.equal(m.nextpnr, 'https://example.test/assets/vendor/nextpnr-spartan/gen/bundle.js');
    w.send({ id: m.id, line: 'ignored' });
    w.send({ id: m.id, done: { fetched: 9, bytes: 17e6, pruned: 0 } });
    assert.deepEqual(await p, { fetched: 9, bytes: 17e6, pruned: 0 });
    assert.equal(await prepareBrowserFlow(dev), null, 'prepared already');
    // another device: asked; its worker fails: null, and asked again later
    const dev2 = { ...dev, part: 'xc3s1200e' };
    const q = prepareBrowserFlow(dev2);
    live().onerror({ message: 'boom' });
    assert.equal(await q, null);
    // (a project saved with the Silinx engine, #2136: nextpnr too, the one engine since #2137)
    const q2 = prepareBrowserFlow(dev2);
    const w2 = live(), m2 = w2.posted.at(-1);
    assert.equal(m2.prepare.graph, 'xc3s1200efg320-4.json.gz');
    assert.equal(m2.prepare.nextpnr, true);
    w2.send({ id: m2.id, done: { fetched: 0, bytes: 0, pruned: 1 } });
    assert.deepEqual(await q2, { fetched: 0, bytes: 0, pruned: 1 });
  } finally { delete globalThis.caches; delete globalThis.isSecureContext; }
});

test('#1450 prepareBrowserFlow: nothing in a page opened from a file, though it has Cache Storage (WebKit, Firefox); a site\'s page prepares', async () => {
  const dev = { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-4' };
  globalThis.caches = {};
  globalThis.isSecureContext = true;   // (a file:// page is a secure context)
  try {
    const n = FakeWorker.all.length, sent = FakeWorker.all.reduce((k, w) => k + w.posted.length, 0);
    for (const href of ['file:///Users/me/Silinx.html', 'file:///C:/Users/me/Downloads/Silinx.html']) {
      globalThis.location = new URL(href);
      const p = prepareBrowserFlow(dev);
      assert.equal(FakeWorker.all.length, n, `${href}: no worker`);
      assert.equal(FakeWorker.all.reduce((k, w) => k + w.posted.length, 0), sent, `${href}: nothing asked`);
      assert.equal(await p, null);
    }
    // the same device from the site: asked
    globalThis.location = new URL('https://example.test/');
    const p = prepareBrowserFlow(dev);
    const w = live(), m = w.posted.at(-1);
    assert.deepEqual(m.prepare, { graph: 'xc3s100ecp132-4.json.gz', part: 'xc3s100ecp132-4', family: 'spartan3e', device: 'xc3s100e', pkg: 'cp132', nextpnr: true });
    w.send({ id: m.id, done: { fetched: 9, bytes: 17e6, pruned: 0 } });
    assert.deepEqual(await p, { fetched: 9, bytes: 17e6, pruned: 0 });
  } finally { delete globalThis.caches; delete globalThis.isSecureContext; globalThis.location = PAGE; }
});

test('#4628 prepareBrowserFlow for a run (force): asked again though prepared (the worker checks the cache), the sizes sent; a run joins a download under way, its lines so far said again; a run waits for it before it starts, Stop ends the wait', async () => {
  const dev = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };
  globalThis.caches = {};
  globalThis.isSecureContext = true;
  try {
    // the background's: once
    const bg = prepareBrowserFlow(dev);
    const w = live(), m = w.posted.at(-1);
    assert.equal(m.force, false);
    assert.equal(m.sizes, null, 'unbuilt: no sizes');
    w.send({ id: m.id, line: 'Downloading the Silinx toolchain for the xc3s250ecp132-4 (87.0 MB: once, then kept by this browser)…' });
    w.send({ id: m.id, line: 'Downloaded 21.8 of 87.0 MB (25%)' });
    // a run while it downloads: joined (no second download), the lines so far said, then the next ones
    const lines = [];
    const run = prepareBrowserFlow(dev, { onLine: l => lines.push(l), force: true });
    assert.equal(w.posted.length, 1 + w.posted.indexOf(m), 'not asked again');
    w.send({ id: m.id, line: 'Downloaded 43.5 of 87.0 MB (50%)' });
    w.send({ id: m.id, done: { fetched: 20, bytes: 87e6, pruned: 0 } });
    assert.deepEqual(await run, { fetched: 20, bytes: 87e6, pruned: 0 });
    assert.deepEqual(await bg, { fetched: 20, bytes: 87e6, pruned: 0 });
    assert.deepEqual(lines, ['Downloading the Silinx toolchain for the xc3s250ecp132-4 (87.0 MB: once, then kept by this browser)…', 'Downloaded 21.8 of 87.0 MB (25%)', 'Downloaded 43.5 of 87.0 MB (50%)']);
    // prepared: the background asks no more, a run asks again (forced: on a metered connection too, the worker's cache check)
    assert.equal(await prepareBrowserFlow(dev), null);
    const again = prepareBrowserFlow(dev, { force: true });
    const m2 = live().posted.at(-1);
    assert.equal(m2.force, true);
    live().send({ id: m2.id, done: { fetched: 0, bytes: 0, pruned: 0 } });
    assert.deepEqual(await again, { fetched: 0, bytes: 0, pruned: 0 });
    // a run: its toolchain asked for first, the run posted once it is there
    globalThis.location = new URL('https://example.test/');
    const w3 = live(), n0 = w3.posted.length;
    const r = start();
    let pm;
    for (let i = 0; i < 400 && !(pm = w3.posted.slice(n0).find(x => x.prepare && x.force)); i++) await new Promise(ok => setTimeout(ok, 5));
    assert.ok(pm, 'the toolchain asked for first');
    assert.ok(!w3.posted.some(x => x.spec), 'the run waits');
    w3.send({ id: pm.id, line: 'Downloading the Silinx toolchain for the xc3s250ecp132-4 (1.0 MB: once, then kept by this browser)…' });
    w3.send({ id: pm.id, done: { fetched: 1, bytes: 1e6, pruned: 0 } });
    let rm;
    for (let i = 0; i < 400 && !(rm = w3.posted.find(x => x.spec)); i++) await new Promise(ok => setTimeout(ok, 5));
    assert.ok(rm, 'then the run');
    assert.ok(r.lines.includes('Downloading the Silinx toolchain for the xc3s250ecp132-4 (1.0 MB: once, then kept by this browser)…'), r.lines.join('\n'));
    w3.send({ id: rm.id, done: { ok: true } });
    assert.deepEqual(await r.run, { ok: true });
    // Stop while it downloads: the worker terminated, the run cancelled
    const ac = new AbortController();
    const r2 = start({ signal: ac.signal });
    const w4 = live(), n1 = w4.posted.length;
    for (let i = 0; i < 400 && !w4.posted.slice(n1).some(x => x.prepare); i++) await new Promise(ok => setTimeout(ok, 5));
    assert.ok(w4.posted.slice(n1).some(x => x.prepare));
    ac.abort();
    await assert.rejects(r2.run, e => e.cancelled === true);
    assert.equal(w4.terminated, true);
  } finally { delete globalThis.caches; delete globalThis.isSecureContext; globalThis.location = PAGE; }
});

test('#2103 the Spartan-6 in the browser: the Nexys3\'s and the Atlys\'s parts, with their steps; a run says its family and refuses a step the part has not; prepare asks for its databases', async () => {
  const nexys3 = { family: 'spartan6', part: 'xc6slx16', package: 'csg324', speed: '-3' };
  const steps = ['synth', 'postsynth', 'translate', 'map', 'par', 'trce', 'bitgen', 'prombit'];
  assert.deepEqual(browserOpenStatus(nexys3), { available: true, part: 'xc6slx16csg324-3', family: 'spartan6', graph: 'xc6slx16csg324-3.json.gz', steps,
    reason: 'xc6slx16csg324-3: the Spartan-6: synthesis, its post-synthesis simulation model, Map, Place & Route, the static timing, the bitstream (in the browser)' });
  assert.equal(browserOpenStatus({ part: 'xc6slx45', package: 'csg324', speed: '-3' }).graph, 'xc6slx45csg324-3.json.gz', 'the family from the part');
  // the Mimas V2's XC6SLX9 (#7337), at its -2
  const lx9 = browserOpenStatus({ family: 'spartan6', part: 'xc6slx9', package: 'csg324', speed: '-2' });
  assert.deepEqual([lx9.available, lx9.part, lx9.graph], [true, 'xc6slx9csg324-2', 'xc6slx9csg324-3.json.gz']);
  // the EDGE Spartan 6's, the same die in the TQG144 (#7364): its own description; another package of it refused
  const edge = browserOpenStatus({ family: 'spartan6', part: 'xc6slx9', package: 'tqg144', speed: '-2' });
  assert.deepEqual([edge.available, edge.part, edge.graph], [true, 'xc6slx9tqg144-2', 'xc6slx9tqg144-3.json.gz']);
  assert.deepEqual(browserOpenStatus({ family: 'spartan6', part: 'xc6slx9', package: 'ftg256', speed: '-2' }).reason,
    'the Silinx toolchain for the Spartan-6 has the xc6slx9 in the csg324 and tqg144 packages only: not the ftg256');
  // another part, another package: no
  assert.deepEqual(browserOpenStatus({ family: 'spartan6', part: 'xc6slx25', package: 'csg324', speed: '-2' }), { available: false, part: 'xc6slx25csg324-2', family: 'spartan6',
    reason: 'the Silinx toolchain for the Spartan-6 is for the XC6SLX16 (CSG324, Nexys3), XC6SLX45 (CSG324, Atlys), XC6SLX9 (CSG324, Mimas V2; TQG144, EDGE Spartan 6) only: not the xc6slx25' });
  assert.equal(browserOpenStatus({ ...nexys3, package: 'ftg256' }).available, false);
  assert.match(browserOpenStatus({ family: 'kintex7', part: 'xc7k70t', package: 'fbg484', speed: '-1' }).reason, /^the Silinx toolchain supports the Spartan-3E and the Nexys3's, Atlys's, Mimas V2's and EDGE Spartan 6's Spartan-6 \(xc3s100e cp132, .*xc6slx16 csg324, xc6slx45 csg324, xc6slx9 csg324, xc6slx9 tqg144\), and the Artix-7, only$/);
  const s6 = { ...project, device: nexys3 };
  const before = live()?.posted.length || 0;
  const r = runBrowserFlow({ project: s6, files, steps: ['bitgen'], onLine: () => {} });
  const w = await posts(before + 1);
  const m = w.posted.at(-1);
  assert.equal(m.spec.family, 'spartan6');
  assert.equal(m.spec.part, 'xc6slx16csg324-3');
  assert.equal(m.spec.graph, 'xc6slx16csg324-3.json.gz');
  assert.deepEqual(m.spec.steps, ['synth', 'translate', 'map', 'par', 'trce', 'bitgen', 'prombit']);
  // (the worker's nextpnr bundles: the Spartan-3E's and the Spartan-6's, #2288)
  assert.equal(m.nextpnr, 'https://example.test/assets/vendor/nextpnr-spartan/gen/bundle.js');
  assert.equal(m.nextpnrS6, 'https://example.test/assets/vendor/nextpnr-spartan6/gen/bundle.js');
  w.send({ id: m.id, done: { ok: true } });
  assert.deepEqual(await r, { ok: true });
  await assert.rejects(runBrowserFlow({ project: s6, files, steps: ['xpwr'], onLine: () => {} }),
    /^Error: the Silinx toolchain has no xpwr for xc6slx16csg324-3 yet \(only synth, postsynth, translate, map, par, trce, bitgen, prombit\)$/);
  globalThis.caches = {};
  globalThis.isSecureContext = true;
  try {
    const p = prepareBrowserFlow(nexys3);
    const pw = live(), pm = pw.posted.at(-1);
    // (nextpnr, the Spartan-6's engine too since #2137: its bundle and chip database, #2288)
    assert.deepEqual(pm.prepare, { graph: 'xc6slx16csg324-3.json.gz', part: 'xc6slx16csg324-3', family: 'spartan6', device: 'xc6slx16', pkg: 'csg324', nextpnr: true });
    assert.equal(pm.nextpnr, 'https://example.test/assets/vendor/nextpnr-spartan6/gen/bundle.js');
    pw.send({ id: pm.id, done: { fetched: 30, bytes: 3e6, pruned: 0 } });
    assert.deepEqual(await p, { fetched: 30, bytes: 3e6, pruned: 0 });
    // (the Atlys's)
    const atlys = { family: 'spartan6', part: 'xc6slx45', package: 'csg324', speed: '-3' };
    const q = prepareBrowserFlow(atlys);
    const qw = live(), qm = qw.posted.at(-1);
    assert.deepEqual(qm.prepare, { graph: 'xc6slx45csg324-3.json.gz', part: 'xc6slx45csg324-3', family: 'spartan6', device: 'xc6slx45', pkg: 'csg324', nextpnr: true });
    assert.equal(qm.nextpnr, 'https://example.test/assets/vendor/nextpnr-spartan6/gen/bundle.js');
    qw.send({ id: qm.id, done: { fetched: 8, bytes: 5e6, pruned: 0 } });
    assert.deepEqual(await q, { fetched: 8, bytes: 5e6, pruned: 0 });
  } finally { delete globalThis.caches; delete globalThis.isSecureContext; }
});

test('#3143 the 7-series in the browser: the Basys 3\'s part, its bit database and steps; a run sends the 7-series\' nextpnr bundle; prepare asks for its bit database and keeps every nextpnr', async () => {
  const basys3 = { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' };
  assert.deepEqual(browserOpenStatus(basys3), { available: true, part: 'xc7a35tcpg236-1', family: 'artix7', graph: null, bitDb: 'xc7/xc7a35tcpg236-1.json.gz',
    reason: 'xc7a35tcpg236-1: nextpnr-himbaechel (xilinx) and Project X-Ray\'s bit database (in the browser; the 7-series, an experimental family)' });
  // (the Nexys A7's, unbuilt: the worker's fetch of its bit database says whether the site has it)
  assert.equal(browserOpenStatus({ family: 'artix7', part: 'xc7a100t', package: 'csg324', speed: '-1' }).bitDb, 'xc7/xc7a100tcsg324-1.json.gz');
  // (#4680: the Zynq-7000's XC7Z010 and XC7Z020, the Zybo Z7's: the 7-series' back end, their bit databases)
  for (const part of ['xc7z010', 'xc7z020']) {
    assert.deepEqual(browserOpenStatus({ family: 'zynq', part, package: 'clg400', speed: '-1' }), { available: true, part: `${part}clg400-1`, family: 'artix7', graph: null, bitDb: `xc7/${part}clg400-1.json.gz`,
      reason: `${part}clg400-1: nextpnr-himbaechel (xilinx) and Project X-Ray's bit database (in the browser; the 7-series, an experimental family)` });
  }
  // (#4692: the XC7Z007S, the Cora Z7-07S's: the XC7Z010's bit database, its die's)
  assert.deepEqual(browserOpenStatus({ family: 'zynq', part: 'xc7z007s', package: 'clg400', speed: '-1' }), { available: true, part: 'xc7z007sclg400-1', family: 'artix7', graph: null, bitDb: 'xc7/xc7z010clg400-1.json.gz',
    reason: 'xc7z007sclg400-1: nextpnr-himbaechel (xilinx) and Project X-Ray\'s bit database (in the browser; the 7-series, an experimental family)' });
  // (#6842: the Spartan-7's XC7S50, the Arty S7-50's, the Boolean's and the Urbana's, its -1 and -2; not the XC7S25)
  for (const speed of ['-1', '-2']) {
    assert.deepEqual(browserOpenStatus({ family: 'spartan7', part: 'xc7s50', package: 'csga324', speed }), { available: true, part: `xc7s50csga324${speed}`, family: 'artix7', graph: null, bitDb: `xc7/xc7s50csga324${speed}.json.gz`,
      reason: `xc7s50csga324${speed}: nextpnr-himbaechel (xilinx) and Project X-Ray's bit database (in the browser; the 7-series, an experimental family)` });
  }
  assert.equal(browserOpenStatus({ family: 'spartan7', part: 'xc7s25', package: 'csga324', speed: '-1' }).available, false);
  // a run: its spec, the XDC given as the constraints, no check of UCF pins (the back end warns of a port with no pin)
  const xc7 = { ...project, device: basys3, board: 'basys3', constraints: 'top.xdc' };
  const before = live()?.posted.length || 0;
  const r = runBrowserFlow({ project: xc7, files: { ...files, 'top.xdc': 'set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports {a}]\n' }, steps: ['bitgen'], onLine: () => {} });
  const w = await posts(before + 1), m = w.posted.at(-1);
  assert.deepEqual([m.spec.family, m.spec.part, m.spec.graph, m.spec.steps, m.ucfName], ['artix7', 'xc7a35tcpg236-1', null, ['synth', 'translate', 'par', 'bitgen'], 'top.xdc']);
  assert.equal(m.nextpnrXc7, 'https://example.test/assets/vendor/nextpnr-xc7/gen/bundle.js');
  w.send({ id: m.id, done: { ok: true } });
  assert.deepEqual(await r, { ok: true });
  await assert.rejects(runBrowserFlow({ project: xc7, files, steps: ['prombit'], onLine: () => {} }), /no step prombit/);
  globalThis.caches = {};
  globalThis.isSecureContext = true;
  globalThis.location = new URL('https://example.test/');
  try {
    const p = prepareBrowserFlow(basys3);
    const pw = live(), pm = pw.posted.at(-1);
    assert.deepEqual(pm.prepare, { graph: null, part: 'xc7a35tcpg236-1', family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', nextpnr: true });
    assert.equal(pm.nextpnr, 'https://example.test/assets/vendor/nextpnr-xc7/gen/bundle.js');
    assert.deepEqual(pm.keep, ['nextpnr-spartan', 'nextpnr-spartan6', 'nextpnr-xc7'].map(d => `https://example.test/assets/vendor/${d}/gen/bundle.js`));
    pw.send({ id: pm.id, done: { fetched: 9, bytes: 6.5e6, pruned: 0 } });
    assert.deepEqual(await p, { fetched: 9, bytes: 6.5e6, pruned: 0 });
    assert.equal(await prepareBrowserFlow(basys3), null, 'prepared already');
  } finally { delete globalThis.caches; delete globalThis.isSecureContext; globalThis.location = PAGE; }
});

test('#3143 the built page: the 7-series\' parts with a bit database, the build\'s list (LAYOUT.xc7Parts); another part refused before the run', async () => {
  globalThis.SILINX_ASSET_LAYOUT = { dir: 'dev-abc/', yosys: '../vendor/yowasp-yosys/1/gen/bundle.js', nextpnrXc7: '../vendor/nextpnr-xc7/0.1.1/gen/bundle.js', xc7Parts: ['xc7a35tcpg236-1'], site: 'https://example.test/' };
  try {
    const built = await import('../web/js/open-flow-browser.js?built');
    assert.equal(built.browserOpenStatus({ family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' }).available, true);
    assert.deepEqual(built.browserOpenStatus({ family: 'artix7', part: 'xc7a100t', package: 'csg324', speed: '-1' }), { available: false, part: 'xc7a100tcsg324-1', family: 'artix7',
      reason: 'no 7-series bit database for the xc7a100tcsg324-1 yet (only xc7a35tcpg236-1): use AMD Vivado, in the full application' });
    assert.equal(built.nextpnrXc7BundleUrl('https://example.test/assets/dev-abc/'), 'https://example.test/assets/vendor/nextpnr-xc7/0.1.1/gen/bundle.js');
  } finally { delete globalThis.SILINX_ASSET_LAYOUT; }
});

test('#9603 where clang is: the local server\'s own (a page with no edition\'s layout); a test\'s assets\'', async () => {
  const { runBrowserClang } = await import('../web/js/open-flow-browser.js');
  const where = async () => {
    const run = runBrowserClang({ args: ['--version'], tree: {} }), w = live(), m = w.posted.at(-1);
    w.send({ id: m.id, done: { ok: true, code: 0, text: '', files: {} } });
    assert.equal((await run).code, 0);
    return m.clang.where;
  };
  assert.equal(await where(), 'https://example.test/assets/vendor/clang-arm/gen/bundle.js');
  delete globalThis.SILINX_ASSETS;
  try { assert.equal(await where(), 'http://localhost:8080/vendor/clang-arm/gen/bundle.js'); } finally { globalThis.SILINX_ASSETS = 'https://example.test/assets/'; }
});
