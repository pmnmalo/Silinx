// UI (#9270): what a bench's parts sense, set by their − and + while its Try it runs: a potentiometer, an LDR, a
// thermistor, a function generator's duty cycle, an ultrasonic sensor, each clicked twice steps twice and shows it (it
// stepped from its saved value every time, and an analog part kept showing that one); paused too; Power cycle and Try it
// stopped, the saved values again, the drawing's file unchanged. In Portuguese too. The parts are free, on gates-fpga's
// bench: no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryOwnOnBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const PARTS = [{ id: 'RV1', type: 'potentiometer', x: 0, y: 80, pos: 30 }, { id: 'LDR1', type: 'ldr', x: 12, y: 80 }, { id: 'TH1', type: 'thermistor', x: 24, y: 80 },
  { id: 'FG1', type: 'function-generator', x: 38, y: 80 }, { id: 'US1', type: 'hc-sr04', x: 56, y: 80 }];
const SAVED = { RV1: '30 %', LDR1: '100 lux', TH1: '25 °C', FG1: 'D 50 %', US1: '100 cm' };

// (what each part shows, its text by its own drawing's)
const shows = (page) => page.eval((ed, ids) => Object.fromEntries(ids.map((id) => {
  const ts = [...document.querySelectorAll(`${ed} .circ-canvas [data-id=${id}] text`)].map((t) => t.textContent.trim());
  return [id, ts.find((t) => /^(D )?-?\d+ (%|lux|°C|cm)$/.test(t)) ?? ts.join('|')];
})), ED, PARTS.map((p) => p.id));
const until = async (page, want) => {
  let got;
  for (const t0 = Date.now(); Date.now() - t0 < 10000; await new Promise((r) => setTimeout(r, 100))) { got = await shows(page); if (JSON.stringify(got) === JSON.stringify(want)) break; }
  assert.deepEqual(got, want);
};
const click = (page, id, dir) => page.eval((ed, i, d) => document.querySelector(`${ed} .circ-canvas [data-id=${i}] [data-input="sense-${d}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })), ED, id, dir);
const all = async (page, dir) => { for (const p of PARTS) await click(page, p.id, dir); };
const control = (page, name) => page.eval((n) => window.Silinx.active.circuitEditor.sim().controls().find((b) => b.textContent.includes(n)).click(), name);
// (the emulation slowed down to keep up: this computer's speed, not the design's)
const SLOW = /(emulation runs at|emulação corre a) /;
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l))).then((ls) => ls.filter((l) => !SLOW.test(l)));

async function tried(page, name) {
  await makeProject(env, { name, template: 'gates-fpga' });
  const url = `/api/projects/${name}/file?path=bench.circ.json`;
  const r = await env.server.api('GET', url), m = JSON.parse(typeof r === 'string' ? r : r.text ?? r.content ?? JSON.stringify(r));
  m.parts.push(...PARTS);
  await env.server.api('PUT', url, JSON.stringify(m, null, 2));
  await page.openProject(name);
  await tryOwnOnBench(page);
  await until(page, SAVED);
}

uiTest('#9270 a bench\'s Try it: each − and + of a sensing part steps from the value the run holds, and shows it; paused too; Power cycle and stopped, as saved', E, async (page) => {
  await tried(page, 'TrySensed');
  const saved = await page.eval(() => JSON.stringify(window.Silinx.active.circuitEditor.getModel().parts));
  await all(page, 'up'); await all(page, 'up');
  await until(page, { RV1: '50 %', LDR1: '200 lux', TH1: '35 °C', FG1: 'D 60 %', US1: '110 cm' });
  await all(page, 'down');
  await until(page, { RV1: '40 %', LDR1: '150 lux', TH1: '30 °C', FG1: 'D 55 %', US1: '105 cm' });
  await control(page, 'Pause');
  await all(page, 'up'); await all(page, 'up');
  await until(page, { RV1: '60 %', LDR1: '250 lux', TH1: '40 °C', FG1: 'D 65 %', US1: '115 cm' });
  await control(page, 'Power cycle');
  await until(page, SAVED);
  await page.waitFor(() => !!window.Silinx.active.circuitEditor.sim()?.leds(), [], { what: 'its new run', timeout: 60000 });
  await click(page, 'RV1', 'up');
  await until(page, { ...SAVED, RV1: '40 %' });
  await stopBench(page);
  await until(page, SAVED);
  assert.equal(await page.eval(() => JSON.stringify(window.Silinx.active.circuitEditor.getModel().parts)), saved, 'nothing saved');
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#9270 the same in Portuguese', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await tried(page, 'TrySensedPt');
    await click(page, 'RV1', 'up'); await click(page, 'RV1', 'up');
    await until(page, { ...SAVED, RV1: '50 %' });
    await stopBench(page);
    await until(page, SAVED);
    assert.deepEqual(await bad(page), []);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
}, { timeout: 240000 });
