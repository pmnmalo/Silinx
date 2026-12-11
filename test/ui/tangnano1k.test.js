// UI: Sipeed's Tang Nano 1K (#6984): New Project's board list offers it (its GW1NZ-1 in QN48, in English and in Portuguese); the
// Board Emulator's drawing of it (#5636): the board drawn as the real one (its size, parts and silkscreen: the USB-C and the keys
// A and B at its left end, the BL702, the 27 MHz crystal, the GW1NZ-LV1, its RGB LED, the LCD's connector at its right end, the
// headers P5 and P4 along its long edges, their pins' numbers; the breadboards over P5 (the LEDs and switches) and under P4 (BTN2,
// BTN3 and the display, or VGA), each part by its pin), its controls each what is at its centre, its LEDs lit by the design at its
// pins (the keys active low), the drawing in Portuguese (the controls' tips translated, the silkscreen as on the board); the
// Circuit editor's part and its + VGA board, drawn as the emulator draws it, every pin on a pad, Part info in English and
// Portuguese; no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { newCircuit } from '../../core/circuit.js';
import { openBoardEmulator } from './board-emulator.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the buttons (the keys and BTN2, BTN3: active low, pressed they read 0) on LD0..LD3, SW0 on LD4
const NANO = `library ieee; use ieee.std_logic_1164.all;
entity nano is
  port (clk : in std_logic; sw : in std_logic_vector(3 downto 0); btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(7 downto 0));
end nano;
architecture rtl of nano is
begin
  led <= "000" & sw(0) & not btn;
end rtl;
`;
// (the + VGA board, no LEDs: its buttons and SW0 on its VGA's syncs)
const NANO_VGA = `library ieee; use ieee.std_logic_1164.all;
entity nano is
  port (clk : in std_logic; sw : in std_logic_vector(3 downto 0); btn : in std_logic_vector(3 downto 0);
        vga_hsync, vga_vsync : out std_logic);
end nano;
architecture rtl of nano is
begin
  vga_hsync <= sw(0) and btn(0);
  vga_vsync <= btn(1) and btn(2) and btn(3);
end rtl;
`;

async function emulatorOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/nano.vhd': /-vga$/.test(board) ? NANO_VGA : NANO }, top: 'nano' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/nano.vhd'));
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
const MAKERS = /sipeed|gowin|bouffalo|puya/i;

// each board: its drawing's size, its LEDs, switches, buttons and digits; each control what is at its centre
for (const [board, parts] of [['tangnano1k', [8, 4, 4, 4]], ['tangnano1k-vga', [0, 4, 4, 0]]]) {
  uiTest(`#6984 the ${board} drawn: its PCB, LEDs, switches, buttons and digits; each control what is at its centre`, E, async (page) => {
    await emulatorOn(page, board, `Emu-${board}`);
    assert.deepEqual(await page.eval(() => {
      const pcb = document.querySelector('.emu-pcb');
      return [[pcb.offsetWidth, pcb.offsetHeight], ['.emu-led', '.emu-sw', '.emu-btn', '.emu-pcb svg[viewBox="0 0 44 64"]'].map((s) => document.querySelectorAll(s).length)];
    }), [[871, 718], parts]);
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-pcb .emu-btn, .emu-pcb .emu-sw, .emu-pcb .emu-power')].filter((c) => {
      c.scrollIntoView({ block: 'center', inline: 'center' });
      const r = c.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !(at === c || c.contains(at));
    }).map((c) => c.title)), []);
    assert.equal(await page.eval(() => document.querySelectorAll(`.emu-pcb-art [data-module="${document.querySelector('.emu-pcb [data-part="an0"]') ? 'display' : 'vga'}"]`).length), 1);
    noWarnings(page);
  });
}

uiTest('#6984 the Tang Nano 1K drawn as the real board: its parts where they are, the breadboards by its headers\' pins', E, async (page) => {
  await emulatorOn(page, 'tangnano1k', 'Emu-tn1-real');
  const g = await geometry(page), T = 190, BH = 318;
  assert.deepEqual([g.W, g.H], [871, T + BH + 210]);   // (the board 871 x 318, P5's breadboard over it, P4's under it)
  // the emulator's power switch (the board has none) by the USB-C, upright, its LED right of it
  const sw = await page.eval(() => { const s = document.querySelector('.emu-power-sw').getBoundingClientRect(), l = document.querySelector('.emu-power-led').getBoundingClientRect();
    return { upright: s.height > 2 * s.width, ledRight: l.left > s.right }; });
  assert.deepEqual(sw, { upright: true, ledRight: true });
  assert.ok(g.power.x > 90 && g.power.x < 160 && g.power.y > T && g.power.y < T + BH, JSON.stringify(g.power));
  // the keys B (by P5, the top edge) over A (by P4), at the left end: A btn0, B btn1
  assert.ok(g.btn0.x < 60 && g.btn1.x < 60 && g.btn1.y < T + 100 && g.btn0.y > T + 240, JSON.stringify([g.btn0, g.btn1]));
  // over the board: SW3..SW0, then LD7..LD0 (LD0 over P5's pin 1, at the right); under it BTN3, the digits AN3..AN0, BTN2 (under P4's pin 1)
  const lds = range(8, (k) => `led${7 - k}`), sws = range(4, (k) => `sw${3 - k}`), ans = range(4, (k) => `an${3 - k}`);
  assert.ok(leftToRight(g, [...sws, ...lds]) && leftToRight(g, ['btn3', ...ans, 'btn2']));
  assert.ok([...lds, ...sws].every((n) => g[n].y < T), 'P5\'s breadboard over the board');
  assert.ok([...ans, 'btn2', 'btn3'].every((n) => g[n].y > T + BH), 'P4\'s breadboard under the board');
  assert.deepEqual(await silkOf(page, 'tn1-dark'), [...range(8, (k) => `LD${7 - k}`), ...range(4, (k) => `SW${3 - k}`), 'BTN3', 'BTN2', 'AN3', 'AN2', 'AN1', 'AN0']);
  const xs = await artTexts(page);
  for (const t of ['GW1NZ-LV1', 'QN48C6/I5', 'BL702', 'Tang Nano', 'A', 'B', 'USB-C', 'LCD', 'RGB', '27M', 'P4', 'P5', '3V3', '5V', 'GND', 'IO23',
    '31', '44', '28', '13', 'BREADBOARD', 'CA(16)', 'DP(45)'])
    assert.ok(t in xs, t);
  // (P5's pins along the top, its pin 1 (31) at the LCD's end; P4's along the bottom, its 1 (28) at the same end; the parts left to right)
  assert.ok(xs['44'][0] < xs['31'][0] && xs['13'][0] < xs['28'][0] && xs['31'][1] < xs['28'][1]);
  assert.ok(xs['USB-C'][0] < xs.BL702[0] && xs.BL702[0] < xs['GW1NZ-LV1'][0] && xs['GW1NZ-LV1'][0] < xs.LCD[0] && xs['27M'][0] < xs.RGB[0]);
  assert.ok(xs.B[1] < xs.A[1] && xs.BREADBOARD[1] < T);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  noWarnings(page);
});

uiTest('#6984 the Tang Nano 1K emulated: its keys and the breadboard\'s buttons (active low) and SW0 on its LEDs', E, async (page) => {
  await emulatorOn(page, 'tangnano1k', 'Emu-tn1-run');
  const settled = (want) => page.waitFor((w) => JSON.stringify(window.Silinx.active.view.outputs.leds.slice(0, 8).map((v) => Math.round(v))) === w, [JSON.stringify(want)], { what: `LEDs ${want}` });
  // (the buttons released read 1, their pull-ups: the LEDs dark)
  await settled([0, 0, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="btn2"] .emu-btn', { modifiers: 8 });
  await settled([0, 0, 1, 0, 0, 0, 0, 0]);
  await page.click('[data-part="sw0"] .emu-sw');
  await settled([0, 0, 1, 0, 1, 0, 0, 0]);
  await page.click('[data-part="btn1"] .emu-btn', { modifiers: 8 });
  await settled([0, 1, 1, 0, 1, 0, 0, 0]);
  await page.click('[data-part="btn0"] .emu-btn', { modifiers: 8 });
  await settled([1, 1, 1, 0, 1, 0, 0, 0]);
  assert.doesNotMatch(await page.eval(() => document.querySelector('.emu-board-note').textContent), /not emulated/);
  noWarnings(page);
});

uiTest('#6984 the Tang Nano 1K in Portuguese: the controls\' tips translated, the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  await emulatorOn(page, 'tangnano1k', 'Emu-pt-tn1');
  await setLang('en');
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  const silk = await silkOf(page, 'tn1-silk');
  await setLang('pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/]), []);
  assert.ok(pt.some((t) => /^@.* — (clique para comutar$|carregue e mantenha)/.test(t)), pt.filter((t) => t.startsWith('@')).slice(0, 3).join(' | '));
  assert.deepEqual(await silkOf(page, 'tn1-silk'), silk);
  await setLang('en');
  noWarnings(page);
});

const ED = '.doc:not([hidden]) .circuit-editor';
const at = (page, x, y) => page.eval((ed, gx, gy) => {
  const m = document.querySelector(`${ed} .circ-world`).getScreenCTM();
  return { x: m.a * gx * 20 + m.e, y: m.d * gy * 20 + m.f };
}, ED, x, y);

/** The part `type` (its library tip `title`'s) placed at 20, 20 (under the bench's breadboard) in a new project's bench, its drawing loaded and fitted. */
async function placed(page, type, title, name) {
  await makeProject(env, { name, top: '', files: { 'bench.circ.json': JSON.stringify(newCircuit('dock'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const lib = `${ED} .circ-lib-part[data-part="${type}"]`;
  await page.waitFor((s) => document.querySelector(s), [lib], { what: 'the Boards' });
  assert.equal(await page.eval((s) => document.querySelector(s).title, lib), `${title}: click it, then the drawing (Esc: done)`);
  await page.eval((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), lib);
  await page.click(lib);
  await page.click(await at(page, 20, 20));
  await page.waitFor((t) => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === t), [type], { what: `${type} placed` });
  await page.key('Escape');
  // (named at once by its board's folder, its node's label, #7998)
  await page.waitFor((t) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type === t)?.label, [type], { what: 'its label' });
  assert.deepEqual((await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts)).filter((p) => p.type === type), [{ id: 'F1', type, x: 20, y: 20, label: type.replace(/^fpga-/, '').replace(/-/g, '_'), lang: 'vhdl' }]);   // (a device placed takes its kind's language, #7192)
  // (its bench saved and the project read again with it, its drawing redrawn, before it is clicked, #8025)
  await page.waitFor(() => !window.SilinxApp.findDoc?.('circ:bench.circ.json')?.dirty && window.Silinx.project?.onBench?.some((d) => d.id === 'F1'), [], { what: 'the bench saved, its device read' });
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1] .circ-board-art`), [ED], { what: 'its drawing' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
}
// the part's pins not on a pad of its drawing (a pad: a small circle or square of it, under the pin's middle)
const offPads = (page) => page.eval((ed) => {
  const g = document.querySelector(`${ed} [data-id=F1]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED);
const texts = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=F1] .circ-board-art text`)].map((t) => t.textContent), ED);
const benchWarnings = async (page) => assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^(ERROR|WARNING)/.test(l)), []);

// the Circuit editor's part (#6984, the bench's Tang Nano 1K, as the Tang Nano 9K's, #6617): its library tip, its pins' count,
// words of its drawing, its VGA board's pieces; its info's start in English and Portuguese
const PARTS = [
  ['fpga-tangnano1k', 'Sipeed Tang Nano 1K', 37, ['GW1NZ-LV1', 'LCD', 'RGB', 'IO23', '31', '13'], 0, /^Its P5's and P4's pins \(P5_1…P5_20, P4_1…P4_20/, /^Os pinos dos seus P5 e P4/],
  ['fpga-tangnano1k-vga', 'Sipeed Tang Nano 1K + VGA', 27, ['GW1NZ-LV1', 'LCD'], 2, /^Its VGA board over P4_1…P4_9 and P4_13/, /^A sua placa VGA sobre P4_1…P4_9 e P4_13/],
];
for (const [type, title, pins, words, vgas, en, pt] of PARTS) {
  uiTest(`#6984 Circuit editor: the ${title}, drawn as the Board Emulator draws it, every pin on a pad${vgas ? ', its VGA board over P4\'s pins 1..9 and 13' : ''}; Part info; Portuguese`, E, async (page) => {
    await placed(page, type, title, `Bench-${type}`);
    assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} [data-id=F1] .circ-pin`).length, ED), pins);
    const t = await texts(page);
    assert.deepEqual(words.filter((w) => !t.includes(w)), []);
    assert.deepEqual(await offPads(page), []);
    // (a + VGA board's: its VGA board over P4's pins 1..9 and 13, in two pieces, its DB-15 and name on it)
    assert.deepEqual(await page.eval((ed) => { const g = document.querySelector(`${ed} [data-id=F1]`);
      return [g.querySelectorAll('.circ-vga-board').length, [...g.querySelectorAll('.circ-vga-name')].map((x) => x.textContent), g.querySelectorAll('.circ-vga-db15').length]; }, ED),
    vgas ? [vgas, ['VGA'], 1] : [0, [], 0]);
    await page.screenshot(`${env.shotDir}/${type}-circuit.png`);
    const bodyAt = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-body`).getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 }; }, ED);
    await page.click(bodyAt);
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'F1 selected' });
    await page.waitFor((ed, s) => new RegExp(s).test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED, en.source], { what: 'its note' });
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    await page.waitFor((ed, s) => new RegExp(s).test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED, pt.source], { what: 'Portuguese' });
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    await benchWarnings(page);
  });
}

const NP = {
  en: { file: 'File', item: 'New Project…', next: 'Next >', finish: 'Finish', board: 'Evaluation Development Board:' },
  pt: { file: 'Ficheiro', item: 'Novo Projeto…', next: 'Seguinte >', finish: 'Concluir', board: 'Placa de Desenvolvimento:' },
};
uiTest('#6984 New Project offers the Tang Nano 1K: its GW1NZ-1 in QN48, the device\'s fields locked; in English and in Portuguese, no warnings', E, async (page) => {
  for (const [lang, l] of Object.entries(NP)) {
    await page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, lang);
    await page.menu(l.file, l.item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.click('.dlg-overlay .kind-card[data-start=single] input');
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', `Nano1_${lang}`);
    const got = await page.eval((label) => {
      const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === label)?.nextElementSibling;
      if (!s) return null;
      const options = [...s.options].filter((o) => /^tangnano1k/.test(o.value)).map((o) => [o.value, o.textContent]);
      s.value = 'tangnano1k'; s.dispatchEvent(new Event('change', { bubbles: true }));
      return { options, device: [...document.querySelectorAll('.dlg-overlay .wiz-pairs select')].map((x) => [x.value, x.disabled]) };
    }, l.board);
    assert.ok(got, `${lang}: ${l.board}`);
    assert.deepEqual(got.options, [['tangnano1k', 'Sipeed Tang Nano 1K'], ['tangnano1k-vga', 'Sipeed Tang Nano 1K + VGA']], lang);
    assert.deepEqual(got.device, [['gowin', true], ['gw1nz-1', true], ['qn48', true], ['-6', true]], lang);
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Sipeed Tang Nano 1K\n/, lang);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor((n) => window.Silinx.project?.name === n, [`Nano1_${lang}`], { what: 'the project' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['tangnano1k', { family: 'gowin', part: 'gw1nz-1', package: 'qn48', speed: '-6' }], lang);
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.consoleText()).split('\n').filter((x) => /WARNING|ERROR/.test(x)), []);
});
