// UI: Lattice's iCEstick (#6637): New Project's board list offers it (its HX1K in TQ144, in English and in Portuguese); the
// Board Emulator's drawing of it (#5636): a USB stick drawn as the real board (its size,
// parts and silkscreen; LED D1..D4 red around D5 green; the breadboard's switches over J1, its buttons and display under J3
// and the Pmod, each on its pin's side), its controls each what is at its centre, its LEDs lit by the design at its PCF's
// pins, the drawing in Portuguese (the controls' tips translated, the silkscreen as on the board); no warning.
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

// the buttons on LED1..LED4, SW0 on LED5
const STICK = `library ieee; use ieee.std_logic_1164.all;
entity stick is
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(4 downto 0));
end stick;
architecture rtl of stick is
begin
  led <= sw(0) & btn;
end rtl;
`;

async function emulatorOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/stick.vhd': STICK }, top: 'stick' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/stick.vhd'));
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
const MAKERS = /lattice|ftdi|micron|vishay|digilent/i;

// each board: its drawing's size, its LEDs, switches, buttons and digits; each control what is at its centre
for (const [board, size, parts] of [['icestick', [1000, 676], [5, 8, 4, 4]], ['icestick-vga', [1000, 676], [5, 8, 4, 0]]]) {
  uiTest(`#6637 the ${board} drawn: its PCB, LEDs, switches, buttons and digits; each control what is at its centre`, E, async (page) => {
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

uiTest('#6637 the iCEstick drawn as the real board: a USB stick, its parts where they are, the breadboards on J1, J3 and the Pmod', E, async (page) => {
  await emulatorOn(page, 'icestick', 'Emu-stick-real');
  const g = await geometry(page), T = 190, BH = 236;
  assert.deepEqual([g.W, g.H], [1000, T + BH + 250]);   // (the stick 1000 x 236, J1's breadboard over it, J3's under it)
  // no power switch on the board: the emulator's on the USB plug (left end), upright, its LED right of it
  const sw = await page.eval(() => { const s = document.querySelector('.emu-power-sw').getBoundingClientRect(), l = document.querySelector('.emu-power-led').getBoundingClientRect();
    return { upright: s.height > 2 * s.width, ledRight: l.left > s.right }; });
  assert.deepEqual(sw, { upright: true, ledRight: true });
  assert.ok(g.power.x < 200 && g.power.y > T && g.power.y < T + BH, JSON.stringify(g.power));
  // LED D5 (led4) in the middle of D1..D4, as on the board: D1 over, D2 right, D3 under, D4 left of it; upright
  const [d1, d2, d3, d4, d5] = range(5, (k) => g[`led${k}`]);
  assert.ok(d2.x > d5.x && d4.x < d5.x && Math.abs(d2.y - d5.y) < 1 && Math.abs(d4.y - d5.y) < 1, 'D2, D4 beside D5');
  assert.ok(d1.y < d5.y && d3.y > d5.y && Math.abs(d1.x - d5.x) < 1 && Math.abs(d3.x - d5.x) < 1, 'D1, D3 over and under D5');
  assert.ok([d1, d2, d3, d4, d5].every((d) => d.y > T && d.y < T + BH && d.x > 750 && d.x < 880 && d.h > d.w));
  // SW7..SW0 over the board, left to right (J1's pins 10..3, its pin 1 on the right); BTN3..BTN0 under it, then the display AN3..AN0
  const sws = range(8, (k) => `sw${7 - k}`), btns = range(4, (k) => `btn${3 - k}`);
  assert.ok(leftToRight(g, sws) && sws.every((n) => g[n].y < T) && leftToRight(g, [...btns, 'an3', 'an2', 'an1', 'an0']) && [...btns, 'an0'].every((n) => g[n].y > T + BH));
  assert.deepEqual(await silkOf(page, 'ist-silk'), [...range(8, (k) => `SW${7 - k}`), ...range(4, (k) => `BTN${3 - k}`), 'AN3', 'AN2', 'AN1', 'AN0']);
  // the LEDs' colours: D1..D4 red, D5 green (lit to be seen: SW0 and the buttons, held)
  await page.click('[data-part="sw0"] .emu-sw');
  for (const k of [0, 1, 2, 3]) await page.click(`[data-part="btn${k}"] .emu-btn`, { modifiers: 8 });
  await page.waitFor(() => window.Silinx.active.view.outputs.leds.slice(0, 5).every((v) => Math.round(v) === 1), [], { what: 'the five LEDs lit' });
  const colours = await page.eval(() => [0, 1, 2, 3, 4].map((k) => {
    const [r, gr] = getComputedStyle(document.querySelector(`[data-part="led${k}"] .emu-led`)).backgroundColor.match(/\d+/g).map(Number);
    return r > gr ? 'red' : 'green';
  }));
  assert.deepEqual(colours, ['red', 'red', 'red', 'red', 'green']);
  const xs = await artTexts(page);
  for (const t of ['iCE40HX1K', 'TQ144', 'FT2232H', 'FLASH', 'U1', 'U2', 'U3', 'U4', 'U6', 'X1', 'J1', 'J2', 'J3', 'J4', 'D1', 'D5', 'D6', '119-112,GND,3.3V', '44,45,47,48,56,60-62,GND,3.3V', 'TP1 3.3V', 'BREADBOARD', 'CA(78)', 'DP(91)'])
    assert.ok(t in xs, t);
  assert.ok(xs.J4[0] < xs.FT2232H[0] && xs.FT2232H[0] < xs.iCE40HX1K[0] && xs.iCE40HX1K[0] < xs.D1[0] && xs.D1[0] < xs.J2[0] && xs.J2[0] < xs.U4[0] && xs.J1[1] < xs.J3[1]);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t) && t !== 'FT2232H'), []);
  noWarnings(page);
});

uiTest('#6637 the iCEstick emulated: its PCF\'s pins, the buttons on LED1..LED4, SW0 on LED5', E, async (page) => {
  await emulatorOn(page, 'icestick', 'Emu-stick-run');
  const settled = (want) => page.waitFor((w) => JSON.stringify(window.Silinx.active.view.outputs.leds.slice(0, 5).map((v) => Math.round(v))) === w, [JSON.stringify(want)], { what: `LEDs ${want}` });
  await settled([0, 0, 0, 0, 0]);
  await page.click('[data-part="btn2"] .emu-btn', { modifiers: 8 });
  await settled([0, 0, 1, 0, 0]);
  await page.click('[data-part="sw0"] .emu-sw');
  await settled([0, 0, 1, 0, 1]);
  assert.doesNotMatch(await page.eval(() => document.querySelector('.emu-board-note').textContent), /not emulated/);
  noWarnings(page);
});

uiTest('#6637 the iCEstick in Portuguese: the controls\' tips translated, the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  await emulatorOn(page, 'icestick', 'Emu-pt-icestick');
  await setLang('en');
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  const silk = await silkOf(page, 'ist-silk');
  await setLang('pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/]), []);
  assert.ok(pt.some((t) => /^@.* — (clique para comutar$|carregue e mantenha)/.test(t)), pt.filter((t) => t.startsWith('@')).slice(0, 3).join(' | '));
  assert.deepEqual(await silkOf(page, 'ist-silk'), silk);
  await setLang('en');
  noWarnings(page);
});

const NP = {
  en: { file: 'File', item: 'New Project…', next: 'Next >', finish: 'Finish', board: 'Evaluation Development Board:' },
  pt: { file: 'Ficheiro', item: 'Novo Projeto…', next: 'Seguinte >', finish: 'Concluir', board: 'Placa de Desenvolvimento:' },
};
uiTest('#6637 New Project offers the iCEstick: its HX1K in TQ144, the device\'s fields locked; in English and in Portuguese, no warnings', E, async (page) => {
  for (const [lang, l] of Object.entries(NP)) {
    await page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, lang);
    await page.menu(l.file, l.item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.click('.dlg-overlay .kind-card[data-start=single] input');
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', `Stick_${lang}`);
    const got = await page.eval((label) => {
      const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === label)?.nextElementSibling;
      if (!s) return null;
      const options = [...s.options].filter((o) => /^icestick/.test(o.value)).map((o) => [o.value, o.textContent]);
      s.value = 'icestick'; s.dispatchEvent(new Event('change', { bubbles: true }));
      return { options, device: [...document.querySelectorAll('.dlg-overlay .wiz-pairs select')].map((x) => [x.value, x.disabled]) };
    }, l.board);
    assert.ok(got, `${lang}: ${l.board}`);
    assert.deepEqual(got.options, [['icestick', 'Lattice iCEstick'], ['icestick-vga', 'Lattice iCEstick + VGA']], lang);
    assert.deepEqual(got.device, [['ice40', true], ['ice40hx1k', true], ['tq144', true], ['', true]], lang);
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Lattice iCEstick\n/, lang);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor((n) => window.Silinx.project?.name === n, [`Stick_${lang}`], { what: 'the project' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['icestick', { family: 'ice40', part: 'ice40hx1k', package: 'tq144', speed: '' }], lang);
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.consoleText()).split('\n').filter((x) => /WARNING|ERROR/.test(x)), []);
});
