// packages/silinx-fpga/src/fpga/timing-paths.js (#3178): the slowest paths of the timing analysis (timing.js
// analyze().paths), stage by stage, back to their source lines through Yosys's netlist and the synthesis Verilog; the
// open flow's open/paths.json on blinky (VHDL) and pong (Verilog), checked against the timing report's critical path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEED_4, timingGraph } from '../packages/silinx-fpga/src/fpga/timing.js';
import { S6_CLOCK_PIN, arcsS6 } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { S6_SPEED_3 } from '../packages/silinx-fpga/src/fpga/s6/timing-model.js';
import { synBlocks, cellSources, stageCells, timingPaths, pathsText, pathHighlight, betweenPaths, keptPairs, PAIRS } from '../packages/silinx-fpga/src/fpga/timing-paths.js';
import { PATHS } from '../packages/silinx-fpga/src/open-flow-reports.js';
import { flow } from './timesim-lib.mjs';
import { example, exampleUcf } from './examples-lib.mjs';

const SYN = [
  'module t (input wire clk);',
  '  logic [3:0] q = 4\'h0;',
  '  function automatic [3:0] inc(input [3:0] v);',
  '    inc = v + 4\'h1;',
  '  endfunction',
  '  function automatic [3:0] inc2(input [3:0] v);',
  '    inc2 = inc(inc(v));',
  '  endfunction',
  '  // process_12 (src/t.vhd:12)',
  '  always @(posedge clk) begin',
  '    q <= inc2(q);',
  '  end',
  '  // assign_20 (src/t.vhd:20)',
  '  always @* begin',
  '    \\u.y  = q[0] == 1\'h1;',
  '  end',
  'endmodule',
].join('\n');

test('synBlocks: each block from its `// name (file:line)` line, what it assigns and calls; the functions', () => {
  const b = synBlocks(SYN);
  assert.deepEqual(b.map(x => [x.from, x.to, x.file, x.line, x.name, [...x.writes]]), [
    [10, 12, 'src/t.vhd', 12, 'process_12', ['q']],
    [14, 16, 'src/t.vhd', 20, 'assign_20', ['u.y']],
  ]);
  assert.ok(b[0].calls.has('inc2') && !b[1].calls.has('inc2'));
  assert.deepEqual(b.funcs.map(f => [f.from, f.to, f.name, [...f.calls]]), [[3, 5, 'inc', []], [6, 8, 'inc2', ['inc']]]);
  assert.deepEqual([...synBlocks('')], []);
});

test('#3271 synBlocks: an assignment\'s target found as before, and in linear time on a long line (CodeQL js/polynomial-redos)', () => {
  const OLD = /^\s*(?:assign\s+)?(\\\S+|[A-Za-z_][\w$]*)\s*(?:\[[^\]]*\]\s*)*<?=(?!=)/;
  const lines = ['    q <= 1;', '    \\u.y  = 1;', '    \\u.y [3] <= 1;', '    x[3][1:0] = 2;', '    assign y = 0;', '    \\a.b  [0]  <= 1;', '    q == 1;',
    '    \\a$b = 1;', '    if (x) q <= 1;', '    \\p[1] = 2;', '    \\x[3]<= 1;', '    r<=1;', '    \\'];
  const writes = l => [...synBlocks(['  // b (f.v:1)', l, 'endmodule'].join('\n'))[0].writes];
  // the old RegExp's target, but for an escaped name with no space after it (not Verilog: Yosys ends it with one)
  for (const l of lines) assert.deepEqual(writes(l), l === '    \\x[3]<= 1;' ? [] : [OLD.exec(l)?.[1].replace(/^\\/, '')].filter(Boolean), l);
  for (const l of [`\\A[${'!['.repeat(50000)}`, `\\x${'[]'.repeat(50000)}`, `A[]${'[[]'.repeat(50000)}`]) {
    const t0 = performance.now();
    assert.deepEqual(writes(l), []);
    assert.ok(performance.now() - t0 < 500, `${l.slice(0, 10)}…: ${performance.now() - t0} ms`);
  }
});

test('#3278 cellSources: a top whose name has a RegExp\'s characters, its synthesis file\'s lines matched as they are', () => {
  const syn = SYN.replace('module t ', 'module \\t+ ');
  const netlist = { modules: { 't+': { cells: { r: { attributes: { src: 't+_syn.v:10.3-12.6' }, connections: {}, port_directions: {} },
    s: { attributes: { src: 'tt_syn.v:10.3-12.6' }, connections: {}, port_directions: {} } }, netnames: {} } } };
  const of = cellSources(netlist, syn, 't+');
  assert.deepEqual(of('r').map(x => `${x.file}:${x.line} ${x.block}`), ['src/t.vhd:12 process_12']);
  assert.deepEqual(of('s'), [], 'another file');
});

test('cellSources: a cell\'s own src (in a function: its callers), the named signals on its outputs, the cells it feeds; none', () => {
  const cell = (src, conns, dirs) => ({ attributes: src ? { src } : {}, connections: conns, port_directions: dirs });
  const netlist = { modules: { t: {
    attributes: { top: '1' },
    cells: {
      '$auto$ff.cc:337:slice$1': cell('t_syn.v:10.3-12.6|/share/xilinx/ff_map.v:68.41-68.95', { D: [5], Q: [2] }, { D: 'input', Q: 'output' }),
      '$add$t_syn.v:4$2': cell('t_syn.v:4.10-4.20', { A: [2], Y: [3] }, { A: 'input', Y: 'output' }),
      '$abc$9$lut$o1': cell('/share/xilinx/lut_map.v:47.26-48.41', { I0: [2], O: [6] }, { I0: 'input', O: 'output' }),
      '$abc$9$lut$o2': cell('/share/xilinx/lut_map.v:47.26-48.41', { I0: [6], O: [5] }, { I0: 'input', O: 'output' }),
      'ram.0.0': cell('/share/xilinx/brams_map.v:1.1-2.2', { DO: [7] }, { DO: 'output' }),
      lonely: cell(null, { O: [9] }, { O: 'output' }),
    },
    netnames: { q: { bits: [2, 2, 2, 2], attributes: {} }, 'u.y': { bits: [7], attributes: {} }, '$abc$x': { bits: [6], attributes: {} }, hidden: { hide_name: 1, bits: [9] } },
  } } };
  const of = cellSources(netlist, SYN, 't');
  const at = n => of(n).map(x => `${x.file}:${x.line} ${x.block}`);
  assert.deepEqual(at('$auto$ff.cc_337_slice$1'), ['src/t.vhd:12 process_12'], 'its own src, the XDL\'s name');
  assert.deepEqual(at('$add$t_syn.v_4$2'), ['src/t.vhd:12 process_12'], 'in inc, called by inc2, called by process_12');
  assert.deepEqual(at('ram.0.0.RAMB16'), ['src/t.vhd:20 assign_20'], 'a block RAM\'s part: the block assigning u.y, on its output');
  assert.deepEqual(at('$abc$9$lut$o1'), ['src/t.vhd:12 process_12'], 'abc\'s LUT: the flip-flop two levels on');
  assert.deepEqual(at('lonely'), [], 'nothing named on its output, nothing fed');
  assert.deepEqual(at('nowhere'), []);
  assert.deepEqual(cellSources(null, SYN, 't')('x'), []);
  // the named signals a cell drives (#3178's drawings): a register's, none of Yosys's own names, a block RAM's part's
  assert.deepEqual(of.signals('$auto$ff.cc_337_slice$1'), ['q']);
  assert.deepEqual(of.signals('$abc$9$lut$o1'), []);
  assert.deepEqual(of.signals('ram.0.0.RAMB16'), ['u.y']);
  assert.deepEqual([of.signals('lonely'), of.signals('nowhere'), cellSources(null, SYN, 't').signals('x')], [[], [], []]);
});

test('timingPaths: each stage\'s signals, its cells\': a clock-to-out\'s flip-flop\'s, a logic stage\'s LUT\'s (not the flip-flop beside it), a setup\'s both', () => {
  const cell = (conns, dirs) => ({ attributes: {}, connections: conns, port_directions: dirs });
  const netlist = { modules: { t: { attributes: { top: '1' }, cells: {
    ffa: cell({ D: [3], Q: [1] }, { D: 'input', Q: 'output' }), lutb: cell({ I0: [1], O: [2] }, { I0: 'input', O: 'output' }),
    ffb: cell({ D: [2], Q: [3] }, { D: 'input', Q: 'output' }) },
  netnames: { 'u.a': { bits: [1] }, 'u.b_next': { bits: [2] }, 'u.b': { bits: [3] } } } } };
  const cfg = s => s.split(' ').map(x => { const [attr, name, value] = x.split(':'); return { attr, name, value }; });
  const design = { insts: [{ name: 'sa', site: 'S0', cfg: cfg('FFX:ffa:#FF') }, { name: 'sb', site: 'S1', cfg: cfg('F:lutb:#LUT FFX:ffb:#FF') }],
    nets: [{ name: 'u/a', inpins: [{ inst: 'sb', pin: 'F1' }] }] };
  const path = [{ kind: 'clock-to-out', inst: 'sa', pin: 'XQ', delay: 1, arrival: 1 }, { kind: 'net', inst: 'sb', pin: 'F1', delay: 1, arrival: 2 },
    { kind: 'logic', inst: 'sb', pin: 'X', delay: 1, arrival: 3 }, { kind: 'setup', inst: 'sb', pin: 'F1', delay: 0.5, arrival: 3.5 }];
  const sta = { paths: () => [{ clock: 'clk', delay: 3.5, period: 3.5, half: false, path }] };
  const r = timingPaths(sta, design, { netlist, top: 't' });
  assert.deepEqual(r.paths[0].stages.map(s => [s.kind, s.signals]), [['clock-to-out', ['u.a']], ['net', []], ['logic', ['u.b_next']], ['setup', ['u.b_next', 'u.b']]]);
});

test('stageCells: the cells of the pin\'s lane (the Spartan-3E\'s F / X and G / Y, the Spartan-6\'s A … D), else all; an instance that is its cell', () => {
  const cfg = s => s.split(' ').map(x => { const [attr, name, value] = x.split(':'); return { attr, name, value }; });
  const s3e = { name: 's', cfg: cfg('F:lf:#LUT G:lg:#LUT FFX:fx:#FF FFY:fy:#FF XORF:xf: CYINIT::CIN') };
  assert.deepEqual(stageCells(s3e, 'F4'), ['lf', 'fx', 'xf']);
  assert.deepEqual(stageCells(s3e, 'YQ'), ['lg', 'fy']);
  assert.deepEqual(stageCells(s3e, 'COUT'), ['lf', 'lg', 'fx', 'fy', 'xf'], 'no lane: the slice\'s');
  const s6 = { name: 's6', cfg: cfg('A6LUT:la:#LUT B6LUT:lb:#LUT AFF:fa:#FF BFF:fb:#FF') };
  assert.deepEqual(stageCells(s6, 'A3'), ['la', 'fa']);
  assert.deepEqual(stageCells(s6, 'BQ'), ['lb', 'fb']);
  assert.deepEqual(stageCells(s6, 'C'), ['la', 'lb', 'fa', 'fb'], 'no cell in its lane: the slice\'s');
  assert.deepEqual(stageCells({ name: '$mul$t_syn.v_60$98', cfg: [] }, 'P18'), ['$mul$t_syn.v_60$98']);
  assert.deepEqual(stageCells(undefined, 'X'), []);
});

test('#10364 stageCells through a Spartan-3E slice\'s wide multiplexers: the LUT the path enters the F5 by and the multiplexer, not the F LUT of X\'s lane; a setup\'s register is FFX, FFY when the G LUT feeds it', () => {
  const cfg = s => s.split(' ').map(x => { const [attr, name, value] = x.split(':'); return { attr, name, value }; });
  const slice = more => ({ name: 's', cfg: cfg(`F:f0:#LUT G:g0:#LUT F5MUX:m5: BXINV::BX ${more}`) });
  const x = slice('FXMUX::F5 FFY:fy:#FF DYMUX::0');
  assert.deepEqual([stageCells(x, 'X', 'G2'), stageCells(x, 'X', 'F4'), stageCells(x, 'X', 'BX')], [['g0', 'm5'], ['f0', 'm5'], ['m5']]);
  assert.deepEqual([stageCells(x, 'F5', 'G1'), stageCells(slice('F5USED::0'), 'F5', 'F1')], [['g0', 'm5'], ['f0', 'm5']], 'out by F5 to the next multiplexer');
  const d = slice('FXMUX::F5 FFX:fx:#FF DXMUX::1 FFY:fy:#FF DYMUX::0');
  assert.deepEqual([stageCells(d, 'G3'), stageCells(d, 'F3'), stageCells(d, 'BX')], [['g0', 'm5', 'fx'], ['f0', 'm5', 'fx'], ['m5', 'fx']]);
  assert.deepEqual(stageCells(slice('FXMUX::F5 FFX:fx:#FF DXMUX::1 GYMUX::G FFY:fy:#FF DYMUX::1'), 'G3'), ['g0', 'm5', 'fx', 'fy']);
  // the F6 multiplexer above it: no LUT of its slice is on the way
  const w = { name: 's', cfg: cfg('F:f0:#LUT G:g0:#LUT F5MUX:m5: F5USED::0 F6MUX:m6: BYINV::BY GYMUX::FX FFY:fy:#FF DYMUX::1') };
  assert.deepEqual([stageCells(w, 'Y', 'FXINA'), stageCells(w, 'FX', 'FXINB'), stageCells(w, 'Y', 'BY'), stageCells(w, 'FXINB'), stageCells(w, 'F5', 'F1')], [['m6'], ['m6'], ['m6'], ['m6', 'fy'], ['f0', 'm5']]);
  // the others as before: a register's output, its bypass, a setup into the other half's, a LUT that leaves by Y, no way in given
  assert.deepEqual([stageCells(x, 'YQ'), stageCells(x, 'BY'), stageCells(x, 'G2'), stageCells(x, 'Y', 'G2'), stageCells(x, 'X')], [['g0', 'fy'], ['g0', 'fy'], ['g0', 'fy'], ['g0', 'fy'], ['f0']]);
  assert.deepEqual(stageCells(slice('FXMUX::F5 FFX:fx:#FF DXMUX::0'), 'BX'), ['f0', 'fx']);
  assert.deepEqual(stageCells({ name: 's', cfg: cfg('F:f0:#LUT G:g0:#LUT FXMUX::F') }, 'X', 'F2'), ['f0']);
});

test('#10364 timingPaths through an F5 multiplexer: its F LUT a constant the flow made, in no netlist, the stage has the G LUT\'s source and the multiplexer\'s signal; the register of a setup by G, in the paths and between registers', () => {
  const cell = (conns, dirs, src) => ({ attributes: src ? { src } : {}, connections: conns, port_directions: dirs });
  const netlist = { modules: { t: { attributes: { top: '1' }, cells: {
    ffa: cell({ D: [9], Q: [1] }, { D: 'input', Q: 'output' }), lut0: cell({ I0: [1], O: [2] }, { I0: 'input', O: 'output' }, 't_syn.v:10.3-12.6'),
    m5: cell({ I0: [2], S: [8], O: [3] }, { I0: 'input', S: 'input', O: 'output' }), ffb: cell({ D: [3], Q: [4] }, { D: 'input', Q: 'output' }),
    ffc: cell({ D: [9], Q: [5] }, { D: 'input', Q: 'output' }) },
  netnames: { 'u.a': { bits: [1] }, 'u.sel': { bits: [3] }, 'u.b': { bits: [4] }, 'u.c': { bits: [5] } } } } };
  const cfg = s => s.split(' ').map(x => { const [attr, name, value] = x.split(':'); return { attr, name, value }; });
  const design = { insts: [{ name: 'sa', site: 'S0', cfg: cfg('FFX:ffa:#FF') },
    { name: 'sm', site: 'S1', cfg: cfg('F:m5$I1:#LUT G:lut0:#LUT F5MUX:m5: FXMUX::F5 FFX:ffb:#FF DXMUX::1 FFY:ffc:#FF DYMUX::0') }], nets: [] };
  const out = { kind: 'clock-to-out', inst: 'sa', pin: 'XQ', delay: 1, arrival: 1 }, net = { kind: 'net', inst: 'sm', pin: 'G2', delay: 1, arrival: 2 };
  const logic = { clock: 'clk', delay: 3, period: 3, half: false, path: [out, net, { kind: 'logic', inst: 'sm', pin: 'X', delay: 1, arrival: 3 }] };
  const setup = { clock: 'clk', delay: 2.5, period: 2.5, half: false, path: [out, net, { kind: 'setup', inst: 'sm', pin: 'G2', delay: 0.5, arrival: 2.5 }] };
  const r = timingPaths({ paths: () => [logic, setup] }, design, { netlist, synText: SYN, top: 't' });
  const last = r.paths.map(p => p.stages.at(-1));
  assert.deepEqual(last.map(s => s.sources.map(x => `${x.file}:${x.line}`)), [['src/t.vhd:12'], ['src/t.vhd:12']]);
  assert.deepEqual(last.map(s => s.signals), [['u.sel'], ['u.sel', 'u.b']]);
  const b = timingPaths({ paths: () => [setup], pins: () => ({ starts: [{ inst: 'sa', pin: 'XQ' }] }) }, design, { netlist, top: 't', between: true });
  assert.deepEqual(b.pairs.map(p => [p.from, p.to]), [['u.a', 'u.b']], 'not u.c, the register beside the G LUT');
});

// two slices of a counter (SLICELs): sa's register into sb's F1 and, by the carry, into sc; each half's sum into its own flip-flop
function carryDesign() {
  const cfg = s => s.split(' ').map(x => { const [attr, name, value] = x.split(':'); return { attr, name, value }; });
  const sum = n => cfg(`F:f${n}:#LUT G:g${n}:#LUT CYMUXF:cf${n}: CYMUXG:cg${n}: XORF:xf${n}: XORG:xg${n}: CYINIT::CIN CY0F::0 CY0G::0 FXMUX::FXOR GYMUX::GXOR FFX:x${n}:#FF DXMUX::1 FFY:y${n}:#FF DYMUX::1`);
  const insts = [['sa', 'SLICE_X1Y0', cfg('FFX:a:#FF DXMUX::0')], ['sb', 'SLICE_X3Y0', sum(1)], ['sc', 'SLICE_X3Y1', sum(2)]].map(([name, site, c]) => ({ name, type: 'SLICEL', site, placed: true, cfg: c }));
  const at = s => { const [inst, pin] = s.split('.'); return { inst, pin }; };
  const nets = [['clk', 'g.O', 'sa.CLK sb.CLK sc.CLK'], ['q', 'sa.XQ', 'sb.F1'], ['co', 'sb.COUT', 'sc.CIN']].map(([name, o, i]) => ({ name, outpins: [at(o)], inpins: i.split(' ').map(at) }));
  const cells = Object.fromEntries(['a', 'x1', 'y1', 'x2', 'y2'].map((n, i) => [n, { attributes: {}, connections: { Q: [i + 1] }, port_directions: { Q: 'output' } }]));
  const netnames = Object.fromEntries([['a', 1], ['lo', 2], ['hi', 3], ['lo2', 4], ['hi2', 5]].map(([n, b]) => [n, { bits: [b] }]));
  return { design: { insts, nets }, netlist: { modules: { t: { attributes: { top: '1' }, cells, netnames } } } };
}

test('#10426 a register at the end of a carry chain: a setup by an F pin through the carry and the G XOR ends in FFY, by CIN in each half\'s own; each register\'s pair with its own path', () => {
  const { design, netlist } = carryDesign(), tg = timingGraph(design, SPEED_4), r = tg.analyze(tg.conns.map(() => 1)), S = SPEED_4.slice;
  const t = timingPaths(r, design, { netlist, top: 't', between: true });
  const base = S.TckoX[0] + 1 + S.Tdxck[0], cin = S.TckoX[0] + 1 + S.Topcyf[0] + 1 + S.Tdxck[0];
  const want = { 'a > lo': base + S.Topx[0], 'a > hi': base + S.Topy[0], 'a > lo2': cin + S.Tcinx[0], 'a > hi2': cin + S.Tciny[0] };
  assert.deepEqual(Object.fromEntries(t.pairs.map(p => [`${p.from} > ${p.to}`, p.delay])), Object.fromEntries(Object.entries(want).map(([k, v]) => [k, +v.toFixed(3)]).sort()));
  assert.deepEqual(t.points, ['a', 'hi', 'hi2', 'lo', 'lo2'], 'none by its slice\'s name');
  // the slowest paths: one into each pin, as before; its setup's signal the register it ends in, not the other half's
  assert.deepEqual(t.paths.map(p => [p.stages.at(-1).pin, p.stages.at(-1).signals]), [['CIN', ['hi2']], ['F1', ['hi']]]);
  // FFX not used: FFY by its signal's name, where the slice's was given
  const sb = design.insts[1];
  sb.cfg = sb.cfg.filter(c => !/^(FFX|DXMUX)$/.test(c.attr));
  const alone = timingGraph(design, SPEED_4);
  assert.deepEqual(timingPaths(alone.analyze(alone.conns.map(() => 1)), design, { netlist, top: 't', between: true }).points, ['a', 'hi', 'hi2', 'lo2']);
});

test('#10426 stageCells of a setup whose flip-flop is known: the F stage\'s carry and the G XOR into FFY, the F XOR into FFX; of the wide multiplexers\' two registers the one it ends in', () => {
  const sb = carryDesign().design.insts[1];
  assert.deepEqual([stageCells(sb, 'F1', 'F1', 'FFY'), stageCells(sb, 'BX', 'BX', 'FFY'), stageCells(sb, 'CIN', 'CIN', 'FFY'), stageCells(sb, 'CIN', 'CIN', 'FFX')],
    [['f1', 'cf1', 'xg1', 'y1'], ['cf1', 'xg1', 'y1'], ['cf1', 'xg1', 'y1'], ['xf1', 'x1']]);
  assert.deepEqual([stageCells(sb, 'F1', 'F1', 'FFX'), stageCells(sb, 'G1', 'G1', 'FFY')], [stageCells(sb, 'F1'), stageCells(sb, 'G1')], 'in the pin\'s own half: as before');
  const wide = { name: 's', cfg: 'F:f0:#LUT G:g0:#LUT F5MUX:m5: FXMUX::F5 FFX:fx:#FF DXMUX::1 GYMUX::G FFY:fy:#FF DYMUX::1'.split(' ').map(x => { const [attr, name, value] = x.split(':'); return { attr, name, value }; }) };
  assert.deepEqual([stageCells(wide, 'G3', 'G3', 'FFX'), stageCells(wide, 'G3', 'G3', 'FFY'), stageCells(wide, 'G3')], [['g0', 'm5', 'fx'], ['g0', 'fy'], ['g0', 'm5', 'fx', 'fy']]);
});

test('#10364 cellSources: a LUT\'s block found up to twelve cells on; past the fourth, not through a register', () => {
  const chain = (n, type = () => 'LUT4') => {
    const cells = {};
    for (let i = 0; i < n; i++) cells[`l${i}`] = { type: type(i), attributes: {}, connections: { I: [10 + i], O: [11 + i] }, port_directions: { I: 'input', O: 'output' } };
    cells.end = { type: 'FDRE', attributes: { src: 't_syn.v:10.3-12.6' }, connections: { D: [10 + n], Q: [2] }, port_directions: { D: 'input', Q: 'output' } };
    return cellSources({ modules: { t: { attributes: { top: '1' }, cells, netnames: {} } } }, SYN, 't')('l0').length;
  };
  assert.deepEqual([1, 4, 5, 12, 13].map(n => chain(n)), [1, 1, 1, 1, 0]);
  for (const ff of ['FDRE', 'SB_DFFSR', 'TRELLIS_FF', 'DFFR', 'CC_DFF', 'RAMB16BWER']) assert.deepEqual([6, 3].map(n => chain(n, i => (i === 1 ? ff : 'LUT4'))), [0, 1], ff);
});

// a -> b -> c on one clock, a -> d into a falling-edge flip-flop (half a period), on a family's arcs (the Spartan-6's way)
function smallGraph() {
  const inst = name => ({ name, type: 'X', site: `S_${name}`, placed: true, cfg: name === 'd' ? [{ attr: 'CLKINV', name: '', value: 'CLK_B' }] : [] });
  const design = { insts: ['a', 'b', 'c', 'd'].map(inst), nets: [
    { name: 'clk', outpins: [{ inst: 'g', pin: 'O' }], inpins: ['a', 'b', 'c', 'd'].map(i => ({ inst: i, pin: 'CLK' })) },
    { name: 'n1', outpins: [{ inst: 'a', pin: 'Q' }], inpins: [{ inst: 'b', pin: 'D' }, { inst: 'd', pin: 'D' }] },
    { name: 'n2', outpins: [{ inst: 'b', pin: 'Q' }], inpins: [{ inst: 'c', pin: 'D' }] }] };
  const arcs = () => ({ comb: [], setup: [['D', 0.3]], clkToOut: [['Q', 1]], input: [], output: [], clock: true });
  return { design, tg: timingGraph(design, { clock: { minScale: 1, hold: 0 } }, { arcs }) };
}

test('analyze().paths: the worst path into each end, slowest first (a path between the clock\'s edges counted twice); n of them', () => {
  const { tg } = smallGraph();
  const conn = new Map(tg.conns.map((c, i) => [`${c.net}>${c.toPin.inst}`, i]));
  const delays = new Array(tg.conns.length);
  delays[conn.get('n1>b')] = 0.5; delays[conn.get('n1>d')] = 0.4; delays[conn.get('n2>c')] = 2;
  const r = tg.analyze(delays);
  const ps = r.paths(10);
  assert.deepEqual(ps.map(p => [p.path.at(-1).inst, +p.delay.toFixed(6), +p.period.toFixed(6), p.half]), [
    ['d', 1.7, 3.4, true], ['c', 3.3, 3.3, false], ['b', 1.8, 1.8, false]]);
  assert.equal(+r.period.toFixed(6), 3.4, 'the worst path is the period\'s');
  assert.deepEqual(ps[1].path.map(s => `${s.inst}.${s.pin} ${s.kind} ${+s.delay.toFixed(6)} ${+s.arrival.toFixed(6)}`), ['b.Q clock-to-out 1 1', 'c.D net 2 3', 'c.D setup 0.3 3.3']);
  assert.equal(r.paths(1).length, 1);
  assert.deepEqual(r.paths(0), []);
});

// two starts into one end through a gate (a: 1 + 0.5 + 1 + ..., e: slower), for the paths between two points
function twoStarts() {
  const design = { insts: ['a', 'e', 'm', 'c'].map(name => ({ name, type: 'X', site: `S_${name}`, placed: true, cfg: [] })), nets: [
    { name: 'clk', outpins: [{ inst: 'g', pin: 'O' }], inpins: ['a', 'e', 'c'].map(i => ({ inst: i, pin: 'CLK' })) },
    { name: 'n1', outpins: [{ inst: 'a', pin: 'Q' }], inpins: [{ inst: 'm', pin: 'A' }] },
    { name: 'n2', outpins: [{ inst: 'e', pin: 'Q' }], inpins: [{ inst: 'm', pin: 'B' }] },
    { name: 'n3', outpins: [{ inst: 'm', pin: 'O' }], inpins: [{ inst: 'c', pin: 'D' }] }] };
  const arcs = i => (i.name === 'm' ? { comb: [['A', 'O', 0.5], ['B', 'O', 0.5]], setup: [], clkToOut: [], input: [], output: [], clock: false }
    : { comb: [], setup: [['D', 0.3]], clkToOut: [['Q', 1]], input: [], output: [], clock: true });
  const tg = timingGraph(design, { clock: { minScale: 1, hold: 0 } }, { arcs });
  const conn = new Map(tg.conns.map((c, i) => [c.net, i]));
  const delays = new Array(tg.conns.length).fill(0);
  delays[conn.get('n1')] = 1; delays[conn.get('n2')] = 2; delays[conn.get('n3')] = 0.7;
  return { design, r: tg.analyze(delays) };
}

test('analyze().paths between two points: from some starts (their own pass), into some ends; none when they do not meet', () => {
  const { r } = twoStarts();
  const at = p => p.map(x => `${x.path[0].inst}->${x.path.at(-1).inst} ${+x.delay.toFixed(6)}`);
  // (into c: e's path is the worst, 1 + 2 + 0.5 + 0.7 + 0.3; from a only: 1 + 1 + 0.5 + 0.7 + 0.3)
  assert.deepEqual(at(r.paths(10)), ['e->c 4.5']);
  assert.deepEqual(at(r.paths(10, { from: x => x.inst === 'a' })), ['a->c 3.5']);
  assert.deepEqual(r.paths(10, { from: x => x.inst === 'a' })[0].path.map(s => `${s.inst}.${s.pin} ${s.kind}`), ['a.Q clock-to-out', 'm.A net', 'm.O logic', 'c.D net', 'c.D setup']);
  assert.deepEqual(at(r.paths(10, { from: x => x.inst === 'e', to: x => x.inst === 'c' })), ['e->c 4.5']);
  assert.deepEqual(r.paths(10, { from: x => x.inst === 'c' }), [], 'c reaches no end');
  assert.deepEqual(r.paths(10, { from: x => x.inst === 'nobody' }), []);
  assert.deepEqual(r.paths(10, { to: x => x.inst === 'a' }), []);
});

test('timingPaths between: the registers (a flip-flop\'s signal, else its instance) and the worst path of each pair; betweenPaths', () => {
  const { design, r } = twoStarts();
  const t = timingPaths(r, design, { between: true });
  assert.deepEqual(t.points, ['a', 'c', 'e']);
  assert.deepEqual(t.pairs.map(p => `${p.from}->${p.to} ${p.delay}`), ['a->c 3.5', 'e->c 4.5']);
  assert.deepEqual(betweenPaths(t, '', 'c').map(p => p.from), ['e', 'a'], 'slowest first');
  assert.deepEqual(betweenPaths(t, 'a').map(p => p.to), ['c']);
  assert.deepEqual(betweenPaths(t, 'a', 'c')[0].stages.map(s => s.inst), ['a', 'm', 'm', 'c', 'c']);
  assert.deepEqual(betweenPaths(t, 'c'), []);
  assert.deepEqual(betweenPaths({ paths: [] }, 'a'), [], 'an older analysis: no pairs');
  assert.equal(pathsText({ paths: betweenPaths(t, 'a') })[0], 'path 1: a -> c (a.Q -> c.D), clock clk: 3.500 ns (no PERIOD constraint)');
  assert.equal(timingPaths(r, design).pairs, undefined, 'only when asked');
});

test('#10706 keptPairs: all up to the most; of more, each register\'s slowest from it and into it first, in the same order', () => {
  const all = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) all.push({ from: `r${i}`, to: `r${j}`, q: { period: ((i * 37 + j * 101) % 97) + i / 100 } });
  assert.equal(keptPairs(all, 900), all, 'as many as the most: all, untouched');
  assert.equal(keptPairs(all).length, 900);
  const kept = keptPairs(all, 100), has = new Set(kept);
  assert.deepEqual([kept.length, kept], [100, all.filter(p => has.has(p))]);
  const worst = xs => xs.reduce((a, b) => (b.q.period > a.q.period ? b : a));
  for (let i = 0; i < 30; i++) for (const end of ['from', 'to']) assert.ok(has.has(worst(all.filter(p => p[end] === `r${i}`))), `${end} r${i}`);
  // (fewer than the registers: the slowest of all is there, the count still held)
  const few = keptPairs(all, 5);
  assert.deepEqual([few.length, few.includes(worst(all))], [5, true]);
  assert.deepEqual([keptPairs([], 5), PAIRS], [[], 5000]);
});

test('#10706 timingPaths between, more pairs than the most: the slowest kept, every register listed, the others counted; else no count', () => {
  const { design, r } = twoStarts();
  const t = timingPaths(r, design, { between: true, maxPairs: 1 }), all = timingPaths(r, design, { between: true });
  assert.deepEqual([t.pairs, t.points, t.pairsLeft], [all.pairs.filter(p => p.from === 'e'), ['a', 'c', 'e'], 1]);
  assert.deepEqual([all.pairs.length, 'pairsLeft' in all], [2, false]);
  assert.deepEqual(timingPaths(r, design, { between: true, maxPairs: 2 }), all);
});

test('timingPaths: the stages with their sites and nets, the slack against the PERIOD (half of it between the edges); the text; the highlight', () => {
  const { design, tg } = smallGraph();
  const r0 = tg.analyze(tg.conns.map(c => (c.toPin.inst === 'c' ? 2 : 0.5)));
  const r = timingPaths(r0, design, { n: 2, periods: [{ clock: 'clk', port: 'clk', required: 5 }, { port: 'other', required: 1, missing: true }] });
  assert.deepEqual(r.paths.map(p => [p.stages.at(-1).inst, p.required, p.slack, p.half]), [['d', 2.5, 0.7, true], ['c', 5, 1.7, false]]);
  assert.deepEqual(r.paths[1].stages.map(s => [s.kind, s.inst, s.site, s.net ?? null, s.delay, s.arrival, s.sources]), [
    ['clock-to-out', 'b', 'S_b', null, 1, 1, []], ['net', 'c', 'S_c', 'n2', 2, 3, []], ['setup', 'c', 'S_c', null, 0.3, 3.3, []]]);
  assert.deepEqual(pathsText(r), [
    'path 1: a.Q -> d.D, clock clk (between its two edges): 1.800 ns, required 2.500 ns, slack 0.700 ns',
    'path 2: b.Q -> c.D, clock clk: 3.300 ns, required 5.000 ns, slack 1.700 ns']);
  assert.deepEqual(pathsText(r, 1).slice(1), ['  clock-to-out   1.000    1.000  b.Q (S_b)', '  net            2.000    3.000  c.D (S_c), net n2', '  setup          0.300    3.300  c.D (S_c)']);
  assert.deepEqual(pathHighlight(r.paths[1]), { files: {}, insts: ['b', 'c'], sites: ['S_b', 'S_c'], nets: ['n2'] });
  // no PERIOD on the clock: no required time, no slack
  const free = timingPaths(r0, design, { n: 1 });
  assert.deepEqual([free.paths[0].required, free.paths[0].slack], [null, null]);
  assert.match(pathsText(free)[0], /: 1\.800 ns \(no PERIOD constraint\)$/);
  // an analysis without paths (another family's): none
  assert.deepEqual(timingPaths({ clocks: [] }, design).paths, []);
});

// a source line a path goes through: a VHDL process or assignment, a Verilog always block or assignment
const SRC_LINE = /process|<=|always|assign|=/i;

// the open flow's paths.json against its timing report (the critical path's steps, the period), the stages' source lines
async function checkExample(name, srcLine) {
  const ex = example(name);
  const r = await flow({ top: ex.project.top, steps: ['synth', 'translate', 'map', 'par', 'trce'] }, ex.design, ex.sim, exampleUcf(name, { board: 'basys2', variant: '250' }).text);
  assert.ok(r.ok, r.lines.join('\n'));
  const paths = JSON.parse(r.store['open/paths.json']);
  assert.equal(paths.top, ex.project.top);
  assert.equal(paths.paths.length, PATHS);
  const timing = r.store['open/timing.txt'];
  const period = +/^clock \S+: minimum period (\d+\.\d+) ns/m.exec(timing)[1];
  const req = +/^constraint PERIOD (\S+) ns on/m.exec(timing)[1];
  const worst = paths.paths[0];
  assert.equal(worst.period, period, 'the slowest path is the minimum period\'s');
  // its steps are the report's critical path's, as the report writes them
  const steps = timing.split('\n').slice(timing.split('\n').findIndex(l => /^clock \S+: minimum period/.test(l)) + 1).filter(l => /^ {2}\S/.test(l)).slice(0, worst.stages.length);
  assert.deepEqual(worst.stages.map(s => `  ${s.kind.padEnd(12)} ${s.delay.toFixed(3).padStart(7)} ${s.arrival.toFixed(3).padStart(8)}  ${s.inst}.${s.pin}`), steps);
  for (const p of paths.paths) {
    assert.ok(p.period <= period + 1e-9);
    assert.ok(Math.abs(p.stages.reduce((a, s) => a + s.delay, 0) - p.delay) < 0.005, 'the stages add up to the delay');
    assert.ok(Math.abs(p.stages.at(-1).arrival - p.delay) < 0.002);
    assert.equal(p.required, req);
    assert.equal(p.slack, +(req - p.delay).toFixed(3));
    assert.ok(p.stages.every(s => s.site), 'every stage placed');
    assert.ok(p.stages.filter(s => s.kind === 'net').every(s => s.net), 'every net stage names its net');
    assert.ok(p.lines.length, 'the path goes through source lines');
    for (const l of p.lines) {
      const text = ex.design.find(f => f.path === l.file)?.text.split('\n')[l.line - 1];
      assert.match(text ?? '', srcLine, `${l.file}:${l.line} is a process or an assignment`);
    }
  }
  const logic = paths.paths.flatMap(p => p.stages).filter(s => s.kind !== 'net'), traced = logic.filter(s => s.sources.length);
  for (const s of logic) assert.ok(s.sources.length, `${s.inst}.${s.pin} traced back`);
  return { ...r, logic: logic.length, traced: traced.length };
}

test('the open flow: blinky\'s (VHDL, a Verilog counter) paths.json, the timing report\'s critical path first, every stage back to a process', { timeout: 300000 }, async () => {
  const r = await checkExample('blinky-fpga', SRC_LINE);
  assert.deepEqual(r.lines.filter(l => /WARNING/.test(l)), []);
  // (the slowest path: from speed_ctrl's level, the register it reads, into its ticks, the one it writes; with the
  // debouncers' 22-bit counters, #3922, cnt_f into deb_f was, until they counted ticks in 2 bits, #4377)
  const worst = JSON.parse(r.store['open/paths.json']).paths[0];
  assert.deepEqual([worst.stages[0].signals, worst.stages.at(-1).signals], [['u_speed.level'], ['u_speed.ticks']]);
  // between two registers: level into ticks is that path; the slowest pair the slowest path; a pair's path from a flip-flop
  // of its register into one of the other; each register into ticks no slower than level
  const t = JSON.parse(r.store['open/paths.json']);
  assert.ok(t.points.includes('u_speed.level') && t.points.includes('u_speed.ticks'));
  const lt = betweenPaths(t, 'u_speed.level', 'u_speed.ticks');
  assert.deepEqual([lt.length, lt[0].delay, lt[0].stages.length], [1, worst.delay, worst.stages.length]);
  assert.equal(Math.max(...t.pairs.map(p => p.period)), worst.period);
  const on = (s, x) => s.signals.includes(x) || s.inst === x;   // (a register, or an instance with no named signal)
  for (const p of t.pairs) assert.ok(on(p.stages[0], p.from) && on(p.stages.at(-1), p.to), `${p.from} -> ${p.to}`);
  assert.ok(betweenPaths(t, '', 'u_speed.ticks').every(p => p.delay <= worst.delay));
  assert.equal(new Set(t.pairs.map(p => `${p.from}>${p.to}`)).size, t.pairs.length, 'one path a pair');
});

test('the open flow: pong\'s (Verilog) paths.json, every path back to an always block or an assignment', { timeout: 300000 }, async () => {
  // (every stage: those through an F5 multiplexer's G LUT, and the LUTs whose block is more than four cells on, #10364)
  const r = await checkExample('pong-fpga', SRC_LINE);
  assert.ok(r.logic > 100 && r.traced === r.logic);
  // between its registers: each one's signal, but for one at the end of a carry chain (#10426)
  assert.ok(JSON.parse(r.store['open/paths.json']).points.filter(p => p.startsWith('$')).length <= 1);
  assert.deepEqual(r.lines.filter(l => /WARNING/.test(l)), []);
});

// a Spartan-6 slice of an adder: sa's register into A1 of sb, whose sums go to its A, B (its second flip-flop beside it) and D
// flip-flops, the names with the ':' the Spartan-6's XDL keeps
function s6Design() {
  const cfg = o => Object.entries(o).map(([attr, v]) => { const [name, value] = v.split('|'); return { attr, name, value }; });
  const lut = { A6LUT: '$lut:a|#LUT:O6=A1', B6LUT: '$lut:b|#LUT:O6=A1', D6LUT: '$lut:d|#LUT:O6=A1', B5LUT: '$lut:b5|#LUT:O5=A2' };
  const insts = [{ name: 'sa', type: 'SLICEX', site: 'SLICE_X0Y0', tile: 'CLEXL_X1Y0', cfg: cfg({ A6LUT: '|#OFF', AFF: '$ff:a|#FF', AFFMUX: '|AX', A5FF: '$ff:a5|', AOUTMUX: '|A5Q' }) },
    { name: '$ff:s0', type: 'SLICEL', site: 'SLICE_X2Y0', tile: 'CLEXL_X2Y0', cfg: cfg({ ...lut, CARRY4: '$add:c|', ACY0: '|AX', BCY0: '|BX', AFF: '$ff:s0|#FF', AFFMUX: '|XOR', BFF: '$ff:s1|#FF', BFFMUX: '|XOR', B5FF: '$ff:t|', DFF: '$ff:s3|#FF', DFFMUX: '|XOR' }) }];
  const at = s => { const [inst, pin] = s.split('.'); return { inst, pin }; };
  const nets = [['clk', 'g.O', 'sa.CLK $ff:s0.CLK'], ['q', 'sa.AQ', '$ff:s0.A1'], ['q5', 'sa.AMUX', '$ff:s0.B2']].map(([name, o, i]) => ({ name, outpins: [at(o)], inpins: i.split(' ').map(at) }));
  const regs = { '$ff:a': 'a', '$ff:a5': 'a5', '$ff:s0': 'sum0', '$ff:s1': 'sum1', '$ff:t': 'two', '$ff:s3': 'sum3' }, names = Object.keys(regs);
  const cells = Object.fromEntries(names.map((n, i) => [n, { type: 'FDRE', attributes: {}, connections: { Q: [i + 1] }, port_directions: { Q: 'output' } }]));
  return { design: { insts, nets }, netlist: { modules: { t: { attributes: { top: '1' }, cells, netnames: Object.fromEntries(names.map((n, i) => [regs[n], { bits: [i + 1] }])) } } } };
}

test('#10584 the Spartan-6\'s registers in the paths between registers: by their signals\' names, each a setup ends in through the carry chain, a second flip-flop too', () => {
  const { design, netlist } = s6Design(), tg = timingGraph(design, S6_SPEED_3, { arcs: arcsS6(design), clockPin: S6_CLOCK_PIN }), r = tg.analyze(tg.conns.map(() => 1));
  const t = timingPaths(r, design, { netlist, top: 't', between: true });
  assert.deepEqual(t.pairs.map(p => `${p.from} > ${p.to}`).sort(), ['a > sum0', 'a > sum1', 'a > sum3', 'a5 > two']);
  assert.deepEqual(t.points, ['a', 'a5', 'sum0', 'sum1', 'sum3', 'two'], 'none by its slice\'s name');
  // each with its own delay: the chain's to its stage (and the clock's uncertainty, #10699)
  const setup = Object.fromEntries(arcsS6(design)(design.insts[1]).setup.filter(x => x[0] === 'A1').map(x => [x[4], x[1]])), out = arcsS6(design)(design.insts[0]).clkToOut.find(x => x[0] === 'AQ')[1];
  assert.deepEqual(Object.keys(setup), ['AFF', 'BFF', 'DFF']);
  const of = to => t.pairs.find(p => p.to === to).delay;
  for (const [to, ff] of [['sum0', 'AFF'], ['sum1', 'BFF'], ['sum3', 'DFF']]) assert.equal(of(to), +(out + 1 + setup[ff] + S6_SPEED_3.clock.uncertainty.path).toFixed(3), to);
  assert.deepEqual(t.pairs.find(p => p.to === 'sum3').stages.at(-1).signals, ['sum3']);
});

test('#10584 stageCells of a Spartan-6 slice: the LUT a path enters by, the carry or the wide multiplexers, the flip-flop it ends in; none of the slice\'s own LUTs', () => {
  const sb = s6Design().design.insts[1], set = (o) => ({ ...sb, cfg: [...sb.cfg.filter(c => !(c.attr in o)), ...Object.entries(o).map(([attr, v]) => { const [name, value] = v.split('|'); return { attr, name, value }; })] });
  assert.deepEqual([stageCells(sb, 'A1', 'A1', 'DFF'), stageCells(sb, 'CIN', 'CIN', 'BFF'), stageCells(sb, 'B2', 'B2', 'B5FF')],
    [['$lut:a', '$add:c', '$ff:s3'], ['$add:c', '$ff:s1'], ['$lut:b5', '$ff:t']]);
  // out: O6 (its LUT), the carry's sum and carry out, a pin that both LUTs of a position have or one alone
  const out = set({ DOUTMUX: '|XOR' });
  assert.deepEqual([stageCells(out, 'A', 'A1'), stageCells(out, 'DMUX', 'A1'), stageCells(out, 'COUT', 'B1'), stageCells(out, 'COUT', 'B2')],
    [['$lut:a'], ['$lut:a', '$add:c'], ['$lut:b', '$add:c'], ['$lut:b5', '$add:c']]);
  const wide = set({ F7AMUX: '$m:7a|', F7BMUX: '$m:7b|', F8MUX: '$m:8|', AOUTMUX: '|F7', BFFMUX: '|F8' });
  assert.deepEqual([stageCells(wide, 'AMUX', 'B1'), stageCells(wide, 'AMUX', 'AX'), stageCells(wide, 'D1', 'D1', 'BFF')], [['$lut:b', '$m:7a'], ['$m:7a'], ['$lut:d', '$m:7b', '$m:8', '$ff:s1']]);
  // a LUT that ties the carry, named by the slice: not the cell the slice is named by
  assert.deepEqual(stageCells(set({ A5LUT: '$ff:s0.A5LUT|#LUT:O5=A1', A6LUT: '|#OFF' }), 'A1', 'A1', 'BFF'), ['$add:c', '$ff:s1']);
});
