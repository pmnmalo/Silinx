// UI: Sipeed's Tang Primer 25K (#6642): New Project's board list offers it (its GW5A-25A in MG121, in English and in
// Portuguese); the Board Emulator's drawing of it (#5636): its Dock drawn as the real board (its size, parts and silkscreen:
// the header J3 along the top edge, the MODE key and the POWER, READY and DONE LEDs at the top left, the SoM in the middle, the
// keys S1 and S2 at the top right, the Pmods along the bottom edge; the breadboard's LEDs, switches, buttons and display under
// it, each under its Pmod), its controls each what is at its centre, its LEDs lit by the design at its pins (the keys on READY
// and DONE, active high), the drawing in Portuguese (the controls' tips translated, the silkscreen as on the board); no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { openBoardEmulator } from './board-emulator.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the breadboard's buttons on its LD0..LD3, SW0 on LD4; the Dock's keys S1 and S2 (active high) on its LEDs READY and DONE
const PRIMER = `library ieee; use ieee.std_logic_1164.all;
entity primer is
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); btn : in std_logic_vector(3 downto 0);
        btn_dock : in std_logic_vector(1 downto 0);
        led : out std_logic_vector(7 downto 0); led_dock : out std_logic_vector(1 downto 0));
end primer;
architecture rtl of primer is
begin
  led <= "000" & sw(0) & btn;
  led_dock <= btn_dock;
end rtl;
`;

async function emulatorOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/primer.vhd': PRIMER }, top: 'primer' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/primer.vhd'));
  await openBoardEmulator(page);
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
const silkOf = (page, cls) => page.eval((c) => [...document.querySelectorAll(`.emu-pcb .${c}`)].map((e) => e.textContent), cls);
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
const range = (n, f) => Array.from({ length: n }, (_, k) => f(k));
const MAKERS = /sipeed|gowin|bouffalo|xtx/i;

// each board: its drawing's size, its LEDs, switches, buttons and digits; each control what is at its centre
for (const [board, size, parts] of [['tangprimer25k', [1000, 927], [10, 8, 6, 4]], ['tangprimer25k-vga', [1000, 927], [10, 8, 6, 0]]]) {
  uiTest(`#6642 the ${board} drawn: its PCB, LEDs, switches, buttons and digits; each control what is at its centre`, E, async (page) => {
    await emulatorOn(page, board, `Emu-${board}`);
    assert.deepEqual(await page.eval(() => {
      const pcb = document.querySelector('.emu-pcb');
      return [[pcb.offsetWidth, pcb.offsetHeight], ['.emu-led', '.emu-sw', '.emu-btn', '.emu-pcb svg[viewBox="0 0 44 64"]'].map((s) => document.querySelectorAll(s).length)];
    }), [size, parts]);
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-pcb .emu-btn, .emu-pcb .emu-sw, .emu-pcb .emu-power')].filter((c) => {
      c.scrollIntoView({ block: 'center', inline: 'center' });
      const r = c.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !(at === c || c.contains(at));
    }).map((c) => c.title)), []);
    assert.equal(await page.eval(() => document.querySelectorAll(`.emu-pcb-art [data-module="${document.querySelector('.emu-pcb [data-part="an0"]') ? 'display' : 'vga'}"]`).length), 1);
    noWarnings(page);
  });
}

uiTest('#6642 the Tang Primer 25K drawn as the real board: the Dock\'s parts where they are, the breadboard under the Pmods', E, async (page) => {
  await emulatorOn(page, 'tangprimer25k', 'Emu-tp25-real');
  const g = await geometry(page), BH = 627, T = 300;
  assert.deepEqual([g.W, g.H], [1000, BH + T]);   // (the Dock 1000 x 627, the breadboard under it)
  // the emulator's power switch (the board has none) left of the SoM, upright, its LED right of it
  const sw = await page.eval(() => { const s = document.querySelector('.emu-power-sw').getBoundingClientRect(), l = document.querySelector('.emu-power-led').getBoundingClientRect();
    return { upright: s.height > 2 * s.width, ledRight: l.left > s.right }; });
  assert.deepEqual(sw, { upright: true, ledRight: true });
  assert.ok(g.power.x > 200 && g.power.x < 320 && g.power.y < BH, JSON.stringify(g.power));
  // the keys S1 over S2 at the top right; the LEDs READY over DONE at the top left
  assert.ok(g.btn_dock0.x > 900 && g.btn_dock1.x > 900 && g.btn_dock0.y < g.btn_dock1.y && g.btn_dock1.y < 250, JSON.stringify([g.btn_dock0, g.btn_dock1]));
  assert.ok(g.led_dock0.x < 300 && g.led_dock0.y < g.led_dock1.y && g.led_dock1.y < 250, JSON.stringify([g.led_dock0, g.led_dock1]));
  // the breadboard under the board: LD7..LD0 under J4, SW7..SW0 under J5, BTN3..BTN0 under J6, the digits AN3..AN0 under them
  const lds = range(8, (k) => `led${7 - k}`), sws = range(8, (k) => `sw${7 - k}`), btns = range(4, (k) => `btn${3 - k}`), ans = range(4, (k) => `an${3 - k}`);
  assert.ok(leftToRight(g, lds) && leftToRight(g, sws) && leftToRight(g, btns) && leftToRight(g, ans) && g.led0.x < g.sw7.x && g.sw0.x < g.btn3.x);
  assert.ok(btns.every((n) => g[n].y < g.an0.y), 'the buttons over the digits');
  assert.ok([...lds, ...sws, ...btns, ...ans].every((n) => g[n].y > BH), 'the breadboard under the board');
  assert.deepEqual(await silkOf(page, 'tp25-dark'), [...range(8, (k) => `LD${7 - k}`), ...range(8, (k) => `SW${7 - k}`), ...range(4, (k) => `BTN${3 - k}`), 'AN3', 'AN2', 'AN1', 'AN0']);
  const xs = await artTexts(page);
  for (const t of ['GW5A-LV25', 'MG121NC1/I0', 'XT25F64F', 'TANG', '25K', 'MODE', 'POWER', 'READY', 'DONE', 'S1', 'S2', '1', '2', '39', '40', 'USB1.1-Host', 'Default',
    'BL616C50', '24MHz', 'USB-Debugger', 'CK 220', 'BREADBOARD', 'CA(G5)', 'DP(L2)'])
    assert.ok(t in xs, t);
  // (J3's pin numbers at its ends, along the top; POWER, READY, DONE down the left; S1 over S2 on the right of the SoM)
  assert.ok(xs['1'][0] < xs['39'][0] && xs['2'][1] < xs['1'][1] && xs['1'][1] < xs['POWER'][1]);
  assert.ok(xs.POWER[1] < xs.READY[1] && xs.READY[1] < xs.DONE[1] && xs.DONE[0] < xs['GW5A-LV25'][0] && xs['GW5A-LV25'][0] < xs.S1[0] && xs.S1[1] < xs.S2[1]);
  assert.ok(xs['USB1.1-Host'][0] < xs['GW5A-LV25'][0] && xs['GW5A-LV25'][0] < xs['USB-Debugger'][0] && xs.BREADBOARD[1] > BH);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  noWarnings(page);
});

uiTest('#6642 the Tang Primer 25K emulated: the breadboard\'s buttons and SW0 on its LEDs, the keys S1 and S2 on READY and DONE (active high)', E, async (page) => {
  await emulatorOn(page, 'tangprimer25k', 'Emu-tp25-run');
  const settled = (want) => page.waitFor((w) => JSON.stringify(window.Silinx.active.view.outputs.leds.slice(0, 10).map((v) => Math.round(v))) === w, [JSON.stringify(want)], { what: `LEDs ${want}` });
  // (LD0..LD7 first, then READY and DONE: the keys released low (their pull-downs), the LEDs dark)
  await settled([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="btn2"] .emu-btn', { modifiers: 8 });
  await settled([0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="sw0"] .emu-sw');
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 0]);
  await page.click('[data-part="btn_dock1"] .emu-btn', { modifiers: 8 });
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 1]);
  await page.click('[data-part="btn_dock0"] .emu-btn', { modifiers: 8 });
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 1, 1]);
  assert.doesNotMatch(await page.eval(() => document.querySelector('.emu-board-note').textContent), /not emulated/);
  noWarnings(page);
});

uiTest('#6642 the Tang Primer 25K in Portuguese: the controls\' tips translated, the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  await emulatorOn(page, 'tangprimer25k', 'Emu-pt-tp25');
  await setLang('en');
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  const silk = await silkOf(page, 'tp25-silk');
  await setLang('pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/]), []);
  assert.ok(pt.some((t) => /^@.* — (clique para comutar$|carregue e mantenha)/.test(t)), pt.filter((t) => t.startsWith('@')).slice(0, 3).join(' | '));
  assert.deepEqual(await silkOf(page, 'tp25-silk'), silk);
  await setLang('en');
  noWarnings(page);
});

const NP = {
  en: { file: 'File', item: 'New Project…', next: 'Next >', finish: 'Finish', board: 'Evaluation Development Board:' },
  pt: { file: 'Ficheiro', item: 'Novo Projeto…', next: 'Seguinte >', finish: 'Concluir', board: 'Placa de Desenvolvimento:' },
};
uiTest('#6642 New Project offers the Tang Primer 25K: its GW5A-25A in MG121, the device\'s fields locked; in English and in Portuguese, no warnings', E, async (page) => {
  for (const [lang, l] of Object.entries(NP)) {
    await page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, lang);
    await page.menu(l.file, l.item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.click('.dlg-overlay .kind-card[data-start=single] input');
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', `Primer25_${lang}`);
    const got = await page.eval((label) => {
      const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === label)?.nextElementSibling;
      if (!s) return null;
      const options = [...s.options].filter((o) => /^tangprimer25k/.test(o.value)).map((o) => [o.value, o.textContent]);
      s.value = 'tangprimer25k'; s.dispatchEvent(new Event('change', { bubbles: true }));
      return { options, device: [...document.querySelectorAll('.dlg-overlay .wiz-pairs select')].map((x) => [x.value, x.disabled]) };
    }, l.board);
    assert.ok(got, `${lang}: ${l.board}`);
    assert.deepEqual(got.options, [['tangprimer25k', 'Sipeed Tang Primer 25K'], ['tangprimer25k-vga', 'Sipeed Tang Primer 25K + VGA']], lang);
    assert.deepEqual(got.device, [['gowin', true], ['gw5a-25a', true], ['mg121', true], ['-1', true]], lang);
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Sipeed Tang Primer 25K\n/, lang);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor((n) => window.Silinx.project?.name === n, [`Primer25_${lang}`], { what: 'the project' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['tangprimer25k', { family: 'gowin', part: 'gw5a-25a', package: 'mg121', speed: '-1' }], lang);
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.consoleText()).split('\n').filter((x) => /WARNING|ERROR/.test(x)), []);
});
