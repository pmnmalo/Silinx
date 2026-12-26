// UI: Sipeed's Tang Nano 4K (#6961): New Project's board list offers it (its GW1NSR-4C in QN48, in English and in Portuguese);
// its drawing on the bench's Try it (#5636, #8372: the board alone, as the bench draws it): the board drawn as the real one (its
// size, parts and silkscreen: the USB-C and the keys KEY1 and KEY2 at its left end, the camera's FPC connector, the GW1NSR-4C,
// its LED, the HDMI at its right end, the headers P7 and P6 along its long edges, their pins' numbers), the + VGA's module, its
// LEDs lit by the design at its pins (the keys active low, held on its drawing; the switches and buttons on its headers
// the bench's logic switches wired to their pins), the drawing's silkscreen in Portuguese as on the board; the
// Circuit editor's part and its + VGA board, drawn as the emulator draws it, every pin on a pad, Part info in English and
// Portuguese; no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { newCircuit } from '../../core/circuit.js';
import { tryOwnOnBench, boardArtOf, boardGeometry, boardArtTexts, clickOnBoard, wireHeaderSwitches, clickBenchPart } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the buttons (the keys and BTN2, BTN3: active low, pressed they read 0) on the board's LED (#10299) and LD1..LD3, SW0 on LD4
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

/** The project on `board` tried on the bench's drawing: its board's node. */
async function tryOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { [`${board.replaceAll('-', '_')}/src/nano.vhd`]: NANO }, top: 'nano' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  return tryOwnOnBench(page);
}
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const MAKERS = /sipeed|gowin|bouffalo|puya/i;

// each board: its drawing's size (the board alone), its keys, its LED (#10299), no switch nor digit of its own; the + VGA's module
for (const [board, vga] of [['tangnano4k', 0], ['tangnano4k-vga', 1]]) {
  uiTest(`#6961 the ${board} drawn on the bench: its PCB, its keys, its VGA module`, E, async (page) => {
    const node = await tryOn(page, board, `Emu-${board}`);
    const g = await boardGeometry(page, node), art = await boardArtOf(page, node);
    assert.deepEqual([g.W, g.H], [895, 341]);
    assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]', '[data-part^="an"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), art), [1, 0, 2, 0]);
    assert.equal(await page.eval((s) => document.querySelector(s).parentElement.querySelectorAll('.circ-vga').length, art), vga);
    noWarnings(page);
  });
}

uiTest('#6961 the Tang Nano 4K drawn as the real board on the bench: its parts where they are', E, async (page) => {
  const node = await tryOn(page, 'tangnano4k', 'Emu-tn4-real');
  const g = await boardGeometry(page, node), BH = 341;
  assert.deepEqual([g.W, g.H], [895, BH]);
  // its power by the USB-C
  assert.ok(g.power.x > 90 && g.power.x < 160 && g.power.y > 0 && g.power.y < BH, JSON.stringify(g.power));
  // the keys KEY1 (by P7, the top edge) over KEY2 (by P6), at the left end
  assert.ok(g.btn0.x < 60 && g.btn1.x < 60 && g.btn0.y < 100 && g.btn1.y > 240, JSON.stringify([g.btn0, g.btn1]));
  const xs = await boardArtTexts(page, node);
  for (const t of ['GW1NSR-LV4C', 'QN48P', 'BL702', 'TANG NANO', '[4K]', 'KEY1', 'KEY2', 'USB-C', 'HDMI', 'DVP', 'LED', '27M', 'P6', 'P7', '1V8', '2V5', '3V3', '5V', 'GND', '31', '14', '30', '15'])
    assert.ok(t in xs, t);
  // (P7's pins along the top, its pin 1 (31) at the HDMI's end; P6's along the bottom, its 1 (30) at the same end; the parts left to right)
  assert.ok(xs['14'][0] < xs['31'][0] && xs['15'][0] < xs['30'][0] && xs['31'][1] < xs['30'][1] && xs['1V8'][1] > xs['2V5'][1]);
  assert.ok(xs['USB-C'][0] < xs.BL702[0] && xs.BL702[0] < xs.DVP[0] && xs.DVP[0] < xs['GW1NSR-LV4C'][0] && xs['GW1NSR-LV4C'][0] < xs.LED[0] && xs.LED[0] < xs.HDMI[0]);
  assert.ok(xs.KEY1[1] < xs.KEY2[1]);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  noWarnings(page);
});

uiTest('#6961 the Tang Nano 4K tried on the bench: its keys held on its drawing, the bench\'s switches on its headers\' BTN2 (active low) and SW0, on its LEDs', E, async (page) => {
  const node = await tryOn(page, 'tangnano4k', 'Emu-tn4-run');
  const settled = (want) => page.waitFor((n, w) => {
    const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
    const l = ed.sim().boards()[p.id]?.leds;   // (led<0> the board's own LED, its number after the breadboard's eight, #10299)
    return !!l && JSON.stringify([l[8], ...l.slice(1, 8)].map((v) => Math.round(v))) === w;
  }, [node, JSON.stringify(want)], { what: `LEDs ${want}` });
  // (the keys released read 1, their pull-ups: the board's LED, LD1 dark; BTN2 and SW0 on its header: the bench's logic switches wired
  // to their pins, off reading 0, BTN2 pressed: LD2 lit)
  const sw = await wireHeaderSwitches(env, page, node, ['sw<0>', 'btn<2>']), sel = await boardArtOf(page, node);
  await settled([0, 0, 1, 0, 0, 0, 0, 0]);
  await clickBenchPart(page, sw['btn<2>']);
  await settled([0, 0, 0, 0, 0, 0, 0, 0]);
  await clickBenchPart(page, sw['sw<0>']);
  await settled([0, 0, 0, 0, 1, 0, 0, 0]);
  // (its keys held on its drawing, one at a time)
  for (const k of [1, 0]) {
    const release = await clickOnBoard(page, sel, `btn${k}`, { hold: true });
    await settled([0, 0, 0, 0, 1, 0, 0, 0].map((v, i) => (i === k ? 1 : v)));
    await release();
    await settled([0, 0, 0, 0, 1, 0, 0, 0]);
  }
  noWarnings(page);
});

uiTest('#6961 the Tang Nano 4K in Portuguese: its drawing\'s silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const node = await tryOn(page, 'tangnano4k', 'Emu-pt-tn4');
  await setLang('en');
  const en = await boardArtTexts(page, node);
  await setLang('pt');
  await page.waitFor(() => document.documentElement.lang === 'pt');
  assert.deepEqual(await boardArtTexts(page, node), en);
  await setLang('en');
  noWarnings(page);
});

// (#10299: before, neither its drawing nor Board Resources had the board's own LED) a design of the user's, its port named as they
// like, on the pins of it; held by a key, active low
const OWN = `library ieee; use ieee.std_logic_1164.all;
entity own is port (btn : in std_logic_vector(0 downto 0); count : out std_logic_vector(0 downto 0)); end own;
architecture rtl of own is begin count <= (others => not btn(0)); end rtl;
`;
const OWN_CST = [['btn[0]', 14, 'LVCMOS18'], ['count[0]', 10, 'LVCMOS33']].map(([n, p, std]) => `IO_LOC "${n}" ${p};\nIO_PORT "${n}" IO_TYPE=${std}${n === 'btn[0]' ? ' PULL_MODE=UP' : ''};\n`).join('');

uiTest('#10299 the Tang Nano 4K: its own LED lit by a design\'s port of any name; Board Resources lists it apart from the breadboard\'s; Portuguese', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await makeProject(env, { name: 'Own', board: 'tangnano4k', device: resolveBoard('tangnano4k').device, files: { 'tangnano4k/src/own.vhd': OWN, 'tangnano4k/constraints/own.cst': OWN_CST }, top: 'own' });
  await page.openProject('Own');
  await page.menu('Tools', 'I/O Pin Planning');
  const PP = '.doc:not([hidden]) .pin-planner';
  await page.waitFor((p) => document.querySelector(`${p} .pp-status`)?.textContent === '2/2 I/Os assigned', [PP], { what: 'the planner' });
  const names = () => page.eval((p) => [...document.querySelectorAll(`${p} .pp-grp h3`)].map((h) => h.textContent).filter((t) => /LEDs/.test(t)), PP);
  assert.deepEqual(await names(), ['LEDs', 'LEDs on P6 (a breadboard)', 'Switches 4 to 7, only if the design does not use the LEDs on these pins']);
  await setLang('pt');
  await page.waitFor(() => document.documentElement.lang === 'pt');
  assert.deepEqual(await names(), ['LEDs', 'LEDs em P6 (uma placa de ensaio)', 'Interruptores 4 a 7, só se o projeto não usar os LEDs nestes pinos']);
  await setLang('en');
  const node = await tryOwnOnBench(page), art = await boardArtOf(page, node);
  const lit = (want) => page.waitFor((s, w, parts) => JSON.stringify(parts.map((k) => +document.querySelector(`${s} [data-part="${k}"]`).classList.contains('circ-bd-on'))) === w, [art, JSON.stringify(want), ['led_board']], { what: `its own LEDs ${want}` });
  await lit([0]);
  const release = await clickOnBoard(page, art, 'btn0', { hold: true });
  await lit([1]);
  await page.screenshot(`${env.shotDir}/tangnano4k-own-led.png`);
  await release();
  await lit([0]);
  noWarnings(page);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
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
  return [...g.querySelectorAll('.circ-pin:not(.circ-io-pin)')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED);
const texts = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=F1] .circ-board-art text`)].map((t) => t.textContent), ED);
const benchWarnings = async (page) => assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^(ERROR|WARNING)/.test(l)), []);

// the Circuit editor's part (#6961, the bench's Tang Nano 4K, as the Tang Nano 9K's, #6617): its library tip, its pins' count,
// words of its drawing, its VGA boards' count; its info's start in English and Portuguese
const PARTS = [
  ['fpga-tangnano4k', 'Sipeed Tang Nano 4K', 42, ['GW1NSR-LV4C', 'KEY1', 'KEY2', 'HDMI', '1V8', '2V5', '31', '14'], 0, /^Its P7's and P6's pins \(P7_1…P7_22, P6_1…P6_22/, /^Os pinos dos seus P7 e P6/],
  ['fpga-tangnano4k-vga', 'Sipeed Tang Nano 4K + VGA', 32, ['GW1NSR-LV4C', 'KEY1'], 1, /^Its VGA board over P7_1…P7_10/, /^A sua placa VGA sobre P7_1…P7_10/],
];
for (const [type, title, pins, words, vgas, en, pt] of PARTS) {
  uiTest(`#6961 Circuit editor: the ${title}, drawn as the Board Emulator draws it, every pin on a pad${vgas ? ', its VGA board over P7\'s pins 1..10' : ''}; Part info; Portuguese`, E, async (page) => {
    await placed(page, type, title, `Bench-${type}`);
    assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} [data-id=F1] .circ-pin:not(.circ-io-pin)`).length, ED), pins);
    const t = await texts(page);
    assert.deepEqual(words.filter((w) => !t.includes(w)), []);
    assert.deepEqual(await offPads(page), []);
    // (a + VGA board's: its VGA board over P7's pins 1..10, its DB-15 and name on it)
    assert.deepEqual(await page.eval((ed) => { const g = document.querySelector(`${ed} [data-id=F1]`);
      return [g.querySelectorAll('.circ-vga-board').length, [...g.querySelectorAll('.circ-vga-name')].map((x) => x.textContent), g.querySelectorAll('.circ-vga-db15').length]; }, ED),
    vgas ? [1, ['VGA'], 1] : [0, [], 0]);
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
uiTest('#6961 New Project offers the Tang Nano 4K: its GW1NSR-4C in QN48, the device\'s fields locked; in English and in Portuguese, no warnings', E, async (page) => {
  for (const [lang, l] of Object.entries(NP)) {
    await page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, lang);
    await page.menu(l.file, l.item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.click('.dlg-overlay .kind-card[data-start=single] input');
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', `Nano4_${lang}`);
    const got = await page.eval((label) => {
      const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === label)?.nextElementSibling;
      if (!s) return null;
      const options = [...s.options].filter((o) => /^tangnano4k/.test(o.value)).map((o) => [o.value, o.textContent]);
      s.value = 'tangnano4k'; s.dispatchEvent(new Event('change', { bubbles: true }));
      return { options, device: [...document.querySelectorAll('.dlg-overlay .wiz-pairs select')].map((x) => [x.value, x.disabled]) };
    }, l.board);
    assert.ok(got, `${lang}: ${l.board}`);
    assert.deepEqual(got.options, [['tangnano4k', 'Sipeed Tang Nano 4K'], ['tangnano4k-vga', 'Sipeed Tang Nano 4K + VGA']], lang);
    assert.deepEqual(got.device, [['gowin', true], ['gw1nsr-4c', true], ['qn48', true], ['-6', true]], lang);
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Sipeed Tang Nano 4K\n/, lang);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor((n) => window.Silinx.project?.name === n, [`Nano4_${lang}`], { what: 'the project' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['tangnano4k', { family: 'gowin', part: 'gw1nsr-4c', package: 'qn48', speed: '-6' }], lang);
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.consoleText()).split('\n').filter((x) => /WARNING|ERROR/.test(x)), []);
});
