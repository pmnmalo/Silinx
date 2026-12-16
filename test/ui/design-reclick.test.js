// UI (#1621): a view clicked again in the Design pane stays open and in front. A C module's HDL (and every view made
// again each time it is opened: its ASM chart, a C model) closed the old document without waiting for it, so a second
// click found it still there, only brought it forward, and the close then removed it. Every row kind's badges, clicked
// twice and double-clicked, and every row double-clicked twice: the drawings (FSM, truth table and its schematic,
// schematic, Petri net), plain VHDL and Verilog, C (combinational and sequential);
// View C Model run twice; a text report (the power report) shown twice. Both interfaces. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, tick, ROOT } from './harness.js';
import { newPetri } from '../../core/petri.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const GCD = `unsigned gcd(unsigned a, unsigned b) {
  while (b != 0) {
#pragma HLS LOOP_TRIPCOUNT max=64
    unsigned t = b;
    b = a >= b ? a - b : b - a;
    a = t;
    if (b > a) { t = a; a = b; b = t; }
  }
  return a;
}
`;
const ADD = 'int add(int a, int b) { return a + b; }\n';
const SCH = fs.readFileSync(path.join(ROOT, 'examples/gates-fpga/src/gates.sch.json'), 'utf8');

// the document in front
const front = (page) => page.eval(() => { const a = window.Silinx.active; return a && window.Silinx.docs.includes(a) && !a.closed ? a.id : null; });
// the page's requests still pending, by when they were sent (a view opens after its module's import and the files it reads; a
// request older than 5 s is one that stays open, not one a view waits for: the server's events, a worker's script): Chrome's
// by the DevTools Protocol's Network events, Firefox's and WebKit's by Playwright's request events
let pending = new Map();
const track = async (page) => {
  pending = new Map();
  if (page.cdp) {
    page.cdp.on((msg) => {
      if (msg.sessionId !== page.sessionId) return;
      if (msg.method === 'Network.requestWillBeSent') pending.set(msg.params.requestId, Date.now());
      else if (msg.method === 'Network.loadingFinished' || msg.method === 'Network.loadingFailed') pending.delete(msg.params.requestId);
    });
    await page.send('Network.enable');
  } else {
    page.page.on('request', (r) => pending.set(r, Date.now()));
    for (const ev of ['requestfinished', 'requestfailed']) page.page.on(ev, (r) => pending.delete(r));
  }
};
const loading = () => [...pending.values()].some((t) => Date.now() - t < 5000);
// the document in front once it has settled, not after a fixed time (a slow runner read the view of the badge before,
// #8589): with `from`, the one in front before a click that opens a view, until another is in front, or nothing has loaded
// nor changed for 1 s (the badge's view already in front); then until nothing loads and it has stayed the same for 300 ms.
// One that has not settled in 30 s fails the test.
const settled = async (page, { from } = {}) => {
  const t0 = Date.now();
  const quiet = async (ms, done = () => false) => {
    let id = await front(page), since = Date.now();
    for (;;) {
      if (done(id)) return id;
      if (Date.now() - t0 > 30000) throw new Error(`the view in front not settled in 30 s (${id}${loading() ? ', requests still loading' : ''})`);
      await tick(50);
      const now = await front(page);
      if (now !== id || loading()) { id = now; since = Date.now(); continue; }
      if (Date.now() - since >= ms) return id;
    }
  };
  if (from !== undefined) await quiet(1000, (id) => id !== from);
  return quiet(300);
};

uiTest('#1621 a view clicked again in the Design pane stays open and in front: every row kind\'s badges and rows, a C module\'s HDL and ASM, View C Model', E, async (page) => {
  await makeProject(env, { name: 'Reclick', template: 'traffic-fpga', files: { 'basys2/src/gcd.c': GCD, 'basys2/src/add.c': ADD, 'basys2/src/gates.sch.json': SCH, 'basys2/src/net.pn.json': JSON.stringify(newPetri('net', 'vhdl')) } });
  await page.openProject('Reclick');
  await track(page);
  await page.leftTab('design');
  await page.waitFor(() => ['gcd', 'add', 'gates', 'net', 'traffic', 'lamps'].every((n) => window.SilinxApp.S.modules.some((m) => m.name === n)), [], { what: 'the modules' });
  // the reported case, with the mouse: a C module's VHDL clicked twice, then double-clicked
  for (const [name, id] of [['add', 'chdl:basys2/src/add.c'], ['gcd', 'chdl:basys2/src/gcd.c']]) {
    const sel = await page.eval((n) => { const rows = [...document.querySelectorAll('#hier .row')]; const i = rows.findIndex((r) => r.querySelector('.lbl')?.textContent.trim() === n); rows[i].scrollIntoView({ block: 'nearest' }); return i; }, name);
    const badge = () => page.eval((i) => { const b = [...document.querySelectorAll('#hier .row')][i].querySelector('.badge:last-of-type'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
    await page.click(await badge());
    await page.waitFor((x) => window.Silinx.active?.id === x, [id], { what: `${name}'s VHDL` });
    await page.click(await badge());
    assert.equal(await settled(page), id, `${name}'s VHDL clicked again`);
    await page.dblclick(await badge());
    assert.equal(await settled(page), id, `${name}'s VHDL double-clicked`);
  }
  // every row (the collapsed ones shown) and every badge: clicked twice, then double-clicked; the row double-clicked twice
  await page.eval(() => document.querySelectorAll('#hier ul[hidden]').forEach((u) => { u.hidden = false; }));
  const rows = await page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => ({ lbl: r.querySelector('.lbl')?.textContent.trim(), badges: [...r.querySelectorAll('.badge')].map((b) => b.textContent) })));
  const kinds = new Set(rows.flatMap((r) => r.badges));
  for (const k of ['FSM', 'Algebra', 'Schematic', 'Petri', 'VHDL-2008', 'Verilog', 'C', 'ASM']) assert.ok(kinds.has(k), `a ${k} badge`);
  const opened = [];
  for (const [i, r] of rows.entries()) {
    const act = (how, b) => page.eval((i, b, how) => {
      const row = [...document.querySelectorAll('#hier .row')][i];
      const el = b == null ? row : row.querySelectorAll('.badge')[b];
      const ev = (t, detail) => el.dispatchEvent(new MouseEvent(t, { bubbles: true, detail }));
      if (how === 'dbl') { ev('click', 1); ev('click', 2); ev('dblclick', 2); } else ev('click', 1);
    }, i, b, how);
    for (const [b, text] of r.badges.entries()) {
      const from = await settled(page);
      await act('click', b);
      const id = await settled(page, { from });
      assert.ok(id, `${r.lbl} [${text}] opens a view`);
      await act('click', b);
      assert.equal(await settled(page), id, `${r.lbl} [${text}] clicked again`);
      await act('dbl', b);
      assert.equal(await settled(page), id, `${r.lbl} [${text}] double-clicked`);
      opened.push(id);
    }
    const from = await settled(page);
    await act('dbl');
    const id = await settled(page, { from });
    if (!id) continue;
    await act('dbl');
    assert.equal(await settled(page), id, `${r.lbl} double-clicked again`);
  }
  for (const id of ['chdl:basys2/src/gcd.c', 'casm:basys2/src/gcd.c', 'chdl:basys2/src/add.c', 'file:basys2/src/traffic.vhd', 'file:basys2/src/sevenseg.v']) assert.ok(opened.includes(id), id);
  // View C Model run again: its model stays open
  await page.eval(async () => { const { openCModel } = await import('/js/c-model.js'); await openCModel('lamps'); await openCModel('lamps'); });
  assert.equal(await settled(page), 'cmodel:lamps');
  // a text report shown again (the power report, made again at each Generate Power Data): it stays open
  await page.eval(async () => { const { showTextDoc } = await import('/js/implement.js'); await showTextDoc('top.pwr', 'Power 1'); await showTextDoc('top.pwr', 'Power 2'); });
  assert.equal(await settled(page), 'text:top.pwr');
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .report-text')?.textContent), 'Power 2');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });   // (the whole test: a wait for each view until it has settled, each at most 30 s, #8589)
