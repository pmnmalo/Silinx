// UI: Sipeed's Tang Primer 20K (#6642): New Project's board list offers it (its GW2A-18C in PG256, in English and in
// Portuguese); its drawing on the bench's Try it (#5636, #8372: the board alone, as the bench draws it): its Dock drawn as the
// real board (its size, parts and silkscreen: the SoM in its slot, the Pmods along the top edge, the keys S0..S4 down the left
// edge, the DIP switch and LED0..LED5 on the right edge), the + VGA's module, its LEDs lit by the design at its pins (the
// board's active low, its keys held and its DIP switch clicked on its drawing; the switches and buttons on its Pmods the
// bench's logic switches wired to their pins), the drawing's silkscreen in Portuguese as on the board; no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { tryOwnOnBench, boardArtOf, boardGeometry, boardArtTexts, clickOnBoard, wireHeaderSwitches, clickBenchPart } from './try-device.js';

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

/** The project on `board` tried on the bench's drawing: its board's node. */
async function tryOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/primer.vhd': PRIMER }, top: 'primer' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  return tryOwnOnBench(page);
}
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const range = (n, f) => Array.from({ length: n }, (_, k) => f(k));
const MAKERS = /sipeed|gowin|micron|hanrun|realtek|bouffalo/i;

// each board: its drawing's size (the Dock alone), its LEDs, DIP switch and keys, no digit of its own; the + VGA's module
for (const [board, vga] of [['tangprimer20k', 0], ['tangprimer20k-vga', 1]]) {
  uiTest(`#6642 the ${board} drawn on the bench: its PCB, its LEDs, DIP switch and keys, its VGA module`, E, async (page) => {
    const node = await tryOn(page, board, `Emu-${board}`);
    const g = await boardGeometry(page, node), art = await boardArtOf(page, node);
    assert.deepEqual([g.W, g.H], [1000, 746]);
    assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]', '[data-part^="an"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), art), [6, 4, 5, 0]);
    assert.equal(await page.eval((s) => document.querySelector(s).parentElement.querySelectorAll('.circ-vga').length, art), vga);
    noWarnings(page);
  });
}

uiTest('#6642 the Tang Primer 20K drawn as the real board on the bench: the Dock\'s parts where they are', E, async (page) => {
  const node = await tryOn(page, 'tangprimer20k', 'Emu-tp20-real');
  const g = await boardGeometry(page, node), sel = await boardArtOf(page, node);
  assert.deepEqual([g.W, g.H], [1000, 746]);
  // its power by USB-JTAG, bottom right
  assert.ok(g.power.x > 850 && g.power.y > 550, JSON.stringify(g.power));
  // the keys S0..S4 down the left edge, top to bottom; the DIP switch's SW2..SW5 and LED0..LED5 down the right edge
  const keys = ['rst_n', 'btn_n0', 'btn_n1', 'btn_n2', 'btn_n3'], dips = range(4, (k) => `dip_n${k}`), leds = range(6, (k) => `led_n${k}`);
  const down = (names) => names.every((n, i) => !i || g[names[i - 1]].y < g[n].y);
  assert.ok(down(keys) && keys.every((n) => g[n].x < 60), JSON.stringify(keys.map((n) => g[n])));
  assert.ok(down([...dips].reverse()) && down(leds) && [...dips, ...leds].every((n) => g[n].x > 900), 'the DIP switch and the LEDs on the right edge');
  assert.ok(g.dip_n0.y < g.led_n0.y, 'the DIP switch over the LEDs, SW5 (dip_n3) at its top (#10727)');
  assert.deepEqual(await page.eval((s) => [...document.querySelectorAll(`${s} text`)].map((e) => e.textContent).filter((t) => /^LED\d$/.test(t)), sel), range(6, (k) => `LED${k}`));
  const xs = await boardArtTexts(page, node);
  for (const t of ['GW2A-LV18', 'PG256C8/I7', 'DDR3', 'FLASH', 'TANG', 'PRIMER', '20K', 'DISPLAY', 'CAMERA', 'TP', 'GPIO', 'S0', 'S4', 'SW', 'DEVICE', 'HOST', 'USB-OTG', 'PWR', '702-BOOT', 'USB-JTAG'])
    assert.ok(t in xs, t);
  // (the headers' names left to right along the top; the keys' names down the left; the bottom edge's left to right)
  assert.ok(xs.DISPLAY[0] < xs.CAMERA[0] && xs.CAMERA[0] < xs.TP[0] && xs.TP[0] < xs.GPIO[0] && xs.DISPLAY[1] < xs['GW2A-LV18'][1]);
  assert.ok(xs.S0[1] < xs.S4[1] && xs.S0[0] < xs.DDR3[0] && xs.DDR3[0] < xs['GW2A-LV18'][0] && xs['GW2A-LV18'][0] < xs.TANG[0]);
  assert.ok(xs['USB-OTG'][0] < xs.PWR[0] && xs.PWR[0] < xs['702-BOOT'][0] && xs['702-BOOT'][0] < xs['USB-JTAG'][0] && xs['USB-OTG'][1] > xs['GW2A-LV18'][1]);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  noWarnings(page);
});

uiTest('#6642 the Tang Primer 20K tried on the bench: its Pmods\' buttons and SW0 on their LEDs, the keys and the DIP switch on the board\'s (active low)', E, async (page) => {
  const node = await tryOn(page, 'tangprimer20k', 'Emu-tp20-run');
  const settled = (want) => page.waitFor((n, w) => {
    const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
    return JSON.stringify(ed.sim().boards()[p.id]?.leds?.slice(0, 14).map((v) => Math.round(v))) === w;
  }, [node, JSON.stringify(want)], { what: `LEDs ${want}` });
  // (LD0..LD7 first, then LED0..LED5: lit when low; the keys released and the DIP switch off (its pull-up) high, the LEDs dark)
  // (BTN2 and SW0 on its Pmods: the bench's logic switches wired to their pins; its keys held, its DIP switch clicked, on
  // its drawing)
  // (its top with no BTN_LOW nor SW_LOW: the Pmods' buttons and switches as they are, active high, #8542, pulled down, #9752)
  const sw = await wireHeaderSwitches(env, page, node, ['sw<0>', 'btn<2>']), sel = await boardArtOf(page, node);
  await settled([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await clickBenchPart(page, sw['btn<2>']);
  await settled([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await clickBenchPart(page, sw['sw<0>']);
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  let release = await clickOnBoard(page, sel, 'btn_n1', { hold: true });
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  await release();
  await clickOnBoard(page, sel, 'dip_n0');
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0]);
  release = await clickOnBoard(page, sel, 'rst_n', { hold: true });
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1]);
  await release();
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0]);
  noWarnings(page);
});

uiTest('#6642 the Tang Primer 20K in Portuguese: its drawing\'s silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const node = await tryOn(page, 'tangprimer20k', 'Emu-pt-tp20');
  await setLang('en');
  const en = await boardArtTexts(page, node);
  await setLang('pt');
  await page.waitFor(() => document.documentElement.lang === 'pt');
  assert.deepEqual(await boardArtTexts(page, node), en);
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
