// UI (#8135: the Board Emulator's #5121 in Try it; on the bench's drawing since #8372): Try it's board on a phone (375 ×
// 812 and 430 × 932, with touch): the bench's drawing fitted to the width (no sideways scroll); a finger's tap on the
// board's drawn switch toggles it (the design's LEDs follow: SW2 then SW0, a prime), a finger held on a drawn button holds
// it down until it is lifted. Its strip of switches and buttons, 44 px each, in its FPGA's box (#8520, the old view's
// #5121): a tap on it the drawing's input, both showing the same state, running and paused; none on a desktop or a
// tablet. No warnings.
// (The Board Emulator's own test, test/ui/phone-emu.test.js, goes with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard, benchLeds, untilBenchLeds } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const D = '.doc:not([hidden])';
const box = (page, sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) }; }, sel);
// the drawn switch `part` up (its knob in the top half of its body) and the drawn button down
const up = (page, sel, part) => page.eval((s, p) => { const g = document.querySelector(`${s} [data-part="${p}"]`), [body, knob] = g.querySelectorAll('rect'); return +knob.getAttribute('y') < +body.getAttribute('y') + +body.getAttribute('height') / 4; }, sel, part);
const down = (page, sel, part) => page.eval((s, p) => !!document.querySelector(`${s} [data-part="${p}"] .circ-bd-pressed`), sel, part);
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}

for (const [w, h] of [[375, 812], [430, 932]]) {
  uiTest(`#8135 phone ${w}×${h}: Try it's board fitted to the width, its switches and buttons by touch on the drawing`, E, async (page) => {
    await page.setViewport(w, h);
    await makeProject(env, { name: `PhoneTry_${w}`, template: 'gates-fpga' });
    await page.openProject(`PhoneTry_${w}`);
    const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
    await new Promise((r) => setTimeout(r, 1000));   // (its refit once Try it's panel opened, #8459)
    assert.equal(await page.eval(() => document.documentElement.dataset.pane), 'doc');
    // the board: within the canvas's width, most of it, nothing scrolling sideways
    const canvas = await box(page, `${D} svg.circuit-editor, ${D} .circ-canvas svg`), board = await box(page, sel);
    assert.ok(board.x >= canvas.x - 1 && board.right <= canvas.right + 1 && board.w >= 0.7 * canvas.w, JSON.stringify({ canvas, board }));
    assert.equal(await page.eval(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll');
    // SW2 tapped first (the design's primes need it), then SW0: drawn up, the design's LEDs change (a prime, 0b0101);
    // again: down, as they were
    await clickOnBoard(page, sel, 'sw2', { touch: true });
    await page.waitFor((s) => { const g = document.querySelector(`${s} [data-part="sw2"]`), [b, k] = g.querySelectorAll('rect'); return +k.getAttribute('y') < +b.getAttribute('y') + +b.getAttribute('height') / 4; }, [sel], { what: 'SW2 up' });
    await new Promise((r) => setTimeout(r, 300));
    const before = (await benchLeds(page, node)).join();
    await clickOnBoard(page, sel, 'sw0', { touch: true });
    await untilBenchLeds(page, node, (l) => l.join() !== before, { what: 'the LEDs follow SW0' });
    assert.equal(await up(page, sel, 'sw0'), true, 'SW0 drawn up');
    await clickOnBoard(page, sel, 'sw0', { touch: true });
    await untilBenchLeds(page, node, (l) => l.join() === before, { what: 'the LEDs as they were' });
    assert.equal(await up(page, sel, 'sw0'), false, 'SW0 drawn down');
    // BTN0 held by a finger: drawn down while it is held, up once it is lifted (and the design saw it, #8457)
    if (!chromeOnly) {
      const lift = await clickOnBoard(page, sel, 'btn0', { touch: true, hold: true });
      await page.waitFor((s) => !!document.querySelector(`${s} [data-part="btn0"] .circ-bd-pressed`), [sel], { what: 'BTN0 held' });
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await down(page, sel, 'btn0'), true, 'still held');
      await lift();
      await page.waitFor((s) => !document.querySelector(`${s} [data-part="btn0"] .circ-bd-pressed`), [sel], { what: 'BTN0 let go', timeout: 30000 });
    }
    await noWarnings(page);
  }, { tablet: 'portrait', timeout: 180000 });
}

// (#8520) a phone's strip of the board's switches and buttons, in its FPGA's box of the Try it panel (the old view's #5121,
// back on a phone, the maintainer's decision): each the board's name of it and the design's bit, 44 px for a finger; a tap
// on it sets the input a tap on the drawing sets, and both show the same state, running and paused
const STRIP = `${D} .circ-simbar .sysemu-fpga .emu-touch`;
const strip = (page) => page.eval((s) => [...document.querySelectorAll(`${s} button`)].map((b) => [b.querySelector('.res').textContent, b.querySelector('.bit').textContent, b.classList.contains('on'), b.getAttribute('aria-pressed') === 'true']), STRIP);
const stripOn = async (page, n) => (await strip(page)).find(([r]) => r === n)[2];
// a finger on the strip's button `n`: tapped, or held (what lifts it returned)
async function onStrip(page, n, { hold = false } = {}) {
  const at = await page.eval((s, x) => { const b = [...document.querySelectorAll(`${s} button`)].find((e) => e.querySelector('.res').textContent === x); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, STRIP, n);
  const lift = () => page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y, id: 1, radiusX: 1, radiusY: 1, force: 1 }] });
  if (!hold) await lift();
  return lift;
}

uiTest('#8520 phone: the strip of the board\'s switches and buttons in its FPGA\'s box; a tap there and a tap on the drawing set the same input, shown the same in both, running and paused; Portuguese', E, async (page) => {
  await page.setViewport(390, 844);
  await makeProject(env, { name: 'PhoneStrip', template: 'gates-fpga' });
  await page.openProject('PhoneStrip');
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  await page.waitFor((s) => document.querySelector(s)?.getClientRects().length > 0, [STRIP], { what: 'the strip shown' });
  // (in the board's order, as its silkscreen has them left to right; its design's bits, "—" for one it does not use; a finger's 44 px)
  assert.deepEqual(await strip(page), ['SW7', 'SW6', 'SW5', 'SW4', 'SW3', 'SW2', 'SW1', 'SW0', 'BTN3', 'BTN2', 'BTN1', 'BTN0']
    .map((n) => [n, { SW3: 'sw[3]', SW2: 'sw[2]', SW1: 'sw[1]', SW0: 'sw[0]' }[n] ?? '—', false, false]));
  assert.deepEqual(await page.eval((x) => [...new Set([...document.querySelectorAll(`${x} button`)].map((b) => Math.round(b.getBoundingClientRect().height)))], STRIP), [44]);
  assert.deepEqual(await page.eval((x) => [...document.querySelectorAll(`${x} button.nc`)].length, STRIP), 8);   // (dimmed: SW7 to SW4, the buttons)
  // SW2 tapped on the strip: drawn up on the board, on on the strip; SW0 tapped on the drawing: on on the strip, the LEDs follow
  await onStrip(page, 'SW2');
  await page.waitFor((s) => { const g = document.querySelector(`${s} [data-part="sw2"]`), [b, k] = g.querySelectorAll('rect'); return +k.getAttribute('y') < +b.getAttribute('y') + +b.getAttribute('height') / 4; }, [sel], { what: 'SW2 drawn up' });
  assert.equal(await stripOn(page, 'SW2'), true, 'SW2 on on the strip');
  await new Promise((r) => setTimeout(r, 300));
  const before = (await benchLeds(page, node)).join();
  await clickOnBoard(page, sel, 'sw0', { touch: true });
  await untilBenchLeds(page, node, (l) => l.join() !== before, { what: 'the LEDs follow SW0' });
  assert.deepEqual([await up(page, sel, 'sw0'), await stripOn(page, 'SW0')], [true, true], 'SW0 on, the drawing\'s and the strip\'s');
  // paused: the strip's tap and the drawing's still one input, shown in both at once
  await page.click(`${D} .circ-simbar .sysemu-run`, { text: '⏸ Pause' });
  await page.waitFor(() => !/Pause/.test(document.querySelector('.doc:not([hidden]) .circ-simbar .sysemu-run').textContent), [], { what: 'paused' });
  await onStrip(page, 'SW0');
  assert.deepEqual([await up(page, sel, 'sw0'), await stripOn(page, 'SW0')], [false, false], 'SW0 off, paused: by the strip');
  await clickOnBoard(page, sel, 'sw2', { touch: true });
  assert.deepEqual([await up(page, sel, 'sw2'), await stripOn(page, 'SW2')], [false, false], 'SW2 off, paused: by the drawing');
  assert.equal(await page.eval((i) => JSON.stringify(window.Silinx.active.circuitEditor.sim().boards()[i].ins), await page.eval((n) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => (p.label || p.id) === n).id, node)), '{"sw2":false,"sw0":false}');
  await page.click(`${D} .circ-simbar .sysemu-run`, { text: '▶ Run' });
  // BTN0 held on the strip: down on the drawing and on the strip while the finger is on it, up in both once lifted
  if (!chromeOnly) {
    const lift = await onStrip(page, 'BTN0', { hold: true });
    await page.waitFor((s) => !!document.querySelector(`${s} [data-part="btn0"] .circ-bd-pressed`), [sel], { what: 'BTN0 held' });
    assert.equal(await stripOn(page, 'BTN0'), true, 'BTN0 down on the strip');
    await lift();
    await page.waitFor((s) => !document.querySelector(`${s} [data-part="btn0"] .circ-bd-pressed`), [sel], { what: 'BTN0 let go', timeout: 30000 });
    await page.waitFor((x) => ![...document.querySelectorAll(`${x} button`)].find((b) => b.querySelector('.res').textContent === 'BTN0').classList.contains('on'), [STRIP], { what: 'BTN0 up on the strip' });
  }
  // in Portuguese: its name for a screen reader
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((x) => document.querySelector(x)?.getAttribute('aria-label') === 'Interruptores e botões', [STRIP], { what: 'Portuguese' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await noWarnings(page);
}, { tablet: 'portrait', timeout: 180000 });

// (#8520) on a desktop and on a tablet, the board's own switches and buttons are large enough: no strip shown
for (const [what, tablet] of [['desktop', null], ['tablet', 'portrait']]) {
  uiTest(`#8520 ${what}: Try it's FPGA box shows no strip of switches and buttons (a phone's only)`, E, async (page) => {
    await makeProject(env, { name: `NoStrip_${what}`, template: 'gates-fpga' });
    await page.openProject(`NoStrip_${what}`);
    await tryOwnOnBench(page);
    await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .circ-simbar .sysemu-fpga'), [], { what: 'its FPGA\'s box' });
    await page.waitFor((x) => !!document.querySelector(x), [STRIP], { what: 'the strip made' });
    assert.deepEqual(await page.eval((x) => [innerWidth >= 600, document.querySelector(x).getClientRects().length], STRIP), [true, 0]);
    await noWarnings(page);
  }, { ...(tablet ? { tablet } : {}), timeout: 180000 });
}
