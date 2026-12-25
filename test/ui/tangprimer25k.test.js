// UI: Sipeed's Tang Primer 25K (#6642): New Project's board list offers it (its GW5A-25A in MG121, in English and in
// Portuguese); its drawing on the bench's Try it (#5636, #8372: the board alone, as the bench draws it): its Dock drawn as the
// real board (its size, parts and silkscreen: the header J3 along the top edge, the MODE key and the POWER, READY and DONE LEDs
// at the top left, the SoM in the middle, the keys S1 and S2 at the top right, the Pmods along the bottom edge), the + VGA's
// module, its LEDs lit by the design at its pins (the keys on READY and DONE, active high, held on its drawing; the
// switches and buttons on its Pmods the bench's logic switches wired to their pins), the drawing's silkscreen in Portuguese
// as on the board; no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { tryOwnOnBench, boardArtOf, boardGeometry, boardArtTexts, clickOnBoard, wireHeaderSwitches, clickBenchPart } from './try-device.js';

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

/** The project on `board` tried on the bench's drawing: its board's node. */
async function tryOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/primer.vhd': PRIMER }, top: 'primer' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  return tryOwnOnBench(page);
}
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const MAKERS = /sipeed|gowin|bouffalo|xtx/i;

// each board: its drawing's size (the Dock alone), its LEDs READY and DONE and keys S1, S2, no switch nor digit of its own;
// the + VGA's module
for (const [board, vga] of [['tangprimer25k', 0], ['tangprimer25k-vga', 1]]) {
  uiTest(`#6642 the ${board} drawn on the bench: its PCB, its LEDs and keys, its VGA module`, E, async (page) => {
    const node = await tryOn(page, board, `Emu-${board}`);
    const g = await boardGeometry(page, node), art = await boardArtOf(page, node);
    assert.deepEqual([g.W, g.H], [1000, 627]);
    assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]', '[data-part^="an"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), art), [2, 0, 2, 0]);
    assert.equal(await page.eval((s) => document.querySelector(s).parentElement.querySelectorAll('.circ-vga').length, art), vga);
    noWarnings(page);
  });
}

uiTest('#6642 the Tang Primer 25K drawn as the real board on the bench: the Dock\'s parts where they are', E, async (page) => {
  const node = await tryOn(page, 'tangprimer25k', 'Emu-tp25-real');
  const g = await boardGeometry(page, node), BH = 627;
  assert.deepEqual([g.W, g.H], [1000, BH]);
  // its power left of the SoM
  assert.ok(g.power.x > 200 && g.power.x < 320 && g.power.y < BH, JSON.stringify(g.power));
  // the keys S1 over S2 at the top right; the LEDs READY over DONE at the top left
  assert.ok(g.btn_dock0.x > 900 && g.btn_dock1.x > 900 && g.btn_dock0.y < g.btn_dock1.y && g.btn_dock1.y < 250, JSON.stringify([g.btn_dock0, g.btn_dock1]));
  assert.ok(g.led_dock0.x < 300 && g.led_dock0.y < g.led_dock1.y && g.led_dock1.y < 250, JSON.stringify([g.led_dock0, g.led_dock1]));
  const xs = await boardArtTexts(page, node);
  for (const t of ['GW5A-LV25', 'MG121NC1/I0', 'XT25F64F', 'TANG', '25K', 'MODE', 'POWER', 'READY', 'DONE', 'S1', 'S2', '1', '2', '39', '40', 'USB1.1-Host', 'Default',
    'BL616C50', '26.000', 'USB-Debugger', 'CK 220'])
    assert.ok(t in xs, t);
  // (J3's pin numbers at its ends, along the top; POWER, READY, DONE down the left; S1 over S2 on the right of the SoM)
  assert.ok(xs['1'][0] < xs['39'][0] && xs['2'][1] < xs['1'][1] && xs['1'][1] < xs['POWER'][1]);
  assert.ok(xs.POWER[1] < xs.READY[1] && xs.READY[1] < xs.DONE[1] && xs.DONE[0] < xs['GW5A-LV25'][0] && xs['GW5A-LV25'][0] < xs.S1[0] && xs.S1[1] < xs.S2[1]);
  assert.ok(xs['USB1.1-Host'][0] < xs['GW5A-LV25'][0] && xs['GW5A-LV25'][0] < xs['USB-Debugger'][0]);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  noWarnings(page);
});

uiTest('#6642 the Tang Primer 25K tried on the bench: its Pmods\' buttons and SW0 on their LEDs, the keys S1 and S2 on READY and DONE (active high)', E, async (page) => {
  const node = await tryOn(page, 'tangprimer25k', 'Emu-tp25-run');
  const settled = (want) => page.waitFor((n, w) => {
    const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
    return JSON.stringify(ed.sim().boards()[p.id]?.leds?.slice(0, 10).map((v) => Math.round(v))) === w;
  }, [node, JSON.stringify(want)], { what: `LEDs ${want}` });
  // (LD0..LD7 first, then READY and DONE: the keys released low (their pull-downs), the LEDs dark)
  // (BTN2 and SW0 on its Pmods: the bench's logic switches wired to their pins; the keys S1 and S2 held on its drawing)
  const sw = await wireHeaderSwitches(env, page, node, ['sw<0>', 'btn<2>']), sel = await boardArtOf(page, node);
  await settled([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await clickBenchPart(page, sw['btn<2>']);
  await settled([0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  await clickBenchPart(page, sw['sw<0>']);
  await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 0]);
  for (const k of [1, 0]) {
    const release = await clickOnBoard(page, sel, `btn_dock${k}`, { hold: true });
    await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 0].map((v, i) => (i === 8 + k ? 1 : v)));
    await release();
    await settled([0, 0, 1, 0, 1, 0, 0, 0, 0, 0]);
  }
  noWarnings(page);
});

uiTest('#6642 the Tang Primer 25K in Portuguese: its drawing\'s silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const node = await tryOn(page, 'tangprimer25k', 'Emu-pt-tp25');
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
