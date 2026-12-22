// UI (#9245): a Zynq's PS's GPIO lines over EMIO in its Properties (web/js/circuit-node-props.js). uart-zynq's bench: + EMIO
// Line adds line 0 on the board's first free pin; its pin chosen, its number changed, a second added and swapped with it;
// a pin its other line is on and a number that is no line refused in the console, the part as it was; ✕ removes one; saved
// on the bench; none on an Uno; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const SIDE = '.doc:not([hidden]) .circuit-editor .circ-selection';
const BOTH = "zybo: the PS's EMIO lines 0 and 5 are both on sw[3]", NO_LINE = "zybo: the PS's EMIO line 64 is not one of its GPIO's 0 to 63";

uiTest('#9245 a Zynq\'s EMIO lines in its Properties: added, moved, renumbered, removed, refused in the console, saved; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchEmio', template: 'uart-zynq' });
  const bench0 = JSON.parse(await readWs(env, 'BenchEmio', BENCH_PATH));
  bench0.parts.push({ id: 'M1', type: 'arduino-uno', label: 'uno', x: 0, y: 400 });
  await env.server.api('PUT', `/api/projects/BenchEmio/file?path=${encodeURIComponent(BENCH_PATH)}`, JSON.stringify(bench0, null, 2));
  await page.setViewport(1440, 900);
  await page.openProject('BenchEmio');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH_PATH);
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .circuit-editor .circ-canvas [data-id=F1]'), [], { what: 'the bench' });
  const select = async (id, node) => {
    await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
    await page.waitFor((s, n) => [...document.querySelectorAll(`${s} .circ-lib-title`)].some((t) => t.textContent.endsWith(` ${n}`)), [SIDE, node], { what: `${node}'s properties` });
  };
  const rows = () => page.eval((s) => [...document.querySelectorAll(`${s} .circ-emio-row`)].map((r) => [r.querySelector('.circ-emio-line').value, r.querySelector('.circ-emio-pin').value]), SIDE);
  // (the panel drawn again with what the part has)
  const until = async (want) => {
    await page.waitFor((s, w) => JSON.stringify(window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').psEmio ?? {}) === JSON.stringify(w)
      && JSON.stringify(Object.fromEntries([...document.querySelectorAll(`${s} .circ-emio-row`)].map((r) => [r.querySelector('.circ-emio-line').value, r.querySelector('.circ-emio-pin').value]))) === JSON.stringify(w),
    [SIDE, want], { what: `the lines ${JSON.stringify(want)}` });
  };
  const change = (line, cls, value) => page.eval((s, l, c, v) => { const el = document.querySelector(`${s} .circ-emio-${c}[data-line="${l}"]`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, SIDE, line, cls, value);
  const click = (sel) => page.eval((s, q) => document.querySelector(`${s} ${q}`).click(), SIDE, sel);

  await select('F1', 'zybo');
  assert.deepEqual(await rows(), []);
  await click('.circ-add-emio');
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-emio-row`).length === 1, [SIDE], { what: 'its first line' });
  const [[line, pin]] = await rows();
  assert.equal(line, '0');
  assert.ok(!/^(led|sw)\[[012]\]$|^clk$/.test(pin), `${pin}: a pin of its module's`);
  await change('0', 'pin', 'led6_rgb[0]');
  await until({ 0: 'led6_rgb[0]' });
  await change('0', 'line', '5');
  await until({ 5: 'led6_rgb[0]' });
  await click('.circ-add-emio');
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-emio-row`).length === 2, [SIDE], { what: 'its second line' });
  await change('0', 'pin', 'sw[3]');
  await until({ 0: 'sw[3]', 5: 'led6_rgb[0]' });
  // (a number another line has: the two swapped)
  await change('0', 'line', '5');
  await until({ 0: 'led6_rgb[0]', 5: 'sw[3]' });
  // refused, the part as it was: a pin the other line is on, a number that is no line
  await change('0', 'pin', 'sw[3]');
  await page.waitFor((w) => window.__console().includes(w), [BOTH], { what: 'the pin\'s refusal' });
  await until({ 0: 'led6_rgb[0]', 5: 'sw[3]' });
  await change('5', 'line', '64');
  await page.waitFor((w) => window.__console().includes(w), [NO_LINE], { what: 'the number\'s refusal' });
  await until({ 0: 'led6_rgb[0]', 5: 'sw[3]' });
  await click('.circ-emio-row .circ-emio-remove');
  await until({ 5: 'sw[3]' });

  let saved;
  for (const t = Date.now(); Date.now() - t < 15000; await new Promise((r) => setTimeout(r, 100))) {
    saved = JSON.parse(await readWs(env, 'BenchEmio', BENCH_PATH)).parts.find((p) => p.id === 'F1').psEmio;
    if (JSON.stringify(saved) === '{"5":"sw[3]"}') break;
  }
  assert.deepEqual(saved, { 5: 'sw[3]' });
  await select('M1', 'uno');
  assert.equal(await page.eval((s) => document.querySelectorAll(`${s} .circ-add-emio, ${s} .circ-emio-row`).length, SIDE), 0);

  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await select('F1', 'zybo');
    await page.waitFor((s) => document.querySelector(`${s} .circ-add-emio`)?.textContent === '+ Linha EMIO', [SIDE], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((s) => { const r = document.querySelector(`${s} .circ-emio-row`), q = (c) => r.querySelector(c).title; return [r.closest('label').querySelector('span').textContent, q('.circ-emio-line'), q('.circ-emio-pin'), q('.circ-emio-remove'), document.querySelector(`${s} .circ-add-emio`).title]; }, SIDE),
      ['Linha EMIO', 'a linha do GPIO do PS, 0 a 31 o seu banco 2, 32 a 63 o seu banco 3', 'o pino da sua placa em que a linha está', 'Remover a linha EMIO', 'Pôr uma linha do GPIO do PS num pino da sua placa, através da PL']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
  assert.deepEqual(lines, [`WARNING: bench.circ.json: ${BOTH}`, `WARNING: bench.circ.json: ${NO_LINE}`]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
