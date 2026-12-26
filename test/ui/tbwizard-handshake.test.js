// UI: the Test Bench Wizard's handshake (#8696, web/js/tbwizard-handshake.js): a module behind a block-level handshake
// (ap_start / ap_done, as Silinx HLS makes them): the Clock and Reset page's Handshake row ticked, its ports and its note;
// a bad timeout refused; the vectors' columns its data alone (ap_done, the valid port, ap_idle and ap_ready left out);
// Fill Expected from Current Design through the transactions (y read when its valid says so, a cycle before the done:
// x + 1, not the all ones it is at the done); the summary's lines and the bench written with its handshake; unticked, one
// vector per clock cycle again; the labels in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { newSourceWizardOf } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// 3 cycles a call; y valid (y_ap_vld) on the second only, all ones otherwise; ap_return = x xor 0x55 at the done
const INC = `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity inc is
  port (ap_clk, ap_rst, ap_start : in std_logic;
        ap_done, ap_idle, ap_ready : out std_logic;
        x : in std_logic_vector(7 downto 0);
        y : out std_logic_vector(7 downto 0);
        y_ap_vld : out std_logic;
        ap_return : out std_logic_vector(7 downto 0));
end inc;

architecture rtl of inc is
  signal busy : std_logic := '0';
  signal step : integer range 0 to 2 := 0;
  signal done : std_logic;
begin
  process (ap_clk)
  begin
    if rising_edge(ap_clk) then
      if ap_rst = '1' then
        busy <= '0';
        step <= 0;
      elsif busy = '0' then
        if ap_start = '1' then
          busy <= '1';
          step <= 0;
        end if;
      elsif step = 2 then
        busy <= '0';
      else
        step <= step + 1;
      end if;
    end if;
  end process;
  done <= '1' when busy = '1' and step = 2 else '0';
  ap_done <= done;
  ap_idle <= not busy;
  ap_ready <= done;
  y_ap_vld <= '1' when busy = '1' and step = 1 else '0';
  y <= std_logic_vector(unsigned(x) + 1) when busy = '1' and step = 1 else (others => '1');
  ap_return <= x xor "01010101" when done = '1' else (others => '0');
end rtl;
`;
const NOTE = "Transactions: each vector's inputs set and the start raised, the done waited for, the outputs read then (an output with a valid port of its own when that port says so).";

const next = async (page, title, button = 'Next >') => {
  await page.dialogButton(title === null ? 'Finish' : button);
  if (title) await page.waitFor((t) => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === t, [title], { what: `wizard page ${title}` });
};
const rowsOf = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .tbw-table tr')].slice(1).map((r) => [...r.querySelectorAll('input')].map((i) => i.value)));
const hsRow = (page) => page.eval(() => {
  const box = document.querySelector('.dlg-overlay .tbw-hs-row'), on = box.querySelector('.tbw-hs');
  return { shown: box.style.display, on: on.checked, off: on.disabled, ports: box.querySelector('.tbw-hs-ports').textContent, timeout: box.querySelector('.tbw-hs-timeout').disabled,
    note: box.nextElementSibling.textContent };
});

uiTest('Test Bench Wizard, handshake: each vector a transaction, the expected values through it, the bench written with it; unticked, one vector per cycle; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TbwHs', top: 'inc', files: { 'xc3s250e/src/inc.vhd': INC } });
  await page.openProject('TbwHs');
  await newSourceWizardOf(page, 'Test Bench', 'tb_hs', 'Test Bench Wizard');
  await next(page, 'Clock and Reset');
  // (the handshake guessed and ticked, with the clock ap_clk; its note in place of the sequential test's)
  assert.deepEqual(await hsRow(page), { shown: 'flex', on: true, off: false, ports: 'ap_start / ap_done', timeout: false, note: NOTE });
  // a bad timeout refused, the page kept
  await page.fill('.dlg-overlay .tbw-hs-timeout', '0');
  await page.dialogButton('Next >');
  await page.waitFor(() => /The timeout must be 1 to 1000000 cycles\./.test(document.querySelector('.dlg-overlay').textContent), [], { what: 'the bad timeout refused' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main h3').textContent), 'Clock and Reset');
  await page.fill('.dlg-overlay .tbw-hs-timeout', '50');
  await next(page, 'Input Vectors');
  await page.click('.dlg-overlay input[name=tbw-mode][value=manual]');
  await next(page, 'Vectors and Expected Outputs');
  // (the data alone: x, y and ap_return; ap_start driven by the bench, ap_done, y_ap_vld, ap_idle, ap_ready not checked)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .tbw-table th')].map((t) => t.textContent)),
    ['#', 'x', 'y (expected)', 'ap_return (expected)', '']);
  const add = () => page.click('.dlg-overlay .btn', { text: 'Add Vector' });
  await add(); await add();
  const xs = [3, 200, 254];
  for (const [k, x] of xs.entries()) await page.fill('.dlg-overlay .tbw-in[data-port=x]', x.toString(2).padStart(8, '0'), { index: k });
  await page.click('.dlg-overlay .btn', { text: 'Fill Expected from Current Design' });
  await page.waitFor(() => /filled in from the current design/.test(document.querySelector('.dlg-overlay').textContent), [], { what: 'expected values filled in', timeout: 60000 });
  const b8 = (v) => (v & 255).toString(2).padStart(8, '0');
  assert.deepEqual(await rowsOf(page), xs.map((x) => [b8(x), b8(x + 1), b8(x ^ 0x55)]));
  await next(page, 'Summary');
  const summary = await page.eval(() => document.querySelector('.dlg-overlay pre').textContent);
  assert.ok(summary.includes(['Clock: ap_clk, 20 ns', 'Handshake: ap_start raised, ap_done waited for (at most 50 cycle(s)), the outputs read then',
    "Reset: ap_rst, active '1' for 2 clock cycle(s)", 'Vectors: 3'].join('\n')), summary);
  await next(page, null);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/sim/tb_hs.vhd'), [], { what: 'the bench written' });
  const tb = await readWs(env, 'TbwHs', 'xc3s250e/sim/tb_hs.vhd');
  assert.match(tb, /-- Handshake: each vector a transaction: its inputs set and ap_start raised, then ap_done waited for \(at most 50 cycle\(s\)\),/);
  assert.match(tb, /if to_X01\(y_ap_vld\) = '1' then got\(15 downto 8\) := std_logic_vector\(y\); end if;/);
  // unticked: one vector per clock cycle, every output a column again
  await newSourceWizardOf(page, 'Test Bench', 'tb_cyc', 'Test Bench Wizard');
  await next(page, 'Clock and Reset');
  await page.fill('.dlg-overlay .tbw-hs', false);
  assert.deepEqual(await hsRow(page), { shown: 'flex', on: false, off: false, ports: 'ap_start / ap_done', timeout: true,
    note: 'Sequential test: inputs change at the falling edge of ap_clk, the design reacts at the rising edge, and the outputs are checked at the next falling edge (one vector per clock cycle).' });
  await next(page, 'Input Vectors');
  await page.click('.dlg-overlay input[name=tbw-mode][value=manual]');
  await next(page, 'Vectors and Expected Outputs');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .tbw-table th')].map((t) => t.textContent)),
    ['#', 'ap_start', 'x', 'ap_done (expected)', 'ap_idle (expected)', 'ap_ready (expected)', 'y (expected)', 'y_ap_vld (expected)', 'ap_return (expected)', '']);
  // the labels in Portuguese
  const lang = (l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
  await page.dialogButton('< Back');
  await page.dialogButton('< Back');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Clock and Reset', [], { what: 'Clock and Reset again' });
  await page.fill('.dlg-overlay .tbw-hs', true);
  try {
    await lang('pt');
    const text = await page.eval(() => document.querySelector('.dlg-overlay').textContent);
    for (const l of ['Handshake (cada vetor uma transação):', 'Tempo limite (ciclos):', 'Transações: as entradas de cada vetor definidas e o início ativado'])
      assert.ok(text.includes(l), l);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await lang('en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
