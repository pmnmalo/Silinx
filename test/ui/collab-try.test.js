// UI (#8135: the Board Emulator's #4002 part 4 in Try it): a viewer follows the owner's Try it, two participants in one
// test: the owner runs Try it (gates, on the Basys2): the viewer's own opens; the owner's switches (clicked) and a button
// (kept pressed, then let go) are the viewer's board's too, its LEDs the same; the owner pauses and changes the rate (a
// factor of real time, then a clock's rate): the viewer's Try it too; the viewer's own click on its board is browsing
// alone (the owner's next switch not followed). No warnings at either page.
// (The Board Emulator's own test, test/ui/collab-emu.test.js, goes with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DOC = 'sysemu:bench.circ.json', EMU = '.doc:not([hidden]) .sys-emu';

const warnings = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)/.test(l));
async function join(link, name) {
  const p = await env.newPage(env.server.url);
  await p.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await p.goto(`${new URL(link).origin}/?f=1${new URL(link).hash}`);
  await p.waitDialog('Follow a Shared Project');
  await p.fill('.dlg-overlay input[data-field=name]', name);
  await p.dialogButton('Follow');
  await p.waitFor(() => window.Silinx?.project?.name && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
  return p;
}
// the board: its switches and buttons on, its LEDs lit, running, its rate
const look = (id) => {
  const d = window.SilinxApp.findDoc(id), st = d?.emulator?.state?.();
  if (!st || !d.el.querySelector('.sys-emu .emu-sw')) return null;
  return JSON.stringify({ inputs: [...d.el.querySelectorAll('.sys-emu :is(.emu-sw, .emu-btn)')].map((e) => e.classList.contains('on')),
    leds: [...d.el.querySelectorAll('.sys-emu .emu-led')].map((l) => l.style.background), running: st.running, rate: d.el.querySelector('select.sysemu-speed').value });
};
const board = async (page) => JSON.parse(await page.eval(look, DOC));
// (the viewer's board as the owner's, within 20 s)
const same = async (page, fp, what) => {
  const want = await page.eval(look, DOC);
  let got;
  for (const end = Date.now() + 20000; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if ((got = await fp.eval(look, DOC)) === want) return JSON.parse(want);
  assert.fail(`${what}: the viewer's ${got}, the owner's ${want}`);
};
const settle = (page) => new Promise((r) => setTimeout(r, 800)).then(() => board(page));
const sw = (k) => `${EMU} .emu-sw[title^="SW${k}: "]`;

uiTest('#8135 a viewer follows the owner\'s Try it: its switches and a button, the LEDs, pause and rate; its own click browses alone', E, async (page) => {
  await makeProject(env, { name: 'GatesTry', template: 'gates-fpga' });
  await page.openProject('GatesTry');
  const link = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.sharedLink(); });
  const fp = await join(link, 'Rui');
  try {
    await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
    await page.waitFor((id) => window.SilinxApp.findDoc(id)?.emulator?.state()?.running, [DOC], { what: 'the owner\'s Try it', timeout: 120000 });
    await fp.waitFor((id) => window.Silinx.active?.id === id && window.SilinxApp.findDoc(id)?.emulator?.state()?.running, [DOC], { what: 'the viewer\'s Try it', timeout: 120000 });
    const first = await same(page, fp, 'the same board');
    // the owner's switches: the viewer's too, its LEDs the same (SW1 and SW0 on: 3, a prime, gates' LEDs lit)
    await page.click(sw(0));
    await page.click(sw(1));
    await settle(page);
    const two = await same(page, fp, 'two switches on');
    assert.equal(two.inputs.filter(Boolean).length, 2);
    assert.notDeepEqual(two.leds, first.leds, 'the switches changed the LEDs');
    // a button kept pressed (as Shift+click keeps it), then let go
    const press = () => page.eval((e) => document.querySelector(`${e} .emu-btn`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, shiftKey: true })), EMU);
    await press();
    await settle(page);
    assert.equal((await same(page, fp, 'a button pressed')).inputs.filter(Boolean).length, 3);
    await press();
    await settle(page);
    assert.equal((await same(page, fp, 'the button let go')).inputs.filter(Boolean).length, 2);
    // the owner pauses, then changes the rate: a factor of real time, then a clock's rate
    await page.click(`${EMU} .sysemu-run`);
    assert.equal((await same(page, fp, 'paused')).running, false);
    const rate = (v) => page.eval((e, x) => { const s = document.querySelector(`${e} select.sysemu-speed`); s.value = x; s.dispatchEvent(new Event('change')); }, EMU, v);
    await rate('0.01');
    assert.equal((await same(page, fp, 'a factor of real time')).rate, '0.01');
    await rate('hz:1000');
    assert.equal((await same(page, fp, 'a clock\'s rate')).rate, 'hz:1000');
    await page.click(`${EMU} .sysemu-run`);
    assert.equal((await same(page, fp, 'running again')).running, true);
    // the viewer's own click on its board: browsing alone; the owner's next switch not followed
    await fp.click(sw(3));
    await fp.waitConsole(/^Browsing alone: Ana is no longer followed \(Follow Ana, in the toolbar, follows them again\)\.$/m);
    await page.click(sw(2));
    await new Promise((r) => setTimeout(r, 1000));
    const on = (p, n) => p.eval((s) => document.querySelector(s).classList.contains('on'), sw(n));
    assert.deepEqual([await on(fp, 0), await on(fp, 1), await on(fp, 2), await on(fp, 3)], [true, true, false, true], 'its own switch, not the owner\'s next');
    assert.deepEqual(await warnings(fp), []);
    assert.deepEqual(await warnings(page), []);
    assert.deepEqual(fp.errors, []);
  } finally { await fp.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
}, { timeout: 300000 });
