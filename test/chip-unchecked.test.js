// A project for a chip's flow whose reset was not checked to the end (#11192, core/chip-unchecked.js), asked for all the same:
// LibreLane's and Tiny Tapeout's are made and marked, with the reason, and nothing in them reads as checked; never the default;
// an error still makes no file; the same files as the checked design's but for the mark; a design that was checked has no mark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../core/c-hdl-ready.js';
import { chipCheck } from '../core/chip-checks.js';
import { chipRun } from '../core/chip-export.js';
import { UNCHECKED_NOTE } from '../core/chip-unchecked.js';
import { projectOf } from '../core/tiny-tapeout.js';

const cnt = (reset = 'if (rst) q <= 0; else ', ports = '') => ({ path: 'src/cnt.v', lang: 'verilog', text: `module cnt (input clk, input rst, input [3:0] d${ports}, output reg [3:0] q = 0);\n  always @(posedge clk) ${reset}q <= q + d;\nendmodule\n` });
// an index out of its range at nearly every power-up: the simulation that checks the reset stops, on any computer
const UNRUN = { path: 'src/cnt.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port (clk, rst : in std_logic; q : out std_logic); end cnt;
architecture a of cnt is
  type t is array (0 to 1) of std_logic;
  constant k : t := (0 => '1', others => '0');
  signal c : unsigned(7 downto 0) := x"00";
begin
  process (clk) begin if rising_edge(clk) then if rst = '1' then c <= x"00"; else c <= c; end if; end if; end process;
  q <= k(to_integer(c));
end a;
` };
const WHO = { title: 'A counter', author: 'A Student', description: 'It counts' };
const LATE = 'it takes too long', WARNING = `warning: Whether the reset sets every register was not checked: ${LATE}.`;
const said = r => r.diags.map(d => `${d.severity}: ${d.message}`);
const run = (src, wanted) => chipRun([src], 'cnt', { export: { kind: 'librelane', ...wanted } });
/** `fn()` with the check's time over at once. */
function late(fn) {
  const now = Date.now;
  let looks = 0;
  Date.now = () => now() + 60000 * looks++;
  try { return fn(); } finally { Date.now = now; }
}
const byPath = files => Object.fromEntries(files.map(f => [f.path, f.text]));
/** The files of a run's project, of either kind. */
const filesOf = (r, kind) => byPath(kind === 'librelane' ? r.files : projectOf(r.plan, WHO).files);
const SOURCE = { librelane: 'cnt.v', tinytapeout: 'src/project.v' };

for (const kind of ['librelane', 'tinytapeout']) {
  test(`#11192 ${kind}: a reset not checked to the end makes no file unless it is asked for`, () => {
    for (const wanted of [{ kind }, { kind, evenUnchecked: false }]) {
      const r = late(() => run(cnt(), wanted));
      assert.deepEqual([r.ok, r.files, r.plan ?? null, said(r)], [false, [], null, [WARNING]]);
    }
  });

  test(`#11192 ${kind}: asked for, its project is made and marked, with the reason; still not accepted`, () => {
    const r = late(() => run(cnt(), { kind, evenUnchecked: true }));
    assert.deepEqual([r.ok, !!r.unchecked, r.why, said(r)], [false, true, LATE, [WARNING]]);
    const files = filesOf(r, kind), readme = files['README.md'];
    assert.match(readme, /^# .* \(reset not checked\)\n/);
    assert.match(readme, /\n## Reset not checked\n\n\*\*Silinx does not know whether the reset sets every register of this design\.\*\* .*did not finish: `it takes too long`\./);
    assert.ok(readme.indexOf('## Reset not checked') < readme.indexOf('\n## ', readme.indexOf('## Reset not checked') + 5), 'the first section');
    assert.ok(readme.includes(`\`Whether the reset sets every register was not checked: ${LATE}.\``), 'the warning too');
    assert.ok(!/none found|\*\*Reset:\*\* none\.$/m.test(readme), 'it does not say that the design has no reset');
    assert.match(files[SOURCE[kind]], /^\/\/ Reset not checked: .*`it takes too long`.*\n/);
    if (kind === 'tinytapeout') assert.equal(projectOf(r.plan, WHO).notes[0], UNCHECKED_NOTE);
  });

  test(`#11192 ${kind}: a design that was checked has no mark, asked for or not, and the same Verilog`, () => {
    const plain = filesOf(run(cnt(), { kind }), kind), r = run(cnt(), { kind, evenUnchecked: true });
    assert.deepEqual([r.ok, r.unchecked, r.why, said(r)], [true, null, null, []]);
    assert.deepEqual(filesOf(r, kind), plain);
    assert.ok(!Object.values(plain).some(t => /reset not checked/i.test(t)));
    const marked = filesOf(late(() => run(cnt(), { kind, evenUnchecked: true })), kind), v = SOURCE[kind];
    assert.deepEqual(Object.keys(marked), Object.keys(plain));
    assert.equal(marked[v].slice(marked[v].indexOf('\n') + 1), plain[v], 'the mark is the one difference');
    for (const p of Object.keys(plain)) if (p !== v && p !== 'README.md') assert.equal(marked[p], plain[p], p);
  });

  test(`#11192 ${kind}: an error makes no file, asked for or not, its reset checked or not`, () => {
    const no = (r, re) => { assert.deepEqual([r.ok, r.files, r.plan ?? null], [false, [], null]); assert.match(said(r).join('\n'), re); };
    no(run(cnt(''), { kind, evenUnchecked: true }), /^error: Register <q> has a known value at the start/m);
    const part = { ...cnt(), text: cnt().text.replace('endmodule', '  BUFGMUX b (.I0(clk), .I1(rst), .S(d[0]), .O());\nendmodule') };
    no(run(part, { kind, evenUnchecked: true }), /^error: /m);
    // (the export's own refusals, said with the reset not checked too)
    const two = { ...cnt(), text: cnt(undefined, ', input ck2, output reg p').text.replace('endmodule', '  always @(posedge ck2) p <= d[0];\nendmodule') };
    no(late(() => run(two, { kind, evenUnchecked: true })), /^error: The design has 2 clocks/m);
  });

  test(`#11192 ${kind}: a simulation that does not run: its reason is the project's`, () => {
    const r = run(UNRUN, { kind, evenUnchecked: true });
    assert.deepEqual([r.ok, said(r)], [false, [`warning: Whether the reset sets every register was not checked: ${r.why}.`]]);
    assert.ok(r.why && r.why !== LATE, r.why);
    assert.ok(filesOf(r, kind)['README.md'].includes(r.why.replaceAll('`', '\'').split('\n')[0]));
  });
}

test('#11192 a register its reset leaves out, not seen because the time was over: the project says it is not known', () => {
  const r = late(() => run(cnt(''), { evenUnchecked: true }));
  assert.deepEqual([r.ok, said(r)], [false, [WARNING]]);
  const readme = byPath(r.files)['README.md'];
  assert.match(readme, /- Reset: not known: the check that finds it did not finish\./);
});

test('#11192 the check alone gives no Verilog of a design it did not finish, unless it is asked for', () => {
  const plain = late(() => chipCheck([cnt()], 'cnt')), asked = late(() => chipCheck([cnt()], 'cnt', { evenUnchecked: true }));
  assert.deepEqual([plain.ok, plain.input, plain.why], [false, null, LATE]);
  assert.deepEqual([asked.ok, asked.unchecked, typeof asked.input?.text], [false, plain.unchecked, 'string']);
});
