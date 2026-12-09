// The selftest example (examples/selftest-fpga, #7983): a test of the board itself, its switches, LEDs, 7-segment display
// and buttons, so that a board can be checked before a class uses it. The last of the FPGA examples; its sources; its
// self-checking test bench passes with no warning, and fails on a board design made wrong (a switch on another LED, a
// segment of a hexadecimal digit wrong, the walk going the other way, a decimal point never lit); through the MCP server:
// listed by list_examples, made by new_project_from_example, Check Syntax and the simulation with no warning. The flows
// common to every example (every device of the Silinx toolchain, the translation to Verilog simulated, ISE):
// test/examples.test.js, test/translate.test.js, the boards' tests, test/ise/examples.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, example, runTestbench } from './examples-lib.mjs';

const ex = example('selftest-fpga');
const read = (f) => fs.readFileSync(path.join(ex.dir, f), 'utf8');
let tmp, P, TOOLS;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-selftest-'));
  process.env.SILINX_WORKSPACE = path.join(tmp, 'ws');
  process.env.SILINX_CONFIG_DIR = path.join(tmp, 'cfg');
  P = await import('../server/projects.js');
  ({ TOOLS } = await import('../server/mcp.js'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const tool = (name, args) => TOOLS.find((t) => t.name === name).run(args);

test('#7983 selftest: the last of the FPGA examples; the project (top selftest, test bench tb_selftest, Basys2, VHDL), its sources', () => {
  assert.equal(EXAMPLES.at(-1), 'selftest-fpga');
  assert.deepEqual([ex.project.name, ex.project.top, ex.project.simTop, ex.project.board, ex.project.device.part, ex.project.preferredLanguage, ex.project.constraints],
    ['selftest-fpga', 'selftest', 'tb_selftest', 'basys2', 'xc3s250e', 'vhdl', 'constraints/selftest.ucf']);
  assert.deepEqual(ex.project.files.map((f) => `${f.path}:${f.lang}:${f.role}`), ['src/display.vhd:vhdl:design', 'src/selftest.vhd:vhdl:design', 'sim/tb_selftest.vhd:vhdl:sim']);
  // every input and output of the board: 8 switches, 4 buttons, 8 LEDs, the display's 7 segments, its point, its 4 digits
  assert.match(read('src/selftest.vhd'), /sw {2}: in {2}STD_LOGIC_VECTOR \(7 downto 0\);\s+btn : in {2}STD_LOGIC_VECTOR \(3 downto 0\);\s+led : out STD_LOGIC_VECTOR \(7 downto 0\);\s+seg : out STD_LOGIC_VECTOR \(6 downto 0\);\s+dp {2}: out STD_LOGIC;\s+an {2}: out STD_LOGIC_VECTOR \(3 downto 0\)/);
});

test('#7983 selftest: its test bench passes with no warning; a board design made wrong fails it', async () => {
  const r = await runTestbench('selftest-fpga');
  assert.equal(r.passed, true, r.log.slice(-5).join('\n'));
  assert.deepEqual(r.warnings, []);
  const wrong = async (file, from, to, error) => {
    const text = read(file);
    assert.ok(text.includes(from), from);
    const w = await runTestbench('selftest-fpga', { edit: { [file]: text.replace(from, to) } });
    assert.equal(w.passed, false, to);
    assert.ok(w.log.some((l) => error.test(l)), w.log.join('\n'));
  };
  // SW0 and SW1 crossed
  await wrong('src/selftest.vhd', 'swSync when "00"', 'swSync(7 downto 2) & swSync(0) & swSync(1) when "00"', /^mode 0: the LEDs: /);
  // the digit b with its segment a lit
  await wrong('src/selftest.vhd', 'when "1011" => return "1111100";', 'when "1011" => return "1111101";', /^mode 3: the display at step 11: /);
  // the walk from LD7 down
  await wrong('src/selftest.vhd', 'shift_left(to_unsigned(1, 8)', 'shift_right(to_unsigned(128, 8)', /^mode 2: the LEDs at step 0: /);
  // the decimal points never lit
  await wrong('src/display.vhd', 'dp  <= not d(7);', 'dp  <= \'1\';', /^mode 1: the display: /);
});

test('#7983 selftest: the MCP server lists it and makes a project of it; Check Syntax and the simulation with no warning', async () => {
  const list = await tool('list_examples', {});
  const line = list.text.split('\n').find((l) => l.startsWith('selftest-fpga:'));
  assert.match(line, /^selftest-fpga: top selftest, test bench tb_selftest, basys2 \(xc3s250ecp132-4\), 3 file\(s\)$/);
  // (after the other FPGA examples)
  const names = list.data.examples.map((e) => e.name);
  assert.equal(names.indexOf('selftest-fpga'), names.indexOf('lock-fpga') + 1);
  const made = await tool('new_project_from_example', { name: 'Selftest', example: 'selftest-fpga' });
  assert.match(made.text, /^Project 'Selftest' made from the example selftest-fpga/);
  for (const simulation of [false, true]) {
    const cs = await tool('check_syntax', { project: 'Selftest', simulation });
    assert.match(cs.text, /^Process "Check Syntax" of <(selftest|tb_selftest)> completed successfully \(\d+ signals?, \d+ process(?:es)?\)\.$/, cs.text);
  }
  const sim = await tool('simulate', { project: 'Selftest', time_ns: 100000, signals: [] });
  assert.deepEqual(sim.data.log.filter((l) => /WARNING|ERROR|finished/.test(l.text)).map((l) => l.text), ['Simulation finished OK']);
});
