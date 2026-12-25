// The System example crc-zynq (#9246): a Zybo Z7 whose PS's program prints a CRC-32, its function crc_byte in the PS or moved
// into the PL. Its XDC as Silinx makes it. The guide's walk-through with the MCP server, in VHDL and in Verilog: checked,
// simulated, compared, moved, simulated again (the terminal's text the same, zlib's CRC-32 the reference), its PL built by
// the Silinx toolchain as blink_zynq, no error and no warning, moved back with every file as before. The guide's pragma:
// other cycles, the same results. Its PS program compiled on either side (a stand-in arm-none-eabi-gcc).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { withNodePins } from '../core/bench-constraints.js';
import { nodeConstraints } from '../core/bench-fpga-project.js';
import { exampleFiles, exampleSystem } from './example-system.mjs';

const EX = path.join(ROOT, 'examples/crc-zynq'), BENCH = 'bench.circ.json', MAIN = 'zybo/ps/main.c', SRC = 'zybo/crc_byte.c';
const GCC = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-crc-zynq-'); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': GCC } }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function ok(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: unlabelled(r.structuredContent) };
}
const VERILOG = `module blink (input wire clk, output wire led);
  reg [26:0] count = 27'd0;
  always @(posedge clk) count <= count + 27'd1;
  assign led = count[26];
endmodule
`;
const crc = (text) => zlib.crc32(text).toString(16).toUpperCase().padStart(8, '0');
const said = (text) => [[], [], { term: `CRC-32 of ${text}: ${crc(text)}\r\n` }];
const run = async (project) => { const { data: d } = await ok('simulate', { project, time_ns: 5e6 }); return [d.warnings, d.errors, d.terminals]; };
const texts = async (name) => Object.fromEntries(await Promise.all((await P.fileTree(name)).filter((f) => !f.startsWith('build/')).map(async (f) => [f, f === BENCH ? JSON.parse(await P.readFile(name, f)) : await P.readFile(name, f)])));

test('#9246 crc-zynq\'s XDC as Silinx makes it; its function in the PS as it is made', () => {
  const n = withNodePins(exampleSystem('crc-zynq').system, exampleFiles('crc-zynq').texts).system.nodes[0];
  const ports = [{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null }, { name: 'led', dir: 'out', width: 1, msb: null, lsb: null }];
  assert.equal(fs.readFileSync(path.join(EX, 'zybo/blink.xdc'), 'utf8'), nodeConstraints(n, ports).text);
  assert.deepEqual([n.ps, n.psFn], [MAIN, undefined]);
  assert.equal(crc('123456789'), 'CBF43926');   // (the check value of the CRC-32's catalogue entry)
});

for (const lang of ['vhdl', 'verilog']) {
  test(`#9246 crc-zynq's walk-through in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: checked, simulated, compared, moved, the same text, its PL built, moved back; no warning`, { timeout: 600000 }, async () => {
    const project = `c_${lang}`;
    await ok('new_project_from_example', { name: project, example: 'crc-zynq' });
    if (lang === 'verilog') {
      await ok('delete_file', { project, path: 'zybo/blink.vhd' });
      await P.writeFile(project, 'zybo/blink.v', VERILOG);
      const bench = JSON.parse(await P.readFile(project, BENCH)), p = bench.parts.find((x) => x.id === 'F1');
      Object.assign(p, { lang: 'verilog', module: 'blink' });
      delete p.vhdlStandard;
      await P.writeFile(project, BENCH, JSON.stringify(bench, null, 2));
    }
    const check = async () => { const { data: d } = await ok('check_drawing', { project, file: BENCH }); return [d.errors, d.warnings]; };
    const was = await texts(project);
    assert.deepEqual(await check(), [[], []]);
    assert.deepEqual(await run(project), said('123456789'));
    const inPs = await ok('compare_function', { project, function: 'crc_byte' });
    assert.match(inPs.text, /^zybo: crc_byte in the PS and in the PL, the same 9 calls of zybo\/ps\/main\.c\n/);
    assert.match(inPs.text, /\n {2}the same results in both$/);
    const moved = await ok('move_function', { project, function: 'crc_byte', to: 'pl' });
    assert.equal(moved.text, 'zybo: crc_byte moved into the PL: its C in zybo/crc_byte.c, for Silinx HLS; in zybo/ps/main.c, a driver of its registers at 0x43C10000');
    assert.deepEqual(await check(), [[], []]);
    assert.deepEqual(await run(project), said('123456789'));
    assert.equal((await ok('compare_function', { project, function: 'crc_byte' })).text, inPs.text);
    const b = await ok('run_process', { project, process: 'bitstream', node: 'zybo' });
    assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
    assert.ok(b.text.includes(`zybo: its PL's top blink_zynq (zybo/blink_zynq.${lang === 'vhdl' ? 'vhd' : 'v'}), written by Silinx: the PS7, its program's function crc_byte (zybo/crc_byte.c), and blink.`), b.text);
    await ok('move_function', { project, function: 'crc_byte', to: 'ps' });
    assert.deepEqual(await texts(project), was);
    assert.deepEqual(await run(project), said('123456789'));
  });
}

test('#9246 crc-zynq: another text, in the PS and in the PL, its CRC-32 zlib\'s; the guide\'s pragma changes the cycles, not the results', async () => {
  const project = 'c_more', text = 'Silinx, 2026';
  await ok('new_project_from_example', { name: project, example: 'crc-zynq' });
  await P.writeFile(project, MAIN, (await P.readFile(project, MAIN)).replace('"123456789"', `"${text}"`));
  assert.deepEqual(await run(project), said(text));
  await ok('move_function', { project, function: 'crc_byte', to: 'pl' });
  assert.deepEqual(await run(project), said(text));
  const cycles = async () => {
    const { text: t } = await ok('compare_function', { project, function: 'crc_byte' });
    assert.match(t, /\n {2}the same results in both$/);
    return /in the PL: (.* a call), /.exec(t)[1];
  };
  assert.equal(await cycles(), '11 cycles a call');
  const src = await P.readFile(project, SRC), LOOP = '  for (int i = 0; i < 8; i++) {\n';
  assert.ok(src.includes(LOOP));
  await P.writeFile(project, SRC, src.replace(LOOP, `${LOOP}#pragma HLS UNROLL\n`));
  assert.equal(await cycles(), '2 cycles a call');   // (the guide's)
  assert.deepEqual(await run(project), said(text));
});

test('#9246 crc-zynq\'s PS program compiled with its function on either side: no warning, but for its boot image with no PL while the function is there', { skip: process.platform === 'win32' && 'the stand-in compiler is a script run by its #! line' }, async () => {
  const project = 'c_ps';
  await ok('new_project_from_example', { name: project, example: 'crc-zynq' });
  await P.updateProject(project, (x) => ({ ...x, trusted: true }));
  for (const to of [null, 'pl']) {
    if (to) await ok('move_function', { project, function: 'crc_byte', to });
    const p = await ok('run_process', { project, process: 'ps', node: 'zybo' });
    // (in the PL, not built yet, #4692)
    assert.deepEqual([p.data.errors, p.data.warnings], [[], to ? ['WARNING: zybo: its boot image does not configure the PL, which this program uses: it has no bitstream yet: run Generate Programming File, then Compile PS Program.'] : []], p.text);
  }
});
