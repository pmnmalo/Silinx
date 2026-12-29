// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#11496): a project opened asks the server for no file it does not have: no request refused (a 4xx or 5xx answer, which the
// browser's console shows as an error). One FPGA, a circuit, a processor board and a bench of three devices, never simulated nor
// implemented, their Design, Simulation and Implementation tabs shown; a test bench's first run; that project opened again, a
// source its kept run used gone since. The exact warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const GATE = 'module gate(input a, output y);\n  assign y = ~a;\nendmodule\n';
const TB = '`timescale 1ns/1ps\nmodule tb;\n  reg a = 0; wire y;\n  gate uut(.a(a), .y(y));\n  initial #10 $finish;\nendmodule\n';

/** The page's answers from here on: { all: how many, refused: ['GET /api/… 404'] }. */
async function answers(page) {
  const seen = { all: 0, refused: [] }, methods = new Map();
  const off = page.cdp.on((msg) => {
    if (msg.sessionId !== page.sessionId) return;
    if (msg.method === 'Network.requestWillBeSent') methods.set(msg.params.requestId, msg.params.request.method);
    if (msg.method !== 'Network.responseReceived') return;
    const { url, status } = msg.params.response;
    seen.all++;
    if (status >= 400) { const u = new URL(url); seen.refused.push(`${methods.get(msg.params.requestId)} ${u.pathname}${decodeURIComponent(u.search)} ${status}`); }
  });
  const prev = page.off;
  page.off = () => { off(); prev(); };
  await page.send('Network.enable');
  return seen;
}
// what the page has asked for is answered, the runs' marks read (loaded once the project is open)
const quiet = async (page, seen) => {
  await page.eval(async () => { await (await import('/js/sim-status.js')).loadSimStatus(); });
  for (let n = -1; n !== seen.all;) { n = seen.all; await new Promise((r) => setTimeout(r, 500)); }
};
async function opened(page, seen, name) {
  await page.openProject(name);
  await page.task('sim');
  await page.task('impl');
  await page.task('edit');
  await quiet(page, seen);
}

for (const [what, name, project] of [
  ['one FPGA', 'OneFpga', { board: 'basys2', top: 'gate', files: { 'basys2/src/gate.v': GATE, 'basys2/sim/tb.v': TB }, roles: { 'basys2/sim/tb.v': 'sim' } }],
  ['a circuit', 'ACircuit', { template: 'gates-circuit' }],
  ['a processor board', 'AnUno', { template: 'blinky-arduino' }],
  ['a bench of three devices', 'Three', null],
]) {
  uiTest(`#11496 ${what}, never simulated: opened with no request refused`, E, async (page) => {
    if (project) await makeProject(env, { name, ...project });
    else {
      await makeProject(env, { name, template: 'uart-two-fpga' });
      const file = `/api/projects/${name}/file?path=bench.circ.json`, bench = JSON.parse(await env.server.api('GET', file, undefined, { text: true }));
      bench.parts.push({ id: 'N3', type: 'fpga-basys2', x: 0, y: 900, label: 'third' });
      await env.server.api('PUT', file, JSON.stringify(bench, null, 2));
      await env.server.api('PUT', `/api/projects/${name}/file?path=third/src/gate.v`, GATE);
    }
    const seen = await answers(page);
    await opened(page, seen, name);
    assert.ok(seen.all > 3, `${seen.all} answers seen`);
    assert.deepEqual(seen.refused, []);
    assert.deepEqual(await problems(page), []);
  }, { timeout: 120000 });
}

uiTest('#11496 a first run, then the project opened again, with and without a source it used: no request refused', E, async (page) => {
  await makeProject(env, { name: 'Ran', board: 'basys2', top: 'gate', files: { 'basys2/src/gate.v': GATE, 'basys2/sim/tb.v': TB }, roles: { 'basys2/sim/tb.v': 'sim' } });
  const seen = await answers(page);
  // (the tab's rows shown: a simulation left open keeps the list behind its own tree)
  const mark = async () => { await page.task('sim'); return page.eval(() => [...document.querySelectorAll('#task-sim-page .row > .status')].filter((s) => s.getClientRects().length).map((s) => s.dataset.status)); };
  await page.openProject('Ran');
  await page.simulation();
  await page.eval(() => [...document.querySelectorAll('#task-sim-page .row > .lbl')].find((l) => l.textContent === 'tb : gate').click());
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-page .row > .status')].some((s) => s.dataset.status === 'ok'), [], { what: 'the run\'s mark', timeout: 60000 });
  await quiet(page, seen);
  assert.deepEqual(seen.refused, [], 'the first run');
  const kept = JSON.parse(await env.server.api('GET', '/api/projects/Ran/file?path=build%2Fsimulation.json', undefined, { text: true }));
  assert.deepEqual(Object.entries(kept.runs).map(([k, r]) => [k, r.state, Object.keys(r.sources).sort()]), [['basys2/tb', 'ok', ['basys2/sim/tb.v', 'basys2/src/gate.v']]]);
  // (its window closed: left open, it is opened with the project and runs again)
  await page.eval(async () => { await window.SilinxApp.closeDoc(window.SilinxApp.findDoc('isim:tb')); });
  await opened(page, seen, 'Ran');
  assert.deepEqual([seen.refused, await mark()], [[], ['ok']], 'opened again');
  // a file the kept run read, no longer there
  await env.server.api('PUT', '/api/projects/Ran/file?path=build%2Fsimulation.json', JSON.stringify({ runs: { 'basys2/tb': { ...kept.runs['basys2/tb'], data: { 'basys2/sim/gone.txt': 'x' } } } }));
  await opened(page, seen, 'Ran');
  assert.deepEqual([seen.refused, await mark()], [[], ['stale']], 'a file it read gone');
  assert.deepEqual(await problems(page), []);
}, { timeout: 180000 });
