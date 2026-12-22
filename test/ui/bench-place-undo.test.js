// UI (#9261): a part placed on a multi-device bench (uart-avr's) is one edit, its label its device's name with it: a
// Terminal, an MQTT broker and a board (an Arduino Nano) placed, each labelled and in the project's file; one Undo, the
// bench as it was (before, it only took the label off, saying its boards follow term → T1), one Redo, the part labelled
// again. An LED, no device, the same. Only the placements' own lines in the console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { partsView } from './bench-view.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const BENCH = 'bench.circ.json';
// [part, its id and label, its console line (none: no device)]
const PLACED = [
  ['terminal', 'T1', 'term', 'term: on the bench, its Terminal (T1, labelled term)'],
  ['mqtt-broker', 'MB1', 'broker', 'broker: on the bench, its MQTT broker (MB1, labelled broker)'],
  ['arduino-nano', 'A1', 'nano', 'nano: on the bench, its Arduino Nano (A1, labelled nano)'],
  ['led', 'D1', undefined, null],
];
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
const said = (page) => page.eval((b) => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter((l) => l.startsWith(`${b}: `) || /^(WARNING|ERROR)/.test(l)), BENCH);
// the project's file once it holds what the editor shows (its save, or its autosave)
const saved = async (page, project) => {
  const same = () => page.eval(async (p, f) => { const { api } = await import('/js/api.js'); const ed = window.Silinx.active.circuitEditor; return !window.Silinx.active.dirty && JSON.stringify(JSON.parse(await api.readFile(p, f)).parts) === JSON.stringify(ed.getModel().parts); }, project, BENCH);
  for (let i = 0; i < 100; i++) { if (await same()) return; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail('the bench is not saved');
};

uiTest('#9261 a Terminal, an MQTT broker, a board placed on the bench: one Undo each, one Redo, labelled', () => env, async (page) => {
  await makeProject(env, { name: 'PlaceUndo', template: 'uart-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('PlaceUndo');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="terminal"]`), [ED], { what: 'the bench' });
  await partsView(page);
  const lines = [];
  for (const [type, id, label, line] of PLACED) {
    const was = await model(page);
    await page.eval((ed, t) => document.querySelector(`${ed} .circ-lib-part[data-part="${t}"]`).click(), ED, type);
    await page.eval((ed) => { const s = document.querySelector(`${ed} .circ-canvas`), r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width * 0.7, clientY: r.top + r.height * 0.85 })); }, ED);
    if (line) { lines.push(`${BENCH}: ${line}`); await page.waitFor((l) => [...document.querySelectorAll('#console-log .ln')].some((x) => x.textContent.trim() === l), [lines.at(-1)], { what: `${type} placed` }); }
    const now = await model(page), p = now.parts.find((x) => x.id === id);
    assert.deepEqual([now.parts.length, p?.type, p?.label], [was.parts.length + 1, type, label]);
    await saved(page, 'PlaceUndo');
    await page.eval(() => window.Silinx.active.circuitEditor.undo());
    assert.deepEqual(await model(page), was, `${type}: one Undo`);
    await saved(page, 'PlaceUndo');
    await page.eval(() => window.Silinx.active.circuitEditor.redo());
    assert.deepEqual(await model(page), now, `${type}: one Redo`);
    await saved(page, 'PlaceUndo');
    await page.eval(() => window.Silinx.active.circuitEditor.undo());
    await saved(page, 'PlaceUndo');
    assert.deepEqual(await said(page), lines, 'the placements\' lines alone');
  }
  assert.deepEqual(page.console.filter((c) => ['warning', 'warn', 'error'].includes(c.type)).map((c) => c.text), []);
}, { timeout: 180000 });
