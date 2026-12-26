// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#10947): the analog Circuit examples opened on their bench and tried: rc-circuit's generator and capacitor on the
// oscilloscope, a trace each, 100 Hz at 2 ms a division; oscillator-circuit's output and capacitor, 2.3 Hz, its LED
// blinking. Each part drawn, Check Circuit and the run with no warnings. (Their figures: test/analog-examples.test.js.)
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
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas [data-id=OSC1] .circ-scope-trace`).length === 2, [ED], { what: `${ex}: two traces` });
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
