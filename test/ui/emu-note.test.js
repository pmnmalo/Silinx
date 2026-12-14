// UI: Try it's note on its FPGA's engine (#5292; #8051 phase 6b: the Board Emulator's test moved to Try it, on the bench's
// Try it since #8372, its engine chosen in its FPGA's box of the Try it panel): the
// display's persistence (each digit keeps its last pattern between its refreshes) said only for a design that drives the
// board's display (a digit's anode on a pin), on the compiled engine and on the event-driven one; a design with no display
// wired (LEDs and switches only) has the note without it. In Portuguese the whole line, its prefix and its note, in
// Portuguese (#6428: only the prefix was).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryOwnOnBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const LEDS = `library ieee; use ieee.std_logic_1164.all;
entity top is
  port (clk : in std_logic; sw : in std_logic_vector(1 downto 0); led : out std_logic_vector(1 downto 0));
end top;
architecture rtl of top is
begin
  process (clk) begin
    if rising_edge(clk) then led <= sw; end if;
  end process;
end rtl;
`;
// (a digit lit, its segments the switches)
const DISPLAY = `library ieee; use ieee.std_logic_1164.all;
entity top is
  port (clk : in std_logic; sw : in std_logic_vector(6 downto 0); seg : out std_logic_vector(6 downto 0); an : out std_logic_vector(3 downto 0));
end top;
architecture rtl of top is
begin
  process (clk) begin
    if rising_edge(clk) then seg <= not sw; end if;
  end process;
  an <= "1110";
end rtl;
`;
const PERSIST = 'display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board.';
const COMPILED = 'the design is compiled (its netlist, by Yosys) and runs at up to the board\'s clock rate; registers without an initial value start at 0, as on the FPGA; '
  + 'the event-driven engine shows X values and the design\'s messages.';
const EVENT = 'the design is simulated from its HDL (behavioural RTL) at a reduced clock rate; registers without an initial value start at 0, as on the FPGA';
// (in Portuguese, #6428: web/js/i18n-console.js)
const PT_PERSIST = 'Cada dígito do mostrador mantém o último padrão que mostrou entre os seus refrescamentos, como o seu olho faz na placa real.';
const PT_EVENT = 'o projeto é simulado a partir do seu HDL (RTL comportamental) a um ritmo de relógio reduzido; os registos sem valor inicial começam a 0, como na FPGA';
const ptNote = (node, digits) => `Experimentar: bancada: ${node}: ${PT_EVENT}${digits ? `; ${PT_PERSIST[0].toLowerCase()}${PT_PERSIST.slice(1)}` : '.'}`;
const note = (engine, digits) => engine === 'compiled' ? `${COMPILED}${digits ? ` Each ${PERSIST}` : ''}` : `${EVENT}${digits ? `; each ${PERSIST}` : '.'}`;

const EMU = '.doc:not([hidden]) .try-panel';   // (each FPGA's box in the bench's Try it panel, #8372)
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
const forget = (page) => page.eval(async () => { const [{ prefKey }, { ENGINE_KEY }] = await Promise.all([import('/js/prefs.js'), import('/core/emulate-engine.js')]); localStorage.removeItem(prefKey(ENGINE_KEY)); });
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t)));
/** Try it's note on its FPGA `node`'s engine (its line less "Try it: bench: <node>: "), the last one `re` matches. */
async function waitNote(page, node, re, what) {
  const pre = `Try it: bench: ${node}: `;
  const line = await page.waitFor((p, src) => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).findLast((t) => t.startsWith(p) && new RegExp(src).test(t.slice(p.length))) ?? null,
    [pre, re.source], { what, timeout: 120000 });
  return line.slice(pre.length);
}

/** Try it's notes on `design`'s project, compiled then event-driven: the first of each (its engine's). */
async function notesOf(page, name, src) {
  await makeProject(env, { name, board: 'basys2', files: { 'src/top.vhd': src }, top: 'top' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true, 'every port is on a board resource');
  await forget(page);
  await page.eval(() => document.getElementById('console-log').replaceChildren());
  const got = {};
  const node = await tryOwnOnBench(page);
  assert.equal(await page.waitFor((e, n) => document.querySelector(`${e} .sysemu-fpga[data-node="${n}"] .sysemu-engine`)?.value, [EMU, node], { what: 'its box\'s engine' }), 'compiled');
  got.compiled = await waitNote(page, node, /^the design is compiled/, 'the compiled engine\'s note');
  // the event-driven engine chosen in its side panel: run again on it
  await page.eval((e, n) => { const s = document.querySelector(`${e} .sysemu-fpga[data-node="${n}"] .sysemu-engine`); s.value = 'event'; s.dispatchEvent(new Event('change', { bubbles: true })); }, EMU, node);
  got.event = await waitNote(page, node, /^the design is simulated/, 'the event-driven engine\'s note');
  // (in Portuguese, the whole line: its prefix and its note, #6428)
  await setLang(page, 'pt');
  const pt = await lines(page);
  assert.equal(pt.findLast((t) => /^Experimentar: bancada: .+: o projeto é simulado/.test(t)), ptNote(node, /Each|each/.test(got.event)), pt.join('\n'));
  await setLang(page, 'en');
  assert.equal(await waitNote(page, node, /^the design is simulated/, 'in English again'), got.event, 'in English again');
  await stopBench(page);
  await forget(page);
  return got;
}

uiTest('#5292 Try it\'s note: the display\'s digits said for a design that drives the display, not for one with none', E, async (page) => {
  assert.deepEqual(await notesOf(page, 'EmuNoteDisplay', DISPLAY), { compiled: note('compiled', true), event: note('event', true) });
  assert.deepEqual(await notesOf(page, 'EmuNoteLeds', LEDS), { compiled: note('compiled', false), event: note('event', false) });
  // no warnings: every port on a board resource
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.dialogs, []);
}, { timeout: 400000 });
