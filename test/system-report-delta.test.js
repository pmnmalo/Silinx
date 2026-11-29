// A System run's reports one after another, what is new in each (#6247, core/system-report-delta.js): the host's report
// with `since` (core/system-run.js systemReport) holds each UART wire's bytes new since the last and each terminal's text
// added; merged on the page (mergeReport) they give the whole run's report again, the bytes and the text the same as
// systemReport's without `since`, each wire's last bytes kept and each terminal's last characters; a console cleared
// (fewer bytes, or others) starts its text again. The uart example's FPGA and a terminal, run in slices; no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { systemPlan } from '../core/system-build.js';
import { systemFromInputs, systemReport } from '../core/system-run.js';
import { reportState, termsSince, mergeReport, KEPT_BYTES, KEPT_CHARS } from '../core/system-report-delta.js';
import { hostSystemRun } from '../core/system-host.js';
import { emulationBoards, withBoards, watchBoards, setBoardInput } from '../core/system-emu.js';
import { normalizeSystem } from '../core/system-doc.js';
import { loadAvr8js } from '../core/system-sim-avr.js';
import { uartNetlist } from './system-sim-lib.mjs';
import { ROOT } from './examples-lib.mjs';

await loadAvr8js();

const UCF = fs.readFileSync(path.join(ROOT, 'examples/uart-fpga/constraints/top.ucf'), 'utf8');
const PINS = Object.fromEntries([...UCF.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map((m) => [m[1], m[2]]));
const FPGA = { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: PINS, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }] };
const TERM = { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] };
const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'emu', nodes: [FPGA, TERM], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] });
const PORTS = { uart: [{ name: 'clk', dir: 'in', width: 1 }, { name: 'rx', dir: 'in', width: 1 }, { name: 'tx', dir: 'out', width: 1 }] };

test('#6247 a run\'s reports with since, merged: the same bytes and text as the whole report\'s, each byte sent once; no warnings', async () => {
  const ins = { plan: systemPlan(sys, { ports: PORTS }), netlists: { fpga: await uartNetlist() } }, boards = emulationBoards(sys, ins);
  const r = systemFromInputs(sys, withBoards(ins, boards));
  assert.equal(r.error, undefined);
  watchBoards(r.sim, boards);
  const st = reportState();
  let merged = null, sent = 0, under = 0, slices = 0;
  const step = (t) => {
    r.sim.run(t);
    const rep = systemReport(r, { since: st });
    sent += rep.traffic.reduce((n, x) => n + (x.bytes?.length ?? 0), 0);
    under = rep.traffic.reduce((n, x) => n + (x.tail?.length ?? 0), 0);
    merged = mergeReport(merged, structuredClone(rep), { keep: Infinity, chars: Infinity });
    slices++;
  };
  r.terminals.get('term').send([0x41, 0x42]);
  for (let t = 0.7e9; t < 10e9; t += 0.7e9) step(t);   // (slices of 0.7 ms: frames cut in their middle)
  setBoardInput(r.sim, boards[0], 'btn', 1);
  step(12e9);
  setBoardInput(r.sim, boards[0], 'btn', 0);
  for (let t = 12.5e9; t <= 40e9; t += 0.5e9) step(t);
  const whole = systemReport(r);
  assert.deepEqual(merged.traffic.map((x) => [x.wire, x.bytes, x.total]), whole.traffic.map((x) => [x.wire, x.bytes, x.bytes.length]));
  assert.deepEqual(merged.terminals, whole.terminals);
  assert.match(merged.terminals.term, /Hello from Silinx!\r\n$/);
  // (each decoded byte sent once: the frames under way apart, in their tail)
  assert.equal(sent + under, whole.traffic.reduce((n, x) => n + x.bytes.length, 0));
  assert.ok(slices > 60);
  assert.deepEqual([merged.warnings, merged.errors, whole.warnings], [[], [], []]);
  // (its lines count a wire's bytes, without their text)
  assert.deepEqual(systemReport(r, { since: st }).lines.filter((l) => /byte\(s\)/.test(l)), whole.lines.filter((l) => /byte\(s\)/.test(l)).map((l) => l.replace(/, the first at .*$/, '')));
});

test('#6247 termsSince: a terminal\'s bytes added, from the first again when its console is cleared or changed', () => {
  const b = (c) => ({ t: 0, byte: c.charCodeAt(0) });
  const n = { received: [b('a'), b('b')] }, st = reportState(), terms = new Map([['term', n]]);
  assert.deepEqual(termsSince(terms, st).term, { bytes: n.received, reset: true });
  n.received.push(b('c'));
  assert.deepEqual(termsSince(terms, st).term, { bytes: [n.received[2]], reset: false });
  assert.deepEqual(termsSince(terms, st).term, { bytes: [], reset: false });
  n.received.length = 0; n.received.push(b('x'));   // (a console cleared: an RP2040's REPL, core/system-sim-rp2040.js)
  assert.deepEqual(termsSince(terms, st).term, { bytes: [n.received[0]], reset: true });
  n.received[0] = b('y');   // (the same count, another byte)
  assert.deepEqual(termsSince(terms, st).term.reset, true);
});

test('#6247 mergeReport: each wire\'s last bytes kept (its frame under way last), its total; a terminal\'s last characters; a reset starts again', () => {
  const by = (s, t0 = 0) => [...s].map((c, i) => ({ t: t0 + i, byte: c.charCodeAt(0), error: null }));
  const rep = (bytes, tail, total, reset, text, treset) => ({ now: 0, traffic: [{ wire: 'w', kind: 'uart', bytes, tail, total, reset }, { wire: 'g', kind: 'gpio', bytes: [], changes: 3 }], terminals: { term: { text, reset: treset } }, warnings: [], errors: [] });
  let m = mergeReport(null, rep(by('abc'), by('d', 3), 4, true, 'hello ', true), { keep: 3, chars: 8 });
  assert.deepEqual([m.traffic[0].bytes.map((x) => x.byte), m.traffic[0].total, m.traffic[0].tail, m.traffic[0].reset, m.terminals.term], [[0x62, 0x63, 0x64], 4, undefined, undefined, 'hello ']);
  assert.deepEqual(m.traffic[1], { wire: 'g', kind: 'gpio', bytes: [], changes: 3 });
  m = mergeReport(m, rep(by('de', 3), [], 5, false, 'world', false), { keep: 3, chars: 8 });
  assert.deepEqual([String.fromCharCode(...m.traffic[0].bytes.map((x) => x.byte)), m.traffic[0].total, m.terminals.term], ['cde', 5, 'lo world']);
  m = mergeReport(m, rep(by('z'), [], 1, true, '>', true), { keep: 3, chars: 8 });
  assert.deepEqual([String.fromCharCode(...m.traffic[0].bytes.map((x) => x.byte)), m.terminals.term], ['z', '>']);
  assert.deepEqual([KEPT_BYTES, KEPT_CHARS], [200, 20000]);
});

test('#6247 regression: the host posts each state\'s new bytes and text alone (it posted every byte and the whole text again)', async () => {
  const { port1, port2 } = new MessageChannel();
  hostSystemRun(port2);
  const got = [];
  port1.onmessage = (e) => got.push(e.data);
  const next = () => new Promise((ok) => { const t = setInterval(() => { if (got.length) { clearInterval(t); ok(got.shift()); } }, 5); });
  port1.postMessage({ type: 'init', system: sys, inputs: { plan: systemPlan(sys, { ports: PORTS }), netlists: { fpga: await uartNetlist() } } });
  try {
    assert.equal((await next()).type, 'ready');
    port1.postMessage({ type: 'send', node: 'term', bytes: [0x41, 0x42, 0x43] });
    let merged = null, posted = 0, chars = 0;
    for (let k = 1; k <= 12; k++) {
      port1.postMessage({ type: 'run', id: k, until: k * 0.5e9 });
      const s = await next();
      assert.equal(s.type, 'state', JSON.stringify(s));
      posted += s.report.traffic.reduce((n, x) => n + x.bytes.length, 0);
      chars += Object.values(s.report.terminals).reduce((n, x) => n + x.text.length, 0);
      merged = mergeReport(merged, s.report);
    }
    const total = merged.traffic.reduce((n, x) => n + x.total, 0);
    assert.ok(total >= 6, `${total} bytes`);   // (the terminal's three, the FPGA's echo)
    assert.ok(posted <= total, `${posted} bytes posted for ${total}`);
    assert.equal(chars, merged.terminals.term.length);
    assert.deepEqual([merged.warnings, merged.errors], [[], []]);
  } finally { port1.close(); }
});
