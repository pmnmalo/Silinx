// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#10947): the analog Circuit examples opened on their bench and tried: rc-circuit's generator and capacitor on the
// oscilloscope, a trace each, 100 Hz at 2 ms a division; oscillator-circuit's output and capacitor, 2.3 Hz, its LED
// blinking; debounce-circuit's button held, one count of the clean one; pwm-circuit's duty cycle turned; ladder-circuit's
// staircase; nightlight-circuit's light turned down, its LED lit. Each part drawn, Check Circuit and the run with no
// warnings. (Their figures: test/analog-examples.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const centre = (page, sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
const knob = async (page, input) => page.click(await centre(page, `${ED} .circ-canvas [data-id=OSC1] [data-input="${input}"] rect`));
// the oscilloscope's measurements of a channel, once they match
const measured = (page, re) => page.waitFor((ed, src) => [...document.querySelectorAll(`${ed} .circ-canvas [data-id=OSC1] .circ-scope-meas`)].some((t) => new RegExp(src).test(t.textContent)), [ED, re.source], { what: String(re), timeout: 30000 });

// the example `ex` as a project of its own, open on its bench, checked, then tried
async function tried(page, ex, name) {
  await makeProject(env, { name, template: ex });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  const m = JSON.parse(await env.server.api('GET', `/api/projects/${name}/file?path=bench.circ.json`));
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed, ids) => ids.every((id) => document.querySelector(`${ed} .circ-canvas [data-id="${id}"]`)), [ED, m.parts.map((p) => p.id)], { what: `${ex}: every part drawn` });
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [], { what: `${ex}: checked, no warnings` });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: `${ex}: tried` });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
}
async function stopped(page) {
  await page.key('Escape');
  await page.waitFor((ed) => !document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'stopped' });
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
  assert.deepEqual(page.console.filter((c) => ['error', 'warning', 'warn'].includes(c.type)).map((c) => c.text), []);
}

uiTest('#10947 rc-circuit: its bench drawn, checked and tried, the generator and the capacitor on the oscilloscope', E, async (page) => {
  await tried(page, 'rc-circuit', 'RcEx');
  await measured(page, /^CH2 .*Vpp 4\.93 V/);
  await knob(page, 'scope-t-up');
  await measured(page, /^CH1 f 100 Hz T 10 ms D 50 % Vpp 5 V Vavg 2\.5 V/);
  await measured(page, /^CH2 f 100 Hz T 10 ms D 50 % Vpp 4\.93 V Vavg 2\.5 V/);
  await stopped(page);
}, { timeout: 180000 });

uiTest('#10947 oscillator-circuit: its bench drawn, checked and tried, 2.3 Hz on the oscilloscope, its LED blinking', E, async (page) => {
  await tried(page, 'oscillator-circuit', 'OscEx');
  await measured(page, /^CH2 f 2\.(29|3) Hz T 43\d ms D 3[34](\.\d)? %/);
  for (const on of [true, false, true]) {
    await page.waitFor((ed, want) => document.querySelector(`${ed} .circ-canvas [data-id=D1] .circ-led`)?.classList.contains('lit') === want, [ED, on], { what: `the LED ${on ? 'lit' : 'off'}`, timeout: 30000 });
  }
  await stopped(page);
}, { timeout: 180000 });

const lit = (page, label, want) => page.waitFor((ed, l, on) => {
  const id = window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === l).id;
  return document.querySelector(`${ed} .circ-canvas [data-id=${id}] .circ-led`)?.classList.contains('lit') === on;
}, [ED, label, want], { what: `${label} ${want ? 'lit' : 'off'}`, timeout: 30000 });
const reads = (page, id, re) => page.waitFor((ed, i, src) => new RegExp(src).test(document.querySelector(`${ed} .circ-canvas [data-id=${i}] .circ-meter-text`)?.textContent ?? ''), [ED, id, re.source], { what: `${id} ${re}`, timeout: 30000 });

uiTest('#10947 debounce-circuit: its button held, the clean count goes to one', E, async (page) => {
  await tried(page, 'debounce-circuit', 'DebounceEx');
  for (const k of [0, 1, 2]) await lit(page, `clean[${k}]`, false);
  // (held until it counts: a click, pressed and let go at once, is shorter than the filter's time)
  const at = await centre(page, `${ED} .circ-canvas [data-id=B1] .circ-btn-body`);
  await page.mouse('mousePressed', at.x, at.y, { button: 'left', clickCount: 1 });
  await lit(page, 'clean[0]', true);
  await page.mouse('mouseReleased', at.x, at.y, { button: 'left', clickCount: 1 });
  for (const k of [1, 2]) await lit(page, `clean[${k}]`, false);
  await stopped(page);
}, { timeout: 180000 });

uiTest('#10947 pwm-circuit: its mean on the voltmeter follows the duty cycle turned', E, async (page) => {
  await tried(page, 'pwm-circuit', 'PwmEx');
  await reads(page, 'VM1', /^2\.[45]\d* V$/);
  await page.click(await centre(page, `${ED} .circ-canvas [data-id=FG1] [data-input="sense-up"] rect`));
  await reads(page, 'VM1', /^2\.[78]\d* V$/);
  await stopped(page);
}, { timeout: 180000 });

uiTest('#10947 ladder-circuit: its staircase on the oscilloscope, up to 4.68 V', E, async (page) => {
  await tried(page, 'ladder-circuit', 'LadderEx');
  await measured(page, /^CH1 f 3\.1\d Hz T 3\d\d ms .*Vpp 4\.68 V/);
  await stopped(page);
}, { timeout: 180000 });

uiTest('#10947 nightlight-circuit: the light turned down, its LED lit', E, async (page) => {
  await tried(page, 'nightlight-circuit', 'NightEx');
  await reads(page, 'VM1', /^2\.38 V$/);
  await lit(page, 'light', false);
  await page.click(await centre(page, `${ED} .circ-canvas [data-id=LDR1] [data-input="sense-down"] rect`));
  await lit(page, 'light', true);
  await reads(page, 'VM1', /^2\.98 V$/);
  await stopped(page);
}, { timeout: 180000 });
