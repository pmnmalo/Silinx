// A Zynq device alone on its project's bench (#9683) built by the Silinx toolchain, in VHDL and in Verilog: regs-zynq's
// Zybo Z7 with no terminal, its register map and an EMIO line (a switch), its top Silinx's, written in the project's own
// build; no error, no warning; its bitstream named after that top, up to date in the project's status; the project's
// files as they were; its boot image with that bitstream, a warning once a source changed (#4692, a stand-in for the compiler).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-zynq-alone-build-'); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc') } }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function ok(name, args) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.ok(!r.isError, r.content[0].text);
  return { text: r.content[0].text, data: unlabelled(r.structuredContent) };
}
// (the counter's Verilog twin, regs-zynq's own test's)
const VERILOG = fs.readFileSync(path.join(ROOT, 'test/system-example-regs-zynq.test.js'), 'utf8').split('verilog: `')[1].split('` };')[0];
// the project's own files, not its build's
const own = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => !/^(build|\.)/.test(f) && fs.statSync(path.join(dir, f)).isFile())
  .sort().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));

for (const lang of ['vhdl', 'verilog']) {
  test(`#9683 a Zynq alone, its register map and an EMIO line, built in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: no error, no warning, its bitstream its top's`, { timeout: 900000 }, async () => {
    const name = `alone_${lang}`;
    await ok('new_project_from_example', { name, example: 'regs-zynq' });
    const b = JSON.parse(await P.readFile(name, 'bench.circ.json'));
    b.parts = b.parts.filter((x) => x.type !== 'terminal');
    delete b.cables;
    b.parts[0].psEmio = { 1: 'sw[0]' };
    if (lang === 'verilog') {
      await ok('delete_file', { project: name, path: 'zybo/counter.vhd' });
      await P.writeFile(name, 'zybo/counter.v', VERILOG);
      b.parts[0].lang = 'verilog';
      delete b.parts[0].vhdlStandard;
    }
    await P.writeFile(name, 'bench.circ.json', JSON.stringify(b));
    const dir = P.projectDir(name), files = own(dir);
    const r = await ok('run_process', { project: name, process: 'bitstream' });
    assert.deepEqual([r.data.errors, r.data.warnings], [[], []], r.text);
    const top = `build/zynq/zybo/counter_zynq.${lang === 'vhdl' ? 'vhd' : 'v'}`;
    assert.ok(r.text.includes(`zybo: its PL's top counter_zynq (${top}), written by Silinx`), r.text);
    assert.ok(fs.existsSync(path.join(dir, 'build/counter_zynq.bit')));
    assert.ok(!fs.existsSync(path.join(dir, 'build/counter.bit')));
    assert.deepEqual(own(dir), files, 'the project\'s files as they were');
    // (what it was built from kept; its boot image takes its bitstream, but not once a source changed)
    if (process.platform === 'win32') return;   // (the stand-in for the compiler is a script)
    await P.trustProject(name);
    const boot = async () => { const { text, data } = await ok('run_process', { project: name, process: 'ps' }); return { line: text.split('\n').find((l) => l.startsWith('zybo: its boot image')), warnings: data.warnings }; };
    const { line, warnings } = await boot(), said = /^zybo: its boot image build\/nodes\/zybo\/ps\/out\/BOOT\.bin, (\d+) bytes: .* it configures the PL \(its bitstream, (\d+) bytes packed\) and starts the program at power-on \(not proved on a board yet\)\.$/.exec(line);
    assert.ok(said && +said[1] > +said[2] && +said[1] <= 192 * 1024 && +said[2] > 3000, line);
    assert.deepEqual(warnings, []);
    const src = `zybo/counter.${lang === 'vhdl' ? 'vhd' : 'v'}`;
    await P.writeFile(name, src, `${await P.readFile(name, src)}\n`);
    assert.deepEqual((await boot()).warnings, [`WARNING: zybo: its boot image does not configure the PL, which this program uses: its bitstream is out of date (${src} changed since its last build): run Generate Programming File, then Compile PS Program.`]);
  });
}
