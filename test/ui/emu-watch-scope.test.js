// UI (#6812): the Board Emulator's Watch and oscilloscope on a Basys 3, its event-driven engine: a design whose `tick` is
// its counter's bit 2 (12.5 MHz). Each signal by its name from the top (`tick`, `cnt`, not `tick8.tick`), its whole path
// its tip, wrapped rather than cut; a Watch row's CH1 puts `tick` on the scope, CH2's list its counter's bit `cnt(2)`;
// each channel's signal named at its probe on the scope; both measured; the project keeps them (silinx.json's
// `emulator`), and the emulator opened again restores them; a saved name no longer in the design said; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { openBoardEmulator } from './board-emulator.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const TOP = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tick8 is
  port (clk : in std_logic; led : out std_logic_vector(7 downto 0));
end tick8;
architecture rtl of tick8 is
  signal cnt : unsigned(7 downto 0) := (others => '0');
  signal tick : std_logic;
begin
  process (clk) begin if rising_edge(clk) then cnt <= cnt + 1; end if; end process;
  tick <= cnt(2);
  led <= std_logic_vector(cnt);
end rtl;
`;
const D = '.doc:not([hidden]) .emu-scope', W = '.doc:not([hidden]) .emu-watch';
const open = async (page) => {
  await page.setView('impl');
  await page.treeRow('#hier', 'tick8');
  await openBoardEmulator(page);
  await page.waitFor((d) => window.Silinx.active?.id === 'emulator' && document.querySelector(d), [D], { what: 'the scope box', timeout: 120000 });
};
const rows = (page) => page.eval((w) => [...document.querySelectorAll(`${w} tbody tr`)].map((r) => {
  const n = r.querySelector('.emu-watch-name');
  return [n.textContent, n.title, getComputedStyle(n).whiteSpace, [...r.querySelectorAll('.emu-watch-ch')].map((b) => b.textContent)];
}), W);
const probes = (page) => page.eval((d) => [...document.querySelectorAll(`${d} [data-probe]`)].map((t) => t.textContent), D);
const meas = (page, k, re) => page.waitFor((d, k, src) => new RegExp(src).test([...document.querySelectorAll(`${d} .circ-scope-meas`)][k]?.textContent ?? ''), [D, k, re.source], { what: `CH${k + 1} measured`, timeout: 30000 });

uiTest('#6812 the Board Emulator: signals by their name from the top; a Watch row\'s CH1, CH2\'s list a vector\'s bit; named on the scope; kept in the project, restored; Portuguese', E, async (page) => {
  await page.eval(() => localStorage.setItem('silinx.emulator.engine', 'event'));
  await makeProject(env, { name: 'EmuWatch', board: 'basys3', device: resolveBoard('basys3').device, files: { 'src/tick8.vhd': TOP }, top: 'tick8', constraints: 'constraints/tick8.xdc' });
  await page.openProject('EmuWatch');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await open(page);
  // the lists: names from the top, whole paths in their tips; CH1's says what to do
  const opts = await page.eval((w, d) => ({ watch: [...document.querySelectorAll(`${w} .emu-watch-add option`)].slice(1).map((o) => [o.textContent, o.title]),
    ch1: [...document.querySelectorAll(`${d} .emu-scope-ch1 option`)].map((o) => o.textContent) }), W, D);
  assert.deepEqual(opts.watch, [['clk', 'tick8.clk'], ['led', 'tick8.led'], ['cnt', 'tick8.cnt'], ['tick', 'tick8.tick']]);
  assert.deepEqual(opts.ch1, ['CH1: pick a signal…', 'clk', 'led(7)', 'led(6)', 'led(5)', 'led(4)', 'led(3)', 'led(2)', 'led(1)', 'led(0)', 'cnt(7)', 'cnt(6)', 'cnt(5)', 'cnt(4)', 'cnt(3)', 'cnt(2)', 'cnt(1)', 'cnt(0)', 'tick']);
  assert.deepEqual(await probes(page), ['CH1 —', 'CH2 —']);
  // the Watch: tick and cnt; tick's row has CH1 and CH2 (a one-bit signal), cnt's none
  const add = (name) => page.eval((w, n) => { const s = document.querySelector(`${w} .emu-watch-add`); s.value = [...s.options].find((o) => o.textContent === n).value; s.dispatchEvent(new Event('change')); }, W, name);
  await add('tick'); await add('cnt');
  assert.deepEqual(await rows(page), [['tick', 'tick8.tick', 'normal', ['CH1', 'CH2']], ['cnt', 'tick8.cnt', 'normal', []]]);
  // tick's CH1; CH2's list: cnt(2), the same signal; 100 ns a division
  await page.click(`${W} tbody tr:first-child .emu-watch-ch1`);
  await page.waitFor((d) => document.querySelector(`${d} [data-probe="1"]`)?.textContent === 'CH1 tick', [D], { what: 'CH1 tick' });
  await page.eval((d) => { const s = document.querySelector(`${d} .emu-scope-ch2`); s.value = [...s.options].find((o) => o.textContent === 'cnt(2)').value; s.dispatchEvent(new Event('change')); }, D);
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} select`)].map((s) => s.selectedOptions[0].textContent), D), ['tick', 'cnt(2)']);
  for (let k = 0; k < 3; k++) await page.eval((d) => document.querySelector(`${d} [data-input="scope-t-down"] rect`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), D);
  assert.deepEqual(await probes(page), ['CH1 tick', 'CH2 cnt(2)']);
  await meas(page, 0, /^CH1 f 12\.5 MHz T 80 ns D 50 %/);
  await meas(page, 1, /^CH2 f 12\.5 MHz T 80 ns D 50 %/);
  // kept in the project
  await page.waitFor(async () => (await (await fetch('/api/projects/EmuWatch')).json()).emulator?.tick8?.scope?.tdiv === 1e-7, [], { what: 'saved' });
  assert.deepEqual((await env.server.api('GET', '/api/projects/EmuWatch')).emulator,
    { tick8: { watch: ['tick', 'cnt'], scope: { ch1: 'tick', ch2: 'cnt(2)', tdiv: 1e-7, vdiv: 1, source: 1, level: 1.6, edge: 'rise', mode: 'auto' } } });
  // opened again: restored; a saved name no longer in the design said
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('emulator')));
  await env.server.api('PUT', '/api/projects/EmuWatch', { ...(await env.server.api('GET', '/api/projects/EmuWatch')), emulator: { tick8: { watch: ['tick', 'cnt', 'gone'], scope: { ch1: 'tick', ch2: 'cnt(2)', tdiv: 1e-7 } } } });
  await page.openProject('EmuWatch');
  await open(page);
  assert.deepEqual((await rows(page)).map((r) => r[0]), ['tick', 'cnt']);
  assert.deepEqual(await probes(page), ['CH1 tick', 'CH2 cnt(2)']);
  await page.waitConsole(/^Board Emulator: the Watch's signals 'gone': no longer in the design, left out\.$/m);
  await meas(page, 0, /^CH1 f 12\.5 MHz/);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((w) => document.querySelector(`${w} .emu-watch-ch1`)?.title === 'Mostrar este sinal no CH1 do osciloscópio', [W], { what: 'Portuguese' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .emu-scope-ch1`).title, D), 'O sinal no CH1 (amarelo): um sinal de um bit do projeto ou um bit de um vetor, pelo seu nome a partir do topo; o CH1 de uma linha do Observar também põe aqui o seu sinal.');
  assert.equal(await page.eval((d) => document.querySelector(`${d} .emu-scope-ch1 option`).textContent, D), 'CH1: escolha um sinal…');
  assert.match(await page.consoleText(), /^Emulador da Placa: os sinais 'gone' do Observar: já não estão no projeto, deixados de fora\.$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#6812 the compiled engine: the project\'s Watch restored, its values sent by the worker', E, async (page) => {
  await page.eval(() => localStorage.setItem('silinx.emulator.engine', 'compiled'));
  await makeProject(env, { name: 'EmuWatchC', board: 'basys3', device: resolveBoard('basys3').device, files: { 'src/tick8.vhd': TOP }, top: 'tick8', constraints: 'constraints/tick8.xdc' });
  await env.server.api('PUT', '/api/projects/EmuWatchC', { ...(await env.server.api('GET', '/api/projects/EmuWatchC')), emulator: { tick8: { watch: ['cnt', 'tick'] } } });
  await page.openProject('EmuWatchC');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await open(page);
  await page.waitConsole(/^Board Emulator: the design is compiled/m, { timeout: 120000 });
  assert.deepEqual((await rows(page)).map((r) => r[0]), ['cnt', 'tick']);
  await page.waitFor((w) => [...document.querySelectorAll(`${w} .emu-watch-val`)].every((v) => v.textContent.trim() !== ''), [W], { what: 'the watched values', timeout: 60000 });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
