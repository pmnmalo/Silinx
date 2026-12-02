// UI (#6639): the OrangeCrab r0.2. New Project's board list has it (its device, an LFE5U-25F in csfBGA285 at speed 8, locked
// with it); the Board Emulator draws it as the real board (its PCB's parts where they are, its orange solder mask, its
// silkscreen, its RGB LED and its button btn0; J1's breadboard with the switches and BTN0 over their pins, J2's with LD0, LD1
// and BTN1 under theirs, the 4-digit display; the VGA board's connector), runs a design on it (the RGB LED and the button
// active low), in English and in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { TEXTS, untranslated } from './i18n-check.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
const boardSelect = 'const s = [...document.querySelectorAll(\'.dlg-overlay .form-grid > label\')].find((l) => l.textContent === \'Evaluation Development Board:\').nextElementSibling;';

const CRAB = `library ieee; use ieee.std_logic_1164.all;
entity crab is
  port (clk : in std_logic; sw : in std_logic_vector(3 downto 0); btn : in std_logic_vector(1 downto 0); btn_n : in std_logic;
        led : out std_logic_vector(1 downto 0); rgb_n : out std_logic_vector(2 downto 0);
        seg : out std_logic_vector(6 downto 0); dp : out std_logic; an : out std_logic_vector(3 downto 0));
end crab;
architecture rtl of crab is
begin
  led <= sw(1 downto 0) when rising_edge(clk);
  rgb_n <= '1' & btn_n & not btn(0);
  seg <= "1111001";   -- a 1 (segments b and c, active low)
  dp <= not btn(1);
  an <= not sw;
end rtl;
`;

const VGA = `library ieee; use ieee.std_logic_1164.all;
entity crabvga is
  port (clk : in std_logic; sw : in std_logic_vector(0 downto 0); btn : in std_logic_vector(3 downto 0);
        vga_red, vga_green : out std_logic_vector(2 downto 0); vga_blue : out std_logic_vector(1 downto 0); vga_hsync, vga_vsync : out std_logic);
end crabvga;
architecture rtl of crabvga is
begin
  vga_red <= btn(2 downto 0) when rising_edge(clk);
  vga_green <= btn(3) & sw & btn(0);
  vga_blue <= btn(1 downto 0);
  vga_hsync <= btn(2);
  vga_vsync <= btn(3);
end rtl;
`;

uiTest('#6639 New Project: the OrangeCrab in the board list, its device the LFE5U-25F (csfBGA285, -8), made with no warning', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.click('.dlg-overlay .kind-card[data-mode=board] input');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
  const listed = await page.eval(new Function(`${boardSelect} return [...s.options].map((o) => [o.value, o.textContent]).filter(([v]) => /^(ulx3s|orangecrab)/.test(v));`));
  assert.deepEqual(listed, [['ulx3s', 'Radiona ULX3S'], ['ulx3s-vga', 'Radiona ULX3S + VGA'], ['orangecrab', 'GsD OrangeCrab'], ['orangecrab-vga', 'GsD OrangeCrab + VGA']]);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'CrabNew');
  await page.eval(new Function(`${boardSelect} s.value = 'orangecrab'; s.dispatchEvent(new Event('change', { bubbles: true }));`));
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Board: {8}GsD OrangeCrab\n/);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'CrabNew', [], { what: 'the project' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['orangecrab', { family: 'ecp5', part: 'lfe5u-25f', package: 'csfbga285', speed: '-8' }]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
});

const geometry = (page) => page.eval(() => {
  const pcb = document.querySelector('.emu-pcb'), r0 = pcb.getBoundingClientRect(), k = pcb.offsetWidth / r0.width;
  const out = { W: pcb.offsetWidth, H: pcb.offsetHeight };
  for (const el of pcb.querySelectorAll('[data-part]')) { const r = el.firstElementChild.getBoundingClientRect(); out[el.dataset.part] = { x: (r.x + r.width / 2 - r0.x) * k, y: (r.y + r.height / 2 - r0.y) * k }; }
  return out;
});
const T = 176, BH = 413;

uiTest('#6639 the Board Emulator: the OrangeCrab drawn as the real board, its breadboards on J1 and J2, the display; a design on it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuCrab', board: 'orangecrab', device: resolveBoard('orangecrab').device, files: { 'src/crab.vhd': CRAB }, top: 'crab' });
  await page.openProject('EmuCrab');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/crab.vhd'));
  await page.menu('Tools', 'Board Emulator');
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
  const g = await geometry(page);
  await page.screenshot(`${env.shotDir}/orangecrab-emulator.png`);
  assert.deepEqual([Math.round(g.W), Math.round(g.H)], [1000, T + BH + 270]);
  assert.deepEqual(await page.eval(() => ['.emu-led', '.emu-sw', '.emu-btn'].map((s) => document.querySelectorAll(`.emu-pcb ${s}`).length)), [5, 4, 3]);
  // SW0..SW3 and BTN0 over the board, left to right as their pins on J1 (9, 6, 5, SCL, SDA); LD0, LD1, BTN1 under it (J2's 0,
  // 1, MISO); the digits under it, AN3 leftmost
  const ltr = (names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
  assert.ok(ltr(['sw0', 'sw1', 'sw2', 'sw3', 'btn0']) && ['sw0', 'sw3', 'btn0'].every((n) => g[n].y < T), JSON.stringify([g.sw0, g.btn0]));
  assert.ok(ltr(['btn1', 'led0', 'led1']) && ['btn1', 'led0', 'led1'].every((n) => g[n].y > T + BH), JSON.stringify([g.btn1, g.led1]));
  assert.ok(ltr(['an3', 'an2', 'an1', 'an0']) && g.an0.y > g.led0.y);
  // its own parts: the RGB LED D1 by the left end, the button btn0 at the right end, the power switch left of the USB
  assert.ok(['rgb_n0', 'rgb_n1', 'rgb_n2'].every((n) => g[n].x > 64 && g[n].x < 110 && g[n].y > T && g[n].y < T + BH / 2), JSON.stringify(g.rgb_n0));
  assert.ok(g.btn_n0.x > 880 && g.btn_n0.y > T + BH / 2 && g.btn_n0.y < T + BH, JSON.stringify(g.btn_n0));
  assert.ok(g.power.x < 64 && g.power.y > T && g.power.y < T + BH);
  const art = await page.eval(() => [...document.querySelectorAll('.emu-pcb-art text')].map((t) => t.textContent));
  for (const t of ['LFE5U-25F', '8MG285C', 'D9SFT', '25Q128JV', 'GsD', 'btn0', 'CHG', 'VBAT', 'EN', 'VUSB', '13', 'SCL', 'SDA', 'RST', '3V3', 'AREF', 'A0', 'A5', 'SCK', 'MOSI', 'MISO', 'BREADBOARD']) assert.ok(art.includes(t), t);
  assert.ok(await page.eval(() => [...document.querySelectorAll('.emu-pcb-art rect')].some((r) => / #b4611f$/.test(r.getAttribute('fill')))));
  assert.ok(!/not emulated/.test(await page.eval(() => document.querySelector('.emu-board-note').textContent)));
  // the design: LD0 follows SW0; BTN0 lights the RGB LED's red, the board's button its green (both active low); the LEDs'
  // numbers led's then rgb_n's
  const settled = (want) => page.waitFor((w) => JSON.stringify(window.Silinx.active.view.outputs.leds.map((v) => Math.round(v))) === w, [JSON.stringify(want)], { what: `LEDs ${want}` });
  await settled([0, 0, 0, 0, 0]);
  await page.click('[data-part="sw0"] .emu-sw');
  await page.click('[data-part="btn0"] .emu-btn', { modifiers: 8 });
  await page.click('[data-part="btn_n0"] .emu-btn', { modifiers: 8 });
  await settled([1, 0, 1, 1, 0]);
  const colours = await page.eval(() => ['rgb_n0', 'rgb_n1', 'rgb_n2'].map((n) => document.querySelector(`[data-part="${n}"] .emu-led`).dataset.colour));
  assert.deepEqual(colours, ['red', 'green', 'blue']);
  // in Portuguese: its controls' tips translated, its silkscreen as on the board
  await page.eval(TEXTS);
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  const silk = await page.eval(() => [...document.querySelectorAll('.emu-pcb .ocb-silk')].map((e) => e.textContent));
  assert.deepEqual(silk, ['SW0', 'SW1', 'SW2', 'SW3', 'BTN0', 'BTN1', 'LD0', 'LD1', 'AN3', 'AN2', 'AN1', 'AN0']);
  await setLang(page, 'pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/, /^btn_n$/]), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-pcb .ocb-silk')].map((e) => e.textContent)), silk);
  await setLang(page, 'en');
  noWarnings(page);
});

uiTest('#6639 the Board Emulator: the OrangeCrab + VGA, its buttons over J1, the VGA connector under J2', E, async (page) => {
  await makeProject(env, { name: 'EmuCrabVga', board: 'orangecrab-vga', device: resolveBoard('orangecrab-vga').device, files: { 'src/crabvga.vhd': VGA }, top: 'crabvga' });
  await page.openProject('EmuCrabVga');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/crabvga.vhd'));
  await page.menu('Tools', 'Board Emulator');
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
  const g = await geometry(page);
  await page.screenshot(`${env.shotDir}/orangecrab-vga-emulator.png`);
  assert.ok(['btn0', 'btn1', 'sw0'].every((n) => g[n].y < T) && g.btn0.x < g.btn1.x && g.btn1.x < g.sw0.x, JSON.stringify([g.btn0, g.sw0]));
  assert.equal(await page.eval(() => document.querySelectorAll('.emu-pcb [data-module=vga]').length), 1);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-pcb .ocb-silk')].map((e) => e.textContent)), ['SW0', 'BTN0', 'BTN1', 'BTN2', 'BTN3']);
  noWarnings(page);
});
