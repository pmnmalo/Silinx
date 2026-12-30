// #11628: a port of the top module declared of another range than n-1 downto 0 ((0 to 1), (3 downto 2), (5 downto 5), [0:1], [3:2]) gets the
// pins that the constraints give its bits, with the open toolchain: the netlist's ports of the ranges that the design declares, though the
// flat Verilog's vectors are all [n-1:0], and nextpnr's routed design read back as the design declares them. The builds of each family are in
// test/port-ranges-*.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { ucfPort } from '../core/board-constraints.js';
import { constraintsDiagnostics } from '../core/constraints-check.js';
import { portBits as emulatedBits } from '../core/emulate.js';
import { captureSources } from '../core/ila-insert.js';
import { portNets } from '../core/pin-planning.js';
import { Simulator } from '../core/simulator.js';
import { primitiveSources } from '../core/unisim.js';
import { nextpnrIce40Node, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { declaredPorts, portBits, withPortRanges } from '../packages/silinx-fpga/src/nextpnr-ports.js';
import { portBitName, portIndex } from '../packages/silinx-fpga/src/port-names.js';
import { routedPortsAs } from '../core/flow-models-nextpnr.js';

const net = (ports, netnames = {}) => JSON.stringify({ modules: { top: { ports, netnames, cells: {} } } });
const names = (json, top = 'top') => portBits(json, top).map(b => b.name);
const input = (lang, text) => { const lib = compile([{ path: 'top', lang, text }]), d = elaborate(lib, 'top'); assert.deepEqual([...lib.errors, ...d.diags], []); return synthesisInput(d); };

test('a port\'s bits by their declared indexes: from an offset, downwards or upwards, one bit', () => {
  const p = (n, x = {}) => ({ direction: 'output', bits: Array.from({ length: n }, (_, i) => i + 2), ...x });
  assert.deepEqual(names(net({ a: p(1), b: p(3), c: p(2, { offset: 4 }), d: p(3, { upto: 1 }), e: p(2, { offset: 2, upto: 1 }), f: p(1, { offset: 3 }) })),
    ['a', 'b[0]', 'b[1]', 'b[2]', 'c[4]', 'c[5]', 'd[2]', 'd[1]', 'd[0]', 'e[3]', 'e[2]', 'f[3]']);
  // (a vector of one bit from 0 is the port to nextpnr, its bit's own name kept beside, #2518)
  assert.deepEqual(portBits(net({ a: p(1), f: p(1, { offset: 3 }) }), 'top'), [{ name: 'a', bit: 'a[0]' }, { name: 'f[3]' }]);
  assert.deepEqual([portIndex(p(4), 1), portIndex(p(4, { offset: 2, upto: 1 }), 0), portBitName('q', p(1), 0)], [1, 5, 'q']);
});

test('the ranges of the top\'s ports beside the flat Verilog, whose vectors stay [n-1:0]: those of another range alone', () => {
  const v = input('vhdl', `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (s : in std_logic; n : in std_logic_vector(3 downto 0); z : in std_logic_vector(0 downto 0); u : in unsigned(0 to 3); i : in integer range 0 to 7;
  io : inout std_logic_vector(5 downto 4); q : out std_logic_vector(3 to 3)); end;
architecture a of top is begin q(3) <= s xor n(0) xor z(0) xor u(0); io <= "ZZ" when i = 2 else "01"; end;`);
  assert.deepEqual(v.ranges, { u: { left: 0, right: 3 }, io: { left: 5, right: 4 }, q: { left: 3, right: 3 } });
  assert.match(v.text, /^ {2}input wire \[3:0\] u,$/m);
  assert.match(v.text, /^ {2}inout logic \[1:0\] io,$/m);
  assert.deepEqual(input('verilog', 'module top(input [0:1] a, input [7:4] b, input [2:0] c, input [0:0] d, input e, output [2:2] \\q[0] );\n  assign \\q[0] = ^{a, b, c, d, e};\nendmodule\n').ranges,
    { a: { left: 0, right: 1 }, b: { left: 7, right: 4 }, 'q[0]': { left: 2, right: 2 } });
  assert.equal('ranges' in input('verilog', 'module top(input [3:0] a, output y);\n  assign y = ^a;\nendmodule\n'), false);
});

test('the netlist with the ranges declared: only the names change; with none, the same text', () => {
  const y = { direction: 'output', bits: [4, 5] }, json = net({ y, a: { direction: 'input', bits: [2] } }, { y: { hide_name: 0, bits: [4, 5] } });
  assert.equal(withPortRanges(json, 'top', undefined), json);
  assert.equal(withPortRanges(json, 'top', {}), json);
  for (const [left, right, more] of [[0, 1, { upto: 1 }], [3, 2, { offset: 2 }], [2, 3, { offset: 2, upto: 1 }], [1, 0, {}]]) {
    const m = JSON.parse(withPortRanges(json, 'top', { y: { left, right } })).modules.top;
    assert.deepEqual([m.ports.y, m.netnames.y, m.ports.a], [{ ...y, ...more }, { hide_name: 0, bits: [4, 5], ...more }, { direction: 'input', bits: [2] }]);
  }
  // a range of another width, or of no port, changes nothing; a name that starts with a digit, escaped in Yosys's JSON
  assert.deepEqual(JSON.parse(withPortRanges(json, 'top', { y: { left: 0, right: 2 }, w: { left: 0, right: 1 } })), JSON.parse(json));
  assert.deepEqual(names(withPortRanges(net({ '\\1y': y }), 'top', { '1y': { left: 0, right: 1 } })), ['\\1y[1]', '\\1y[0]']);
  const r = { top: 'top', files: { 'top.json': json, 'top_syn.v': '' } };
  assert.equal(declaredPorts(r, {}), r);
  assert.deepEqual(names(declaredPorts(r, { ranges: { y: { left: 0, right: 1 } } }).files['top.json']), ['y[1]', 'y[0]', 'a']);
});

test('nextpnr\'s routed design, whose ports are written from their bit 0: turned as the netlist declares them; the others as they are', () => {
  const given = net({ y: { direction: 'output', bits: [4, 5], upto: 1 }, z: { direction: 'output', bits: [6, 7], offset: 2 } });
  const routed = net({ y: { direction: 'output', bits: [21, 20] }, z: { direction: 'output', bits: [22, 23], offset: 2 } });
  const m = JSON.parse(routedPortsAs(routed, given, 'top')).modules.top;
  assert.deepEqual(m.ports, { y: { direction: 'output', bits: [20, 21], upto: 1 }, z: { direction: 'output', bits: [22, 23], offset: 2 } });
  assert.deepEqual(names(JSON.stringify({ modules: { top: m } })), ['y[1]', 'y[0]', 'z[2]', 'z[3]']);
  assert.equal(routedPortsAs(routed, net({ y: { direction: 'output', bits: [4, 5] } }), 'top'), routed);
});

test('the Post-Synthesis and Post-Place & Route models of a design with such ports (iCE40): a test bench is right on them as on the design, no warning', { timeout: 300000 }, async () => {
  const DUT = { path: 'top.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity top is port (a : in std_logic_vector(0 to 2); y : out std_logic_vector(0 to 2); z : out std_logic_vector(5 downto 4)); end;
architecture r of top is begin y <= a(1) & a(0) & (a(2) and a(0)); z <= a(2) & a(0); end;
` };
  const tb = map => ({ path: 'tb.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity tb is end;
architecture t of tb is signal a, y : std_logic_vector(0 to 2); signal z : std_logic_vector(5 downto 4);
begin
  d : entity work.top port map (${map});
  process begin
    a <= "100"; wait for 50 ns; assert y = "010" and z = "01" report "100" severity error;
    a <= "011"; wait for 50 ns; assert y = "100" and z = "10" report "011" severity error;
    a <= "101"; wait for 50 ns; assert y = "011" and z = "11" report "101" severity error;
    report "end"; wait;
  end process;
end;
` });
  // (its ports connected whole, and bit by bit)
  const BENCHES = [tb('a => a, y => y, z => z'), tb('a(0) => a(0), a(1) => a(1), a(2) => a(2), y(0) => y(0), y(1) => y(1), y(2) => y(2), z(5) => z(5), z(4) => z(4)')];
  const files = {}, log = [];
  const r = await runOpenFlow({ top: 'top', family: 'ice40', device: 'ice40up5k', pkg: 'sg48', steps: ['synth', 'postsynth', 'translate', 'par', 'postpar'] }, { log: l => log.push(l), sources: () => [DUT], ucf: null, yosys: yosysNode,
    nextpnr: { ice40: nextpnrIce40Node() }, write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save: () => {} });
  assert.ok(r.ok, r.error);
  const run = (dut, TB) => {
    const all = [...primitiveSources([dut, TB]), dut, TB], lib = compile(all), d = elaborate(lib, 'tb');
    assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), [], dut.path);
    const s = new Simulator(d);
    s.run(1e6);
    return s.log.map(e => `${e.kind} ${e.text}`);
  };
  for (const bench of BENCHES) {
    const said = run(DUT, bench);
    assert.equal(said.length, 1);
    for (const n of ['netgen/synthesis/top_synthesis.v', 'netgen/par/top_timesim.v']) assert.deepEqual(run({ path: n, lang: 'verilog', text: files[n] }, bench), said, n);
  }
});

test('what reads the ports: I/O Pin Planning, Check Constraints, the Board Emulator, the logic analyzer and the timing report name a bit by its index', { timeout: 300000 }, async () => {
  for (const [range, bits] of [['0 to 3', [0, 1, 2, 3]], ['7 downto 4', [7, 6, 5, 4]]]) {
    const src = { path: 'top.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk : in std_logic; sw : in std_logic_vector(${range}); led : out std_logic_vector(${range})); end;
architecture r of top is signal q : std_logic_vector(${range}); begin
  process (clk) begin if rising_edge(clk) then q <= sw; end if; end process;
  led <= q;
end;
` };
    const design = elaborate(compile([src]), 'top'), ports = design.top.ports.map(ucfPort), named = (n, [l, r] = '<>') => bits.map(i => `${n}${l}${i}${r}`);
    assert.deepEqual(portNets(ports), ['clk', ...named('sw'), ...named('led')]);
    const pins = ['2', '3', '4', '6', '9', '10', '11', '12'], places = [['clk', '35'], ...[...named('sw', '[]'), ...named('led', '[]')].map((n, i) => [n, pins[i]])], pcf = places.map(([n, p]) => `set_io ${n} ${p}\n`).join('');
    const check = text => constraintsDiagnostics('pcf', text, { ports, top: 'top', device: { family: 'ice40', part: 'ice40up5k', package: 'sg48' } }).map(d => d.message);
    assert.deepEqual(check(pcf), []);
    // (the design's bits, the most significant first, each at its place in the value)
    assert.deepEqual(emulatedBits(design.top.ports[2]).map(b => [b.name, b.pos]), named('led').map((n, i) => [n, 3 - i]));
    const c = captureSources(design, { clock: 'clk', depth: 256, pre: 4, probes: ['q'], trigger: { combine: 'and', conditions: [{ probe: 'q', op: '=', value: '1' }] } }, { family: 'spartan3e' });
    assert.deepEqual(c.errors, []);
    const wrapped = elaborate(compile([...primitiveSources([src, ...c.sources]), src, ...c.sources]), c.top);
    const [left, right] = [bits[0], bits.at(-1)];
    assert.deepEqual(synthesisInput(wrapped).ranges, { sw: { left, right }, led: { left, right } });
    const files = {}, log = [];
    // (a register for each bit, named by its index: the report's paths join it to the port's bit of that index)
    const each = f => bits.map(f), own = { ...src, text: `${src.text.slice(0, src.text.indexOf('architecture'))}architecture r of top is signal ${each(i => `r${i}`).join(', ')} : std_logic; begin
  process (clk) begin if rising_edge(clk) then ${each(i => `r${i} <= sw(${i});`).join(' ')} end if; end process;
  ${each(i => `led(${i}) <= r${i};`).join(' ')}
end;
` };
    const r = await runOpenFlow({ top: 'top', family: 'ice40', device: 'ice40up5k', pkg: 'sg48', steps: ['synth', 'translate', 'par'] }, { log: l => log.push(l), sources: () => [own], ucf: pcf, ucfName: 'top.pcf', yosys: yosysNode,
      nextpnr: { ice40: nextpnrIce40Node() }, write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save: () => {} });
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    const paths = files['open/timing.txt'].split('Critical path ').slice(1).map(p => [/\b(sw|led)\[(\d)\]/.exec(p), /\br(\d)_/.exec(p)]);
    assert.deepEqual(paths.map(([port]) => port?.[1]), ['sw', 'led'], files['open/timing.txt']);
    for (const [port, reg] of paths) assert.ok(bits.includes(+port[2]) && port[2] === reg?.[1], files['open/timing.txt']);
  }
});
