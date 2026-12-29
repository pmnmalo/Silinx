// UI (#11308): the stimuli drawn in SSim on a module that two devices have, each device's its own: aa's `gate` drawn, then bb's;
// aa's are as they were, in the project and in its simulation opened again after a reload; a project of before, whose stimuli
// are kept by the name alone, shows them on both, and a change to one's leaves the other's. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const OP = { aa: '&', bb: '|' }, DOC = '.doc:not([hidden])';
const gate = (d) => `module gate(input a, input b, output y);\n  assign y = a ${OP[d]} b;\nendmodule\n`;

// a bench of two Basys2, aa and bb, each its gate; the project's stimuli `stimuli`
async function open(page, name, stimuli) {
  await makeProject(env, { name, template: 'uart-two-fpga' });
  const file = `/api/projects/${name}/file?path=`;
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
  const parts = ['aa', 'bb'].map((label, k) => ({ id: `N${k + 1}`, type: 'fpga-basys2', x: k * 400, y: 0, label, module: 'gate' }));
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), 'aa/src/gate.v': gate('aa'), 'bb/src/gate.v': gate('bb') };
  for (const [f, text] of Object.entries(files)) await env.server.api('PUT', file + encodeURIComponent(f), text);
  const pj = await env.server.api('GET', `/api/projects/${name}`);
  await env.server.api('PUT', `/api/projects/${name}`, { ...pj, stimuli });
  await page.openProject(name);
}
const kept = async (name) => Object.fromEntries(Object.entries((await env.server.api('GET', `/api/projects/${name}`)).stimuli).map(([k, m]) => [k, m.inputs.a.join('')]));
const drawn = (page) => page.eval(() => window.Silinx.active.view.state.stim.m?.inputs.a.join('') ?? null);
async function simulate(page, device) {
  await page.eval(() => { window.__oldView = window.Silinx.active?.view || null; });
  await page.eval((d) => window.SilinxApp.runSimulation('gate', undefined, { device: d }), device);
  await page.waitFor((d) => window.Silinx.active?.reopen === `isim:${d}/gate` && window.Silinx.active.view && window.Silinx.active.view !== window.__oldView && !window.Silinx.active.view.state.running, [device], { what: `${device}'s SSim`, timeout: 20000 });
}
// a click on the cycle k (10 ns each) of the input a
async function click(page, k, want) {
  const at = await page.eval((n) => {
    const s = window.Silinx.active.view.state, c = document.querySelector('.doc:not([hidden]) .isim-waves').getBoundingClientRect(), r = s.rows.findIndex((x) => x.sig?.name === 'a');
    return { x: c.left + (n * 10000 + 5000 - s.t0) / s.scale, y: c.top + 30 + r * 20 + 10 - s.scrollY };
  }, k);
  await page.click(at);
  await page.waitFor((w) => window.Silinx.active.view.state.stim.m.inputs.a.join('') === w && !window.Silinx.active.view.state.running, [want], { what: `a = ${want}` });
}
async function edit(page) {
  await page.click(`${DOC} .isim-toolbar .tb-btn[title^="Edit Stimuli"]`);
  await page.waitFor((d) => document.querySelector(`${d} .isim-stim-dlg [name=cycles]`), [DOC], { what: 'Stimulus Timing' });
  await page.fill(`${DOC} .isim-stim-dlg [name=cycles]`, '4');
  await page.click(`${DOC} .isim-stim-dlg [data-a=ok]`);
  await page.waitFor(() => window.Silinx.active.view.state.stim.m?.cycles === 4 && !window.Silinx.active.view.state.running, [], { what: 'four cycles' });
}
const settled = (name, want) => async () => {
  let got;
  for (let i = 0; i < 100; i++) { got = await kept(name); if (JSON.stringify(got) === JSON.stringify(want)) break; await new Promise((r) => setTimeout(r, 100)); }
  assert.deepEqual(got, want);
};
const tagged = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)\b/.test(l));

uiTest('#11308 SSim\'s stimuli drawn on two devices\' modules of one name: each its own, after a reload too', E, async (page) => {
  await open(page, 'StimTwo', {});
  await simulate(page, 'aa');
  assert.equal(await drawn(page), null);
  await edit(page);
  await click(page, 1, '0111');
  await settled('StimTwo', { 'aa/gate': '0111' })();
  await simulate(page, 'bb');
  assert.equal(await drawn(page), null, 'aa\'s are not bb\'s');
  await edit(page);
  await click(page, 3, '0001');
  await settled('StimTwo', { 'aa/gate': '0111', 'bb/gate': '0001' })();
  await page.openProject('StimTwo');
  for (const [d, want] of [['aa', '0111'], ['bb', '0001']]) { await simulate(page, d); assert.equal(await drawn(page), want, d); }
  assert.deepEqual(await tagged(page), []);
}, { timeout: 180000 });

uiTest('#11308 a project of before: its stimuli of the name shown on both devices\' modules, a change to one\'s leaves the other\'s', E, async (page) => {
  const m = { version: 1, clock: null, periodNs: 20, stepNs: 10, cycles: 4, inputs: { a: ['0', '0', '1', '1'], b: ['0', '1', '0', '1'] }, expected: { y: [null, null, null, null] } };
  await open(page, 'StimOld', { gate: m });
  for (const d of ['aa', 'bb']) { await simulate(page, d); assert.equal(await drawn(page), '0011', d); }
  await page.click(`${DOC} .isim-toolbar .tb-btn[title^="Edit Stimuli"]`);
  await click(page, 3, '001Z');
  await settled('StimOld', { gate: '0011', 'bb/gate': '001Z' })();
  await simulate(page, 'aa');
  assert.equal(await drawn(page), '0011');
  assert.deepEqual(await tagged(page), []);
}, { timeout: 180000 });
