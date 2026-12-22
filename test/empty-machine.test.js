// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// An empty state diagram or ASM chart, a new one's (#7839): its module made all the same, the drawing being its base:
// "no states" a warning, not an error; its HDL (core/hdl-emit-fsm.js emptyMachine) the entity or module of its ports,
// the clock and the reset first, its outputs at their default values, no state register: in VHDL-93, VHDL-2008 and
// Verilog, compiled, elaborated and simulated; in a processor's node its C (compiled by the machine's C compiler on a
// stub of Arduino.h, where there is one) and its MicroPython, combinational code of its outputs' defaults; in a PIC24's
// node its C on the device's registers, built with the node's main.c by Silinx's XC16 as Build does, with no warning, and
// run on the emulated PIC24 (#7938). A chart with boxes but no state stays an error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { normalizeFsm, validateFsm, generateFsm, simulateFsm, encodedTable } from '../core/fsm.js';
import { normalizeModel, validate as validateAsm, generate as generateAsm } from '../core/asm.js';
import { viewHdl, drawingInLanguage } from '../core/view-hdl.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { drawingToReactive } from '../core/reactive-from.js';
import { generateUnit } from '../core/reactive-c.js';
import { generateMicroPython } from '../core/reactive-py.js';
import { prepareAsmSim } from '../core/asm-sim.js';
import { drawingC } from '../core/drawing-code.js';
import { openXc16Steps, runOpenXc16Steps, buildPic24Node } from '../core/xc16-open-build.js';
import { XC16_OPEN } from '../core/xc16-pin.js';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';

// the drawings as New Source makes them (core/new-source-text.js), and with ports (an input and two outputs, their defaults)
const fsm = (ports = false) => normalizeFsm({ name: 'det', lang: 'vhdl', ...(ports ? { inputs: [{ name: 'x', width: 1 }], outputs: [{ name: 'z', width: 1, default: '1' }, { name: 'q', width: 4, default: '5' }] } : {}) });
const asm = (ports = false) => normalizeModel({ name: 'ctl', lang: 'vhdl', ...(ports ? { inputs: [{ name: 'x', width: 1 }], outputs: [{ name: 'z', width: 1, default: '1' }, { name: 'q', width: 4, default: '5', registered: true }] } : {}) });
const DRAWINGS = [['fsm', fsm, 'det'], ['asm', asm, 'ctl']];
const diags = (d) => d.map((x) => [x.severity, x.message]);

test('#7839 an empty state diagram or ASM chart: "no states" a warning, the only one; a chart with boxes but no state an error', () => {
  assert.deepEqual(diags(validateFsm(fsm())), [['warning', 'The diagram has no states: double-click the drawing to add one']]);
  assert.deepEqual(diags(validateFsm(fsm(true))), [['warning', 'The diagram has no states: double-click the drawing to add one'],
    ['warning', "Output 'z' is never set: it always keeps its default value 1"], ['warning', "Output 'q' is never set: it always keeps its default value 5"]]);
  assert.deepEqual(diags(validateAsm(asm())), [['warning', 'The chart has no states']]);
  assert.deepEqual(diags(validateAsm(asm(true))), [['warning', 'The chart has no states']]);
  const boxes = normalizeModel({ name: 'ctl', inputs: [{ name: 'x', width: 1 }], nodes: [{ id: 'd1', type: 'decision', cond: 'x', x: 0, y: 0 }] });
  assert.deepEqual(diags(validateAsm(boxes)).filter(([s]) => s === 'error').slice(0, 2), [['error', 'The chart has no states'], ['error', 'No initial (reset) state selected']]);
  assert.throws(() => generateAsm(boxes, 'vhdl'), /has 3 error\(s\):\n  - The chart has no states\n  - No initial \(reset\) state selected\n/);
  // (its tables: none, said; its simulation: none, as before)
  assert.deepEqual(encodedTable(fsm(true)), { error: 'The diagram has no states: double-click the drawing to add one' });
  assert.deepEqual(prepareAsmSim(asm(true)), { errors: [{ severity: 'error', message: 'The chart has no state' }] });
});

test('#7839 the HDL of an empty drawing: its entity / module, its outputs at their defaults, exactly', () => {
  for (const [kind, make, name] of DRAWINGS) {
    const gen = (lang, ports) => (kind === 'fsm' ? generateFsm(make(ports), lang) : generateAsm(make(ports), lang)).code;
    const what = kind === 'fsm' ? `the state diagram ${name}.fsm.json` : `the ASM chart ${name}.asm.json`;
    const head = (c, e) => [c + '='.repeat(78), `${c} ${e}      : ${name}`, `${c} Description : finite state machine generated from ${what}`,
      `${c} Generator   : Silinx ${kind.toUpperCase()} editor (edit the ${kind === 'fsm' ? 'diagram' : 'chart'}, not this file).`, `${c} Clock       : clk (rising edge)`,
      `${c} Reset       : rst, active-high, asynchronous`, `${c} States      : none yet: the outputs at their default values`, c + '='.repeat(78), ''];
    assert.equal(gen('vhdl', false), [...head('--', 'Entity'), 'library ieee;', 'use ieee.std_logic_1164.all;', 'use ieee.numeric_std.all;', '',
      `entity ${name} is`, '    port (', '        clk : in  std_logic;', '        rst : in  std_logic', '    );', `end entity ${name};`, '',
      `architecture rtl of ${name} is`, 'begin', '', 'end architecture rtl;', ''].join('\n'), kind);
    assert.equal(gen('verilog', false), [...head('//', 'Module'), `module ${name} (`, '    input  wire clk,', '    input  wire rst', ');', '', 'endmodule', ''].join('\n'), kind);
    const vhdl = gen('vhdl', true), vlog = gen('verilog', true);
    assert.deepEqual(vhdl.split('\n').filter((l) => /^    [zq] <= /.test(l)), ["    z <= '1';", '    q <= "0101";'], kind);
    assert.deepEqual(vlog.split('\n').filter((l) => /^    assign /.test(l)), ["    assign z = 1'b1;", "    assign q = 4'd5;"], kind);
    assert.match(vlog, /^ {4}output wire {7}z,$/m);
  }
});

test('#7839 an empty drawing\'s HDL in VHDL-93, VHDL-2008 and Verilog (viewHdl, drawingInLanguage): compiled, elaborated with no diagnostic, simulated at its defaults', () => {
  for (const [kind, make, name] of DRAWINGS) {
    for (const ports of [false, true]) {
      const file = `src/${name}.${kind}.json`;
      const texts = {
        vhdl: viewHdl(file, JSON.stringify(make(ports))),
        'vhdl-2008': drawingInLanguage(file, JSON.stringify(make(ports)), 'vhdl-2008'),
        verilog: drawingInLanguage(file, JSON.stringify(make(ports)), 'verilog'),
      };
      assert.deepEqual([texts.vhdl.errors, texts['vhdl-2008'].errors, texts.verilog.errors], [[], [], []], `${kind}: no errors`);
      assert.deepEqual([texts.vhdl.module, texts['vhdl-2008'].module, texts.verilog.module], [name, name, name]);
      for (const [lang, r] of Object.entries(texts)) {
        const code = r.hdl ?? r.text, L = lang === 'verilog' ? 'verilog' : 'vhdl', p = `${name}.${L === 'vhdl' ? 'vhd' : 'v'}`;
        const lib = compile([{ path: p, lang: L, text: code }]);
        assert.deepEqual(lib.errors.map((e) => `${e.severity}: ${e.message}`), [], `${kind} ${lang} ${ports}: compiled`);
        const design = elaborate(lib, name);
        assert.deepEqual(design.diags.map((e) => `${e.severity}: ${e.message}`), [], `${kind} ${lang} ${ports}: elaborated`);
        const tb = ports
          ? ['module tb; reg clk = 0, rst = 1, x = 0; wire z; wire [3:0] q;', `  ${name} dut(.clk(clk), .rst(rst), .x(x), .z(z), .q(q));`, '  always #5 clk = ~clk;',
            '  initial begin #12 rst = 0; #3 $display("%b_%b", z, q); x = 1; @(posedge clk); #1 $display("%b_%b", z, q); $finish; end', 'endmodule']
          : ['module tb; reg clk = 0, rst = 1;', `  ${name} dut(.clk(clk), .rst(rst));`, '  always #5 clk = ~clk;', '  initial begin #20 $display("ran"); $finish; end', 'endmodule'];
        const s = simulate([{ path: p, lang: L, text: code }, { path: 'tb.v', text: tb.join('\n') }], 'tb', { until: 1e6 });
        assert.deepEqual(s.errors, [], `${kind} ${lang} ${ports}: simulated`);
        assert.deepEqual(s.sim.log.map((e) => String(e.text).trim()).filter((t) => /^(ran|[01x]+_[01x]+)$/.test(t)), ports ? ['1_0101', '1_0101'] : ['ran'], `${kind} ${lang} ${ports}`);
      }
    }
  }
  // (the reference simulation of the diagram the same: its outputs at their defaults)
  assert.deepEqual(simulateFsm(fsm(true), [{ x: 0n }, { x: 1n }]).map((r) => [r.outputs.z, r.outputs.q]), [[1n, 5n], [1n, 5n]]);
});

// the C compiler of this machine, if any (the unit's syntax and types checked, a stub of Arduino.h)
const CC = ['cc', 'gcc', 'clang'].find((c) => spawnSync(c, ['--version'], { encoding: 'utf8' }).status === 0);
const ARDUINO_H = ['#include <stdint.h>', '#define HIGH 1', '#define LOW 0', '#define INPUT 0', '#define OUTPUT 1',
  'int digitalRead(uint8_t pin);', 'void digitalWrite(uint8_t pin, uint8_t v);', 'void pinMode(uint8_t pin, uint8_t mode);', 'unsigned long millis(void);', ''].join('\n');

test('#7839 an empty drawing in a processor\'s node: its C (compiled with no warning) and its MicroPython, its outputs\' defaults', { skip: !CC && 'no C compiler here' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-empty-machine-'));
  try {
    fs.writeFileSync(path.join(dir, 'Arduino.h'), ARDUINO_H);
    for (const [kind, make, name] of DRAWINGS) {
      const r = drawingToReactive(kind, make(true), { source: `${name}.${kind}.json` });
      assert.equal(r.errors, undefined, kind);
      assert.deepEqual([r.model.states, r.model.initial, r.model.arms], [[], null, []], kind);
      const unit = generateUnit(r.model);
      assert.deepEqual(unit.warnings ?? [], [], `${kind}: no warnings`);
      // (the ASM chart's q registered: its reset value 5, kept)
      assert.match(unit.code, kind === 'fsm' ? /\n {2}z = 1;\n {2}q = 5;\n/ : /static void resetMachine\(void\) \{\n {2}q = 5;\n\}[\s\S]*\n {2}z = 1;\n/, kind);
      assert.match(unit.code, new RegExp(`^void ${name}_init\\(void\\) \\{$[\\s\\S]*^void ${name}_tick\\(void\\) \\{$`, 'm'));
      const c = path.join(dir, `${name}.c`);
      fs.writeFileSync(c, unit.code);
      const out = spawnSync(CC, ['-std=c99', '-Wall', '-Wextra', '-Werror', '-I', dir, '-c', c, '-o', path.join(dir, `${name}.o`)], { encoding: 'utf8' });
      assert.equal(out.status, 0, `${kind}: ${out.stderr}`);
      assert.equal(out.stderr, '', `${kind}: no compiler warning`);
      const py = generateMicroPython(r.model).code;
      assert.match(py, kind === 'fsm' ? /\n {4}z = 1\n {4}q = 5\n/ : /\n {4}q = 5\n[\s\S]*\n {4}z = 1\n/, kind);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#7938 an empty drawing in a PIC24\'s node: its C built with the node\'s main.c by Silinx\'s XC16, by Build\'s steps, with no warning; its outputs\' defaults on the emulated pins', { timeout: 300000 }, async () => {
  // (the package kept in the tests' shared folder, or downloaded once, as test/xc16-open.test.js's)
  process.env.SILINX_XC16_DIR ??= path.join(os.tmpdir(), 'silinx-xc16-tests', XC16_OPEN.version);
  const xc16 = await (await import('../server/xc16-open.js')).serverXc16();
  const run = async ({ files, id, mcpu, units }) => {
    const lines = [];
    const r = await runOpenXc16Steps(xc16, openXc16Steps({ id, mcpu, units }), files, { log: (l) => lines.push(l) });
    return { code: r.code, log: lines.join('\n'), out: r.out };
  };
  for (const [kind, make, name] of DRAWINGS) {
    for (const ports of [false, true]) {
      const what = `${kind}, ${ports ? 'with' : 'no'} ports`;
      const c = drawingC(`pic/${name}.${kind}.json`, JSON.stringify(make(ports)), { board: 'explorer-1632' });
      assert.deepEqual([c.errors, c.warnings], [[], []], what);
      const files = { [c.target]: c.text,
        'pic/main.c': `#include <xc.h>\n#pragma config JTAGEN = OFF\nvoid ${name}_init(void);\nvoid ${name}_tick(void);\nint main(void) {\n  ${name}_init();\n  for (;;) ${name}_tick();\n}\n` };
      const node = { id: 'pic', board: 'explorer-1632', firmware: 'pic/build/pic.hex' };
      const units = Object.keys(files).sort();
      const r = await buildPic24Node(run, node, { device: { mcpu: '24FJ1024GB610' }, sources: units, units, hex: node.firmware }, async (f) => files[f]);
      assert.equal(r.ok, true, `${what}: ${r.lines.join('\n')}`);
      assert.deepEqual([r.errors, r.warnings, r.lines.filter((l) => /^(ERROR|WARNING)/.test(l))], [0, 0, []], `${what}: no warning`);
      if (!ports) continue;
      // (z = 1 on RA0, q = 5 on RA1 to RA4: LATA)
      assert.deepEqual([c.pins.z, c.pins.q], [['RA0'], ['RA1', 'RA2', 'RA3', 'RA4']], what);
      const pic = new Pic24Node({ hex: r.hex });
      pic.run(1e9);
      assert.equal(pic.mcu.get(0x0666) & 0x1f, 0b01011, `${what}: its outputs' defaults`);
    }
  }
});
