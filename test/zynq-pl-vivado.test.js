// The Zynq PL top's Vivado builds (#5985, scripts/zynq-pl-vivado.mjs): the builds chosen (both Zynq boards, both
// languages, the fixed IO brought out, and the Silinx toolchain's top), each one's sources (regs-zynq's module, its map's
// slave and the top, which compile and elaborate with Silinx's stand-ins of the PS7, BIBUF and BUFG) and constraints (the
// board's LEDs, FCLK0's clock on the PS7's pin), its Vivado build folder (server/vivado.js's run.tcl), the shell script
// run on the host. No Vivado: the builds themselves run on the ISE runner's machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DESIGNS, FCLK0_XDC, plDesign, writeBuild, runSh } from '../scripts/zynq-pl-vivado.mjs';
import { compile } from '../core/compile.js';
import { elaborate } from '../core/elaborate.js';
import { primitiveSources } from '../core/unisim.js';

const LEDS = { 'zybo-z7': ['M14', 'M15', 'G14', 'D18'], 'arty-z7': ['R14', 'P14', 'N16', 'M14'] };

test('#5985 the builds: the Zybo Z7-20 and the Arty Z7-20 in VHDL and in Verilog with the fixed IO, and the Silinx toolchain\'s top', () => {
  assert.deepEqual(DESIGNS.map((d) => [d.id, d.board, d.variant, d.lang, d.fixedIo]), [
    ['zybo-vhdl', 'zybo-z7', '20', 'vhdl', true], ['zybo-verilog', 'zybo-z7', '20', 'verilog', true],
    ['arty-vhdl', 'arty-z7', '20', 'vhdl', true], ['arty-verilog', 'arty-z7', '20', 'verilog', true],
    ['zybo-vhdl-nofixed', 'zybo-z7', '20', 'vhdl', false]]);
});

for (const d of DESIGNS) {
  test(`#5985 ${d.id}: the module, its map's slave and the top elaborate with Silinx's stand-ins; the board's LEDs and FCLK0 constrained`, () => {
    const b = plDesign(d);
    assert.equal(b.top, 'counter_zynq');
    assert.deepEqual(b.files.map((f) => [f.path, f.lang]), [['src/counter.vhd', 'vhdl'], [`src/cnt_regs.${d.lang === 'vhdl' ? 'vhd' : 'v'}`, d.lang], [`src/counter_zynq.${d.lang === 'vhdl' ? 'vhd' : 'v'}`, d.lang]]);
    const files = b.files.map(({ path: p, text }) => ({ path: p, text }));
    const e = elaborate(compile([...primitiveSources(files), ...files]), 'counter_zynq');
    assert.deepEqual((e.diags || []).filter((x) => x.severity === 'error').map((x) => x.message), []);
    const ports = e.top.ports.map((p) => p.name.toLowerCase());
    assert.equal(ports.includes('fixed_io_mio') && ports.includes('ddr_dq'), d.fixedIo, 'the fixed IO a top\'s port only when brought out');
    assert.ok(ports.includes('led') && !ports.includes('clk'), 'the LEDs the board\'s, clk FCLK0');
    assert.match(b.files[2].text, /\bps7_i\b/, 'the PS7\'s instance named as the clock\'s constraint has it');
    const pins = [...b.xdc.matchAll(/PACKAGE_PIN (\w+) IOSTANDARD LVCMOS33 \} \[get_ports \{led\[(\d)\]\}\]/g)].map((m) => [Number(m[2]), m[1]]);
    assert.deepEqual(pins, LEDS[d.board].map((p, i) => [i, p]));
    assert.ok(b.xdc.trimEnd().endsWith(FCLK0_XDC));
    assert.equal(FCLK0_XDC, 'create_clock -name clk_fpga_0 -period 20.000 [get_pins {ps7_i/FCLKCLK[0]}]');
  });
}

test('#5985 a build\'s Vivado folder: run.tcl reads the three sources (no stand-in) and the constraints, for the xc7z020clg400-1; no warning', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-zynqpl-test-'));
  try {
    for (const d of [DESIGNS[1], DESIGNS[4]]) {
      const b = await writeBuild(d, path.join(dir, d.id));
      assert.deepEqual([b.top, b.part, b.warnings], ['counter_zynq', 'xc7z020clg400-1', []]);
      const tcl = fs.readFileSync(path.join(b.buildDir, 'run.tcl'), 'utf8');
      const reads = [...tcl.matchAll(/^\s*(read_\w+)(?: -library work)? \{([^}]+)\}/gm)].map((m) => [m[1], path.basename(m[2])]);
      const ext = d.lang === 'vhdl' ? 'vhd' : 'v', how = d.lang === 'vhdl' ? 'read_vhdl' : 'read_verilog';
      assert.deepEqual(reads, [['read_vhdl', 'counter.vhd'], [how, `cnt_regs.${ext}`], [how, `counter_zynq.${ext}`], ['read_xdc', 'counter_zynq.xdc']]);
      assert.match(tcl, /^set part xc7z020clg400-1$/m);
      assert.doesNotMatch(tcl, /CONFIG_VOLTAGE|SPI_BUSWIDTH/, 'a Zynq\'s PL: none of an FPGA\'s configuration properties');
      assert.ok(fs.readFileSync(path.join(b.buildDir, 'counter_zynq.xdc'), 'utf8').includes(FCLK0_XDC));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#5985 run.sh: valid bash; each build through its own run.sh with every step, its log and reports kept, its checkpoints deleted', () => {
  const sh = runSh(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-zynqpl-sh-'));
  try {
    fs.writeFileSync(path.join(dir, 'run.sh'), sh);
    execFileSync('bash', ['-n', path.join(dir, 'run.sh')]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.match(sh, /timeout "\$T" bash run\.sh synth translate map par trce bitgen/);
  assert.match(sh, /for f in vivado\.log "\$top"_synth_util\.rpt "\$top"_util\.rpt "\$top"_route\.rpt "\$top"_drc\.rpt "\$top"_timing\.rpt/);
  assert.match(sh, /rm -rf "\$D\/\.Xil" "\$D"\/\*\.dcp/);
  assert.match(sh, /touch "\$W\/done"/);
});
