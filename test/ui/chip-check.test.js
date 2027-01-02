// UI: Check for a Chip (#11127, web/js/chip-check.js): a module's right-click command: Check Syntax, then the chip's checks, their
// messages in the console and the Errors tab; the design corrected, no message left; Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FILE = 'xc3s250e/src/cnt.v';
const CNT = t => `module cnt (input clk, input rst, output reg [3:0] q = 0, output reg t = 0);\n  always @(posedge clk) begin\n    if (rst) q <= 0; else q <= q + 1'b1;\n    ${t}\n  end\nendmodule\n`;
const run = async (page, label) => { await page.treeRow('#hier', 'cnt', { right: true }); await page.click('body > .menu-popup .mi', { text: label }); };
const last = (page) => page.eval(() => { const l = window.__console().split('\n'), i = l.lastIndexOf('Started : "Check for a Chip" of cnt.'); return l.slice(i).filter(Boolean); });

uiTest('#11127 Check for a Chip: a register the reset leaves out, an error with its line; corrected, none; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChipUi', top: 'cnt', files: { [FILE]: CNT('t <= ~t;') } });
  await makeProject(env, { name: 'ChipOk', top: 'cnt', files: { [FILE]: CNT('if (rst) t <= 0; else t <= ~t;') } });
  await page.openProject('ChipUi');
  await run(page, 'Check for a Chip');
  await page.waitConsole(/Process "Check for a Chip" failed/, { timeout: 30000 });
  assert.deepEqual(await last(page), ['Started : "Check for a Chip" of cnt.',
    `ERROR:Silinx - "${FILE}" Line 1: Register <t> has a known value at the start of the simulation, and an unknown one on a chip: the reset rst does not set it in 40 clock cycles.`,
    'The reset is rst, active high.', 'Process "Check for a Chip" failed (1 error(s), 0 warning(s))']);
  // (the Errors tab in front, the message its one row)
  await page.waitFor(() => document.querySelector('#console-tabs .tab.active')?.dataset.page === 'errors', [], { what: 'the Errors tab in front' });
  const rows = () => page.eval(() => [...document.querySelectorAll('#console-errors .diag')].map((d) => d.textContent));
  const [row, ...more] = await rows();
  assert.deepEqual([more, row.includes('Register <t> has a known value')], [[], true], row);
  // Portuguese: the message drawn again; the corrected design, its command and its lines
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitConsole(/O registo <t> tem um valor conhecido no início da simulação e um valor desconhecido num chip: o reset rst não o inicializa em 40 ciclos de relógio\./, { timeout: 10000 });
  await page.openProject('ChipOk');
  await run(page, 'Verificar para um Chip');
  await page.waitConsole(/"ChipOk"[\s\S]*O reset é rst, ativo a 1\.\n+[^\n]*Verificar para um Chip[^\n]*sucesso/, { timeout: 30000 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await last(page), ['Started : "Check for a Chip" of cnt.', 'The reset is rst, active high.', 'Process "Check for a Chip" completed successfully']);
  assert.deepEqual(await rows(), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 120000 });

// an index out of its range at nearly every power-up: the simulation that checks the reset stops
const UNRUN = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity cnt is port (clk, rst : in std_logic; q : out std_logic); end cnt;\narchitecture a of cnt is\n  type t is array (0 to 1) of std_logic;\n  constant k : t := (0 => '1', others => '0');\n  signal c : unsigned(7 downto 0) := x"00";\nbegin\n  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= x"00"; else c <= c xor x"01"; end if; end if; end process;\n  q <= k(to_integer(c));\nend a;\n`;
uiTest('#11127 Check for a Chip, a reset not checked to the end: a warning, and its last line says neither accepted nor refused; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChipUnrun', top: 'cnt', files: { 'xc3s250e/src/cnt.vhd': UNRUN } });
  await page.openProject('ChipUnrun');
  await run(page, 'Check for a Chip');
  await page.waitConsole(/Process "Check for a Chip" failed/, { timeout: 30000 });
  const [, warning, end, ...more] = await last(page);
  assert.match(warning, /^WARNING:Silinx - "xc3s250e\/src\/cnt\.vhd" Line 2: Whether the reset sets every register was not checked: .*\.$/);
  assert.deepEqual([end, more], ['Process "Check for a Chip" failed: the reset was not checked to the end, so the design is neither accepted nor refused', []]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitConsole(/falhou: o reset não foi verificado até ao fim, por isso o circuito não é aceite nem recusado/, { timeout: 10000 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
}, { timeout: 60000 });

// 32 inputs tried as the reset of 40 counters that none resets: seconds of simulation
const SLOW = `module cnt (input clk, input [31:0] d, output [39:0] y);\n  genvar i;\n  generate for (i = 0; i < 40; i = i + 1) begin : g\n    reg [15:0] c = i;\n    always @(posedge clk) c <= c + d[i % 32] + 1'b1;\n    assign y[i] = c[15];\n  end endgenerate\nendmodule\n`;
uiTest('#11127 Check for a Chip runs off the page\'s thread: the page answers, a second process is refused, Stop ends it', E, async (page) => {
  await makeProject(env, { name: 'ChipSlow', top: 'cnt', files: { [FILE]: SLOW } });
  await page.openProject('ChipSlow');
  await run(page, 'Check for a Chip');
  await page.waitFor(() => !!window.Silinx.currentJob, [], { what: 'the check running' });
  await run(page, 'Check for a Chip');
  await page.waitConsole(/ERROR: A process is already running \(use Stop to cancel it\)/, { timeout: 5000 });
  assert.equal(await page.eval(() => !!window.Silinx.currentJob), true, 'still running');
  // (its command is no step of Undo, nor do the others wait for it: Stop from the Process menu)
  await page.menu('Process', 'Stop');
  await page.waitConsole(/Stopping…[\s\S]*Process stopped by the user\./, { timeout: 5000 });
  assert.deepEqual(await page.eval(() => [window.Silinx.currentJob, /Process "Check for a Chip"/.test(window.__console())]), [null, false]);
  // (Stop's own command ended first: it is the one running until then)
  assert.equal(await page.eval(async () => { const { history, undoesProject } = await import('/js/app.js'); for (let i = 0; i < 100 && !history.settled(); i++) await new Promise((r) => setTimeout(r, 50)); return history.settled() ? undoesProject() && history.undoLabel() : 'not settled'; }), false, 'no Undo step');
}, { timeout: 60000 });
