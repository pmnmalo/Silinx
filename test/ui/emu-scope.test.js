// UI (#5383): Try it's oscilloscope (in its panel, on the bench's drawing since #8372) on a Basys 3, its event-driven engine (#8051 phase 6b: the Board Emulator's test moved
// to Try it): a design whose `tick` toggles every 4 clocks of 100 MHz (12.5 MHz, half the time high); CH1 on it, its time
// base turned down to 100 ns a division: its trace, its frequency and duty cycle measured; in Portuguese. The compiled
// engine: the channels disabled, why in their tip and once in the console when the box is used, not at its opening
// (#6400), no message in the box (#6256). Its keys legible, each under its legend, each with its tip (#6803).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { tryOwnOnBench } from './try-device.js';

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
const D = '.doc:not([hidden]) .try-panel .emu-scope';
// the engine chosen for every Try it (its side panel's, remembered: web/js/bench-emu-side.js)
const setEngine = (page, e) => page.eval(async (x) => { const [{ prefKey }, { ENGINE_KEY }] = await Promise.all([import('/js/prefs.js'), import('/core/emulate-engine.js')]); if (x) localStorage.setItem(prefKey(ENGINE_KEY), x); else localStorage.removeItem(prefKey(ENGINE_KEY)); }, e);
// (the project's own device in Try it, on the Basys 3)
async function tryTick8(page, name, engine) {
  await setEngine(page, engine);
  await makeProject(env, { name, board: 'basys3', device: resolveBoard('basys3').device, files: { 'src/tick8.vhd': TOP }, top: 'tick8', constraints: 'constraints/tick8.xdc' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const node = await tryOwnOnBench(page);
  assert.equal(await page.eval((n) => document.querySelector(`.doc:not([hidden]) .try-panel .sysemu-fpga[data-node="${n}"] .sysemu-engine`).value, node), engine);
  await page.waitFor((d) => document.querySelector(d), [D], { what: 'the scope box', timeout: 120000 });
  return node;
}
const texts = (page) => page.eval((d) => [...document.querySelectorAll(`${d} svg text`)].map((t) => t.textContent), D);
const knob = async (page, input) => page.eval((d, i) => document.querySelector(`${d} [data-input="${i}"] rect`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), D, input);

uiTest('#5383 Try it\'s oscilloscope: a signal\'s trace, its frequency and duty cycle; the compiled engine said; Portuguese', E, async (page) => {
  await tryTick8(page, 'EmuScope', 'event');
  assert.equal(await page.eval((d) => document.querySelector(`${d} h4`).textContent, D), 'Oscilloscope');
  // the Watch first, the scope right after it (#1399, #5671)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .try-panel .sysemu-look .emu-box > h4')].slice(0, 2).map((x) => x.textContent)), ['Watch', 'Oscilloscope']);
  // CH1 on tick, 100 ns a division (from 1 µs: three steps down)
  await page.eval((d) => { const s = document.querySelector(`${d} .emu-scope-ch1`); s.value = [...s.options].find((o) => /(^|\.)tick$/.test(o.textContent)).value; s.dispatchEvent(new Event('change')); }, D);
  for (let k = 0; k < 3; k++) await knob(page, 'scope-t-down');
  await page.waitFor((d) => [...document.querySelectorAll(`${d} svg text`)].some((t) => t.textContent === '100 ns/div'), [D], { what: '100 ns/div' });
  await page.waitFor((d) => /^CH1 f 12\.5 MHz T 80 ns D 50 % Vpp 3\.3 V/.test([...document.querySelectorAll(`${d} .circ-scope-meas`)][0]?.textContent ?? ''), [D], { what: 'measured', timeout: 30000 });
  assert.equal(await page.eval((d) => document.querySelectorAll(`${d} .circ-scope-trace`).length, D), 1);
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} select`)].map((s) => [s.disabled, s.title]), D),
    [[false, 'The signal on CH1 (yellow): a one-bit signal of the design or a vector\'s bit, by its name from the top; a Watch row\'s CH1 puts its signal here too.'],
      [false, 'The signal on CH2 (cyan): a one-bit signal of the design or a vector\'s bit, by its name from the top; a Watch row\'s CH2 puts its signal here too.']]);
  assert.equal(await page.eval((d) => document.querySelectorAll(`${d} .hint`).length, D), 0, 'no message in the box');
  // its keys legible (#6803: they were black on black, the box having none of the editor's theme), each under its legend,
  // each with its tip
  assert.deepEqual(await page.eval((d) => { const k = document.querySelector(`${d} [data-input="scope-t-up"]`); return [getComputedStyle(k.querySelector('rect')).fill, getComputedStyle(k.querySelector('text')).fill]; }, D),
    ['rgb(74, 81, 92)', 'rgb(242, 244, 247)']);
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .circ-scope-legend`)].map((t) => t.textContent), D), ['HORIZONTAL', 'TRIG LEVEL', 'TRIG SOURCE', 'SLOPE', 'TRIG MODE', 'VERTICAL', 'POSITION']);
  assert.equal(await page.eval((d) => document.querySelector(`${d} [data-input="scope-t-down"] title`).textContent, D), 'Time base: less time a division (a faster sweep)');
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} h4`)?.textContent === 'Osciloscópio', [D], { what: 'Portuguese' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .emu-scope-ch2 option`).textContent, D), 'CH2: escolha um sinal…');
  await page.waitFor((d) => [...document.querySelectorAll(`${d} .circ-scope-legend`)].some((t) => t.textContent === 'FONTE DISP.'), [D], { what: 'its legends in Portuguese' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} [data-input="scope-t-down"] title`).textContent, D), 'Base de tempo: menos tempo por divisão (um varrimento mais rápido)');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.ok((await texts(page)).includes('100 ns/div'));
  await setEngine(page, null);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });

const NEEDS = 'The oscilloscope needs the event-driven engine (Engine ▸ Event-driven (debugging)): the compiled one keeps no waveforms.';
uiTest('#6256 Try it\'s compiled engine: the scope\'s channels disabled, why in their tip and once in the console when it is used (#6400), nothing in the box; Portuguese', E, async (page) => {
  const node = await tryTick8(page, 'EmuScopeC', 'compiled');
  // (nothing said at its opening, #6400: the compiled engine is the default; said once the box is used)
  await page.waitFor((d) => [...document.querySelectorAll(`${d} select`)].every((s) => s.disabled), [D], { what: 'the channels disabled', timeout: 120000 });
  await page.waitConsole(new RegExp(`^Try it: bench: ${node}: the design is compiled`, 'm'), { timeout: 120000 });
  assert.doesNotMatch(await page.consoleText(), /the oscilloscope needs/, 'not said at its opening');
  for (let k = 0; k < 2; k++) await page.eval((d) => document.querySelector(d).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), D);
  await page.waitConsole(new RegExp(`^Try it: bench: ${node}: the oscilloscope needs the event-driven engine`, 'm'));
  const lines = (await page.consoleText()).split('\n').filter((l) => /the oscilloscope needs/.test(l));
  assert.deepEqual(lines.map((l) => l.trim()), [`Try it: bench: ${node}: ${NEEDS[0].toLowerCase()}${NEEDS.slice(1)}`], 'said once');
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} select`)].map((s) => [s.disabled, s.title]), D), [[true, NEEDS], [true, NEEDS]]);
  assert.equal(await page.eval((d) => document.querySelectorAll(`${d} .hint`).length, D), 0, 'no message in the box');
  assert.doesNotMatch(await page.eval((d) => document.querySelector(d).textContent, D), /needs the event-driven/);
  // in Portuguese: the tip
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} h4`)?.textContent === 'Osciloscópio', [D], { what: 'Portuguese' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .emu-scope-ch1`).title, D),
    'O osciloscópio precisa do motor por eventos (Motor ▸ Por eventos (depuração)): o compilado não guarda formas de onda.');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await setEngine(page, null);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
