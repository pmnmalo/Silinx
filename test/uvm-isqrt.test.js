// A UVM test bench of a C function's hardware (#9113, UVM's part 5, #8665): examples/isqrt-sim's sim/tb_isqrt_uvm.sv (#9116), an agent
// (a driver of Silinx HLS's block protocol, a monitor and its analysis port, a sequencer), a scoreboard and an
// environment, against the example's isqrt.c made into hardware in VHDL and in Verilog. Its 32 calls (the corners
// 0 and 255, then 30 random numbers) right, UVM's two warnings of UVM_NO_DPI only; with a wrong C, each of the
// scoreboard's errors a wrong answer by an independent reference (the integer square root of JavaScript's Math).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { simulate } from '../core/compile.js';
import { uvmSources } from '../core/uvm-lib.js';
import { viewHdl } from '../core/view-hdl.js';

const C = fs.readFileSync(new URL('../examples/isqrt-sim/src/isqrt.c', import.meta.url), 'utf8');
const TB = fs.readFileSync(new URL('../examples/isqrt-sim/sim/tb_isqrt_uvm.sv', import.meta.url), 'utf8');

async function run(c, lang) {
  const { uvmLibraryFiles } = await import('../server/uvm-lib.js');
  const hdl = viewHdl('src/isqrt.c', c, { lang });
  assert.deepEqual(hdl.errors ?? [], []);
  const r = simulate([...uvmSources(await uvmLibraryFiles()), { path: `src/isqrt.c.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text: hdl.text },
    { path: 'sim/tb_isqrt_uvm.sv', text: TB }], 'tb_isqrt_uvm', { until: 1e9 });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.design.diags.map(d => `${d.severity} ${d.file}:${d.line}: ${d.message}`), [], 'no warnings');
  const lines = r.sim.log.map(e => e.text);
  return { r, lines: lines.slice(lines.indexOf('UVM_INFO @ 0: reporter [RNTST] Running test isqrt_test...')) };
}

for (const lang of ['vhdl', 'verilog']) {
  test(`#9113 isqrt's hardware in ${lang} under a UVM test bench: its 32 calls right, UVM's report and no warning of Silinx's`, async () => {
    const { r, lines } = await run(C, lang);
    assert.deepEqual(lines, [
      'UVM_INFO @ 0: reporter [RNTST] Running test isqrt_test...',
      'UVM_INFO base/uvm_traversal.svh(345) @ 0: reporter [UVM/COMP/NAMECHECK] This implementation of the component name checks requires DPI to be enabled',
      'UVM_WARNING base/uvm_traversal.svh(314) @ 0: reporter [NO_VISIT_CHECK] Because UVM_REGEX_NO_DPI is defined, no uvm component name constraints will be checked',
      'UVM_INFO sim/tb_isqrt_uvm.sv(130) @ 10670: uvm_test_top.env.sb [SB] 32 right, 0 wrong',
      'UVM_INFO base/uvm_report_server.svh(1009) @ 10670: reporter [UVM/REPORT/SERVER] ',
      '--- UVM Report Summary ---', '', '** Report counts by severity', 'UVM_INFO :    4', 'UVM_WARNING :    2', 'UVM_ERROR :    0', 'UVM_FATAL :    0',
      '** Report counts by id', '[NO_DPI_USED]     1', '[NO_VISIT_CHECK]     1', '[RNTST]     1', '[SB]     1', '[UVM/COMP/NAMECHECK]     1', '[UVM/RELNOTES]     1', '',
      'simulation finished ($finish) at 10670 ns',
    ]);
    assert.equal(r.status.now, 10670000);
  });
}

test('#9113 isqrt\'s C made wrong: the UVM scoreboard says each wrong answer, each one wrong by Math\'s integer square root', async () => {
  const { lines } = await run(C.replace('root = root + 1;', 'root = root + 2;'), 'vhdl');
  const sb = lines.filter(l => /^UVM_ERROR \w/.test(l));
  assert.equal(sb.length, 31, sb.join('\n'));   // (isqrt(0) still right: root 0, remainder 0)
  for (const l of sb) {
    const [, n, root, rem] = /\[SB\] isqrt\((\d+)\) gave (\d+) remainder (\d+)$/.exec(l).map(Number);
    const ref = Math.floor(Math.sqrt(n));
    assert.ok(root !== ref || rem !== n - ref * ref, l);
  }
  assert.ok(lines.some(l => /^UVM_INFO sim\/tb_isqrt_uvm\.sv\(130\) @ \d+: uvm_test_top\.env\.sb \[SB\] 1 right, 31 wrong$/.test(l)), lines.join('\n'));
  assert.deepEqual(lines.filter(l => /^(UVM_ERROR|UVM_FATAL|\[SB\]) +:? *\d+$/.test(l)), ['UVM_ERROR :   31', 'UVM_FATAL :    0', '[SB]    32']);
});
