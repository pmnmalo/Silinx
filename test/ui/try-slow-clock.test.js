// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#10301): Try it with the FPGA's clock slowed to 1 Hz and 10 Hz: blinky's lit LED (one always is) drawn lit in every
// frame, most of them with no clock cycle, and at Real time after it; its digits stay shown. They were dark most of the time.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_DOC, onBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const BAR = '.doc:not([hidden]) .circ-simbar';

uiTest('#10301 blinky on a Basys2, its clock at 1 Hz and 10 Hz: one LED drawn lit in every frame', () => env, async (page) => {
  await makeProject(env, { name: 'SlowClock', template: 'blinky-fpga' });
  await page.setViewport(1680, 1050);
  await page.openProject('SlowClock');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'SlowClock' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  await page.eval(async () => (await import('/js/circuit-try-bench.js')).tryOnBench());
  await onBench(page, { what: 'running on the bench' });
  await page.waitFor((d) => window.SilinxApp.findDoc(d).circuitEditor.sim()?.time > 1e8, [BENCH_DOC], { what: '0.1 s of the board\'s time', timeout: 60000 });
  for (const rate of ['hz:1', 'hz:10', '1']) {
    await page.eval((b, r) => { const s = document.querySelector(`${b} .sysemu-speed`); s.value = r; s.dispatchEvent(new Event('change')); }, BAR, rate);
    // (each frame of 1.5 s as drawn, the first ones, of the run still in flight, too)
    const seen = await page.eval((d) => new Promise((ok) => {
      const lit = {}, digits = {}, sim = () => window.SilinxApp.findDoc(d).circuitEditor.sim(), t0 = performance.now(), at = sim().time;
      const look = () => {
        const n = document.querySelectorAll('.doc:not([hidden]) rect.circ-bd-led.circ-bd-on').length;
        const b = Object.values(sim().boards()).find((x) => x.leds);
        lit[n] = (lit[n] ?? 0) + 1;
        digits[b.digits.filter(Boolean).length] = 1;
        if (performance.now() - t0 < 1500) requestAnimationFrame(look); else ok({ lit, digits: Object.keys(digits), leds: document.querySelectorAll('.doc:not([hidden]) rect.circ-bd-led').length, ns: sim().time - at });
      };
      look();
    }), BENCH_DOC);
    assert.equal(seen.leds, 8, rate);
    // (blinky's knight rider: one LED, two in a frame its light moves in)
    assert.deepEqual(Object.keys(seen.lit).filter((n) => n !== '1' && n !== '2'), [], `${rate}: ${JSON.stringify(seen.lit)}`);
    assert.ok(seen.ns > 0, `${rate}: its time goes on`);
    assert.deepEqual(seen.digits, ['4'], `${rate}: its four digits`);
  }
  await stopBench(page);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });
