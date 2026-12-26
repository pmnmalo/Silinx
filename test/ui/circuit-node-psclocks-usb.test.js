// UI (#6675, the bench-only design #6431): a Zynq's PS clocks and a board's USB id in a bench board part's Properties, as
// the System editor's side panel had them. uart-zynq's bench, an Uno placed on it: the Zybo Z7's FCLK0 and CPU clock set,
// an FCLK0 its IO PLL cannot make refused with the System's words in the console, its CPU clock emptied (its board's
// again); the Uno's USB id and serial number set, a vendor id that is none refused; no PS clocks on the Uno. Saved on the
// bench and read back; its serial number on this computer, not on the bench (#8232), Forget emptying it; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const BAD_FCLK = "zybo: FCLK0 at 77 MHz: its IO PLL's 1000 MHz divided by two divisors of 1 to 63: the nearest it makes, 76.923 MHz or 83.333 MHz";
const BAD_USB = "uno: its USB vendor id 'xyz' is not 4 hexadecimal digits";

uiTest('#6675 a Zynq\'s PS clocks and a board\'s USB id in its Properties: set, refused in the console, saved; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchClocks', template: 'uart-zynq' });   // (bench-only: its Zybo Z7 and a terminal)
  const bench0 = JSON.parse(await readWs(env, 'BenchClocks', BENCH_PATH));
  bench0.parts.push({ id: 'M1', type: 'arduino-uno', label: 'uno', x: 0, y: 400 });
  bench0.parts.push({ id: 'F2', type: 'fpga-arty-z7', label: 'arty', variant: '20', x: 0, y: 800 });   // (a board whose DDR is described, #4692)
  await env.server.api('PUT', `/api/projects/BenchClocks/file?path=${encodeURIComponent(BENCH_PATH)}`, JSON.stringify(bench0, null, 2));
  await page.setViewport(1440, 900);
  await page.openProject('BenchClocks');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'the bench' });
  const part = (id) => page.eval((i) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i), id);
  const select = async (id, node) => {
    await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
    await page.waitFor((ed, n) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === `Device ${n}`), [ED, node], { what: `${node}'s properties` });
  };
  const set = (cls, value) => page.eval((ed, c, v) => { const el = document.querySelector(`${ed} .circ-selection .${c}`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED, cls, value);
  const value = (cls) => page.eval((ed, c) => document.querySelector(`${ed} .circ-selection .${c}`)?.value ?? null, ED, cls);
  const until = (id, key, want) => page.waitFor((i, k, w) => JSON.stringify(window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i)[k] ?? null) === JSON.stringify(w), [id, key, want], { what: `${id}'s ${key}` });

  // (what simulates its PS's program, #4690: its C, interpreted, by default; its compiled ARM code; back)
  await select('F1', 'zybo');
  const engine = () => page.eval((ed) => { const s = document.querySelector(`${ed} .circ-selection [data-prop=psEngine]`); return s && [s.value, [...s.options].map((o) => o.textContent)]; }, ED);
  const choose = (v) => page.eval((ed, x) => { const s = document.querySelector(`${ed} .circ-selection [data-prop=psEngine]`); s.value = x; s.dispatchEvent(new Event('change', { bubbles: true })); }, ED, v);
  assert.deepEqual(await engine(), ['', ['Interpreted C', 'Compiled ARM code']]);
  await choose('arm');
  await until('F1', 'psEngine', 'arm');
  await choose('');
  await until('F1', 'psEngine', null);

  // (its PS's program's memory, #4692: none to choose on the Zybo Z7, its DDR not described; the Arty Z7's, set and back)
  const memory = () => page.eval((ed) => { const s = document.querySelector(`${ed} .circ-selection [data-prop=psMem]`); return s && [s.value, [...s.options].map((o) => o.textContent)]; }, ED);
  assert.equal(await memory(), null);
  await select('F2', 'arty');
  assert.deepEqual(await memory(), ['', ['On-chip memory (192 KB)', 'DDR']]);
  const chooseMemory = (v) => page.eval((ed, x) => { const s = document.querySelector(`${ed} .circ-selection [data-prop=psMem]`); s.value = x; s.dispatchEvent(new Event('change', { bubbles: true })); }, ED, v);
  await chooseMemory('ddr');
  await until('F2', 'psMem', 'ddr');
  await chooseMemory('');
  await until('F2', 'psMem', null);

  // the Zybo Z7: its board's clocks as the placeholders, FCLK0 and the CPU's set (MHz here, Hz on the part)
  await select('F1', 'zybo');
  assert.deepEqual(await page.eval((ed) => ['circ-ps-cpu', 'circ-ps-fclk0'].map((c) => document.querySelector(`${ed} .circ-selection .${c}`).placeholder), ED), ['666.667', '50']);
  await set('circ-ps-fclk0', '100');
  await until('F1', 'psClocks', { fclk0: 100e6 });
  await set('circ-ps-cpu', '333.333');
  await until('F1', 'psClocks', { cpu: 333333000, fclk0: 100e6 });
  assert.equal(await value('circ-ps-cpu'), '333.333');
  // refused: an FCLK0 its IO PLL cannot make, the System's words in the console, the part as it was
  await set('circ-ps-fclk0', '77');
  await page.waitFor((w) => window.__console().includes(w), [BAD_FCLK], { what: 'its refusal' });
  assert.deepEqual((await part('F1')).psClocks, { cpu: 333333000, fclk0: 100e6 });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-ps-fclk0`)?.value === '100', [ED], { what: 'its FCLK0 as it was' });
  // the CPU's emptied: its board's again
  await set('circ-ps-cpu', '');
  await until('F1', 'psClocks', { fclk0: 100e6 });
  // (an FPGA board's USB id too)
  await set('circ-usb-id', '0403:6010');
  await until('F1', 'usb', { vendor: '0403', product: '6010' });

  // the Uno: no PS clocks; its USB id and serial number set, a vendor id that is none refused
  await select('M1', 'uno');
  assert.equal(await value('circ-ps-fclk0'), null);
  assert.equal(await engine(), null);
  await set('circ-usb-id', '2341:0043');
  await until('M1', 'usb', { vendor: '2341', product: '0043' });
  await set('circ-usb-serial', 'A1B2');
  // (on this computer, not on the bench, #8232)
  const local = () => page.eval(async () => (await (await fetch(`/api/projects/BenchClocks/board-serials`)).json()).serials);
  await page.waitFor(async () => (await (await fetch('/api/projects/BenchClocks/board-serials')).json()).serials.uno === 'A1B2', [], { what: 'its serial number on this computer' });
  assert.deepEqual((await part('M1')).usb, { vendor: '2341', product: '0043' });
  await set('circ-usb-id', 'xyz');
  await page.waitFor((w) => window.__console().includes(w), [BAD_USB], { what: 'its USB refusal' });
  assert.deepEqual((await part('M1')).usb, { vendor: '2341', product: '0043' });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-usb-id`)?.value === '2341:0043', [ED], { what: 'its USB id as it was' });
  // (its Identify… and Forget; Forget: any board of its kind, null on this computer)
  await select('M1', 'uno');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-usb-serial`)?.value === 'A1B2', [ED], { what: 'its serial number shown' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-usb-serial-row button`)].map((b) => b.textContent), ED), ['Identify…', 'Forget']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-usb-serial`).placeholder, ED), 'any board of its kind');
  await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-usb-forget`).click(), ED);
  await page.waitFor(async () => (await (await fetch('/api/projects/BenchClocks/board-serials')).json()).serials.uno === null, [], { what: 'forgotten' });
  assert.equal(await value('circ-usb-serial'), '');
  assert.deepEqual(await local(), { uno: null });

  // saved on the bench, as the editor has it
  const want = { F1: [{ fclk0: 100e6 }, { vendor: '0403', product: '6010' }], M1: [null, { vendor: '2341', product: '0043' }] };
  const of = (b) => Object.fromEntries(['F1', 'M1'].map((id) => { const p = b.parts.find((x) => x.id === id); return [id, [p.psClocks ?? null, p.usb ?? null]]; }));
  let saved = null;
  for (let t = Date.now(); Date.now() - t < 15000; await new Promise((r) => setTimeout(r, 100))) {
    saved = JSON.parse(await readWs(env, 'BenchClocks', BENCH_PATH));
    if (JSON.stringify(of(saved)) === JSON.stringify(want)) break;
  }
  assert.deepEqual(of(saved), want);

  // in Portuguese: its labels and tips
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await select('F1', 'zybo').catch(() => null);
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection label span`)].some((s) => s.textContent === 'Identificador USB'), [ED], { what: 'Portuguese' });
    const spans = await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection label span`)].map((s) => s.textContent), ED);
    for (const s of ['Relógio do CPU (MHz)', 'FCLK0, o relógio da PL (MHz)', 'Identificador USB', 'Número de série USB']) assert.ok(spans.includes(s), `${s}: ${spans.join(', ')}`);
    assert.deepEqual(await page.eval((ed) => ['circ-ps-cpu', 'circ-ps-fclk0', 'circ-usb-id', 'circ-usb-serial'].map((c) => document.querySelector(`${ed} .circ-selection .${c}`).title), ED),
      ['o seu PLL ARM dividido por 1 a 63, no máximo 667 MHz; vazio: o da placa', 'o relógio da PL vindo do PS: o seu PLL de E/S dividido por dois divisores; vazio: o da placa',
        'fabricante:produto, em hexadecimal (vazio: o da placa)', 'a sua placa distinguida de outra do mesmo tipo, neste computador']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (the console's problems: the two refusals alone, their exact lines)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l))),
    [`WARNING: bench.circ.json: ${BAD_FCLK}`, `WARNING: bench.circ.json: ${BAD_USB}`]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
