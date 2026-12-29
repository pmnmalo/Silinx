// Usability (#9253, area E): a design verified, as a person goes through it. A counter against two reference modules
// (Verify Equivalence… of its row): a decade counter, a difference found at the 11th clock cycle, its counterexample
// written as a test bench and simulated, the same difference in SSim; a hexadecimal one, proved. The isqrt-sim example
// (SystemVerilog, no device): Run Regression from its test bench's menu, its constrained-random bench and its UVM one,
// the plan's two items done; its random bench simulated, 1 us then to its end, every bin of its covergroup hit; its
// Coverage Report. After every step the project's state, the Errors and Warnings tabs and the console's lines exactly.
// In Portuguese too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { BenchSession } from './lib/bench-project.js';
import { flowActions } from './lib/flow-actions.js';
import { tr } from './lib/hdl-actions.js';
import { same } from './lib/project-session.js';

const FILE = 'test/usability/verify.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// a simulation's lines up to its first 1000 ns (`n`: its signals and processes; `files`: its Check Syntax's)
const SIMULATED = (top, n, files) => ['Started : "Behavioral Check Syntax".', ...files, `Elaborating top module <${top}>: ${n}.`, 'Process "Check Syntax" completed successfully',
  'Started : "Simulate Behavioral Model".', `Building simulation model for top '${top}'...`, `Simulation model ready: ${n}. Launching SSim view.`,
  'SSim (Silinx behavioural simulator)', 'Time resolution is 1 ps', 'Simulator is doing circuit initialization process.', 'Finished circuit initialization process.', 'SSim> run 1 us'];
const VHD = (f) => `Parsing VHDL file "${f}" into library work`, V = (f) => `Analyzing Verilog file "${f}" into library work`;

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

uiTest('usability: verification: a counter against a decade counter and a hexadecimal one', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabEquiv', top: 'cnt', files: { 'xc3s250e/src/cnt.vhd': CNT, 'xc3s250e/sim/decade.v': REF('decade', '(c == 9) ? 0 : c + 1'), 'xc3s250e/sim/hex.v': REF('hex', 'c + 1') } });
  const s = new BenchSession(page, env, { file: FILE, title: 'verification: equivalence' });
  await s.start();
  const f = flowActions(page, s.a);
  await s.act('Open Project…', { name: 'UsabEquiv' }, () => s.a.open('UsabEquiv'), {
    want: { top: 'cnt', rows: ['UsabEquiv [Circuit*]', '  xc3s250e-4-cp132 [VHDL-93]', '    ▲cnt [VHDL-93*]'] }, lines: ['Project "UsabEquiv" opened (xc3s250e-4-cp132).'],
  });
  const TB = 'xc3s250e/sim/verify_cnt.vhd', FILES = ['xc3s250e/sim/decade.v:sim', 'xc3s250e/sim/hex.v:sim', `${TB}:sim`, 'xc3s250e/src/cnt.vhd:design'];
  const against = (ref) => ['Started : "Verify Equivalence".',
    `Verifying 'cnt' against its reference '${ref}': a structural proof (Yosys's equivalence passes), else ABC's check over at most 20 clock cycle(s), then its proof (pdr).`];
  // (the counter goes on to 10 where the decade counter starts again)
  await s.act('Verify Equivalence: decade', {}, async () => {
    await f.verifyEquivalence('cnt', 'decade');
    await page.waitFor(() => window.Silinx.active?.id === 'isim:verify_cnt' && window.Silinx.active.view?.state.runTarget > 0 && !window.Silinx.active.view.state.running, [], { what: 'SSim on the counterexample', timeout: 60000 });
  }, {
    want: { active: 'isim:verify_cnt', files: FILES },
    lines: [...against('decade'), 'ERROR:Verify - \'cnt\' differs from its reference \'decade\' at clock cycle 11: q = 1010, the reference\'s q = 0000.',
      `The counterexample's test bench: ${TB} (it replays the 11 clock cycle(s) in the simulator, both modules side by side).`, 'Process "Verify Equivalence" failed',
      ...SIMULATED('verify_cnt', '7 signals, 5 processes', [VHD('xc3s250e/src/cnt.vhd'), V('xc3s250e/sim/decade.v'), V('xc3s250e/sim/hex.v'), VHD(TB)]),
      'at 205 ns: Error: clock cycle 11: q = 1010, the reference\'s q = 0000 (verify_cnt.vhd:40)',
      'at 205 ns: Failure: VERIFY FAILED: \'cnt\' differs from its reference \'decade\' at clock cycle 11 (verify_cnt.vhd:44)', 'simulation finished ($failure) at 205 ns',
      'Coverage of verify_cnt: statements 7/9 (77%), branches 4/8 (50%), toggles 23/28 (82%)'],
  });
  await s.act('Verify Equivalence: hex', {}, () => f.verifyEquivalence('cnt', 'hex'), {
    changes: false, lines: [...against('hex'), 'Proved: \'cnt\' gives the outputs of \'hex\' for every input sequence (signal by signal by induction, the signals matched by name).', 'Process "Verify Equivalence" completed successfully'],
  });
}, { timeout: 300000 });

uiTest('usability: verification: isqrt-sim\'s random bench, its coverage and its regression', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabCover', template: 'isqrt-sim' });
  const s = new BenchSession(page, env, { file: FILE, title: 'verification: coverage' });
  await s.start();
  const f = flowActions(page, s.a);
  await s.act('Open Project…', { name: 'UsabCover' }, () => s.a.open('UsabCover'), {
    want: { top: '', devices: [], files: ['sim/tb_isqrt_cov.sv:sim', 'sim/tb_isqrt_uvm.sv:sim'] }, lines: ['Project "UsabCover" opened (no device on its bench).'],
  });
  const ALL = 'statements 64/64 (100%), branches 9/9 (100%), toggles 47/48 (97%)';
  await s.act('Run Regression', {}, () => f.toEnd('Run Regression', () => f.benchMenu('tb_isqrt_cov', 'Run Regression'), { timeout: 300000 }), {
    changes: false, lines: ['Started : "Run Regression".', 'Using Accellera\'s UVM library (uvm-core 2020.3.1, IEEE 1800.2-2020)', `passed: tb_isqrt_cov at 29230 ns; coverage: ${ALL}, covergroup bins 21/21 (100%)`,
      `passed: tb_isqrt_uvm at 10670 ns; coverage: ${ALL}`, 'The verification plan:', '  done: coverage (isqrt, random): its test bench passes; it has no cover points',
      '  done: uvm (isqrt, random): its test bench passes; it has no cover points', 'Regression: 2 checks, 2 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 2 of 2 items done.', 'Process "Run Regression" completed successfully'],
  });
  const ran = () => page.waitFor(() => window.Silinx.active?.id === 'isim:tb_isqrt_cov' && window.Silinx.active.view?.state.runTarget > 0 && !window.Silinx.active.view.state.running, [], { what: 'SSim ran', timeout: 120000 });
  await s.act('Simulate', { bench: 'tb_isqrt_cov' }, async () => { await f.benchMenu('tb_isqrt_cov', 'Simulate'); await ran(); }, {
    want: { active: 'isim:tb_isqrt_cov' },
    lines: ['Top-level simulation module set to \'tb_isqrt_cov\'.', ...SIMULATED('tb_isqrt_cov', '49 signals, 40 processes', [V('sim/tb_isqrt_cov.sv'), V('sim/tb_isqrt_uvm.sv'), V('src/isqrt.c')]),
      'Coverage of tb_isqrt_cov: statements 64/64 (100%), branches 9/9 (100%), toggles 32/48 (66%), covergroup bins 4/21 (19%)'],
  });
  await s.act('Run All', {}, async () => {
    const [t] = await tr(page, ['Run All']);
    await page.click(`.doc:not([hidden]) .tb-btn[title="${t}"]`);
    await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].some((l) => / calls, /.test(l.textContent)), [], { what: 'its last line', timeout: 60000 });
    await ran();
  }, { changes: false, lines: ['SSim> run all', '92 calls, 0 wrong, coverage 100.00%', 'simulation finished ($finish) at 29230 ns'] });
  await s.act('Coverage Report', {}, async () => {
    const [t] = await tr(page, ['Coverage Report']);
    await page.setView('sim');
    await page.treeRow('#hier', 'tb_isqrt_cov');
    await page.treeRow('#procs', t, { dbl: true, exact: true });
    await page.waitFor(() => window.Silinx.active?.id === 'coverage:tb_isqrt_cov' && !!document.querySelector('.doc:not([hidden]) .cov-report[data-ready]'), [], { what: 'the Coverage report' });
  }, {
    want: { active: 'coverage:tb_isqrt_cov' }, lines: [`Coverage of tb_isqrt_cov: ${ALL}, covergroup bins 21/21 (100%)`],
    // (its test bench, the C function's hardware, the design's totals)
    expect: async () => same(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .cov-units tr')].slice(1).map((r) => [...r.children].slice(1, 4).map((c) => c.textContent).join(' '))),
      ['27/30 (90%) 2/4 (50%) –', '64/64 (100%) 9/9 (100%) 47/48 (97%)', '64/64 (100%) 9/9 (100%) 47/48 (97%)'], 'the report\'s instances'),
  });
}, { timeout: 500000 });
