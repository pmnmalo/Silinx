// UI (#8135: the Board Emulator's Timing list in Try it): an FPGA's box in Try it's side panel lists its timing generics'
// divider (a counter's DIV, 5 000 000: real on the compiled engine); ÷1000 chosen: run again, its generics divided (their values
// shown, the console says it), the list keeps it; real again: not divided. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// (a counter at its real timing generic, the Board Emulator's test's, test/ui/sim-emu.test.js)
const COUNT = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is
  generic (DIV : integer := 5000000);   -- 10 steps per second at 50 MHz
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); led : out std_logic_vector(7 downto 0));
end cnt;
architecture rtl of cnt is
  signal n : integer range 0 to DIV - 1 := 0;
  signal q : unsigned(7 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if n = DIV - 1 then n <= 0; q <= q + 1; else n <= n + 1; end if;
    end if;
  end process;
  led <= std_logic_vector(q) xor sw;
end rtl;
`;
const ready = (page) => lines(page).then((ls) => ls.filter((l) => /^Try it: .+ ready, /.test(l)).length);

uiTest('#8135 Try it\'s timing generics divided by the FPGA box\'s Timing list: run again, said; real again; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryTiming', board: 'basys2', files: { 'src/cnt.vhd': COUNT }, top: 'cnt' });
  await page.setViewport(1440, 900);
  await page.openProject('TryTiming');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true, 'every port is on a board resource');
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  const box = `${EMU} .sysemu-fpga`;
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-timing`) && window.Silinx.active?.emulator?.state()?.running, [box], { what: 'Try it running, its Timing list', timeout: 120000 });
  const look = () => page.eval((b) => ({ value: document.querySelector(`${b} .sysemu-timing`).value, options: [...document.querySelectorAll(`${b} .sysemu-timing option`)].map((o) => o.textContent),
    head: document.querySelector(`${b} h4 + h4, ${b} h4:nth-of-type(2)`)?.textContent, used: [...document.querySelectorAll(`${b} table tr`)].map((r) => [...r.cells].map((c) => c.textContent)) }), box);
  const first = await look();
  assert.deepEqual([first.value, first.options], ['1', ['real (÷1)', '÷10', '÷100', '÷1,000', '÷10,000', '÷100,000']]);
  assert.equal(first.head, 'Timing generics');
  assert.ok(first.used.some(([n, v]) => n === 'div' && v === '5,000,000'), JSON.stringify(first.used));
  // ÷1000: run again, divided, said
  const pick = (k) => page.eval((b, v) => { const s = document.querySelector(`${b} .sysemu-timing`); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, box, k);
  const n0 = await ready(page);
  await pick('1000');
  await page.waitFor((n) => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: .+ ready, /.test(l.textContent)).length > n, [n0], { what: 'run again', timeout: 120000 });
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-timing`)?.value === '1000', [box], { what: 'the list keeps it' });
  const div = await look();
  assert.equal(div.head, 'Timing ÷1,000 (emulation only)');
  assert.ok(div.used.some(([n, v, u]) => n === 'div' && v === '5,000,000' && u === '→ 5,000'), JSON.stringify(div.used));
  assert.ok((await lines(page)).some((l) => /: its timing generics divided by 1,000 \(div\), so that its counters advance at Try it's speed; the design is not changed\.$/.test(l)));
  // real again: not divided
  const n1 = await ready(page);
  await pick('1');
  await page.waitFor((n) => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: .+ ready, /.test(l.textContent)).length > n, [n1], { what: 'run again', timeout: 120000 });
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-timing`)?.value === '1', [box], { what: 'real again' });
  assert.equal((await look()).head, 'Timing generics');
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sysemu-timing-row span`)?.textContent === 'Temporização:', [box], { what: 'Portuguese' });
    assert.match(await page.eval((b) => document.querySelector(`${b} .sysemu-timing`).title, box), /^Dividir os genéricos de temporização \(div = 5,000,000\)/);
  } finally { await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); }); }
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)), []);
  assert.deepEqual(page.errors, []);
}, { timeout: 400000 });
