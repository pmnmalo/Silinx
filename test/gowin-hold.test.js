// nextpnr-himbaechel-gowin's false hold checks (#6847, packages/silinx-fpga/src/gowin-hold.js): its timing model checks a 32/36-bit
// single-port block RAM's port B address, a copy of port A, four times over (nextpnr's issue #1803). Its log's hold violations read
// (the count, the endpoint of each path shown); those all at an ADB pin of a 32/36-bit SP or SPX9, and every one shown, recognised,
// with their warning; any other (a flip-flop's, port A's, a narrower or a dual-port block RAM's), or more counted than shown (nextpnr
// shows the ten worst: micro80's 36 on the GW2AR-18C), not. On logs and netlists made after micro80's; the flow on them, through a
// stand-in for nextpnr: routed again and warned, or failed as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdViolations, falseHolds, falseHoldsWarning } from '../packages/silinx-fpga/src/gowin-hold.js';
import { runFlow } from '../packages/silinx-fpga/src/node.js';

// nextpnr's report of hold violations: its count, then each path shown ending at an endpoint "cell.port"
const path = (end, kind = 'ERROR') => [`${kind}: Hold/min time violation for clock 'posedge clk_IBUF_I_O':`, 'Info:       type curr  total name',
  'Info:   clk-to-q  0.20  0.20 Source cpu.do_reset_DFF_Q.Q', 'Info:    routing  0.64  0.84 Net cpu.do_reset (29,24) -> (30,26)',
  'Info:                          Sink cpu.rom.0.0_AD_LUT4_F.I0', `Info:       hold -0.12  1.47 Source ${end}`, 'Info: 0.43 ns logic, 1.04 ns routing', ''];
const log = (count, ends, kind) => ['Info: Max frequency for clock \'clk_IBUF_I_O\': 135.15 MHz (PASS at 27.00 MHz)', '',
  `Info: ${count} Hold/min time violations (showing 10 worst paths):`, '', ...ends.flatMap(e => path(e, kind)), `0 warnings, ${ends.length} errors`];
const ROM = ['cpu.rom.0.0.ADB13', 'cpu.rom.0.0.ADB13', 'cpu.rom.0.0.ADB13', 'cpu.rom.0.0.ADB13', 'cpu.rom.0.0.ADB6', 'cpu.rom.0.0.ADB6',
  'cpu.rom.0.0.ADB6', 'cpu.rom.0.0.ADB6', 'cpu.rom.0.0.ADB8', 'cpu.rom.0.0.ADB8'];
// a netlist of cells { name: [type, BIT_WIDTH] } (Yosys's JSON: its parameters in binary)
const netlist = cells => JSON.stringify({ modules: { micro80_top: { attributes: { top: '1' }, cells: Object.fromEntries(Object.entries(cells).map(([n, [type, w]]) =>
  [n, { type, parameters: w == null ? {} : { BIT_WIDTH: w.toString(2).padStart(32, '0') }, connections: {} }])) } } });
const MICRO80 = netlist({ 'cpu.rom.0.0': ['SPX9', 36], 'memory.0.0': ['SPX9', 9], 'cpu.do_reset_DFF_Q': ['DFF'] });

test('nextpnr\'s hold violations read from its log: the count it gives, the endpoint of each path shown; none, null', () => {
  assert.deepEqual(holdViolations(log(36, ROM)), { count: 36, shown: ROM.map(e => ({ cell: 'cpu.rom.0.0', port: e.slice(12) })) });
  // (allowed to fail, its paths are warnings: the same read; a cell's name with dots, its port after the last)
  assert.deepEqual(holdViolations(log(2, ['a.b.c.ADB1', 'x.D'], 'Warning')).shown, [{ cell: 'a.b.c', port: 'ADB1' }, { cell: 'x', port: 'D' }]);
  assert.equal(holdViolations(['Info: Max frequency for clock \'clk\': 135.15 MHz (PASS at 27.00 MHz)', '0 warnings, 0 errors']), null);
  assert.equal(holdViolations([]), null);
});

// micro80's paths shown, eight of them: its pins ADB6, ADB8, ADB13
const EIGHT = ROM.slice(0, 8);

test('every violation shown at port B\'s address of a 36-bit SPX9: false, its pins, the count, the warning', () => {
  const r = falseHolds(log(8, EIGHT), MICRO80, 'micro80_top');
  assert.deepEqual(r, { count: 8, rams: { 'cpu.rom.0.0': ['ADB6', 'ADB13'] } });
  assert.equal(falseHoldsWarning(r), '8 hold check(s) of nextpnr not met, on port B\'s address of the block RAM cpu.rom.0.0 (ADB6, ADB13): a copy of its port '
    + 'A, whose own checks on the same nets are met; nextpnr times a 32/36-bit single-port block RAM\'s port B four times over (nextpnr\'s issue #1803, '
    + 'fixed after its last YoWASP package): routed regardless');
  // (a 32-bit SP the same; two block RAMs, each named; the netlist's top found by its attribute when not named)
  const two = netlist({ ram32: ['SP', 32], 'cpu.rom.0.0': ['SPX9', 36] });
  assert.deepEqual(falseHolds(log(2, ['ram32.ADB0', 'cpu.rom.0.0.ADB13']), two, 'other'), { count: 2, rams: { ram32: ['ADB0'], 'cpu.rom.0.0': ['ADB13'] } });
  assert.ok(falseHoldsWarning({ count: 2, rams: { ram32: ['ADB0'], 'cpu.rom.0.0': ['ADB13'] } }).startsWith(
    '2 hold check(s) of nextpnr not met, on port B\'s address of the block RAM ram32 (ADB0), cpu.rom.0.0 (ADB13): '));
});

test('more violations counted than shown: not false, though every one shown is (one unseen could be real; micro80\'s 36, ten shown)', () => {
  assert.equal(falseHolds(log(36, ROM), MICRO80, 'micro80_top'), null);
  assert.equal(falseHolds(log(11, ROM), MICRO80, 'micro80_top'), null);
  // (the eleventh, unseen, a flip-flop's: the log the same but its count)
  assert.deepEqual(falseHolds(log(10, ROM), MICRO80, 'micro80_top'), { count: 10, rams: { 'cpu.rom.0.0': ['ADB6', 'ADB8', 'ADB13'] } });
});

test('a hold violation of any other kind among those shown: not false, the flow fails as before', () => {
  // (a flip-flop's D; port A's address; a 9-bit SPX9's; a dual-port block RAM's port B; a cell the netlist does not have)
  for (const [end, why] of [['cpu.do_reset_DFF_Q.D', 'a flip-flop'], ['cpu.rom.0.0.AD3', 'port A'], ['memory.0.0.ADB3', 'a 9-bit SPX9'],
    ['dp.ADB3', 'a DPX9'], ['gone.ADB3', 'no such cell']]) {
    const net = netlist({ 'cpu.rom.0.0': ['SPX9', 36], 'memory.0.0': ['SPX9', 9], 'cpu.do_reset_DFF_Q': ['DFF'], dp: ['DPX9', 36] });
    assert.equal(falseHolds(log(10, [...ROM.slice(0, 9), end]), net, 'micro80_top'), null, why);
  }
  // (no hold violation: a missed clock's failure, or none)
  assert.equal(falseHolds(['ERROR: Max frequency for clock \'clk_IBUF_I_O\': 20.00 MHz (FAIL at 27.00 MHz)'], MICRO80, 'micro80_top'), null);
  assert.equal(falseHolds(log(3, []), MICRO80, 'micro80_top'), null);
});

// the flow's Place & Route on the GW2AR-18C through a stand-in for nextpnr: its log of hold violations (ends, count) and its exit 1, then,
// allowed to fail, the same as warnings and its routed design
const CST_TEXT = 'IO_LOC "clk" 4;\nIO_PORT "clk" IO_TYPE=LVCMOS33;\n// create_clock -name clk -period 37.037 [get_ports {clk}]\n';
const NETLIST = JSON.stringify({ modules: { top: { attributes: { top: '1' }, ports: { clk: { direction: 'input', bits: [2] } }, netnames: { clk: { bits: [2] } },
  cells: { 'cpu.rom.0.0': { type: 'SPX9', parameters: { BIT_WIDTH: (36).toString(2).padStart(32, '0') }, port_directions: { CLK: 'input' }, connections: { CLK: [2] } },
    'cpu.do_reset_DFF_Q': { type: 'DFF', parameters: {}, port_directions: { CLK: 'input' }, connections: { CLK: [2] } } } } } });
async function place(count, ends) {
  const runs = [], log2 = [];
  const nextpnr = {
    async run(args, files, onLine) {
      runs.push(args.includes('--timing-allow-fail'));
      onLine('Info: constraining clock net \'clk_IBUF_I_O\' to 27.00 MHz');
      for (const l of log(count, ends, args.includes('--timing-allow-fail') ? 'Warning' : 'ERROR')) onLine(l);
      if (!args.includes('--timing-allow-fail')) throw new Error('nextpnr exited with code 1');
      return { 'report.json': JSON.stringify({ fmax: { clk_IBUF_I_O: { achieved: 135.15, constraint: 27 } }, utilization: {} }), 'routed.json': '{}' };
    },
  };
  const files = { 'open/top.json': NETLIST };
  const io = { log: l => log2.push(l), ucf: CST_TEXT, ucfName: 'top.cst', nextpnr: { gowin: nextpnr }, write: (n, d) => { files[n] = d; return `build/${n}`; },
    read: n => files[n] ?? null, save: () => {} };
  const r = await runFlow({ top: 'top', family: 'gowin', device: 'gw2ar-18c', pkg: 'qn88', speed: '-8', steps: ['translate', 'par'], synthUpToDate: true }, io);
  return { r, runs, log: log2 };
}

test('the flow: false hold checks, all shown, routed again and in one warning; more than shown, or another, fails as before', async () => {
  const ok = await place(2, ['cpu.rom.0.0.ADB6', 'cpu.rom.0.0.ADB13']);
  assert.ok(ok.r.ok, ok.r.error);
  assert.deepEqual(ok.runs, [false, true]);
  assert.deepEqual(ok.log.filter(l => /warning/i.test(l)), [`WARNING:Place - ${falseHoldsWarning({ count: 2, rams: { 'cpu.rom.0.0': ['ADB6', 'ADB13'] } })}`]);
  assert.ok(ok.log.includes('Clock clk: 135.15 MHz (met, 27 MHz asked)'), ok.log.join('\n'));
  for (const [count, ends, why] of [[11, ROM, 'one unseen'], [2, ['cpu.rom.0.0.ADB6', 'cpu.do_reset_DFF_Q.D'], 'a flip-flop\'s']]) {
    const bad = await place(count, ends);
    assert.equal(bad.r.ok, false, why);
    assert.deepEqual(bad.runs, [false], why);
    assert.match(bad.r.error, /nextpnr-himbaechel-gowin failed: nextpnr exited with code 1/, why);
  }
});
