// The Library modules an FPGA's build uses and its Modules do not list (#11288, core/library-used.js): those of its top's
// hierarchy alone, through one another, a package's too; its own module of a name before the Library's; listed with one write
// of the bench; nothing the second time; a bench that cannot be written left as it was, said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unlistedModules, withUsed, listUsed, addedLine, notAddedLine } from '../core/library-used.js';

const v = (path, text, role = 'design') => ({ path, lang: 'verilog', role, text }), vhd = (path, text) => ({ path, lang: 'vhdl', role: 'design', text });
const TOP = v('fpga/src/top.v', 'module top(input a, output y); gate u(a, y); endmodule');
const LIB = [v('lib/gate.v', 'module gate(input a, output y); inv i(a, y); endmodule'), v('lib/inv.v', 'module inv(input a, output y); assign y = ~a; endmodule'), v('lib/other.v', 'module other(input a); endmodule')];
const node = { id: 'fpga', kind: 'fpga', module: 'top' }, names = (n, s) => unlistedModules(n, s).map((u) => u.name);

test('#11288 what the top\'s hierarchy uses alone, through another module; what is listed is not given again', () => {
  assert.deepEqual(unlistedModules(node, [TOP, ...LIB]), [{ name: 'gate', file: 'lib/gate.v' }, { name: 'inv', file: 'lib/inv.v' }]);
  assert.deepEqual(names({ ...node, modules: ['GATE'] }, [TOP, ...LIB]), ['inv']);
  assert.deepEqual(names({ ...node, modules: ['gate', 'inv'] }, [TOP, ...LIB]), []);
  assert.deepEqual([names({ ...node, module: null }, [TOP, ...LIB]), names({ ...node, module: 'none' }, [TOP, ...LIB]), names(node, [TOP])], [[], [], []]);
});

test('#11288 its own module of that name wins; another device\'s and a test bench\'s are not read', () => {
  assert.deepEqual(names(node, [TOP, ...LIB, v('fpga/src/gate.v', 'module gate(input a, output y); assign y = a; endmodule')]), []);
  assert.deepEqual(names(node, [TOP, ...LIB, v('uno/gate.v', 'module gate(input a, output y); assign y = a; endmodule'), v('fpga/sim/gate.v', 'module gate; endmodule', 'sim')]), ['gate', 'inv']);
});

test('#11288 a file of several modules, one of them listed: its others come with it', () => {
  const two = v('lib/two.v', 'module gate(input a, output y); inv i(a, y); endmodule\nmodule inv(input a, output y); assign y = ~a; endmodule');
  assert.deepEqual(names({ ...node, modules: ['gate'] }, [TOP, two]), []);
});

test('#11288 VHDL: an entity, a package used and one named by its place, a generate\'s instance', () => {
  const top = vhd('fpga/src/top.vhd', `library ieee; use ieee.std_logic_1164.all; use work.p.all;
entity top is port(a : in std_logic; y : out std_logic); end;
architecture r of top is begin g : for i in 0 to 0 generate u : entity work.gate port map(a, y); end generate; end;`);
  const lib = [vhd('lib/gate.vhd', `library ieee; use ieee.std_logic_1164.all;
entity gate is port(a : in std_logic; y : out std_logic); end;
architecture r of gate is constant k : integer := work.q.z; begin y <= a; end;`), vhd('lib/p.vhd', 'package p is constant c : integer := 1; end p;'),
  vhd('lib/q.vhd', 'package q is constant z : integer := 1; end q;'), vhd('lib/r.vhd', 'package r is constant z : integer := 1; end r;')];
  assert.deepEqual(names(node, [top, ...lib]).sort(), ['gate', 'p', 'q']);
});

test('#11288 a build with them, the node not changed', () => {
  const n = { ...node, modules: ['pll'] }, r = withUsed(n, [TOP, ...LIB]);
  assert.deepEqual([r.node.modules, r.list.length, n.modules], [['pll', 'gate', 'inv'], 2, ['pll']]);
  assert.equal(withUsed(node, [TOP]).node, node);
});

const bench = () => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: ['fpga', 'fpga2'].map((label, k) => ({ id: `F${k + 1}`, type: 'fpga-basys2', x: 0, y: 90 * k, label, module: 'top' })), wires: [], cables: [] });
function store(fail = null) {
  const P = { bench: bench(), writes: 0, readFile: async () => P.bench, readSources: async () => [TOP, { ...TOP, path: 'fpga2/src/top.v' }, ...LIB],
    writeFile: async (n, f, t, o) => { assert.ok(o.ifMatch); if (fail) throw new Error(fail); P.bench = t; P.writes++; } };
  return P;
}
const modulesOf = (P) => JSON.parse(P.bench).parts.map((p) => p.modules);

test('#11288 listed on the bench with one write, a line a device; nothing said nor written the second time; one device alone', async () => {
  const P = store(), r = await listUsed(P, 'p');
  assert.deepEqual(r.lines, ['fpga', 'fpga2'].map((d) => `${d}: gate (lib/gate.v), inv (lib/inv.v) used and not in its Modules: added`));
  assert.deepEqual([P.writes, modulesOf(P), r.text === P.bench], [1, [['gate', 'inv'], ['gate', 'inv']], true]);
  assert.deepEqual([await listUsed(P, 'p'), P.writes], [{ lines: [], text: null }, 1]);
  const Q = store();
  await listUsed(Q, 'p', ['fpga2']);
  assert.deepEqual(modulesOf(Q), [undefined, ['gate', 'inv']]);
});

test('#11288 a bench that cannot be written: as it was, said', async () => {
  const P = store('read only'), r = await listUsed(P, 'p', ['fpga']);
  assert.deepEqual([r.lines, r.text, P.bench], [['fpga: gate (lib/gate.v), inv (lib/inv.v) used and not in its Modules, not added (read only): built with them'], null, bench()]);
  assert.equal(addedLine('a', [{ name: 'g', file: 'lib/g.v' }]), 'a: g (lib/g.v) used and not in its Modules: added');
  assert.match(notAddedLine('a', [{ name: 'g', file: 'lib/g.v' }], 'x'), /not added \(x\): built with it$/);
});
