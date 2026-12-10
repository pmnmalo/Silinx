// The examples in SystemVerilog (#8034, phase 5; the maintainer's D7: no example of its own, every example opens with
// SystemVerilog as its Preferred Language, as with any of the other three, and its tests run in it too). Each example made
// in SystemVerilog as New Project and new_project_from_example make it (core/example-language.js): the console's lines, its
// drawings' HDL a .sv each (core/sv-writer.js), its HDL written by hand the example's; its sources read with no error, no
// warning and no design-check message; its self-checking testbench passes in Silinx's simulator, no warning; built by the
// Silinx toolchain on the Basys2-250, the Verilog build's bitstream byte for byte and its warnings. The other boards:
// examples-sv-s3e-s6, -lattice, -gowin, -xc7, -cyclone5 (test/examples-sv-lib.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { EXAMPLES } from './examples-lib.mjs';
import { DRAWN_EXAMPLES, bitBytes, exampleProjectIn, hdlFiles, projectSources, projectTestbench, sameAsVerilog } from './examples-sv-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-sv-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const BASYS2 = { board: 'basys2', variant: '250' };
// each example's own Preferred Language, and its drawings' HDL (the files New Project makes again in SystemVerilog)
const OWN = { 'pong-fpga': 'Verilog', 'clock-fpga': 'Verilog', 'selftest-fpga': 'VHDL-93' };
const DRAWN = {
  'gates-fpga': ['src/gates.sv'], 'breadboard-fpga': ['src/breadboard.sv'], 'traffic-fpga': ['src/lamps.sv', 'src/traffic.sv'],
  'blinky-fpga': ['src/speed_ctrl.sv'], 'lock-fpga': ['src/alarm.sv', 'src/control.sv', 'src/digit_ok.sv', 'src/lock.sv', 'src/sync.sv', 'src/timer.sv'],
};

test('the examples whose drawings make HDL: DRAWN_EXAMPLES, the others\' HDL all written by hand', () => {
  assert.deepEqual(Object.keys(DRAWN), DRAWN_EXAMPLES);
  assert.ok(DRAWN_EXAMPLES.every(n => EXAMPLES.includes(n)));
});

test('bitBytes: a Xilinx .bit\'s bytes but its header\'s date and time; any other bitstream as it is', () => {
  const field = (key, text) => Buffer.concat([Buffer.from([key.charCodeAt(0), 0, text.length + 1]), Buffer.from(`${text}\0`, 'latin1')]);
  const bit = (date, time, data) => Buffer.concat([Buffer.from([0x00, 0x09, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x00, 0x00, 0x01]),
    field('a', 'gates;UserID=0XFFFFFFFF'), field('b', '7a35tcpg236'), field('c', date), field('d', time), Buffer.from([0x65, 0, 0, 0, data.length]), Buffer.from(data)]);
  const a = bit('2026/12/10', '23:48:18', [0xaa, 0x99, 0x55, 0x66]);
  assert.ok(bitBytes(a).equals(bitBytes(bit('2027/01/01', '00:00:00', [0xaa, 0x99, 0x55, 0x66]))));
  assert.ok(!bitBytes(a).equals(bitBytes(bit('2026/12/10', '23:48:18', [0xaa, 0x99, 0x55, 0x67]))));
  assert.equal(bitBytes(a).length, a.length - 14 - 12);   // (c and d gone: a key, a 2-byte length, 11 and 9 bytes)
  const bin = Buffer.from([0x7e, 0xaa, 0x99, 0x7e]);
  assert.equal(bitBytes(bin), bin);
});

for (const name of EXAMPLES) {
  test(`example ${name} in SystemVerilog: made as New Project makes it, its drawings' HDL a .sv each; no error, no warning, no design-check message; its testbench passes, no warning`, { timeout: 120000 }, async () => {
    const { dir, project, lines } = await exampleProjectIn(name, BASYS2, tmp, 'systemverilog');
    const p = `${name}-basys2-250-systemverilog`;
    const drawn = DRAWN[name] || [];
    assert.equal(lines[0], `${p}: made from the example ${name} in SystemVerilog, the project's Preferred Language (the example's own: ${OWN[name] || 'VHDL-2008'})${drawn.length ? `; ${drawn.length} drawing(s) made again in it.` : '.'}`);
    assert.match(lines[1], new RegExp(`^${p}: its HDL written by hand stays as the example has it: .+; new sources are SystemVerilog`));
    assert.deepEqual(lines.filter(l => /WARNING|ERROR/.test(l)), []);
    assert.deepEqual([project.preferredLanguage, project.verilogStandard], ['verilog', 'sv']);
    assert.deepEqual(hdlFiles(project).filter(f => f.endsWith('.sv')), drawn);
    // (a drawing's model in SystemVerilog, its HDL the writer's: always_ff / always_comb / logic, no reg)
    for (const f of drawn) {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      assert.match(text, /\blogic\b/, f);
      assert.doesNotMatch(text, /^\s*(output\s+)?reg\b/m, f);
      assert.ok(!fs.existsSync(path.join(dir, f.replace(/\.sv$/, '.vhd'))), `${f}: its VHDL left`);
    }
    const ex = projectSources(dir, project);
    const lib = compile(ex.design);
    const design = elaborate(lib, project.top);
    assert.deepEqual([...lib.errors, ...design.diags].map(d => `${d.severity}: ${d.file}:${d.line} ${d.message}`), []);
    assert.deepEqual(designChecks(lib, design).map(d => `${d.file}:${d.line} ${d.message}`), []);
    const r = await projectTestbench(ex.sources, project.simTop, name === 'vga-fpga' ? 30e9 : 5e9);   // (examples-lib's SIM_TIME)
    assert.ok(r.passed, r.log.join('\n'));
    assert.deepEqual(r.warnings, []);
  });

  test(`example ${name} on the Basys2-250 in SystemVerilog: the Silinx toolchain builds the Verilog build's bitstream, its warnings`, { timeout: 600000 }, async () => {
    const built = await sameAsVerilog(name, BASYS2, tmp, undefined);
    // (on the Basys2 every example builds with no warning: test/examples.test.js)
    assert.deepEqual(built.systemverilog.warnings, []);
  });
}
