// UI: the Colorlight i5 in its extension board (#6640): New Project's board list offers it (its LFE5U-25F in CABGA381, in
// English and in Portuguese); the Board Emulator's drawing of it (#5636): the extension board drawn as the real one (its
// size, its headers P1..P6 where they are, the HDMI connector on its top edge, the USB-C on its bottom one, the button PWR,
// the i5 module in its slot), its LEDs LD0..LD7 on P5 and the modules on its headers (the switches, the buttons) on the
// breadboard under it, each control what is at its centre; the switches lighting the LEDs at its LPF's pins, the module's
// LED D2 (active low) lit at '0'; the drawing in Portuguese (the controls' tips translated, the silkscreen as on the
// board); no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { TEXTS, untranslated } from './i18n-check.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the switches on LD0..LD7, BTN0 on the module's D2 (led_n: lit at '0', so BTN0 pressed lights it)
const I5 = `library ieee; use ieee.std_logic_1164.all;
entity i5 is
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(7 downto 0); led_n : out std_logic);
end i5;
architecture rtl of i5 is
begin
  led <= sw;
  led_n <= not btn(0);
end rtl;
`;

async function emulatorOn(page, name) {
  await makeProject(env, { name, board: 'colorlight-i5', device: resolveBoard('colorlight-i5').device, files: { 'src/i5.vhd': I5 }, top: 'i5' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/i5.vhd'));
  await page.menu('Tools', 'Board Emulator');
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
}
/** The board's parts ([data-part]) in the board's own units: { W, H, name: { x, y, w, h } } (x, y: the centre). */
const geometry = (page) => page.eval(() => {
  const pcb = document.querySelector('.emu-pcb'), r0 = pcb.getBoundingClientRect(), k = pcb.offsetWidth / r0.width;
  const g = { W: pcb.offsetWidth, H: pcb.offsetHeight };
  for (const el of pcb.querySelectorAll('[data-part]')) {
    const r = el.firstElementChild.getBoundingClientRect();
    g[el.dataset.part] = { x: (r.x + r.width / 2 - r0.x) * k, y: (r.y + r.height / 2 - r0.y) * k, w: r.width * k, h: r.height * k };
  }
  return g;
});
const artTexts = (page) => page.eval(() => Object.fromEntries([...document.querySelectorAll('.emu-pcb-art text')].map((t) => [t.textContent, [+t.getAttribute('x'), +t.getAttribute('y')]])));
const silkOf = (page) => page.eval(() => [...document.querySelectorAll('.emu-pcb .ci5-silk')].map((e) => e.textContent));
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
const range = (n, f) => Array.from({ length: n }, (_, k) => f(k));
// (the board 101 x 76 mm at 13 pixels a millimetre, the breadboard 186 under it)
const W = 1313, H = 988, ROOM = 186;

uiTest('#6640 the Colorlight i5 drawn as the real board: its headers, connectors and module where they are; the LEDs and modules under it; each control what is at its centre', E, async (page) => {
  await emulatorOn(page, 'Emu-i5-real');
  const g = await geometry(page);
  assert.deepEqual([g.W, g.H], [W, H + ROOM]);
  assert.deepEqual(await page.eval(() => ['.emu-led', '.emu-sw', '.emu-btn', '.emu-pcb svg[viewBox="0 0 44 64"]'].map((s) => document.querySelectorAll(s).length)), [9, 8, 4, 0]);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-pcb .emu-btn, .emu-pcb .emu-sw, .emu-pcb .emu-power')].filter((c) => {
    c.scrollIntoView({ block: 'center', inline: 'center' });
    const r = c.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !(at === c || c.contains(at));
  }).map((c) => c.title)), []);
  // no power switch on the board: the emulator's by the USB-C (bottom edge), upright, its LED under it
  const sw = await page.eval(() => { const s = document.querySelector('.emu-power-sw').getBoundingClientRect(), l = document.querySelector('.emu-power-led').getBoundingClientRect();
    return { upright: s.height > 2 * s.width, ledUnder: l.top > s.bottom - 2 }; });
  assert.deepEqual(sw, { upright: true, ledUnder: true });
  assert.ok(g.power.y > H * 0.75 && g.power.y < H && g.power.x > 500 && g.power.x < 590, JSON.stringify(g.power));
  // the module's LED D2 on the module (by V7.0), upright on the board; LD7..LD0 on the breadboard, left to right, at its right end
  const xs = await artTexts(page);
  assert.ok(Math.abs(g.led_n0.x - xs['V7.0'][0]) < 40 && g.led_n0.y > xs['V7.0'][1] && g.led_n0.y < H / 2, JSON.stringify(g.led_n0));
  const lds = range(8, (k) => `led${7 - k}`);
  assert.ok(leftToRight(g, lds) && lds.every((n) => g[n].y > H && g[n].y < H + ROOM) && g.led0.x > W - 60, JSON.stringify(g.led0));
  // the switches and the buttons (the modules on the headers) on the breadboard, left of the LEDs, SW7..SW0 then BTN3..BTN0
  const sws = range(8, (k) => `sw${7 - k}`), btns = range(4, (k) => `btn${3 - k}`);
  assert.ok(leftToRight(g, [...sws, ...btns, 'led7']) && [...sws, ...btns].every((n) => g[n].y > H && g[n].y < H + ROOM));
  assert.deepEqual(await silkOf(page), ['D2(U16)', ...range(8, (k) => `LD${7 - k}`), ...range(8, (k) => `SW${7 - k}`), ...range(4, (k) => `BTN${3 - k}`)]);
  // the headers where they are: P3 and P2 along the top edge, P5 and P6 along the bottom one, P4 left and P1 right; the
  // HDMI connector between P3 and P2, the USB-C between P5 and P6, the button PWR left of P6's name; the module's parts
  for (const t of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'HDMI1', 'PWR', 'V7.0', '9A6CA', 'LATTICE', 'LFE5U-25F', 'SDRAM', 'B50612D', 'GD25Q16', '25MHz', 'SOT-89', 'Colorlight i5', 'LEDS (P5)', 'D18', 'F4'])
    assert.ok(t in xs, t);
  assert.ok(xs.P3[0] < xs.HDMI1[0] && xs.HDMI1[0] < xs.P2[0] && Math.max(xs.P3[1], xs.P2[1]) < H / 5 && Math.min(xs.P5[1], xs.P6[1]) > H * 0.8);
  assert.ok(xs.P4[0] < W / 10 && xs.P1[0] > W * 0.9 && xs.P5[0] < xs.PWR[0] && xs.PWR[0] < xs.P6[0]);
  assert.ok(xs.SDRAM[0] < xs.LATTICE[0] && xs.LATTICE[0] < xs.B50612D[0]);
  // the LEDs' block's pins, LD7's (F4) on the left
  assert.ok(xs.F4[0] < xs.D18[0] && xs.D18[1] > H);
  noWarnings(page);
});

uiTest('#6640 the Colorlight i5 emulated: its LPF\'s pins, the switches on LD0..LD7, BTN0 lighting the module\'s D2 (active low)', E, async (page) => {
  await emulatorOn(page, 'Emu-i5-run');
  const settled = (want) => page.waitFor((w) => JSON.stringify(window.Silinx.active.view.outputs.leds.slice(0, 9).map((v) => Math.round(v))) === w, [JSON.stringify(want)], { what: `LEDs ${want}` });
  await settled([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="sw2"] .emu-sw');
  await settled([0, 0, 1, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="btn0"] .emu-btn', { modifiers: 8 });
  await settled([0, 0, 1, 0, 0, 0, 0, 0, 1]);
  assert.doesNotMatch(await page.eval(() => document.querySelector('.emu-board-note').textContent), /not emulated/);
  noWarnings(page);
});

uiTest('#6640 the Colorlight i5 in Portuguese: the controls\' tips translated, the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  await emulatorOn(page, 'Emu-pt-i5');
  await setLang('en');
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  const silk = await silkOf(page);
  await setLang('pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  // (the design's ports, D2's led_n a one-bit one, are names)
  assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/, /^led_n$/]), []);
  assert.ok(pt.some((t) => /^@.* — (clique para comutar$|carregue e mantenha)/.test(t)), pt.filter((t) => t.startsWith('@')).slice(0, 3).join(' | '));
  assert.deepEqual(await silkOf(page), silk);
  await setLang('en');
  noWarnings(page);
});

const NP = {
  en: { file: 'File', item: 'New Project…', next: 'Next >', finish: 'Finish', board: 'Evaluation Development Board:' },
  pt: { file: 'Ficheiro', item: 'Novo Projeto…', next: 'Seguinte >', finish: 'Concluir', board: 'Placa de Desenvolvimento:' },
};
uiTest('#6640 New Project offers the Colorlight i5: its LFE5U-25F in CABGA381, the device\'s fields locked; in English and in Portuguese, no warnings', E, async (page) => {
  for (const [lang, l] of Object.entries(NP)) {
    await page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, lang);
    await page.menu(l.file, l.item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.click('.dlg-overlay .kind-card[data-mode=board] input');
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', `I5_${lang}`);
    const got = await page.eval((label) => {
      const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === label)?.nextElementSibling;
      if (!s) return null;
      const options = [...s.options].filter((o) => /^colorlight/.test(o.value)).map((o) => [o.value, o.textContent]);
      s.value = 'colorlight-i5'; s.dispatchEvent(new Event('change', { bubbles: true }));
      return { options, device: [...document.querySelectorAll('.dlg-overlay .wiz-pairs select')].map((x) => [x.value, x.disabled]) };
    }, l.board);
    assert.ok(got, `${lang}: ${l.board}`);
    assert.deepEqual(got.options, [['colorlight-i5', 'Colorlight i5']], lang);
    assert.deepEqual(got.device, [['ecp5', true], ['lfe5u-25f', true], ['cabga381', true], ['-6', true]], lang);
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Colorlight i5\n/, lang);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor((n) => window.Silinx.project?.name === n, [`I5_${lang}`], { what: 'the project' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['colorlight-i5', { family: 'ecp5', part: 'lfe5u-25f', package: 'cabga381', speed: '-6' }], lang);
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.consoleText()).split('\n').filter((x) => /WARNING|ERROR/.test(x)), []);
});
