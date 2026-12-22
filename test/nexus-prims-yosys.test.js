// The Lattice Nexus primitives' models (#9212) against Yosys: each cell of its simulation library (techlibs/lattice/
// cells_sim_nexus.v: the logic, the flip-flops, the multipliers) made plain Verilog by Yosys itself and run beside Silinx's model
// on the same random inputs. The block RAMs, black boxes there: test/nexus-ram-yosys.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEXUS_SOURCE } from '../packages/silinx-hdl/src/nexus-prims.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { run } from './nexus-prims-lib.mjs';

const text = (x) => (typeof x === 'string' ? x : new TextDecoder().decode(x));
// a cell's instance: its parameters, its inputs and outputs ("A:18"), its clock and its asynchronous resets
const inst = (cell, params, ins, outs, name) => `${cell} #(${Object.entries(params).map(([k, v]) => `.${k}("${v}")`).join(', ')}) ${name} (${[...ins, ...outs].map((p) => `.${p.split(':')[0]}(${p.split(':')[0]})`).join(', ')});`;
const decl = (dir, p) => { const [n, w = 1] = p.split(':'); return `${dir} ${w > 1 ? `[${w - 1}:0] ` : ''}${n}`; };

/** The variants of cells ({ cell, params, ins, outs, clk }), Yosys's own model of each beside Silinx's: never another output. */
async function against(variants, cycles = 400) {
  const wrap = variants.map((v, k) => `module ref_${k}(${[...v.ins.map((p) => decl('input', p)), ...v.outs.map((p) => decl('output', p))].join(', ')});\n  ${inst(v.cell, v.params, v.ins, v.outs, 'u')}\nendmodule`).join('\n');
  // (each wrapper a top of its own, flattened: its cell's behaviour in plain Verilog)
  const script = ['read_verilog wrap.v', 'read_verilog +/lattice/cells_sim_nexus.v', 'hierarchy', 'proc', 'flatten', 'opt_clean', 'select ref_*', 'write_verilog -noattr -selected ref.v'].join('; ');
  const out = await yosysNode(['-q', '-p', script], { 'wrap.v': wrap });
  const ref = text(out['ref.v']);
  const tbs = variants.map((v, k) => {
    const free = v.ins.filter((p) => p !== v.clk), names = free.map((p) => p.split(':')[0]);
    const isRst = (n) => /^(RST|CD$|PD$)/.test(n), isCe = (n) => /^(CE[A-Z0-9]|SP$|WRE$)/.test(n);
    // (the resets one time in eight, the enables seven, the rest any value)
    const rnd = free.map((p) => { const [n, w = 1] = p.split(':'); return `${n} = ${isRst(n) ? '($random(seed) & 7) == 0' : isCe(n) ? '($random(seed) & 7) != 0' : w > 1 ? `{${Array.from({ length: Math.ceil(w / 32) }, () => '$random(seed)').join(', ')}}` : '$random(seed)'};`; }).join(' ');
    const q = v.outs.map((p) => p.split(':')[0]), cmp = q.map((n) => `${n} !== r_${n}`).join(' || ');
    return `module tb_${k};
  ${v.ins.map((p) => `${decl('reg', p)} = 0;`).join(' ')} ${v.outs.map((p) => `${decl('wire', p)}; ${decl('wire', p.replace(/^/, 'r_'))};`).join(' ')}
  integer seed = ${k + 1}, n, bad = 0;
  ${inst(v.cell, v.params, v.ins, v.outs, 'u')}
  ref_${k} r (${[...v.ins.map((p) => p.split(':')[0]).map((n) => `.${n}(${n})`), ...q.map((n) => `.${n}(r_${n})`)].join(', ')});
  task check; if (${cmp}) begin bad = bad + 1; if (bad < 4) $display("ERROR ${v.cell} ${Object.entries(v.params).map(([a, b]) => `${a}=${b}`).join(' ')} at %0t: ${q.map((n) => `${n} %h, expected %h`).join(', ')}", $time, ${q.map((n) => `${n}, r_${n}`).join(', ')}); end endtask
  initial begin
    #5 check;
    for (n = 0; n < ${cycles}; n = n + 1) begin ${rnd} #5 check; ${v.clk ? `${v.clk} = 1; #5 check; ${v.clk} = 0; #5 check;` : ''} end
    $display("done %0d", bad); $finish;
  end
endmodule`;
  });
  for (const [k, v] of variants.entries()) {
    const label = `${v.cell} ${JSON.stringify(v.params)}`;
    assert.deepEqual(run([NEXUS_SOURCE, { path: 'ref.v', lang: 'verilog', text: ref }, { path: 'tb.v', lang: 'verilog', text: `\`timescale 1ns / 1ps\n${tbs[k]}` }], `tb_${k}`), ['done 0'], label);
  }
}

const nibs = (i) => ['A', 'B', 'C', 'D'].map((p) => `${p}${i}`);

test('LUT4, WIDEFN9, CCU2, INV and the flip-flops as Yosys\'s simulation library', { timeout: 600000 }, async () => {
  await against([
    ...['0x96AA', '0x1234', '0xfe01'].map((INIT) => ({ cell: 'LUT4', params: { INIT }, ins: ['A', 'B', 'C', 'D'], outs: ['Z'] })),
    { cell: 'WIDEFN9', params: { INIT0: '0x5A3C', INIT1: '0xC0DE' }, ins: [...nibs(0), ...nibs(1), 'SEL'], outs: ['Z'] },
    ...['YES', 'NO'].flatMap((INJECT) => [['0x96AA', '0x96AA'], ['0x35AC', '0x7E81']].map(([INIT0, INIT1]) => ({ cell: 'CCU2', params: { INJECT, INIT0, INIT1 }, ins: ['CIN', ...nibs(0), ...nibs(1)], outs: ['S0', 'S1', 'COUT'] }))),
    ...[['BX', 'PD'], ['DX', 'CD'], ['IX', 'CD'], ['JX', 'PD']].map(([k, pin]) => ({ cell: `FD1P3${k}`, params: { GSR: 'DISABLED' }, ins: ['D', 'CK', 'SP', pin], outs: ['Q'], clk: 'CK' })),
  ]);
});

const mult = (cell, a, b, pre) => (regs, RESETMODE) => ({ cell,
  params: { REGINPUTA: regs[0], REGINPUTB: regs[1], ...(pre ? { REGINPUTC: regs[1] } : {}), REGOUTPUT: regs[2], RESETMODE },
  ins: ['CLK', `A:${a}`, `B:${b}`, ...(pre ? [`C:${b}`, 'SIGNEDC', 'CEC', 'RSTC'] : []), 'SIGNEDA', 'SIGNEDB', 'CEA', 'CEB', 'CEOUT', 'RSTA', 'RSTB', 'RSTOUT'], outs: [`Z:${a + b}`], clk: 'CLK' });
const [R, B] = ['REGISTER', 'BYPASS'];

test('MULT9X9, MULT18X18, MULT18X36, MULT36X36 and the pre-adders as Yosys\'s simulation library: signed and not, their registers, resets and enables', { timeout: 600000 }, async () => {
  const cells = [mult('MULT9X9', 9, 9), mult('MULT18X18', 18, 18), mult('MULT18X36', 18, 36), mult('MULT36X36', 36, 36), mult('MULTPREADD9X9', 9, 9, true), mult('MULTPREADD18X18', 18, 18, true)];
  await against(cells.flatMap((m) => [m([B, B, B], 'SYNC'), m([R, R, R], 'SYNC'), m([R, B, R], 'ASYNC')]), 200);
});

test('MULTADDSUB18X18, MULTADDSUB36X36 and MULTADDSUB9X9WIDE as Yosys\'s simulation library: the accumulator, its loads, carries and subtractions', { timeout: 600000 }, async () => {
  const acc = (cell, w) => (all, over, RESETMODE) => ({ cell,
    params: { ...Object.fromEntries(['REGINPUTA', 'REGINPUTB', 'REGINPUTC', 'REGADDSUB', 'REGLOADC', 'REGLOADC2', 'REGCIN', 'REGPIPELINE'].map((k) => [k, all])), REGOUTPUT: R, ...over, RESETMODE },
    ins: ['CLK', `A:${w}`, `B:${w}`, `C:${3 * w}`, 'SIGNED', 'LOADC', 'ADDSUB', 'CIN', ...['A', 'B', 'C', 'PIPE', 'CTRL', 'CIN', 'OUT'].flatMap((x) => [`CE${x}`, `RST${x}`])], outs: [`Z:${3 * w}`], clk: 'CLK' });
  const wide = (all, over, RESETMODE) => ({ cell: 'MULTADDSUB9X9WIDE',
    params: { ...Object.fromEntries(['REGINPUTAB0', 'REGINPUTAB1', 'REGINPUTAB2', 'REGINPUTAB3', 'REGINPUTC', 'REGADDSUB', 'REGLOADC', 'REGLOADC2', 'REGPIPELINE'].map((k) => [k, all])), REGOUTPUT: R, ...over, RESETMODE },
    ins: ['CLK', ...[0, 1, 2, 3].flatMap((i) => [`A${i}:9`, `B${i}:9`]), 'C:54', 'SIGNED', 'LOADC', 'ADDSUB:4', ...['A0A1', 'A2A3', 'B0B1', 'B2B3', 'C', 'CTRL', 'PIPE', 'OUT'].flatMap((x) => [`CE${x}`, `RST${x}`])], outs: ['Z:54'], clk: 'CLK' });
  await against([acc('MULTADDSUB18X18', 18), acc('MULTADDSUB36X36', 36), wide].flatMap((m) => [m(B, {}, 'SYNC'), m(R, {}, 'SYNC'), m(R, { REGPIPELINE: B, REGADDSUB: B }, 'ASYNC'), m(B, { REGLOADC2: R, REGINPUTC: R }, 'ASYNC')]), 200);
});
