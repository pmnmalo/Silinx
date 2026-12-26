// UI (#11044): the Explorer 16/32 with the dsPIC33EP512MU810's module, its example blinky-dspic33 on its bench in the browser
// edition: Try it builds its C in the page by Silinx's XC16 (its worker, the package's tarball the pinned one, kept by the local
// server and given to the page's Cache Storage), then runs it: the LCD's rows ("Knight rider"), its LEDs; S3 pressed on the drawing,
// the binary counter; stopped, dark. The Build's lines exact, no warning. Skipped until the package pinned builds this chip (NO_DSPIC33).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { NO_DSPIC33 } from '../xc16-example-build.mjs';   // (SILINX_XC16_DIR, the tests' shared folder)
import { XC16_OPEN, XC16_OPEN_NAME } from '../../core/xc16-pin.js';

let env, tarball = null;
before(async () => {
  env = await setupUi();
  if (NO_DSPIC33 || env.skip) return;
  const { xc16OpenDir, xc16OpenFolder } = await import('../../server/xc16-open.js');
  await xc16OpenFolder();
  tarball = fs.readFileSync(path.join(xc16OpenDir(), 'package.tgz')).toString('base64');
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])', ART = `${ED} .circ-board-art`;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const lit = (page) => page.eval((a) => [...document.querySelectorAll(`${a} .circ-bd-led.circ-bd-on`)].map((e) => e.dataset.part), ART);
const title = (page, text) => page.waitFor((a, t) => document.querySelector(`${a} .circ-exp-lcd[data-row="0"]`)?.textContent.trim() === t, [ART, text], { what: `the LCD: ${text}`, timeout: 120000 });
// (the emulation slowed down to keep up: this computer's speed, not the design's)
const SLOW = /^WARNING: Try it: bench: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up$/;

uiTest('#11044 blinky-dspic33 in the browser edition: Try it builds its C in the page and runs it, its LCD and LEDs, S3 pressed on the drawing', E, async (page) => {
  await makeProject(env, { name: 'DspTry', template: 'blinky-dspic33' });
  await page.openProject('DspTry');
  await page.eval(async (url, b64) => {
    await (await caches.open('silinx-xc16')).put(url, new Response(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
  }, XC16_OPEN.url, tarball);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((a) => window.Silinx.project?.name === 'DspTry' && document.querySelectorAll(`${a} .circ-bd-led`).length === 8, [ART], { what: 'the bench, its LEDs drawn' });
  await page.eval(browserEdition, true);
  try {
    const from = (await lines(page)).length;
    await page.click(`${ED} .circ-sim-btn`);
    await title(page, 'Knight rider');
    await page.waitFor((a) => [...document.querySelectorAll(`${a} .circ-bd-led.circ-bd-on`)].some((e) => e.dataset.part !== 'D10'), [ART], { what: 'an LED lit', timeout: 30000 });
    if (process.env.SILINX_UI_PICTURE) await page.screenshot(process.env.SILINX_UI_PICTURE);   // (a picture of it, by hand)
    const said = (await lines(page)).slice(from).filter((l) => l && !SLOW.test(l));
    assert.ok(said.includes(`dspic: its program (2 C and assembly file(s) of dspic/) for the Explorer 16/32 (dsPIC33EP512MU810), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2).`), said.join('\n'));
    assert.ok(said.some((l) => /^dspic: its firmware dspic\/build\/blinky\.hex, \d+ program word\(s\)\.$/.test(l)), said.join('\n'));
    assert.deepEqual(said.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
    await page.eval((ed) => {
      const b = document.querySelector(`${ed} [data-input="bd-btn"][data-res="S3"]`), r = b.getBoundingClientRect();
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0 }));
      document.querySelector(`${ed} svg.circ-canvas`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    }, ED);
    await title(page, 'Binary counter');
    await page.click(`${ED} .circ-sim-btn`);
    await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
    assert.deepEqual(await lit(page), []);
  } finally { await page.eval(browserEdition, false); }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000, skip: NO_DSPIC33 });
