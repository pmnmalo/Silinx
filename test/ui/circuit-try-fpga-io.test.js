// UI (#8372, the maintainer's decision of 2026-12-14): an FPGA board's peripherals on the bench's Try it. Its character
// LCD written live on the board's drawing (the Spartan-3E Starter Kit's: off, then HI once SW0 is on, as
// test/mcp-try-it-board.test.js's try_it says); its serial terminal (uart-fpga's message, BTN0 pressed) and its VGA
// monitor (vga-fpga's picture) in its box of the Try it panel's body. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { onBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor', P = `${ED} .circ-simbar .circ-run-panels`;
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// the project's device tried on the bench's drawing (its row's Try it)
const tryIt = async (page) => { await page.eval(() => { import('/js/try-it.js').then((m) => m.tryIt({})); }); await onBench(page); };
// the board part of the node `node` set: its switch or button `res` `k` on or off (as a click on it)
const setInput = (page, node, res, k, on) => page.eval(([n, r, x, v]) => {
  const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
  ed.sim().board(p.id, r, x, v);
}, [node, res, k, on]);
// the LCD's rows on the drawing (their text, its trailing blanks cut), none while it is off
const lcd = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-bd-lcd`)].map((r) => r.dataset.text), ED);

// (test/mcp-try-it-board.test.js's: the LCD shows HI once SW0 is on)
const S3E = `library ieee; use ieee.std_logic_1164.all;
entity s3e is
  port (clk : in std_logic; sw : in std_logic_vector(0 downto 0);
        lcd_e, lcd_rs, lcd_rw : out std_logic; lcd_d : out std_logic_vector(3 downto 0));
end s3e;
architecture rtl of s3e is
  type rom_t is array (0 to 6) of std_logic_vector(4 downto 0);
  constant ROM : rom_t := ("00010", "00000", "01100", "10100", "11000", "10100", "11001");
  signal step : integer range 0 to 7 := 0;
  signal ph : integer range 0 to 2 := 0;
begin
  process (clk) begin
    if rising_edge(clk) then
      if sw(0) = '1' and step < 7 then
        if ph = 2 then ph <= 0; step <= step + 1; else ph <= ph + 1; end if;
      end if;
    end if;
  end process;
  lcd_rw <= '0';
  lcd_e  <= '1' when ph = 1 and step < 7 else '0';
  lcd_rs <= ROM(step)(4) when step < 7 else '0';
  lcd_d  <= ROM(step)(3 downto 0) when step < 7 else "0000";
end rtl;
`;
const S3E_UCF = `NET "clk" LOC = "C9"; NET "sw<0>" LOC = "L13";
NET "lcd_e" LOC = "M18"; NET "lcd_rs" LOC = "L18"; NET "lcd_rw" LOC = "L17";
NET "lcd_d<0>" LOC = "R15"; NET "lcd_d<1>" LOC = "R16"; NET "lcd_d<2>" LOC = "P17"; NET "lcd_d<3>" LOC = "M15";
`;

uiTest('#8372 the Spartan-3E Starter Kit\'s LCD on the bench\'s drawing: off, then HI once SW0 is on; no panel of its own', E, async (page) => {
  await makeProject(env, { name: 'BenchLcd', board: 's3e-starter', top: 's3e', constraints: 's3e_starter/constraints/top.ucf',
    files: { 's3e_starter/src/s3e.vhd': S3E, 's3e_starter/constraints/top.ucf': S3E_UCF } });
  await page.setViewport(1680, 1050);
  await page.openProject('BenchLcd');
  await tryIt(page);
  // (off: no text on its glass; its box no LCD, nor a monitor or a terminal: none wired)
  assert.deepEqual(await lcd(page), []);
  assert.deepEqual(await page.eval((p) => document.querySelectorAll(`${p} .emu-vga, ${p} .emu-serial, ${p} .emu-lcd`).length, P), 0);
  await setInput(page, 's3e_starter', 'sw', 0, true);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-bd-lcd[data-row="0"]`)?.dataset.text === 'HI', [ED], { what: 'HI on the LCD', timeout: 60000 });
  assert.deepEqual(await lcd(page), ['HI', '']);
  // (its letters on the board's glass, inside the board's drawing)
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-bd-lcd[data-row="0"]`).closest('.circ-board-art') !== null, ED), true);
  await stopBench(page);
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8372 uart-fpga\'s serial terminal in the Basys2\'s box on the bench\'s Try it: BTN0 sends its message; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchUart', template: 'uart-fpga' });
  await page.setViewport(1680, 1050);
  await page.openProject('BenchUart');
  await tryIt(page);
  const box = `${P} .sysemu-fpga[data-node="basys2"]`;
  await page.waitFor((b) => !!document.querySelector(`${b} .emu-serial`), [box], { what: 'its serial terminal in its box', timeout: 60000 });
  assert.deepEqual(await page.eval((b) => { const s = document.querySelector(`${b} .emu-serial`); return [s.querySelector('h4').textContent, s.querySelector('select').value, s.querySelector('.emu-serial-out').textContent, !!document.querySelector(`${b} .emu-vga`)]; }, box),
    ['Serial terminal', '9600', '', false]);
  await setInput(page, 'basys2', 'btn', 0, true);
  await page.waitFor((b) => document.querySelector(`${b} .emu-serial-out`)?.textContent === 'Hello from Silinx!\n', [box], { what: 'the message', timeout: 90000 });
  await setInput(page, 'basys2', 'btn', 0, false);
  // in Portuguese: its caption and its buttons
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.documentElement.lang === 'pt');
    assert.deepEqual(await page.eval((b) => { const s = document.querySelector(`${b} .emu-serial`); return [s.querySelector('h4').textContent, ...[...s.querySelectorAll('button')].map((x) => x.textContent)]; }, box),
      ['Terminal série', 'Limpar', 'Enviar']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await stopBench(page);
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8372 vga-fpga\'s VGA monitor in the Nexys3\'s box on the bench\'s Try it: its picture and its timing', E, async (page) => {
  const device = (await env.server.api('GET', '/api/devices')).boards.find((b) => b.id === 'nexys3').device;
  await makeProject(env, { name: 'BenchVga', template: 'vga-fpga', board: 'nexys3', device });
  await page.setViewport(1680, 1050);
  await page.openProject('BenchVga');
  await tryIt(page);
  const box = `${P} .sysemu-fpga`;
  await page.waitFor((b) => !!document.querySelector(`${b} .emu-vga`), [box], { what: 'its VGA monitor in its box', timeout: 60000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-vga h4`).textContent, box), 'VGA monitor (640×480)');
  // (a picture: its "No signal" hidden; its timing under it once whole frames have run, 16.7 ms each)
  await page.waitFor((b) => document.querySelector(`${b} .emu-vga-nosig`)?.hidden, [box], { what: 'a picture', timeout: 90000 });
  await page.waitFor((b) => / Hz · /.test(document.querySelector(`${b} .emu-vga-stat`)?.textContent ?? ''), [box], { what: 'its frames timed', timeout: 120000 });
  assert.match(await page.eval((b) => document.querySelector(`${b} .emu-vga-stat`).textContent, box), /^640×480 · 59\.\d\d Hz · line 3\d\.\d\d µs · 52[45] lines$/);
  await stopBench(page);
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });
