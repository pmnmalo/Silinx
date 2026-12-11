// UI: Sipeed's Tang Primer 20K (#6642): New Project's board list offers it (its GW2A-18C in PG256, in English and in
// Portuguese); the Board Emulator's drawing of it (#5636): its Dock drawn as the real board (its size, parts and silkscreen:
// the SoM in its slot, the Pmods along the top edge, the keys S0..S4 down the left edge, the DIP switch and LED0..LED5 on
// the right edge; the breadboard's LEDs, switches, buttons and display over the Pmods, each over its Pmod), its controls
// each what is at its centre, its LEDs lit by the design at its pins (the board's active low), the drawing in Portuguese (the
// controls' tips translated, the silkscreen as on the board); no warning.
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

// the breadboard's buttons on its LD0..LD3, SW0 on LD4; the keys S1..S4 (active low) on the board's LED0..LED3 (active low:
// lit when pressed), the DIP switch's SW2 on LED4 (lit when on: it reads 0), S0 on LED5
const PRIMER = `library ieee; use ieee.std_logic_1164.all;
entity primer is
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); btn : in std_logic_vector(3 downto 0);
        rst_n : in std_logic; btn_n : in std_logic_vector(3 downto 0); dip_n : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(7 downto 0); led_n : out std_logic_vector(5 downto 0));
end primer;
architecture rtl of primer is
begin
  led <= "000" & sw(0) & btn;
  led_n <= rst_n & dip_n(0) & btn_n;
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
const MAKERS = /sipeed|gowin|micron|hanrun|realtek|bouffalo/i;

// each board: its drawing's size, its LEDs, switches, buttons and digits; each control what is at its centre
for (const [board, size, parts] of [['tangprimer20k', [1000, 1046], [14, 12, 9, 4]], ['tangprimer20k-vga', [1000, 1046], [14, 12, 9, 0]]]) {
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

uiTest('#6642 the Tang Primer 20K drawn as the real board: the Dock\'s parts where they are, the breadboard over the Pmods', E, async (page) => {
  await emulatorOn(page, 'tangprimer20k', 'Emu-tp20-real');
  const g = await geometry(page), T = 300, BH = 746;
  assert.deepEqual([g.W, g.H], [1000, T + BH]);   // (the Dock 1000 x 746, the breadboard over it)
  // the emulator's power switch (the board has none) by USB-JTAG, bottom right, upright, its LED right of it
  const sw = await page.eval(() => { const s = document.querySelector('.emu-power-sw').getBoundingClientRect(), l = document.querySelector('.emu-power-led').getBoundingClientRect();
    return { upright: s.height > 2 * s.width, ledRight: l.left > s.right }; });
  assert.deepEqual(sw, { upright: true, ledRight: true });
  assert.ok(g.power.x > 850 && g.power.y > T + 550, JSON.stringify(g.power));
  // the keys S0..S4 down the left edge, top to bottom; the DIP switch's SW2..SW5 and LED0..LED5 down the right edge
  const keys = ['rst_n', 'btn_n0', 'btn_n1', 'btn_n2', 'btn_n3'], dips = range(4, (k) => `dip_n${k}`), leds = range(6, (k) => `led_n${k}`);
  const down = (names) => names.every((n, i) => !i || g[names[i - 1]].y < g[n].y);
  assert.ok(down(keys) && keys.every((n) => g[n].x < 60 && g[n].y > T), JSON.stringify(keys.map((n) => g[n])));
  assert.ok(down(dips) && down(leds) && [...dips, ...leds].every((n) => g[n].x > 900 && g[n].y > T), 'the DIP switch and the LEDs on the right edge');
  assert.ok(g.dip_n3.y < g.led_n0.y, 'the DIP switch over the LEDs');
  // the breadboard over the board: LD7..LD0 over Pmod 0, SW7..SW0 over Pmod 1, BTN3..BTN0 over Pmod 2, AN3..AN0 over Pmod 3
  const lds = range(8, (k) => `led${7 - k}`), sws = range(8, (k) => `sw${7 - k}`), btns = range(4, (k) => `btn${3 - k}`), ans = range(4, (k) => `an${3 - k}`);
  assert.ok(leftToRight(g, [...lds]) && leftToRight(g, [...sws]) && leftToRight(g, [...btns, ...ans]) && g.led0.x < g.sw7.x && g.sw0.x < g.btn3.x);
  assert.ok([...lds, ...sws, ...btns, ...ans].every((n) => g[n].y < T), 'the breadboard over the board');
  assert.deepEqual(await silkOf(page, 'tp20-dark'), [...range(8, (k) => `LD${7 - k}`), ...range(8, (k) => `SW${7 - k}`), ...range(4, (k) => `BTN${3 - k}`), 'AN3', 'AN2', 'AN1', 'AN0']);
  assert.deepEqual((await silkOf(page, 'tp20-silk')).filter((t) => /^LED/.test(t)), range(6, (k) => `LED${k}`));
  const xs = await artTexts(page);
  for (const t of ['GW2A-LV18', 'PG256C8/I7', 'DDR3', 'FLASH', 'TANG', 'PRIMER', '20K', 'DISPLAY', 'CAMERA', 'TP', 'GPIO', 'S0', 'S4', 'SW', 'DEVICE', 'HOST', 'USB-OTG', 'PWR', '702-BOOT', 'USB-JTAG', 'BREADBOARD', 'CA(E15)', 'DP(L9)'])
    assert.ok(t in xs, t);
  // (the headers' names left to right along the top; the keys' names down the left; the bottom edge's left to right)
  assert.ok(xs.DISPLAY[0] < xs.CAMERA[0] && xs.CAMERA[0] < xs.TP[0] && xs.TP[0] < xs.GPIO[0] && xs.DISPLAY[1] < xs['GW2A-LV18'][1]);
  assert.ok(xs.S0[1] < xs.S4[1] && xs.S0[0] < xs.DDR3[0] && xs.DDR3[0] < xs['GW2A-LV18'][0] && xs['GW2A-LV18'][0] < xs.TANG[0]);
  assert.ok(xs['USB-OTG'][0] < xs.PWR[0] && xs.PWR[0] < xs['702-BOOT'][0] && xs['702-BOOT'][0] < xs['USB-JTAG'][0] && xs['USB-OTG'][1] > xs['GW2A-LV18'][1]);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  noWarnings(page);
});

uiTest('#6642 the Tang Primer 20K emulated: the breadboard\'s buttons and SW0 on its LEDs, the keys and the DIP switch on the board\'s (active low)', E, async (page) => {
  await emulatorOn(page, 'tangprimer20k', 'Emu-tp20-run');
  const settled = (want) => page.waitFor((w) => JSON.stringify(window.Silinx.active.view.outputs.leds.slice(0, 14).map((v) => Math.round(v))) === w, [JSON.stringify(want)], { what: `LEDs ${want}` });
  // (LD0..LD7 first, then LED0..LED5: lit when low; the keys released and the DIP switch off (its pull-up) high, the LEDs dark)
  await settled([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="btn2"] .emu-btn', { modifiers: 8 });
  await settled([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="sw0"] .emu-sw');
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="btn_n1"] .emu-btn', { modifiers: 8 });
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  await page.click('[data-part="dip_n0"] .emu-sw');
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0]);
  await page.click('[data-part="rst_n"] .emu-btn', { modifiers: 8 });
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 1]);
  assert.doesNotMatch(await page.eval(() => document.querySelector('.emu-board-note').textContent), /not emulated/);
  noWarnings(page);
});

uiTest('#6642 the Tang Primer 20K in Portuguese: the controls\' tips translated, the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  await emulatorOn(page, 'tangprimer20k', 'Emu-pt-tp20');
  await setLang('en');
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  const silk = await silkOf(page, 'tp20-silk');
  await setLang('pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/, /^rst_n$/]), []);
  assert.ok(pt.some((t) => /^@.* — (clique para comutar$|carregue e mantenha)/.test(t)), pt.filter((t) => t.startsWith('@')).slice(0, 3).join(' | '));
  assert.deepEqual(await silkOf(page, 'tp20-silk'), silk);
  await setLang('en');
  noWarnings(page);
});

const NP = {
  en: { file: 'File', item: 'New Project…', next: 'Next >', finish: 'Finish', board: 'Evaluation Development Board:' },
  pt: { file: 'Ficheiro', item: 'Novo Projeto…', next: 'Seguinte >', finish: 'Concluir', board: 'Placa de Desenvolvimento:' },
};
uiTest('#6642 New Project offers the Tang Primer 20K: its GW2A-18C in PG256, the device\'s fields locked; in English and in Portuguese, no warnings', E, async (page) => {
  for (const [lang, l] of Object.entries(NP)) {
    await page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, lang);
    await page.menu(l.file, l.item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.click('.dlg-overlay .kind-card[data-start=single] input');
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', `Primer_${lang}`);
    const got = await page.eval((label) => {
      const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === label)?.nextElementSibling;
      if (!s) return null;
      const options = [...s.options].filter((o) => /^tangprimer20k/.test(o.value)).map((o) => [o.value, o.textContent]);
      s.value = 'tangprimer20k'; s.dispatchEvent(new Event('change', { bubbles: true }));
      return { options, device: [...document.querySelectorAll('.dlg-overlay .wiz-pairs select')].map((x) => [x.value, x.disabled]) };
    }, l.board);
    assert.ok(got, `${lang}: ${l.board}`);
    assert.deepEqual(got.options, [['tangprimer20k', 'Sipeed Tang Primer 20K'], ['tangprimer20k-vga', 'Sipeed Tang Primer 20K + VGA']], lang);
    assert.deepEqual(got.device, [['gowin', true], ['gw2a-18c', true], ['pg256', true], ['-8', true]], lang);
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Sipeed Tang Primer 20K\n/, lang);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor((n) => window.Silinx.project?.name === n, [`Primer_${lang}`], { what: 'the project' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['tangprimer20k', { family: 'gowin', part: 'gw2a-18c', package: 'pg256', speed: '-8' }], lang);
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.consoleText()).split('\n').filter((x) => /WARNING|ERROR/.test(x)), []);
});
