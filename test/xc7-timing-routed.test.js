// The 7-series' timing against Vivado's on nextpnr's own routed design (#9216): scripts/xc7-timing-vivado.mjs's --routed
// mode (scripts/xc7-timing-routed.mjs) with no Vivado: nextpnr's routes read and written for Vivado, the Tcl that fixes
// them run by tclsh on Vivado's commands stubbed, the numbers read back; and the recorded measurement
// (packages/silinx-fpga/research/xc7/vivado-timing.json's nextpnrRouting), checked once Vivado's numbers are committed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { routedNetlist, placementProblems, vivadoErrors, wireOf, pipOf, routingLines, ROUTING_TCL, ROUTE_TCL, SAME_PATHS_TCL, routingCounts, routingProblems, routesKept, samePathLines, samePathNumbers, nextpnrRun, routedRows, routedTable, boardOrder, routedVerdict } from '../scripts/xc7-timing-routed.mjs';
import { measureTcl, placementLines, edifScript, mergeMeasurement, routedOut, designNumbers, selectDesigns, placementArgs, nextpnrFailure, BOARDS, TARGETS, OUTPUTS } from '../scripts/xc7-timing-vivado.mjs';
import { xc7ParArgs } from '../packages/silinx-fpga/src/open-flow-xc7.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { parseTimingPaths, parseRoutes, nextpnrPathSplit } from '../scripts/xc7-timing-parse.mjs';
import { MEASURED, fitWires } from '../scripts/xc7-timing-fit.mjs';
import { resolveBoard } from '../core/devices.js';

// a net's ROUTING as nextpnr writes it: wire;pip;strength, the source's pip empty
const routing = (...pairs) => `${pairs.map(([w, p]) => `${w};${p};1`).join(';')}`;
const ROUTED = {
  modules: {
    top: {
      attributes: { top: '00000000000000000000000000000001' },
      netnames: {
        // a flip-flop's output to two LUT inputs: the tree branches at LOGIC_OUTS_L4 (the source's site wire listed last, as nextpnr does)
        'cnt[0]': { attributes: { ROUTING: routing(['X10Y5/CLBLL_LL_AQ', 'X10Y5/CLBLL_LL_AQ/SLICE_X0Y0.AQ'], ['X11Y5/LOGIC_OUTS_L4', 'X10Y5/CLBLL_LOGIC_OUTS4/CLBLL_LL_AQ'],
          ['X11Y5/NL1BEG0', 'X11Y5/NL1BEG0/LOGIC_OUTS_L4'], ['X11Y5/IMUX_L1', 'X11Y5/IMUX_L1/NL1END_S3_0'], ['X11Y5/IMUX_L2', 'X11Y5/IMUX_L2/LOGIC_OUTS_L4'],
          ['X10Y5/SLICE_X0Y0.B1', 'X10Y5/SLICE_X0Y0.B1/CLBLL_LL_B1'], ['X10Y5/SLICE_X0Y0.AQ', '']) } },
        // inside a site: no route through the fabric, not a route for Vivado
        inner: { attributes: { ROUTING: routing(['X10Y5/SLICE_X0Y0.O6', ''], ['X10Y5/SLICE_X0Y0.AMUX', 'X10Y5/SLICE_X0Y0.AMUX/SLICE_X0Y0.O6']) } },
        // a constant: Vivado's tie-offs
        '$PACKER_GND_NET': { attributes: { ROUTING: routing(['X1Y1/GND_WIRE', ''], ['X1Y1/IMUX5', 'X1Y1/IMUX5/GND_WIRE']) } },
        // through a LUT: it leaves a site and enters the fabric again
        thru: { attributes: { ROUTING: routing(['X10Y5/SLICE_X0Y0.CQ', ''], ['X10Y5/CLBLL_LL_CQ', 'X10Y5/CLBLL_LL_CQ/SLICE_X0Y0.CQ'], ['X10Y5/SLICE_X0Y0.A1', 'X10Y5/SLICE_X0Y0.A1/CLBLL_LL_CQ'],
          ['X10Y5/CLBLL_LL_AMUX', 'X10Y5/CLBLL_LL_AMUX/SLICE_X0Y0.AMUX']) } },
        // a name nextpnr's report does not give so
        odd: { attributes: { ROUTING: routing(['SLICE_X0Y0.AQ', ''], ['X10Y5/CLBLL_LL_AQ', 'X10Y5/CLBLL_LL_AQ/SLICE_X0Y0.AQ']) } },
        // a wire Vivado will not find (the Tcl's UNMAPPED), a carry chain's COUT to the next slice's CIN
        lost: { attributes: { ROUTING: routing(['X10Y6/SLICE_X0Y0.DQ', ''], ['X10Y6/CLBLL_LL_DQ', 'X10Y6/CLBLL_LL_DQ/SLICE_X0Y0.DQ'], ['X11Y6/LOGIC_OUTS_L7', 'X10Y6/CLBLL_LOGIC_OUTS7/CLBLL_LL_DQ']) } },
        carry: { attributes: { ROUTING: routing(['X10Y6/SLICE_X0Y0.COUT', ''], ['X10Y6/CLBLL_LL_COUT', 'X10Y6/CLBLL_LL_COUT/SLICE_X0Y0.COUT'], ['X10Y5/CLBLL_LL_CIN', 'X10Y6/CLBLL_LL_COUT_N/CLBLL_LL_COUT']) } },
        unrouted: { attributes: {} },
      },
    },
  },
};

test('#9216 nextpnr\'s wires and PIPs: a tile\'s wire, a site\'s wire, a PIP\'s tile and its two wires', () => {
  assert.deepEqual(wireOf('X10Y123/CLBLL_LL_BQ'), { gx: 10, gy: 123, name: 'CLBLL_LL_BQ', site: null });
  assert.deepEqual(wireOf('X10Y123/SLICE_X0Y0.BQ'), { gx: 10, gy: 123, name: 'SLICE_X0Y0.BQ', site: { prefix: 'SLICE', sx: 0, sy: 0, pin: 'BQ' } });
  assert.deepEqual(wireOf('X0Y140/IOB_X0Y1.I').site, { prefix: 'IOB', sx: 0, sy: 1, pin: 'I' });
  assert.deepEqual(wireOf('X60Y108/BUFGCTRL_X0Y0.O').site, { prefix: 'BUFGCTRL', sx: 0, sy: 0, pin: 'O' });
  assert.deepEqual(wireOf('X1Y1/ODD.NAME').site, { prefix: null });
  assert.equal(wireOf('CLBLL_LL_BQ'), null);
  assert.equal(wireOf(''), null);
  assert.deepEqual(pipOf('X3Y140/INT_INTERFACE_LOGIC_OUTS_L18/INT_INTERFACE_LOGIC_OUTS_L_B18'), { gx: 3, gy: 140, dst: 'INT_INTERFACE_LOGIC_OUTS_L18', src: 'INT_INTERFACE_LOGIC_OUTS_L_B18' });
  assert.deepEqual(pipOf('X10Y123/SLICE_X0Y0.B1/CLBLL_LL_B1'), { gx: 10, gy: 123, dst: 'SLICE_X0Y0.B1', src: 'CLBLL_LL_B1' });
  assert.equal(pipOf(''), null);
  assert.equal(pipOf('X1Y1/A'), null);
});

test('#9216 nextpnr\'s routing for Vivado: each net\'s root at its driver\'s site pin and its tree\'s edges; constants, route-throughs and a site\'s own nets left out', () => {
  const r = routingLines(JSON.stringify(ROUTED));
  assert.deepEqual(r.nets.map((n) => n.name), ['cnt[0]', 'lost']);
  assert.deepEqual(r.left, { const: 1, routethru: 1, format: 1, cascade: 1 });
  assert.deepEqual(r.nets[0].root, { gx: 10, gy: 5, wire: 'CLBLL_LL_AQ', sgx: 10, sgy: 5, prefix: 'SLICE', sx: 0, sy: 0, pin: 'AQ' });
  assert.equal(r.text, [
    'NET\tcnt[0]', 'R\t10\t5\tCLBLL_LL_AQ\t10\t5\tSLICE\t0\t0\tAQ', 'E\t11\t5\tLOGIC_OUTS_L4\t10\t5\tCLBLL_LL_AQ', 'E\t11\t5\tNL1BEG0\t11\t5\tLOGIC_OUTS_L4',
    'E\t11\t5\tIMUX_L1\t11\t5\tNL1END_S3_0', 'E\t11\t5\tIMUX_L2\t11\t5\tLOGIC_OUTS_L4',
    'NET\tlost', 'R\t10\t6\tCLBLL_LL_DQ\t10\t6\tSLICE\t0\t0\tDQ', 'E\t11\t6\tLOGIC_OUTS_L7\t10\t6\tCLBLL_LL_DQ', ''].join('\n'));
  // the same from the object; nothing routed: no text
  assert.deepEqual(routingLines(ROUTED).text, r.text);
  assert.deepEqual(routingLines({ modules: { top: { netnames: {} } } }), { nets: [], text: '', left: {} });
  // a net's name with a tab would break routing.txt's lines
  assert.throws(() => routingLines({ modules: { top: { netnames: { 'a\tb': ROUTED.modules.top.netnames['cnt[0]'] } } } }), /a net's or a cell's name with a tab or a newline/);
  // each net with its driver's cell; a LUT RAM's net left out (Vivado places its cells)
  const net = ROUTED.modules.top.netnames['cnt[0]'];
  const cells = { cnt_reg: { type: 'SLICE_FFX', attributes: { X_ORIG_TYPE: 'FDRE' }, port_directions: { Q: 'output', D: 'input' }, connections: { Q: [7], D: [8] } },
    ram: { type: 'SLICE_LUTX', attributes: { X_ORIG_TYPE: 'RAMD32' }, port_directions: { A1: 'input', O6: 'output' }, connections: { A1: [9], O6: [10] } } };
  const d = routingLines({ modules: { top: { cells, netnames: { q: { ...net, bits: [7] }, addr: { ...net, bits: [9] }, dout: { ...net, bits: [10] } } } } });
  assert.deepEqual(d.nets.map((n) => [n.name, n.driver]), [['q', 'cnt_reg']]);
  assert.deepEqual(d.left, { lutram: 2 });
  assert.equal(d.text.split('\n')[2], 'D\tcnt_reg');
});

// Vivado's commands stubbed for the routing's Tcl: two tiles, their wires' nodes (NL1END_S3_0 NL1BEG0's node), the site
// pins' nets; set_property records each route, a net's route refused; route_design fails when told to
const stubs = ({ failRoute = false, cells = 'cnt_reg', notPlaced = '', status = 'ROUTED' } = {}) => `set notPlaced [dict create ${notPlaced}]
proc get_cells {args} { return {${cells}} }
proc get_property {p o} { return [expr {$p eq "ROUTE_STATUS" ? "${status}" : $o}] }
set tiles [dict create 10,5 CLBLL_L_X2Y5 11,5 INT_L_X2Y5 10,6 CLBLL_L_X2Y6 11,6 INT_L_X2Y6]
proc siteOf {tiles gx gy prefix sx sy} { if {![dict exists $tiles "$gx,$gy"]} { return "" }; return "\${prefix}_X[expr {$sx + 1}]Y$gy" }
set nodeOf [dict create CLBLL_L_X2Y5/CLBLL_LL_AQ N_AQ INT_L_X2Y5/LOGIC_OUTS_L4 N_OUT4 CLBLL_L_X2Y5/CLBLL_LL_AQ N_AQ INT_L_X2Y5/NL1BEG0 N_NL1 \\
  INT_L_X2Y5/NL1END_S3_0 N_NL1 INT_L_X2Y5/IMUX_L1 N_IM1 INT_L_X2Y5/IMUX_L2 N_IM2 CLBLL_L_X2Y6/CLBLL_LL_DQ N_DQ \\
  CLBLL_L_X2Y6/CLBLL_LL_COUT N_COUT CLBLL_L_X2Y5/CLBLL_LL_CIN N_CIN]
set netOf [dict create SLICE_X1Y5/AQ {cnt_reg[0]} SLICE_X1Y6/COUT carry_co]
set routes {}
set failRoute ${failRoute ? 1 : 0}
proc get_wires {args} { global nodeOf; set w [lindex $args end]; if {[dict exists $nodeOf $w]} { return $w }; return "" }
proc get_nodes {args} { global nodeOf; set w [lindex $args end]; if {$w ne "" && [dict exists $nodeOf $w]} { return [dict get $nodeOf $w] }; return "" }
proc get_site_pins {args} { return [lindex $args end] }
proc get_pins {args} { return "" }
proc get_nets {args} {
  global netOf
  if {[lsearch $args -hierarchical] >= 0} { return {cnt_reg[0]} }
  set x [lindex $args end]; if {$x ne "" && [dict exists $netOf $x]} { return [list [dict get $netOf $x]] }; return ""
}
proc set_property {p v o} { global routes; if {$o eq "carry_co"} { error "ERROR: \\[Route 35-1\\] invalid\\nroute" }; lappend routes "$p $o $v" }
proc route_design {args} { global failRoute routes; lappend routes [string trim "route_design $args"]; if {$failRoute} { set failRoute 0; error "fixed routes\\nconflict" } }
`;

test('#9216 measure.tcl\'s routing in Tcl: each net\'s nodes and its net at the root\'s site pin, its route with its branches set as FIXED_ROUTE; routing.rpt and asked.txt', (t) => {
  try { execFileSync('tclsh', [], { input: 'exit 0\n' }); } catch { t.skip('no tclsh'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-9216-'));
  const lf = (text) => text.replace(/\r\n/g, '\n');
  try {
    // (and a net whose route Vivado refuses)
    fs.writeFileSync(path.join(dir, 'routing.txt'), `NET\tcarry\nR\t10\t6\tCLBLL_LL_COUT\t10\t6\tSLICE\t0\t0\tCOUT\nE\t10\t5\tCLBLL_LL_CIN\t10\t6\tCLBLL_LL_COUT\n${routingLines(ROUTED).text}`);
    for (const failRoute of [false, true]) {
      fs.writeFileSync(path.join(dir, 'run.tcl'), `fconfigure stdout -translation crlf\ncd {${dir}}\n${stubs({ failRoute })}${ROUTING_TCL}${ROUTE_TCL}puts [join $routes \\n]\n`);
      const out = lf(execFileSync('tclsh', [path.join(dir, 'run.tcl')], { encoding: 'utf8' })).trim().split('\n');
      // cnt[0]: N_AQ, N_OUT4, then a branch to N_NL1 (and on to N_IM1) and the line going on to N_IM2
      assert.deepEqual(out, ['FIXED_ROUTE cnt_reg[0] { N_AQ N_OUT4 { N_NL1 N_IM1 } N_IM2 }', 'route_design',
        ...(failRoute ? ['IS_ROUTE_FIXED cnt_reg[0] 0', 'route_design'] : [])]);
      const rpt = lf(fs.readFileSync(path.join(dir, 'routing.rpt'), 'utf8'));
      assert.deepEqual(rpt.split('\n'), ['FAILED\tcarry\tcarry_co\tERROR: [Route 35-1] invalid route', 'UNMAPPED\tlost\tno node X11Y6/LOGIC_OUTS_L7',
        'FIXED\t1', 'FAILED\t1', 'UNMAPPED\t1', ...(failRoute ? ['FALLBACK\tfixed routes conflict'] : []), 'KEPT\t1', '']);
      assert.deepEqual(routingCounts(rpt), { fixed: 1, failed: 1, unmapped: 1, kept: 1, fallback: failRoute ? 'fixed routes conflict' : null });
      assert.equal(lf(fs.readFileSync(path.join(dir, 'asked.txt'), 'utf8')), 'NET\tcnt_reg[0]\nNODE\tN_AQ\nNODE\tN_OUT4\nNODE\tN_NL1\nNODE\tN_IM1\nNODE\tN_IM2\n');
    }
    // a net with no net at its site pin: UNMAPPED, said so
    fs.writeFileSync(path.join(dir, 'routing.txt'), 'NET\tx\nR\t10\t5\tCLBLL_LL_AQ\t10\t5\tSLICE\t5\t0\tAQ\nE\t11\t5\tLOGIC_OUTS_L4\t10\t5\tCLBLL_LL_AQ\n');
    fs.writeFileSync(path.join(dir, 'run.tcl'), `cd {${dir}}\n${stubs()}${ROUTING_TCL}close $rpt\n`);
    execFileSync('tclsh', [path.join(dir, 'run.tcl')]);
    assert.match(lf(fs.readFileSync(path.join(dir, 'routing.rpt'), 'utf8')), /^UNMAPPED\tx\tno net at its site pin\nFIXED\t0\nFAILED\t0\nUNMAPPED\t1\n$/);
    // a net fixed only when it is its driver's, all its cells are where nextpnr put them and Vivado finds its route whole
    const one = (driver, o) => {
      fs.writeFileSync(path.join(dir, 'routing.txt'), `NET\tq\nR\t10\t5\tCLBLL_LL_AQ\t10\t5\tSLICE\t0\t0\tAQ\nD\t${driver}\nE\t11\t5\tLOGIC_OUTS_L4\t10\t5\tCLBLL_LL_AQ\n`);
      fs.writeFileSync(path.join(dir, 'run.tcl'), `cd {${dir}}\n${stubs(o)}${ROUTING_TCL}close $rpt\nputs [join $routes \\n]\n`);
      const out = lf(execFileSync('tclsh', [path.join(dir, 'run.tcl')], { encoding: 'utf8' })).trim().split('\n');
      return { out, rpt: lf(fs.readFileSync(path.join(dir, 'routing.rpt'), 'utf8')).split('\n')[0], asked: fs.readFileSync(path.join(dir, 'asked.txt'), 'utf8') };
    };
    const set = 'FIXED_ROUTE cnt_reg[0] { N_AQ N_OUT4 }';
    const good = one('cnt_reg', { cells: 'lut1 cnt_reg' });
    assert.deepEqual([good.out, good.rpt], [[set], 'FIXED\t1']);
    const other = one('sum_reg', { cells: 'lut1 cnt_reg' });
    assert.deepEqual([other.out, other.rpt, other.asked], [[''], 'UNMAPPED\tq\tanother net at its site pin: cnt_reg[0]', '']);
    const away = one('cnt_reg', { cells: 'lut1 cnt_reg', notPlaced: 'lut1 1' });
    assert.deepEqual([away.out, away.rpt, away.asked], [[''], 'UNMAPPED\tq\ta cell of it not where nextpnr put it: lut1', '']);
    for (const status of ['ANTENNAS', 'CONFLICTS']) {
      const b = one('cnt_reg', { status });
      assert.deepEqual([b.out, b.rpt, b.asked], [[set, 'IS_ROUTE_FIXED cnt_reg[0] 0', 'route_design -unroute -nets {cnt_reg[0]}'], `FAILED\tq\tcnt_reg[0]\t${status}`, '']);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// a chain nextpnr cut after two bits (its second CARRY4 the synthesis's bits 2 to 5), the LUT that passes a flip-flop's output
// to it, a LUT with its inputs as the router permuted them, a LUT RAM's part, a constant
const PACKED = () => {
  const c = (type, orig, bel, ports, connections, outs, parameters = {}, more = {}) => ({ type, parameters, attributes: { X_ORIG_TYPE: orig, NEXTPNR_BEL: bel, ...Object.fromEntries(Object.entries(ports).map(([k, v]) => [`X_ORIG_PORT_${k}`, v])), ...more },
    port_directions: Object.fromEntries(Object.keys(connections).map((p) => [p, outs.includes(p) ? 'output' : 'input'])), connections });
  const ram = Object.fromEntries([0, 1, 2, 3, 4].map((i) => [`A${i + 1}`, `RADR${i}`]));
  return { modules: { top: { attributes: { top: '00000000000000000000000000000001' }, ports: { q: { direction: 'output', bits: [21] } }, cells: {
    'add.carry4$split$muxcy0$PACKED_CARRY4$': c('CARRY4', 'CARRY4', 'X10Y143/SLICE_X0Y0.CARRY4', { S0: 'S[0]', CO1: 'CO[1]' }, { S0: [12], CO1: [13] }, ['CO1'], {}, { X_PRECYINIT: 'C0' }),
    'add.carry4$split$muxcy2$PACKED_CARRY4$': c('CARRY4', 'CARRY4', 'X10Y140/SLICE_X0Y0.CARRY4', { CYINIT: 'CYINIT', O0: 'O[0]' }, { CYINIT: [13], O0: [20] }, ['O0']),
    'q_reg$LUT12': c('SLICE_LUTX', 'LUT1', 'X10Y143/SLICE_X0Y0.A6LUT', { A5: 'I0', O6: 'O' }, { A5: [11], O6: [12] }, ['O6'], { INIT: '00000000000000000000000000000010' }),
    lut: c('SLICE_LUTX', 'LUT3', 'X10Y140/SLICE_X1Y0.B5LUT', { A4: 'I0', A1: 'I2', A3: 'I1', O5: 'O' }, { A4: [20], A1: [11], A3: [13], O5: [21] }, ['O5'], { INIT: '10000000' }),
    q_reg: c('SLICE_FFX', 'FDRE', 'X10Y140/SLICE_X1Y0.AFF', { D: 'D', CK: 'C', Q: 'Q' }, { D: [21], CK: [22], Q: [11] }, ['Q']),
    mem: c('SLICE_LUTX', 'RAMD32', 'X20Y140/SLICE_X0Y0.A6LUT', { ...ram, O6: 'O', CLK: 'CLK' }, { A1: [11], A2: [11], A3: [11], A4: [11], A5: [11], O6: [30], CLK: [22] }, ['O6']),
    gnd: { type: 'PSEUDO_GND', parameters: {}, attributes: { NEXTPNR_BEL: 'X1Y1/PSEUDO_GND' }, port_directions: { Y: 'output' }, connections: { Y: [2] } },
  }, netnames: { q: { bits: [21], attributes: {} } } } } };
};

test('#9216 the netlist Vivado times with --routed: nextpnr\'s own cells, a chain as it packed it, its LUTs\' pins locked; each placed where it is', async () => {
  const n = routedNetlist(JSON.stringify(PACKED())), top = JSON.parse(n.text).modules.top;
  assert.deepEqual(n, routedNetlist(PACKED()));
  assert.deepEqual(n.cells.sort(), ['add.carry4$split$muxcy0$PACKED_CARRY4$', 'add.carry4$split$muxcy2$PACKED_CARRY4$', 'lut', 'q_reg', 'q_reg$LUT12']);
  assert.deepEqual([...n.locks], [['q_reg$LUT12', 'I0:A5'], ['lut', 'I0:A4 I1:A3 I2:A1']]);
  assert.deepEqual(Object.fromEntries(Object.entries(top.cells).map(([k, c]) => [k, c.type])), { 'add.carry4$split$muxcy0$PACKED_CARRY4$': 'CARRY4', 'add.carry4$split$muxcy2$PACKED_CARRY4$': 'CARRY4',
    'q_reg$LUT12': 'LUT1', lut: 'LUT3', q_reg: 'FDRE', mem: 'RAM32X1D' });
  // every cell of it is fixed, the chain's second part too, but the LUT RAM; the locks an eighth column
  const p = placementLines(PACKED(), n.cells, n.locks);
  assert.deepEqual(p.lines.map((l) => l.cell).sort(), n.cells);
  assert.deepEqual(p.left, { SLICE_LUTX: 1, PSEUDO_GND: 1 });
  assert.ok(p.text.includes('lut\t10\t140\tSLICE\t1\t0\tB5LUT\tI0:A4 I1:A3 I2:A1\n'));
  assert.ok(p.text.includes('q_reg\t10\t140\tSLICE\t1\t0\tAFF\n'));
  // Yosys writes it as EDIF, the cells' names as placement.txt gives them
  const edif = String((await yosysNode(['-q', '-p', edifScript('top')], { 'netlist.json': n.text }))['netlist.edf']);
  for (const c of n.cells) assert.ok(edif.includes(`"${c}"`) || edif.includes(`(instance ${c}`), c);
});

test('#9216 Vivado\'s words on what it did not take: the cells not placed by reason and BEL, its log\'s errors once each', () => {
  const rpt = 'FAILED\ta\tSLICE_X1Y2/AFF\tERROR: [Place 1-2] no\r\nFAILED\tb\tSLICE_X1Y3/BFF\tERROR: [Place 1-2] no\r\nFAILED\tc\tSLICE_X1Y3/B6LUT\tERROR: [Place 1-3] pins\r\nMISSING\td\r\nNOSITE\te\tX1Y1 SLICE_X0Y0\r\nFIXED\t5\r\nMISSING\t1\r\nNOSITE\t1\r\nFAILED\t3\r\nUNPLACED\t9\r\n';
  assert.deepEqual(placementProblems(rpt), ['2 x FAILED a SLICE_X1Y2/AFF ERROR: [Place 1-2] no', '1 x FAILED c SLICE_X1Y3/B6LUT ERROR: [Place 1-3] pins', '1 x MISSING d', '1 x NOSITE e X1Y1 SLICE_X0Y0']);
  assert.equal(placementProblems(rpt, 1).length, 1);
  assert.deepEqual(placementProblems(''), []);
  const log = `INFO: [x] a\r\nERROR: [Route 35-1] b\r\nCRITICAL WARNING: [Route 35-2] c\r\nERROR: [Route 35-1] b\r\nWARNING: d\r\nERROR: ${'x'.repeat(400)}\r\n`;
  assert.deepEqual(vivadoErrors(log), ['ERROR: [Route 35-1] b', 'CRITICAL WARNING: [Route 35-2] c', `ERROR: ${'x'.repeat(293)}`]);
  assert.deepEqual(vivadoErrors(log, 1), ['ERROR: [Route 35-1] b']);
  assert.deepEqual(vivadoErrors(''), []);
});

test('#9216 routing.rpt\'s counts; whether Vivado routed each fixed net through the nodes asked', () => {
  assert.equal(routingCounts(''), null);
  assert.deepEqual(routingCounts('FIXED\t3\r\nFAILED\t0\r\nUNMAPPED\t2\r\nKEPT\t3\r\n'), { fixed: 3, failed: 0, unmapped: 2, kept: 3, fallback: null });
  const routes = parseRoutes(['NET\ta', 'DRV\ta_reg/Q\tN1', 'PIP\tN1\tN2', 'PIP\tN2\tN3', 'NET\tb', 'PIP\tM1\tM2', 'PIP\tM2\tM4', 'NET\tc', 'PIP\tK1\tK2', 'PIP\tK2\tK3'].join('\n'));
  // a: the same nodes; b: another route; c: more nodes than asked; d: not routed
  const asked = 'NET\ta\nNODE\tN1\nNODE\tN2\nNODE\tN3\nNET\tb\nNODE\tM1\nNODE\tM2\nNODE\tM3\nNET\tc\nNODE\tK1\nNODE\tK3\nNET\td\nNODE\tZ\n';
  assert.deepEqual(routesKept(asked, routes), { same: 1, differ: 3 });
  assert.deepEqual(routesKept('', routes), { same: 0, differ: 0 });
});

test('#9216 nextpnr\'s critical paths timed by Vivado between the same cells: samepaths.txt, the Tcl, samepaths.rpt\'s numbers', (t) => {
  const report = { fmax: { clk: { achieved: 175.994, constraint: 100 }, clk2: { achieved: 250.4, constraint: 50 } }, critical_paths: [
    { from: 'posedge clk', to: 'posedge clk', path: [{ type: 'clk-to-q', delay: 0.362, from: { cell: 'a_reg' }, to: { cell: 'a_reg' } }, { type: 'routing', delay: 2.3, from: { cell: 'a_reg' }, to: { cell: 'lut' } },
      { type: 'logic', delay: 0.124, from: { cell: 'lut' }, to: { cell: 'lut' } }, { type: 'routing', delay: 2.8, from: { cell: 'lut' }, to: { cell: 'b_reg' } }, { type: 'setup', delay: 0.096, from: { cell: 'b_reg' }, to: { cell: 'b_reg' } }] },
    { from: 'posedge clk2', to: 'posedge clk2', path: [{ type: 'clk-to-q', delay: 0.4, from: { cell: 'gone' }, to: { cell: 'gone' } }, { type: 'routing', delay: 3.5, from: { cell: 'gone' }, to: { cell: 'c_reg' } }] },
    { from: 'posedge clk3', to: 'posedge clk3', path: [] }] };
  const s = samePathLines(report);
  assert.equal(s.text, 'PATH\tposedge clk\ta_reg\tb_reg\nPATH\tposedge clk2\tgone\tc_reg\n');
  assert.deepEqual(s.paths, [{ clock: 'posedge clk', from: 'a_reg', to: 'b_reg', nextpnrNs: 5.682 }, { clock: 'posedge clk2', from: 'gone', to: 'c_reg', nextpnrNs: 3.9 }]);
  assert.deepEqual(samePathLines(null), { text: '', paths: [] });
  // this run's numbers: the slowest clock, its critical path's split and cells
  assert.deepEqual(nextpnrRun(report, nextpnrPathSplit(report)), { fmaxMHz: 175.99, logicNs: 0.582, routeNs: 5.1, from: 'a_reg', to: 'b_reg' });
  assert.deepEqual(nextpnrRun({}, {}), { fmaxMHz: null, logicNs: null, routeNs: null, from: null, to: null });
  // Vivado's side: the Tcl (report_timing between the two cells, a missing cell said), then its numbers
  const rt = 'Slack (MET) :             4.200ns  (required time - arrival time)\n  Requirement:            10.000ns  (clk rise@10.000ns - clk rise@0.000ns)\n'
    + '  Data Path Delay:        5.500ns  (logic 1.000ns (18.2%)  route 4.500ns (81.8%))\n  Logic Levels:           1  (LUT2=1)\n';
  try { execFileSync('tclsh', [], { input: 'exit 0\n' }); } catch { t.skip('no tclsh'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-9216-'));
  try {
    fs.writeFileSync(path.join(dir, 'samepaths.txt'), s.text);
    fs.writeFileSync(path.join(dir, 'run.tcl'), `cd {${dir}}\nset cells [dict create a_reg A b_reg B c_reg C]\nset asked {}
proc report_timing {args} { global asked; lappend asked [lrange $args 0 3]; return {${rt}} }\n${SAME_PATHS_TCL}puts $asked\n`);
    assert.equal(execFileSync('tclsh', [path.join(dir, 'run.tcl')], { encoding: 'utf8' }).trim(), '{-from A -to B}');
    const rpt = fs.readFileSync(path.join(dir, 'samepaths.rpt'), 'utf8');
    assert.deepEqual(samePathNumbers(rpt, parseTimingPaths), [
      { clock: 'posedge clk', missing: false, dataPathNs: 5.5, periodNs: 5.8, logicNs: 1, routeNs: 4.5, levels: 1 },
      { clock: 'posedge clk2', missing: true, dataPathNs: null, periodNs: null, logicNs: null, routeNs: null, levels: null }]);
    assert.deepEqual(samePathNumbers('', parseTimingPaths), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#9216 measure.tcl with --routed: nextpnr\'s placement, place_design, its routing fixed, route_design, the reports, its paths timed', () => {
  const tcl = measureTcl({ routed: true });
  const at = (s) => { const i = tcl.indexOf(s); assert.ok(i >= 0, s); return i; };
  const order = ['# nextpnr\'s placement', 'place_design\n', '# nextpnr\'s routing', 'set_property FIXED_ROUTE', 'route_design', 'puts $rpt "KEPT', 'report_route_status',
    'report_timing_summary', 'write_sdf', 'samepaths.txt', 'routes.txt', '=== SILINX DONE ==='].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  // routed implies the placement; neither mode has the routing
  assert.equal(measureTcl({ routed: true, placement: false }), tcl);
  for (const o of [{}, { placement: true }]) assert.equal(/FIXED_ROUTE|samepaths|routing\.txt/.test(measureTcl(o)), false);
  for (const f of ['routing.rpt', 'asked.txt', 'samepaths.rpt']) { assert.ok(OUTPUTS.includes(f), f); assert.ok(tcl.includes(f), f); }
});

test('#9216 the boards: the Arty A7\'s, the Cmod A7\'s, the Zybo Z7\'s and the Arty Z7\'s parts as their boards describe them; each design\'s target', () => {
  for (const [id, t] of Object.entries(TARGETS)) {
    const d = resolveBoard(t.board, { variant: t.variant }).device;
    assert.equal(BOARDS[id], `${d.part}${d.package}${d.speed}`, id);
  }
  assert.deepEqual(Object.keys(TARGETS), ['arty-a7-35', 'arty-a7-100', 'cmod-a7', 'zybo-z7-10', 'zybo-z7-20', 'arty-z7-10', 'arty-z7-20']);
  assert.deepEqual(selectDesigns(['blinky'], ['zybo-z7-20', 'basys3']), [
    { id: 'zybo-z7-20-blinky', board: 'zybo-z7-20', name: 'blinky', part: 'xc7z020clg400-1', target: { board: 'zybo-z7', variant: '20' } },
    { id: 'basys3-blinky', board: 'basys3', name: 'blinky', part: 'xc7a35tcpg236-1', target: { board: 'basys3' } }]);
  assert.throws(() => selectDesigns(['blinky'], ['zybo-z7']), /--boards: no 7-series board zybo-z7/);
});

test('#9216 a design\'s numbers on nextpnr\'s routing; the measurement file keeps them apart (nextpnrRouting); the comparison\'s rows and table', () => {
  const SDF = '(DELAYFILE (TIMESCALE 1ps))';
  const files = { 'status.txt': 'vivado 0\n', 'design.sdf': SDF, 'routing.rpt': 'FIXED\t2\nFAILED\t0\nUNMAPPED\t1\nKEPT\t2\n', 'asked.txt': 'NET\ta\nNODE\tN1\nNODE\tN2\nNET\tb\nNODE\tM1\n',
    'routes.txt': 'NET\ta\nPIP\tN1\tN2\nNET\tb\nPIP\tM1\tM9\n', 'samepaths.rpt': 'PATH\tposedge clk\tMISSING\n' };
  const n = designNumbers((f) => files[f] ?? '', () => ({ maxFreqMHz: 150 }));
  assert.deepEqual(n.routing, { fixed: 2, failed: 0, unmapped: 1, kept: 2, fallback: null, same: 1, differ: 1 });
  assert.deepEqual(n.samePaths, [{ clock: 'posedge clk', missing: true, dataPathNs: null, periodNs: null, logicNs: null, routeNs: null, levels: null }]);
  assert.equal(designNumbers((f) => ({ 'status.txt': 'vivado 0\n', 'design.sdf': SDF })[f] ?? '', () => ({})).routing, undefined);
  // merged: Vivado's own measurement and nextpnr's placement's kept, each kept when another mode is measured again
  const own = { vivado: { fmaxMHz: 198.8 }, nextpnr: { fmaxMHz: 241 }, sameNetlist: true, cells: {}, wires: [], nextpnrPlacement: { vivado: { fmaxMHz: 170 } } };
  const d = { board: 'basys3', name: 'blinky-fpga', vivado: { fmaxMHz: 171 }, nextpnr: { fmaxMHz: 175.99 }, sameNetlist: true, placement: { fixed: 300 },
    routing: { ...n.routing, left: { const: 2 } }, samePaths: [{ clock: 'posedge clk', nextpnrNs: 5.682, periodNs: 5.9 }], cells: {}, wires: [] };
  const m = mergeMeasurement({ examples: { basys3: { 'blinky-fpga': own } } }, { a: d, b: { ...d, board: 'zybo-z7-20', vivado: { fmaxMHz: null }, nextpnr: { fmaxMHz: null } }, c: { error: 'Vivado exited with 1' } }, { image: 'i', routed: true });
  assert.deepEqual(m.examples.basys3['blinky-fpga'], { ...own, nextpnrRouting: { vivado: d.vivado, nextpnr: d.nextpnr, sameNetlist: true, placement: d.placement, routing: d.routing, samePaths: d.samePaths } });
  assert.deepEqual(Object.keys(m.examples), ['basys3', 'zybo-z7-20']);
  const again = mergeMeasurement(m, { a: { board: 'basys3', name: 'blinky-fpga', vivado: { fmaxMHz: 199 }, cells: {}, wires: [] } }, { image: 'i' });
  assert.equal(again.examples.basys3['blinky-fpga'].nextpnrRouting.vivado.fmaxMHz, 171);
  const placed = mergeMeasurement(m, { a: { board: 'basys3', name: 'blinky-fpga', vivado: { fmaxMHz: 160 } } }, { image: 'i', placement: true });
  assert.equal(placed.examples.basys3['blinky-fpga'].nextpnrRouting.vivado.fmaxMHz, 171);
  assert.equal(placed.examples.basys3['blinky-fpga'].nextpnrPlacement.vivado.fmaxMHz, 160);
  // the rows: nextpnr's Fmax against Vivado's on the same routing, the same paths' ratio
  assert.deepEqual(routedRows(m), [
    { board: 'basys3', name: 'blinky-fpga', nextpnr: 175.99, vivado: 171, ratio: 1.03, nets: { fixed: 2, kept: 2, same: 1, left: { const: 2 } }, fallback: null, paths: 0.96 },
    { board: 'zybo-z7-20', name: 'blinky-fpga', nextpnr: null, vivado: null, ratio: null, nets: { fixed: 2, kept: 2, same: 1, left: { const: 2 } }, fallback: null, paths: 0.96 }]);
  assert.deepEqual(routedRows({ examples: { basys3: { 'blinky-fpga': own } } }), []);
  assert.deepEqual(routedTable(m).split('\n').slice(2), ['| basys3 | blinky-fpga | 175.99 | 171 | 1.03 | 0.96 | 2 / 2 / 1 (2) |', '| zybo-z7-20 | blinky-fpga | – | – | – | 0.96 | 2 / 2 / 1 (2) |']);
  const fell = structuredClone(m);
  fell.examples.basys3['blinky-fpga'].nextpnrRouting.routing.fallback = 'fixed routes conflict';
  assert.match(routedTable(fell), /\| 1\.03 \| 0\.96 \| FALLBACK \(fixed routes conflict\) \|/);
});

test('#9216 --out: the scheduled run\'s numbers, the recorded ones kept, each board\'s connections on nextpnr\'s routes added up over the runs; the nets not fixed, why', () => {
  const wires = (n, mean) => [{ counts: { single: 1 }, n, min: mean, mean, max: mean }];
  const d = (board, name, w) => ({ board, name, vivado: { fmaxMHz: 100 }, nextpnr: { fmaxMHz: 80 }, sameNetlist: true, wires: w });
  const old = { examples: { basys3: { 'pong-fpga': { vivado: { fmaxMHz: 132 }, wires: wires(9, 9) } } } };
  const first = routedOut(old, { a: d('basys3', 'blinky-fpga', wires(1, 100)), b: { ...d('basys3', 'vga-fpga', wires(5, 5)), error: 'Vivado exited with 1' } }, { image: 'i' });
  assert.deepEqual(first.examples.basys3['pong-fpga'], old.examples.basys3['pong-fpga']);
  assert.deepEqual(Object.keys(first.examples.basys3), ['blinky-fpga', 'pong-fpga']);
  assert.equal(first.examples.basys3['blinky-fpga'].nextpnrRouting.vivado.fmaxMHz, 100);
  assert.deepEqual(first.routedWires, { basys3: wires(1, 100) });
  assert.deepEqual(first.failed, { basys3: { 'vga-fpga': 'Vivado exited with 1' } });
  assert.deepEqual(routedOut(first, { b: d('basys3', 'vga-fpga', wires(5, 5)) }, { image: 'i' }).failed, { basys3: {} });
  const second = routedOut(first, { a: d('basys3', 'pong-fpga', wires(3, 200)), b: d('cmod-a7', 'pong-fpga', wires(2, 50)) }, { image: 'i' });
  assert.deepEqual(second.routedWires, { basys3: [{ counts: { single: 1 }, n: 4, min: 100, mean: 175, max: 200 }], 'cmod-a7': wires(2, 50) });
  assert.equal(second.examples.basys3['pong-fpga'].vivado.fmaxMHz, 132);
  assert.deepEqual(first.routedWires, { basys3: wires(1, 100) });
  // what a fit reads
  assert.equal(fitWires(second.routedWires['cmod-a7']).samples, 2);
  const rpt = `UNMAPPED\ta\tno node X1Y1/FOO\nFAILED\tb\tnet_b\t${'x'.repeat(400)}\nFIXED\t2\nFAILED\t1\nUNMAPPED\t1\nKEPT\t2\n`;
  assert.deepEqual(routingProblems(rpt), ['UNMAPPED a no node X1Y1/FOO', `FAILED b net_b ${'x'.repeat(285)}`]);
  assert.deepEqual(routingProblems(rpt, 1), ['UNMAPPED a no node X1Y1/FOO']);
  assert.deepEqual(routingProblems(''), []);
});

test('#9216 the scheduled run: a board of each part first; what Vivado did with the routes a result, a broken script or Vivado a failure', () => {
  const order = boardOrder(BOARDS, ['basys3', 'zybo-z7-10']);
  assert.deepEqual(order, ['basys3', 'zybo-z7-10', 'nexys-a7', 'arty-s7', 'urbana', 'arty-a7-35', 'zybo-z7-20', 'boolean', 'arty-a7-100', 'cmod-a7', 'arty-z7-10', 'arty-z7-20']);
  assert.deepEqual([...order].sort(), Object.keys(BOARDS).sort());
  assert.equal(new Set(order.slice(0, 7).map((b) => BOARDS[b])).size, new Set(Object.values(BOARDS)).size);
  const OK = { fixed: 10, failed: 0, unmapped: 0, kept: 10, fallback: null };
  const of = (routing, sameNetlist = true) => routedVerdict({ examples: { b: { x: { nextpnrRouting: { sameNetlist, routing } } } } }, 'b', 'x');
  const failed = (error) => routedVerdict({ examples: {}, failed: { b: { x: error } } }, 'b', 'x');
  assert.deepEqual(of(OK), { result: null, usable: true });
  // Vivado's answer on nextpnr's routes
  assert.deepEqual(of({ ...OK, fallback: 'conflict' }), { result: 'Vivado refused nextpnr\'s routes: conflict' });
  assert.deepEqual(of({ ...OK, fixed: 9, failed: 1, kept: 9 }), { result: 'Vivado refused 1 of 10 routes', usable: true });
  assert.deepEqual(of({ ...OK, fixed: 0, failed: 10, kept: 0 }), { result: 'Vivado refused 10 of 10 routes', usable: false });
  assert.deepEqual(of({ ...OK, kept: 3 }), { result: '3 of 10 fixed routes kept', usable: false });
  assert.deepEqual(failed('Vivado exited with 124'), { result: 'Vivado did not finish in its time' });
  // broken: Vivado's or the script's error, nothing measured
  assert.deepEqual(failed('Vivado exited with 1'), { broken: 'Vivado exited with 1' });
  assert.deepEqual(failed('Vivado did not run'), { broken: 'Vivado did not run' });
  assert.deepEqual(routedVerdict({ examples: {} }, 'b', 'x'), { broken: 'not measured' });
  assert.deepEqual(of(OK, false), { broken: 'not nextpnr\'s netlist' });
  assert.deepEqual(of(null), { broken: 'no count of its routes' });
  assert.deepEqual(of({ ...OK, fixed: 2, unmapped: 8, kept: 2 }), { broken: '8 of 10 routes not found in Vivado\'s device' });
});

// #9229: --placement's and --routed's nextpnr run added --write routed.json to xc7ParArgs', which writes it already; nextpnr
// refused the option given twice before printing a line, and the script said only "nextpnr stopped on an error"
test('#9229 nextpnr\'s arguments for Vivado\'s placement: the open flow\'s, seed 1, each option once; a failure says nextpnr\'s last lines', () => {
  for (const xdc of [false, true]) {
    const args = placementArgs({ part: 'xc7a35tcpg236-1', router: 'router2', xdc });
    assert.deepEqual(args, xc7ParArgs({ part: 'xc7a35tcpg236-1', router: 'router2', seed: 1, xdc }));
    const opts = args.filter((a) => a.startsWith('--'));
    assert.deepEqual(opts, [...new Set(opts)], `an option given twice: ${opts.join(' ')}`);
    for (const [o, v] of [['--write', 'routed.json'], ['--report', 'report.json'], ['--seed', '1']]) assert.equal(args[args.indexOf(o) + 1], v, o);
  }
  // nextpnr's last lines (the blank ones left out), or its arguments when it printed none
  const lines = ['Info: a', '', ...Array.from({ length: 20 }, (_, i) => `Info: line ${i}`), 'ERROR: FIXME: unconstrained IO not supported (pad sw[1])'];
  const said = nextpnrFailure(new Error('nextpnr stopped on an error: FIXME: unconstrained IO not supported (pad sw[1])'), lines, ['--device', 'x']).split('\n');
  assert.equal(said[0], 'nextpnr stopped on an error: FIXME: unconstrained IO not supported (pad sw[1])');
  assert.equal(said[1], 'nextpnr\'s last lines:');
  assert.deepEqual(said.slice(2), [...Array.from({ length: 14 }, (_, i) => `  Info: line ${i + 6}`), '  ERROR: FIXME: unconstrained IO not supported (pad sw[1])']);
  assert.equal(nextpnrFailure(new Error('nextpnr stopped on an error'), ['', ' '], ['--write', 'a', '--write', 'a']),
    'nextpnr stopped on an error\nnextpnr printed nothing; its arguments: --write a --write a');
  assert.equal(nextpnrFailure('boom', [], []), 'boom\nnextpnr printed nothing; its arguments: ');
});

// The recorded comparison (#9216's phase b): Vivado's numbers on nextpnr's routed designs, committed by the maintainer
// (scripts/xc7-timing-vivado.mjs --routed … --update). Until then, this test says so and skips.
test('#9216 the recorded comparison: nextpnr\'s Fmax against Vivado\'s on the same routed design, every example on the boards measured', (t) => {
  const m = fs.existsSync(MEASURED) ? JSON.parse(fs.readFileSync(MEASURED, 'utf8')) : null;
  const rows = routedRows(m);
  if (!rows.length) {
    t.skip(`no routed measurement committed yet (#9216): run scripts/xc7-timing-vivado.mjs --routed --boards ${Object.keys(BOARDS).join(',')} --update, and commit ${path.relative(process.cwd(), MEASURED)}`);
    return;
  }
  for (const r of rows) {
    const id = `${r.board} ${r.name}`;
    assert.ok(BOARDS[r.board], `${id}: a board of BOARDS`);
    const d = m.examples[r.board][r.name].nextpnrRouting;
    assert.equal(d.sameNetlist, true, `${id}: Vivado timed nextpnr's netlist`);
    assert.equal(r.fallback, null, `${id}: Vivado kept nextpnr's routes (no FALLBACK)`);
    assert.ok(r.nets.fixed > 0 && r.nets.kept === r.nets.fixed, `${id}: every route fixed kept (${r.nets.kept} of ${r.nets.fixed})`);
    // a clock timed by both, or by neither (gates-fpga: no clock)
    assert.equal(r.nextpnr === null, r.vivado === null, `${id}: both timed or neither`);
    if (r.ratio !== null) assert.ok(r.ratio > 0, id);
  }
  t.diagnostic(`\n${routedTable(m)}`);
});
