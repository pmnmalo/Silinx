// UI (#8135: the Board Emulator's #1512 in Try it): Try it's board prints: the board as shown, its switches and LEDs in
// their current state, its side panel (its FPGA's Watch, a signal in it) and the emulation's time, without its commands
// (its toolbar, selects, buttons); one page, the project and its title named. A switch no port is wired to clicked: no
// error (#8144: it threw). No warnings.
// (The Board Emulator's own test, test/ui/print-emulator.test.js, goes with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { capturePrints, confirmPrint, printOn, printed } from './print-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';

uiTest('#8135 Try it\'s board prints the board in its current state, the Watch and the time', E, async (page) => {
  await makeProject(env, { name: 'PrTry', template: 'blinky-fpga' });
  await page.openProject('PrTry');
  await capturePrints(page);
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  await page.waitFor((e) => document.querySelector(`${e} .emu-sw`) && document.querySelector(`${e} .emu-watch-add`) && window.Silinx.active?.emulator?.state()?.running, [EMU], { what: 'Try it\'s board', timeout: 90000 });
  // a switch up (blinky's first, not wired to the design: no error, #8144), a signal watched, then paused (its state still)
  await page.eval((e) => {
    document.querySelector(`${e} .emu-sw`).click();
    const sel = document.querySelector(`${e} .emu-watch-add`);
    sel.value = [...sel.options].find((o) => /\bsw$/.test(o.textContent)).value;
    sel.dispatchEvent(new Event('change'));
    window.Silinx.active.emulator.pause();
  }, EMU);
  await page.waitFor((e) => {
    const t = document.querySelector(`${e} > .doc-status .ds-f`)?.textContent, now = Date.now(), w = window.__tryTime;
    if (!/^t = /.test(t || '') || w?.t !== t) { window.__tryTime = { t, at: now }; return false; }
    return now - w.at >= 1000;
  }, [EMU], { what: 'the time, paused and still' });
  const live = await page.eval((e) => ({
    time: document.querySelector(`${e} > .doc-status .ds-f`).textContent,
    sw: [...document.querySelectorAll(`${e} .emu-sw`)].map((x) => x.className),
    leds: document.querySelectorAll(`${e} .emu-led`).length,
  }), EMU);
  assert.ok(await printOn(page));
  await page.click('#toolbar .tb-btn[data-cmd=print]');
  await confirmPrint(page);
  const html = await printed(page, 1);
  assert.match(html, /<header class="pv-head"><b>Try it \(top\)<\/b><span>Project: PrTry<\/span><\/header>/);
  assert.ok(html.includes(`<p class="pv-emu-time">${live.time}</p>`), live.time);
  const body = html.slice(html.indexOf('<main'));
  // the board: its switches as they are (the first one up), its LEDs, its PCB; the Watch and its signal
  assert.deepEqual([...body.matchAll(/<div class="(emu-sw[^"]*)"/g)].map((m) => m[1]), live.sw);
  assert.ok(live.sw.some((c) => /\bon\b/.test(c)), live.sw.join());
  assert.equal((body.match(/<div class="emu-led/g) || []).length, live.leds);
  assert.match(body, /class="emu-pcb"/);
  assert.match(body, /<td class="emu-watch-name" title="top\.sw"[^>]*>sw<\/td>/);
  // not its commands
  assert.doesNotMatch(body, /class="asm-toolbar"|<select|<button|emu-watch-ch/);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
});
