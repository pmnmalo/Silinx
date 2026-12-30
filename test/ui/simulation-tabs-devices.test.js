// UI (#11308): the simulations of two devices' test benches of one name open side by side, a tab each, with its device in it: the
// one simulated again replaces its own alone, its row brings its own forward, each has its own Coverage Report, both are back when
// the project is opened again, one follows its device renamed and is closed with it taken off the bench. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const OP = { aa: '&', bb: '|' };
const top = (d) => `module top(input a, input b, output y);\n  assign y = a ${OP[d]} b;\nendmodule\n`;
const tb = (d) => `\`timescale 1ns/1ps\nmodule tb;\n  reg a = 1, b = 0; wire y;\n  top t (.a(a), .b(b), .y(y));\n  initial begin #10 $display("tb of ${d}: %b", y); $finish; end\nendmodule\n`;
const NAME = 'SimTabs';

async function open(page) {
  await makeProject(env, { name: NAME, template: 'uart-two-fpga' });
  const file = `/api/projects/${NAME}/file?path=`;
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
  const parts = ['aa', 'bb'].map((label, k) => ({ id: `N${k + 1}`, type: 'fpga-basys2', x: k * 400, y: 0, label, module: 'top' }));
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), ...Object.assign({}, ...['aa', 'bb'].map((d) => ({ [`${d}/src/top.v`]: top(d), [`${d}/sim/tb.v`]: tb(d) }))) };
  for (const [f, text] of Object.entries(files)) await env.server.api('PUT', file + encodeURIComponent(f), text);
  await page.openProject(NAME);
}
// the simulations' and the coverage reports' tabs: [id, name]
const tabs = (page) => page.eval(() => window.Silinx.docs.filter((d) => /^(isim|coverage):/.test(d.id)).map((d) => [d.id, d.tab.querySelector('.tlabel').textContent]).sort());
const ready = (page, id) => page.waitFor((x) => { const d = window.SilinxApp.findDoc(x); return window.Silinx.active === d && d?.view && !d.was && !d.view.state.running && d.view.now > 0; }, [id], { what: id, timeout: 60000 });
const simulate = async (page, d) => {
  await page.eval((x) => { const o = window.SilinxApp.findDoc(`isim:${x}/tb`); if (o) o.was = true; return window.SilinxApp.runSimulation('tb', undefined, { device: x }); }, d);
  await ready(page, `isim:${d}/tb`);
};
const SIM = (d) => [`isim:${d}/tb`, `SSim (tb (${d}))`], COV = (d) => [`coverage:${d}/tb`, `Coverage (tb (${d}))`];
const tagged = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)\b/.test(l));

uiTest('#11308 two devices\' test benches of one name: a simulation\'s tab each, its coverage its own, after a reload and a rename too', () => env, async (page) => {
  await open(page);
  await simulate(page, 'aa');
  await simulate(page, 'bb');
  assert.deepEqual(await tabs(page), [SIM('aa'), SIM('bb')]);
  // each its own device's result: a & b, a | b
  assert.deepEqual(await page.eval(() => ['aa', 'bb'].map((d) => window.SilinxApp.findDoc(`isim:${d}/tb`).el.querySelectorAll('.isim-console .isim-ln')).map((d) => [...d].map((l) => l.textContent).filter((t) => /^tb of/.test(t)).join())), ['tb of aa: 0', 'tb of bb: 1']);
  // aa's again: its own replaced, bb's left as it was
  await page.eval(() => { window.SilinxApp.findDoc('isim:bb/tb').same = true; });
  await simulate(page, 'aa');
  assert.deepEqual([await tabs(page), await page.eval(() => window.SilinxApp.findDoc('isim:bb/tb').same)], [[SIM('aa'), SIM('bb')], true]);
  // each its Coverage Report, no simulation run again
  for (const d of ['aa', 'bb']) {
    await page.eval(async (x) => (await import('/js/coverage-ui.js')).openCoverage(`${x}/tb`, () => { throw new Error('simulated again'); }), d);
    await page.waitFor((x) => window.Silinx.active?.id === `coverage:${x}/tb`, [d], { what: `${d}'s coverage` });
  }
  assert.deepEqual(await tabs(page), [COV('aa'), COV('bb'), SIM('aa'), SIM('bb')]);
  assert.equal(await page.eval(() => window.SilinxApp.findDoc('isim:bb/tb').same), true);
  // the project opened again: both simulations back
  await page.eval(() => window.SilinxApp.closeProject());
  await page.openProject(NAME);
  await page.waitFor(() => ['aa', 'bb'].every((d) => { const v = window.SilinxApp.findDoc(`isim:${d}/tb`)?.view; return v && !v.state.running && v.now > 0; }), [], { what: 'both simulations again', timeout: 60000 });
  assert.deepEqual(await tabs(page), [SIM('aa'), SIM('bb')]);
  assert.deepEqual(await tagged(page), []);
  // aa taken off the bench: its simulation closed, bb's left
  await page.eval(async () => {
    await window.SilinxApp.openFile('bench.circ.json');
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: m.parts.filter((p) => p.label !== 'aa') }, { mine: true });
    await (await import('/js/documents.js')).flushDoc(d);
  });
  await page.waitFor(() => !window.SilinxApp.findDoc('isim:aa/tb'), [], { what: 'aa\'s simulation closed' });
  assert.deepEqual(await tabs(page), [SIM('bb')]);
}, { timeout: 240000 });

uiTest('#11308 a device renamed: its simulation\'s tab and its coverage\'s follow, and simulated again it replaces its own', () => env, async (page) => {
  await env.server.api('DELETE', `/api/projects/${NAME}`).catch(() => {});
  await open(page);
  await simulate(page, 'bb');
  await simulate(page, 'aa');
  await page.eval(async () => (await import('/js/coverage-ui.js')).openCoverage('aa/tb', () => { throw new Error('simulated again'); }));
  await page.eval(async () => {
    await window.SilinxApp.openFile('bench.circ.json');
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: m.parts.map((p) => (p.label === 'aa' ? { ...p, label: 'left' } : p)) }, { mine: true });
    await (await import('/js/documents.js')).flushDoc(d);
  });
  await page.waitFor(() => window.SilinxApp.findDoc('isim:left/tb') && window.SilinxApp.findDoc('coverage:left/tb'), [], { what: 'its tabs under its new name' });
  assert.deepEqual(await tabs(page), [COV('left'), SIM('bb'), SIM('left')]);
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions && window.Silinx.project.files.some((f) => f.path === 'left/sim/tb.v'), [], { what: 'its folder renamed' });
  await simulate(page, 'left');
  assert.deepEqual(await tabs(page), [COV('left'), SIM('bb'), SIM('left')]);
}, { timeout: 240000 });
