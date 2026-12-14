// UI: Try it on the 7-series' boards (#3704; the Board Emulator's until #8051, on the bench's Try it since #8372): a Basys 3
// project has Try it (Emulate, Emulate on Board before #5789, its RTL model only: the flow makes no simulation model), not
// in its processes (#8444), the Silinx toolbar's Try it and, in the Tasks interface, Implement's tree's (the Emulate task's
// before #8051); Try it runs on the bench's drawing of the board, drawn as the real one (#3706), its pins the XDC's, and
// reacts: the switches clicked and the centre button held on the drawing drive the LEDs, SW0 the digit. In Portuguese; the
// Tasks interface. Its warnings Check Syntax's only, said once (#8455).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rowItems, runRowItem } from './row-menu.js';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// SW3..SW0 on LD3..LD0, BTNC (btn(0)) on LD4; the rightmost digit 1 when SW0 is on, else 0
const TOP = `library ieee; use ieee.std_logic_1164.all;
entity emu7 is
  port (clk : in std_logic; sw : in std_logic_vector(3 downto 0); btn : in std_logic_vector(4 downto 0);
        led : out std_logic_vector(7 downto 0); seg : out std_logic_vector(6 downto 0); dp : out std_logic; an : out std_logic_vector(3 downto 0));
end emu7;
architecture rtl of emu7 is
begin
  led <= "000" & btn(0) & sw;
  seg <= "1111001" when sw(0) = '1' else "1000000";
  dp <= '1';
  an <= "1110";
end rtl;
`;
const warnings = async (page) => {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  // (the console's: the Check Syntax Try it runs first, once (#8455), its inputs the design does not read)
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), [
    'WARNING:Silinx:647 - "basys3/src/emu7.vhd" Line 3: Input <clk> is never used.', 'WARNING:Silinx:647 - "basys3/src/emu7.vhd" Line 3: Input <btn<4:1>> is never used.']);
};
// what the board shows on the bench's run: the LEDs (rounded), the rightmost digit's lit segments (a..g)
const settled = (page, node, want, what) => page.waitFor((n, w) => {
  const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n), o = ed.sim()?.boards()[p.id];
  return o && JSON.stringify({ leds: o.leds.map((v) => Math.round(v)), digit: o.digits?.[0] ? o.digits[0].seg.map((v) => Math.round(v)).join('') : null }) === w;
}, [node, JSON.stringify(want)], { what });
const ZERO = '1111110', ONE = '0110000';
// (the LEDs the design drives: its led's 8, LD0..LD7)
const LEDS = (...on) => Array.from({ length: 8 }, (_, k) => (on.includes(k) ? 1 : 0));

/** A Basys 3 project with the design, its XDC the board's pins (Update Constraints). */
async function basys3(page, name) {
  await makeProject(env, { name, board: 'basys3', device: resolveBoard('basys3').device, files: { 'basys3/src/emu7.vhd': TOP }, top: 'emu7', constraints: 'basys3/constraints/emu7.xdc' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  assert.match(await readWs(env, name, 'basys3/constraints/emu7.xdc'), /set_property -dict \{ PACKAGE_PIN V17 IOSTANDARD LVCMOS33 \} \[get_ports \{sw\[0\]\}\]/);
}

/** Try it on the bench running, and reacting: SW0 and SW2 clicked on, BTNC held, on the board's drawing. */
async function reacts(page) {
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  // the Basys 3 drawn as the real board (#3706): 4 digits, 16 LEDs, 16 switches, 5 buttons
  assert.deepEqual(await page.eval((s) => ['svg[viewBox="0 0 44 64"]', 'rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), sel), [4, 16, 16, 5]);
  await settled(page, node, { leds: LEDS(), digit: ZERO }, 'at rest');
  // (the parts by their names on the board: sw0, btn0 = BTNC)
  await clickOnBoard(page, sel, 'sw0');
  await settled(page, node, { leds: LEDS(0), digit: ONE }, 'SW0 on: LD0, the digit 1');
  await clickOnBoard(page, sel, 'sw2');
  await settled(page, node, { leds: LEDS(0, 2), digit: ONE }, 'SW2 on: LD2');
  const release = await clickOnBoard(page, sel, 'btn0', { hold: true });
  await settled(page, node, { leds: LEDS(0, 2, 4), digit: ONE }, 'BTNC held: LD4');
  await release();
  await settled(page, node, { leds: LEDS(0, 2), digit: ONE }, 'BTNC let go');
  await clickOnBoard(page, sel, 'sw0');
  await settled(page, node, { leds: LEDS(2), digit: ZERO }, 'SW0 off: the digit 0');
}

uiTest('#3704 a Basys 3 project: Try it (Emulate before #8051), the toolbar\'s Try it; the emulator on the XDC\'s pins, reacting; in Portuguese', E, async (page) => {
  await basys3(page, 'Emu7');
  await page.setView('impl');
  await page.treeRow('#hier', 'emu7');
  const labels = await page.eval(() => [...document.querySelectorAll('#procs .row')].map((x) => x.textContent.trim().replace(/^▾/, '')));
  // (no Try it row, #8444: the device's menu's and the toolbar's)
  assert.ok(labels.includes('Generate Programming File') && !labels.includes('Try it'), String(labels));
  assert.ok(!labels.some((l) => /^Emulate Post-/.test(l)), String(labels));
  // (the Silinx interface's toolbar: its Try it on, the Emulate step's before #8051)
  if (await page.eval(() => !!document.querySelector('#toolbar .m-step[data-step="try"]'))) {
    assert.equal(await page.eval(() => document.querySelector('#toolbar .m-step[data-step="try"]').disabled), false);
  }
  await reacts(page);
  // in Portuguese: no Experimentar row (#8444), nor Emular
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.setView('impl');
  await page.treeRow('#hier', 'emu7');
  const pt = await page.eval(() => [...document.querySelectorAll('#procs .row')].map((x) => x.textContent.trim().replace(/^▾/, '')));
  assert.ok(pt.includes('Gerar Ficheiro de Programação') && !pt.includes('Experimentar') && !pt.includes('Emular'), String(pt));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await warnings(page);
});

uiTest('#3704 #8051 the Tasks interface: a Basys 3 project, no Emulate task: Implement\'s tree has the top\'s Try it, its device\'s menu too; the emulator reacts; in Portuguese', E, async (page) => {
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.booted({ startup: true });
  await page.setViewport(1680, 1050);
  await basys3(page, 'Emu7Tasks');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-switch .task-btn')].map((b) => b.dataset.task)), ['edit', 'sim', 'impl', 'collab']);   // (#8388: Implement and Collaborate, Design's tabs)
  await page.implementation();
  // Implement's processes: under the project, the device and the top module (#5789), the top's I/O Pin Planning (no User
  // Constraints folder, #5642); no Try it row (the device's menu's, #8444; Emulate and its RTL model in the Emulate task's tree
  // before #8051)
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent === 'I/O Pin Planning'), [], { what: 'Implement\'s processes' });
  // (the device's row: its board's name, its device beside it as its meta, #6895, #7660)
  const dev = 'Basys 3';
  const rows = await page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((x) => x.textContent));
  assert.deepEqual(rows.slice(0, 3), ['Emu7Tasks', dev, 'emu7']);
  assert.ok(rows.includes('I/O Pin Planning') && !rows.includes('Try it') && !rows.some((l) => /^Emulate/.test(l)), String(rows));
  // (the device's menu: Implement's own, then its Try it, #7785)
  assert.deepEqual((await rowItems(page, '#procs', dev)).slice(0, 3), ['Program FPGA', 'Try it', 'Add Source…']);
  // the Board Emulator (its view, until it is retired), in Design
  await reacts(page);
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent === 'Planeamento de Pinos de E/S'), [], { what: 'Portuguese' });
  assert.deepEqual((await rowItems(page, '#procs', dev)).slice(0, 2), ['Programar FPGA', 'Experimentar']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await page.eval(() => localStorage.removeItem('silinx.ui'));
  await warnings(page);
});
