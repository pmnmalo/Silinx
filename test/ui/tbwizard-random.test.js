// UI: the Test Bench Wizard's constrained-random stimulus and reference model (#8689, web/js/tbwizard-random.js,
// web/js/tbwizard-model.js): a registered ALU's vectors drawn under constraints in two sequences from a seed (every
// vector meeting its constraints), their expected values filled in from a Python reference model and checked against
// the ALU's outputs computed here, the summary's lines, the bench written with its seed and cover points, the console's
// line; New Seed, a bad constraint refused with its message, a directed test's bench without seed; the labels in
// Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { newSourceWizardOf } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ALU = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity alu is
  port (clk : in std_logic; op : in std_logic_vector(1 downto 0); a, b : in std_logic_vector(7 downto 0); y : out std_logic_vector(7 downto 0));
end alu;
architecture rtl of alu is
begin
  process (clk) begin
    if rising_edge(clk) then
      case op is
        when "00" => y <= std_logic_vector(unsigned(a) + unsigned(b));
        when "01" => y <= std_logic_vector(unsigned(a) - unsigned(b));
        when "10" => y <= a and b;
        when others => y <= a or b;
      end case;
    end if;
  end process;
end rtl;
`;
const MODEL = 'def model(t):\n    a, b = t["a"], t["b"]\n    return {"y": [a + b, a - b, a & b, a | b][t["op"]]}\n';
const CONSTRAINTS = 'op dist {0 := 2, [1:3] :/ 2}; a inside {[0:15], 255}; b != 0;';

const next = async (page, title, button = 'Next >') => {
  await page.dialogButton(title === null ? 'Finish' : button);
  if (title) await page.waitFor((t) => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === t, [title], { what: `wizard page ${title}` });
};
const rowsOf = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .tbw-table tr')].slice(1).map((r) => [...r.querySelectorAll('input')].map((i) => i.value)));
const n = (b) => parseInt(b, 2);
// the Input Vectors page, constrained: the count, the seed, the constraints and the sequences
async function constrained(page, { count = '16', seed = '42', constraints = CONSTRAINTS, sequences = 'small 6: b < 4;\nany 10' } = {}) {
  await next(page, 'Clock and Reset');
  await next(page, 'Input Vectors');
  await page.click('.dlg-overlay input[name=tbw-mode][value=constrained]');
  await page.fill('.dlg-overlay .form-grid input[type=number]', count, { index: 0 });
  await page.fill('.dlg-overlay .form-grid input[type=number]', seed, { index: 1 });
  await page.fill('.dlg-overlay .tbw-constraints', constraints);
  await page.fill('.dlg-overlay .tbw-sequences', sequences);
}

uiTest('Test Bench Wizard, constrained random: the vectors under constraints in sequences, the expected values from a Python model, the bench with its seed and cover points', E, async (page) => {
  await makeProject(env, { name: 'TbwRand', top: 'alu', files: { 'xc3s250e/src/alu.vhd': ALU, 'xc3s250e/sim/alu_model.py': MODEL } });
  await page.openProject('TbwRand');
  await newSourceWizardOf(page, 'Test Bench', 'tb_rand', 'Test Bench Wizard');
  await constrained(page);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .tbw-random').style.display), '');
  await next(page, 'Vectors and Expected Outputs');
  // (the columns op, a, b, y (expected); every vector under the constraints, the first six's b under 4 too)
  const rows = await rowsOf(page);
  assert.equal(rows.length, 16);
  rows.forEach(([op, a, b], k) => assert.ok(n(op) <= 3 && (n(a) <= 15 || n(a) === 255) && n(b) !== 0 && (k >= 6 || n(b) < 4), `vector ${k}: ${op} ${a} ${b}`));
  // the expected values from the reference model: the ALU's outputs as computed here
  assert.deepEqual(await page.eval(() => [...document.querySelector('.dlg-overlay .tbw-model').options].map((o) => o.value)), ['xc3s250e/sim/alu_model.py']);
  await page.click('.dlg-overlay .btn', { text: 'Fill Expected from Reference Model' });
  await page.waitFor(() => /filled in from the reference model/.test(document.querySelector('.dlg-overlay').textContent), [], { what: 'the model\'s expected values', timeout: 60000 });
  const want = rows.map(([op, a, b]) => ([n(a) + n(b), n(a) - n(b), n(a) & n(b), n(a) | n(b)][n(op)] & 255).toString(2).padStart(8, '0'));
  assert.deepEqual((await rowsOf(page)).map((r) => r[3]), want);
  await next(page, 'Summary');
  const summary = await page.eval(() => document.querySelector('.dlg-overlay pre').textContent);
  assert.ok(summary.includes(['Vectors: 16 (Constrained random (constraints and sequences, from a seed))',
    'Expected values: 16 vector(s) checked',
    'Expected values: the reference model xc3s250e/sim/alu_model.py\'s (model)',
    'Seed 42: the same seed gives the same vectors; the first mismatch is reported with its cycle and the seed',
    'Sequence small: vectors 0 to 5, b < 4;', 'Sequence any: vectors 6 to 15',
    'Cover points: op_0, op_1_to_3, a_0_to_15, a_255, sequence_small, sequence_any'].join('\n')), summary);
  await next(page, null);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/sim/tb_rand.vhd'), [], { what: 'the bench written' });
  const tb = await readWs(env, 'TbwRand', 'xc3s250e/sim/tb_rand.vhd');
  assert.ok(tb.includes(`-- Constrained-random stimulus, seed 42: the same seed gives the same vectors.\n-- Constraints: ${CONSTRAINTS}\n-- Sequence small: vectors 0 to 5, b < 4;\n-- Sequence any: vectors 6 to 15`), tb.slice(0, 1500));
  for (const c of ['op_0', 'op_1_to_3', 'a_0_to_15', 'a_255', 'sequence_small', 'sequence_any']) assert.match(tb, new RegExp(`-- @cover ${c}\\n`));
  await page.waitConsole(/^Test Bench Wizard: constrained-random vectors of seed 42; the same seed gives the same vectors\.$/m);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('Test Bench Wizard, constrained random: New Seed, a bad constraint refused, a directed test\'s bench, the labels in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TbwRand2', top: 'alu', files: { 'xc3s250e/src/alu.vhd': ALU } });
  await page.openProject('TbwRand2');
  await newSourceWizardOf(page, 'Test Bench', 'tb_seed', 'Test Bench Wizard');
  await constrained(page, { constraints: 'a <;', sequences: '' });
  await page.dialogButton('Next >');
  await page.waitFor(() => /constraint: column 4: expected a value, found ';'/.test(document.querySelector('.dlg-overlay').textContent), [], { what: 'the bad constraint refused' });
  await page.fill('.dlg-overlay .tbw-sequences', 'p q');
  await page.fill('.dlg-overlay .tbw-constraints', 'a < 3;');
  await page.dialogButton('Next >');
  await page.waitFor(() => /Sequences: each line a name, a count/.test(document.querySelector('.dlg-overlay').textContent), [], { what: 'the bad sequence refused' });
  await page.fill('.dlg-overlay .tbw-sequences', '');
  // New Seed: another seed
  await page.click('.dlg-overlay .tbw-newseed');
  assert.notEqual(await page.eval(() => document.querySelectorAll('.dlg-overlay .form-grid input[type=number]')[1].value), '42');
  await page.fill('.dlg-overlay .form-grid input[type=number]', '7', { index: 1 });
  await page.fill('.dlg-overlay .tbw-directed', true);
  await next(page, 'Vectors and Expected Outputs');
  assert.ok((await rowsOf(page)).every(([, a]) => n(a) < 3));
  await next(page, 'Summary');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay pre').textContent), /\nSeed 7: its vectors kept as a directed test \(no seed, no cover points\)\n/);
  await next(page, null);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/sim/tb_seed.vhd'), [], { what: 'the directed bench written' });
  const tb = await readWs(env, 'TbwRand2', 'xc3s250e/sim/tb_seed.vhd');
  assert.ok(!/seed|@cover/i.test(tb.replace(/tb_seed/g, '')), tb.slice(0, 800));
  // the labels in Portuguese
  const lang = (l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
  await newSourceWizardOf(page, 'Test Bench', 'tb_pt', 'Test Bench Wizard');
  await next(page, 'Clock and Reset');
  await next(page, 'Input Vectors');
  await page.click('.dlg-overlay input[name=tbw-mode][value=constrained]');
  try {
    await lang('pt');
    const text = await page.eval(() => document.querySelector('.dlg-overlay').textContent);
    for (const l of ['Aleatório com restrições (restrições e sequências, a partir de uma semente)', 'Restrições:', 'Nova Semente', 'Guardar como teste dirigido (sem semente)'])
      assert.ok(text.includes(l), l);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await lang('en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
