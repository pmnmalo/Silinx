// UI: Verify Equivalence (#3177, web/js/verify.js): a module's right-click Verify Equivalence… asks
// for the reference module (one named after the module proposed) and the depth; checked in the page's Yosys worker (a structural proof, else ABC's: #3262); a difference: its messages in the console, the
// counterexample's test bench written into the project (sim/verify_cnt.vhd in the device's folder, a simulation source) and simulated, SSim
// showing it, the same difference in its messages; an equivalent reference: proved; Portuguese. No warnings.
// Verify Assertions (the same menu): the depth asked, the module's assertions proved; one that
// fails: the counterexample's test bench (the module alone) simulated, SSim reporting the assertion's own message.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);

const CNT = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port (clk, rst, en : in std_logic; q : out std_logic_vector(3 downto 0)); end cnt;
architecture rtl of cnt is
  signal c : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if rst = '1' then c <= (others => '0'); elsif en = '1' then c <= c + 1; end if;
    end if;
  end process;
  q <= std_logic_vector(c);
end rtl;
`;
const REF = (name, next) => `module ${name} (input clk, rst, en, output [3:0] q);
  reg [3:0] c = 0;
  assign q = c;
  always @(posedge clk) if (rst) c <= 0; else if (en) c <= ${next};
endmodule
`;

// (#8774) a counter of 0 to 9 and its assertion; a top that relies on it
const C10 = "module c10 (input clk, input en, output reg [3:0] c = 0);\n  always @(posedge clk) if (en) c <= (c == 4'd9) ? 4'd0 : c + 1'b1;\n  always @(posedge clk) assert (c <= 4'd9);\nendmodule\n";
// (#9837) a counter shortened in simulation, its assertion there too
const SLOW = "// synthesis translate_off\n`define FAST_SLOW\n// synthesis translate_on\nmodule slow (input clk, input en, output reg [3:0] c = 0);\n`ifdef FAST_SLOW\n  localparam LAST = 3;\n`else\n  localparam LAST = 9;\n`endif\n  always @(posedge clk) if (en) c <= (c == LAST) ? 4'd0 : c + 4'd1;\n  // synthesis translate_off\n  always @* assert (c <= 3);\n  // synthesis translate_on\nendmodule\n";
const TWO = "module two (input clk, input a, output [3:0] x);\n  c10 u1 (.clk(clk), .en(a), .c(x));\n  always @(posedge clk) assert (x != 4'd15);\nendmodule\n";

// the module's right-click Verify Equivalence…: its dialog
async function openVerify(page, label = 'Verify Equivalence…', mod = 'cnt') {
  await page.treeRow('#hier', mod, { right: true });
  await page.click('body > .menu-popup .mi', { text: label });
  await page.waitDialog();
  return page.eval(() => {
    const d = [...document.querySelectorAll('.dlg-overlay')].pop();
    return { title: d.querySelector('.dlg-title span').textContent, labels: [...d.querySelectorAll('.dlg-body p, .dlg-body label')].map((l) => l.textContent),
      options: [...d.querySelectorAll('select option')].map((o) => o.value), reference: d.querySelector('select')?.value, depth: d.querySelector('input').value,
      buttons: [...d.querySelectorAll('.dlg-buttons .btn')].map((b) => b.textContent) };
  });
}
const lines = (page, from) => page.eval((f) => { const l = window.__console().split('\n'); return l.slice(l.lastIndexOf(f)); }, from);

uiTest('#3177 Verify Equivalence: the reference asked, a counterexample simulated in SSim; proved; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'VerifyUi', top: 'cnt', files: { 'xc3s250e/src/cnt.vhd': CNT, 'xc3s250e/sim/cnt_ref.v': REF('cnt_ref', '(c == 9) ? 0 : c + 1'), 'xc3s250e/sim/hex.v': REF('hex', 'c + 1') } });
  await page.openProject('VerifyUi');
  const dlg = await openVerify(page);
  assert.deepEqual(dlg, { title: 'Verify Equivalence', labels: ['Proves that the module gives the outputs of the reference module for every input sequence, or shows the first clock cycle where they differ.',
    'Reference module:', 'Depth (clock cycles):', 'Time limit (s):'], options: ['cnt_ref', 'hex'], reference: 'cnt_ref', depth: '20', buttons: ['Verify', 'Cancel'] });
  await page.click('.dlg-buttons .btn.primary');
  await page.waitConsole(/Process "Verify Equivalence" failed/, { timeout: 60000 });
  assert.deepEqual((await lines(page, 'Started : "Verify Equivalence".')).slice(0, 7), ['Started : "Verify Equivalence".', '',
    'Verifying \'cnt\' against its reference \'cnt_ref\': a structural proof (Yosys\'s equivalence passes), else ABC\'s check over at most 20 clock cycle(s), then its proof (pdr).',
    'ERROR:Verify - \'cnt\' differs from its reference \'cnt_ref\' at clock cycle 11: q = 1010, the reference\'s q = 0000.',
    'The counterexample\'s test bench: xc3s250e/sim/verify_cnt.vhd (it replays the 11 clock cycle(s) in the simulator, both modules side by side).', '',
    'Process "Verify Equivalence" failed']);
  // the test bench in the project, a simulation source; SSim open on it, its messages the same difference
  assert.match(await readWs(env, 'VerifyUi', 'xc3s250e/sim/verify_cnt.vhd'), /^-- Counterexample of Verify \(Silinx\): 'cnt' differs from its reference 'cnt_ref' at clock cycle 11 \(q\)\./);
  await page.waitFor(() => window.Silinx.docs.some((d) => d.id === 'isim:verify_cnt'), [], { what: 'SSim on verify_cnt', timeout: 60000 });
  await page.waitConsole(/clock cycle 11: q = 1010, the reference's q = 0000[\s\S]*VERIFY FAILED: 'cnt' differs from its reference 'cnt_ref' at clock cycle 11/, { timeout: 60000 });
  assert.equal(await page.eval(() => window.Silinx.project.files.find((f) => f.path === 'xc3s250e/sim/verify_cnt.vhd')?.role), 'sim');
  // an equivalent reference: proved; the test bench left out of the references
  const again = await openVerify(page);
  assert.deepEqual([again.options, again.reference], [['cnt_ref', 'hex'], 'cnt_ref']);
  await page.eval(() => { const s = [...document.querySelectorAll('.dlg-overlay')].pop().querySelector('select'); s.value = 'hex'; });
  await page.click('.dlg-buttons .btn.primary');
  await page.waitConsole(/Proved: 'cnt' gives the outputs of 'hex' for every input sequence \(signal by signal by induction, the signals matched by name\)\.\n\nProcess "Verify Equivalence" completed successfully(?! with)/, { timeout: 60000 });
  // Portuguese: the menu's item and the dialog
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  const pt = await openVerify(page, 'Verificar Equivalência…');
  assert.deepEqual([pt.title, pt.labels, pt.buttons], ['Verificar Equivalência', ['Prova que o módulo dá as saídas do módulo de referência para qualquer sequência de entradas, ou mostra o primeiro ciclo de relógio em que diferem.',
    'Módulo de referência:', 'Profundidade (ciclos de relógio):', 'Tempo limite (s):'], ['Verificar', 'Cancelar']]);
  await page.click('.dlg-buttons .btn', { text: 'Cancelar' });
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  noWarnings(page);
}, { timeout: 180000 });

// a counter whose assertion fails (c reaches 9), a saturating one whose assertion holds
const ASSERT_CNT = CNT.replace('    if rising_edge(clk) then\n', '    if rising_edge(clk) then\n      assert c /= 9 report "c reached 9" severity error;\n');
const SAT9 = CNT.replace(/cnt/g, 'sat9').replace("elsif en = '1' then", "elsif en = '1' and c /= 9 then").replace('  q <= std_logic_vector(c);', '  assert c <= 9 report "c above 9" severity error;\n  q <= std_logic_vector(c);');

uiTest('#3177 Verify Assertions: the depth asked, an assertion that fails replayed in SSim, assertions proved; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'AssertUi', top: 'cnt', files: { 'xc3s250e/src/cnt.vhd': ASSERT_CNT, 'xc3s250e/src/sat9.vhd': SAT9, 'xc3s250e/src/c10.v': C10, 'xc3s250e/src/two.v': TWO, 'xc3s250e/src/slow.v': SLOW } });
  await page.openProject('AssertUi');
  const dlg = await openVerify(page, 'Verify Assertions…');
  assert.deepEqual(dlg, { title: 'Verify Assertions', labels: ['Proves that the module\'s assertions hold for every input sequence, or shows the first clock cycle where one fails.',
    'Depth (clock cycles):', 'Time limit (s):', 'Part by part (the instantiated modules first)'], options: [], depth: '20', buttons: ['Verify', 'Cancel'] });
  await page.click('.dlg-buttons .btn.primary');
  await page.waitConsole(/Process "Verify Assertions" failed/, { timeout: 60000 });
  assert.deepEqual((await lines(page, 'Started : "Verify Assertions".')).slice(0, 7), ['Started : "Verify Assertions".', '',
    'Proving the 1 assertion(s) of \'cnt\': Yosys\'s SAT solver, at most 20 clock cycle(s), then a proof by induction (ABC\'s pdr when it does not succeed).',
    'ERROR:Verify - an assertion of \'cnt\' fails at clock cycle 10: xc3s250e/src/cnt.vhd:8: c reached 9.',
    'The counterexample\'s test bench: xc3s250e/sim/verify_cnt.vhd (it replays the 10 clock cycle(s) in the simulator).', '',
    'Process "Verify Assertions" failed']);
  assert.match(await readWs(env, 'AssertUi', 'xc3s250e/sim/verify_cnt.vhd'), /^-- Counterexample of Verify \(Silinx\): an assertion of 'cnt' fails at clock cycle 10\./);
  await page.waitFor(() => window.Silinx.docs.some((d) => d.id === 'isim:verify_cnt'), [], { what: 'SSim on verify_cnt', timeout: 60000 });
  await page.waitConsole(/c reached 9/, { timeout: 60000 });
  // the saturating counter: proved
  await openVerify(page, 'Verify Assertions…', 'sat9');
  await page.click('.dlg-buttons .btn.primary');
  await page.waitConsole(/Proved: the assertions of 'sat9' hold for every input sequence \(by induction over 1 clock cycle\(s\)\)\.\n\nProcess "Verify Assertions" completed successfully(?! with)/, { timeout: 60000 });
  // (#8774) part by part: the counter proved alone, then the top with it replaced by its assertion
  await openVerify(page, 'Verify Assertions…', 'two');
  await page.eval(() => { const b = [...document.querySelectorAll('.dlg-overlay')].pop().querySelector('input[type=checkbox]'); b.checked = true; });
  await page.click('.dlg-buttons .btn.primary');
  await page.waitConsole(/Proving 'two' part by part: first the modules it instantiates that have assertions, each alone\.\n'c10' \(u1\): proved by induction over 2 clock cycle\(s\): its instances replaced by its assertions\.\n[^]*Proved: the assertions of 'two' hold for every input sequence/, { timeout: 60000 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  const pt = await openVerify(page, 'Verificar Asserções…');
  assert.deepEqual([pt.title, pt.labels, pt.buttons], ['Verificar Asserções', ['Prova que as asserções do módulo se verificam para qualquer sequência de entradas, ou mostra o primeiro ciclo de relógio em que uma falha.',
    'Profundidade (ciclos de relógio):', 'Tempo limite (s):', 'Por partes (primeiro os módulos instanciados)'], ['Verificar', 'Cancelar']]);
  await page.click('.dlg-buttons .btn', { text: 'Cancelar' });
  await page.waitNoDialog();
  // (#9837) an assertion among simulation-only lines that change the design: its warning, in Portuguese
  await openVerify(page, 'Verificar Asserções…', 'slow');
  await page.click('.dlg-buttons .btn.primary');
  await page.waitConsole(/WARNING:Verify - a prova leu linhas só da simulação \(synthesis translate_off\) que alteram o circuito: xc3s250e\/src\/slow\.v a partir da linha 1\. Escreva as asserções fora delas para provar o circuito que é construído/, { timeout: 60000 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  noWarnings(page);
}, { timeout: 180000 });
