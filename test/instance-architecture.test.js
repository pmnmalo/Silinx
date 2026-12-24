// The architecture an instance names (#10264): entity work.t(inv), a component's configuration specification, a
// configuration declaration; what each reader of the hierarchy takes (the simulation, the synthesis's input, Check Syntax,
// the hierarchy's lists, the files a top needs, the translation to Verilog, the conversion to a schematic).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, implRoots, simulate, topCandidates } from '../core/compile.js';
import { toVerilog } from '../core/synth-verilog.js';
import { hdlCheck } from '../core/hdl-check.js';
import { designChecks } from '../core/lint.js';
import { topFiles } from '../core/top-hierarchy.js';
import { libSimBenches } from '../core/sim-hierarchy.js';
import { instanceTree, moduleUses } from '../core/module-uses.js';
import { signalDrivers } from '../core/hdl-drivers.js';
import { translateSource } from '../core/translate.js';
import { convertModuleToSchematic } from '../core/hdl-to-sch.js';
import { hdlText } from '../web/js/i18n-hdl.js';

const HEAD = 'library ieee;\nuse ieee.std_logic_1164.all;\n';
const PORTS = 'port (x : in std_logic; y : out std_logic);';
const ENTITY = `${HEAD}entity t is ${PORTS} end;\n`;
const INV = 'architecture inv of t is begin y <= not x; end;\n', BUF = 'architecture buf of t is begin y <= x; end;\n';
const MAP = ' port map (x => x, y => y);';
const component = n => `component ${n} ${PORTS} end component;`;
const src = (path, text) => ({ path, text, lang: /\.v$/.test(path) ? 'verilog' : 'vhdl' });
const T = src('t.vhd', ENTITY + INV + BUF);
/** A top with the instance on its line 8, `decl` on its line 6. */
const top = (inst, decl = '') => src('top.vhd', `${HEAD}entity top is ${PORTS} end;\n\narchitecture rtl of top is\n${decl}\nbegin\n${inst}\nend;\n`);
const said = list => list.map(e => `${e.file}:${e.line}: ${e.severity}: ${e.message}`);

/** The design run with x = '0' and '1': its y as text, or its messages (every one, the warnings too). */
function run(...sources) {
  const lib = compile(sources), d = elaborate(lib, 'top'), all = said([...lib.errors, ...d.diags]);
  if (all.length) return all;
  const bench = src('tb.vhd', `${HEAD}entity tb is end;\narchitecture sim of tb is\n  signal x, y : std_logic := '0';\nbegin\n  u : entity work.top port map (x => x, y => y);\n  process begin\n    wait for 1 ns; report std_logic'image(y); x <= '1'; wait for 1 ns; report std_logic'image(y); wait;\n  end process;\nend;\n`);
  const r = simulate([...sources, bench], 'tb', { until: 10000 });
  assert.deepEqual(said(r.errors), []);
  return r.sim.log.map(l => /'([01UX])'/.exec(l.text ?? l.message ?? String(l))?.[1]).filter(Boolean).join('');
}

test('#10264 an instance takes the architecture it names; the last analysed when it names none', () => {
  assert.equal(run(T, top(`u : entity work.t(inv)${MAP}`)), '10');
  assert.equal(run(T, top(`u : entity work.t(INV)${MAP}`)), '10');
  assert.equal(run(T, top(`u : entity work.t(buf)${MAP}`)), '01');
  assert.equal(run(T, top(`u : entity work.t${MAP}`)), '01');
  assert.equal(run(T, top(`u : t${MAP}`, component('t'))), '01');
  // both in one design
  assert.equal(run(T, top('a : entity work.t(inv) port map (x => x, y => s);\nb : entity work.t(buf) port map (x => s, y => y);', 'signal s : std_logic;')), '10');
});

test('#10264 the architectures in files of their own, each with its own declarations and packages', () => {
  const pkg = src('p.vhd', `${HEAD}package p is constant ONE : std_logic := '1'; end;\n`);
  const inv = src('inv.vhd', `${HEAD}use work.p.all;\narchitecture inv of t is signal s : std_logic; begin s <= x xor ONE; y <= s; end;\n`);
  const buf = src('buf.vhd', `${HEAD}architecture buf of t is signal s : std_logic; begin s <= x; y <= s; end;\n`);
  for (const files of [[src('t.vhd', ENTITY), pkg, inv, buf], [src('t.vhd', ENTITY + INV.replace('inv', 'other')), pkg, inv, buf]]) {
    assert.equal(run(...files, top(`u : entity work.t(inv)${MAP}`)), '10');
    assert.equal(run(...files, top(`u : entity work.t${MAP}`)), '01');
  }
  // the files a top needs: those of the architecture it takes
  const needs = arch => [...topFiles(compile([src('t.vhd', ENTITY), pkg, inv, buf, top(`u : entity work.t(${arch})${MAP}`)]), 'top').files].sort();
  assert.deepEqual(needs('inv'), ['inv.vhd', 'p.vhd', 't.vhd', 'top.vhd']);
  assert.deepEqual(needs('buf'), ['buf.vhd', 't.vhd', 'top.vhd']);
});

test('#10264 an architecture that is not there is an error at its instance, in Portuguese too', () => {
  const message = "entity 't' has no architecture 'nope' (it has inv, buf)";
  const s = [T, top(`u : entity work.t(nope)${MAP}`)];
  assert.deepEqual(run(...s), [`top.vhd:8: error: ${message}`]);
  assert.deepEqual(hdlCheck({ path: 'top.vhd', sources: s }).diags.filter(d => d.severity === 'error').map(d => [d.line, d.message]), [[8, message]]);
  assert.equal(hdlText(message), "a entidade 't' não tem a arquitetura 'nope' (tem inv, buf)");
  // a Verilog module, a primitive and a simulation model in the design's place have no names to check
  assert.equal(run(src('t.v', 'module t(input x, output y); assign y = ~x; endmodule\n'), top(`u : entity work.t(rtl)${MAP}`)), '10');
  assert.equal(run({ ...T, netlist: 'postsynth' }, top(`u : entity work.t(rtl)${MAP}`)), '01');
});

test('#10264 an architecture that instantiates another of its own entity ends; the entity stays a root', () => {
  const two = src('top.vhd', `${HEAD}entity top is ${PORTS} end;\narchitecture leaf of top is begin y <= not x; end;\narchitecture rtl of top is begin u : entity work.top(leaf)${MAP} end;\n`);
  assert.equal(run(two), '10');
  const lib = compile([two]);
  assert.deepEqual(topCandidates(lib), ['top']);
  assert.deepEqual(implRoots(lib), ['top']);
  assert.deepEqual(instanceTree(lib, 'top'), [{ instance: 'u', module: 'top', children: [] }]);
  assert.deepEqual([...topFiles(lib, 'top').modules], ['top']);
  // two that instantiate each other never end: refused as a module that contains itself (#10244), once
  const each = src('top.vhd', `${HEAD}entity top is ${PORTS} end;\narchitecture a of top is begin u : entity work.top(b)${MAP} end;\narchitecture b of top is begin u : entity work.top(a)${MAP} end;\n`);
  assert.deepEqual(run(each), ["top.vhd:5: error: module 'top' contains itself, through 'top' (instance 'u')"]);
});

test('#10264 what the synthesis reads and the design checks are the architecture named', () => {
  const design = arch => elaborate(compile([T, top(`u : entity work.t(${arch})${MAP}`)]), 'top');
  const inv = toVerilog(design('inv')).text, buf = toVerilog(design('buf')).text;
  assert.match(inv, /~/);
  assert.doesNotMatch(buf, /~/);
  const lib = compile([T, top(`u : entity work.t(inv)${MAP}`)]);
  assert.deepEqual(designChecks(lib, elaborate(lib, 'top')).map(d => d.message), []);
});

test('#10264 a configuration specification binds its region\'s instances', () => {
  const use = (spec, inst = `u : t${MAP}`, comp = 't') => run(T, top(inst, `${component(comp)} ${spec}`));
  assert.equal(use('for u : t use entity work.t(inv);'), '10');
  assert.equal(use('for all : t use entity work.t(inv); end for;'), '10');
  assert.equal(use('for others : t use entity work.t(inv) port map (x => x, y => y);'), '10');
  assert.equal(use('for all : k use entity work.t(inv);', `u : k${MAP}`, 'k'), '10');   // (a component of another name)
  assert.equal(use('for u : k use entity work.t;', `u : k${MAP}`, 'k'), '01');
  // the named one, the rest by `others`
  assert.equal(run(T, top('a : t port map (x => x, y => s);\nb : t port map (x => s, y => y);', `${component('t')} signal s : std_logic; for a : t use entity work.t(inv); for others : t use entity work.t(buf);`)), '10');
  // a generate is a region of its own (IEEE 1076-1993, 5.2)
  assert.equal(run(T, top(`g : if true generate for u : t use entity work.t(inv); begin u : t${MAP} end generate;`, component('t'))), '10');
  assert.equal(run(T, top(`g : if true generate u : t${MAP} end generate;`, `${component('t')} for all : t use entity work.t(inv);`)), '01');
});

test('#10264 a configuration that cannot be applied is refused with its line, never ignored', () => {
  const use = (spec, inst = `u : t${MAP}`) => run(T, top(inst, `${component('t')} ${spec}`));
  assert.deepEqual(use('for v : t use entity work.t(inv);'), ["top.vhd:6: error: configuration specification: no instance 'v' of the component 't' in its region"]);
  assert.deepEqual(use('for u : t use entity work.t(nope);'), ["top.vhd:8: error: entity 't' has no architecture 'nope' (it has inv, buf)"]);
  assert.deepEqual(use('for u : t use open;'), ["top.vhd:6: error: 'use open' is not supported"]);
  assert.deepEqual(use('for u : t use configuration work.c;'), ["top.vhd:6: error: 'use configuration' is not supported: name the entity and its architecture"]);
  assert.deepEqual(use('for u : t use entity work.t(inv) port map (x => y, y => x);'), ["top.vhd:6: error: a configuration's generic map or port map is not supported: write it in the instance"]);
  assert.deepEqual(use('', `u : configuration work.c${MAP}`), ['top.vhd:8: error: configuration instantiation is not supported: name the entity and its architecture']);
});

test('#10264 a configuration declaration: nothing said when it chooses what is taken, refused when it does not', () => {
  // (its lines: 1 configuration, 2 for the architecture, 3 for the instance)
  const cfg = (arch, binding) => src('c.vhd', `configuration c of top is\nfor ${arch}\nfor u : t use ${binding}; end for;\nend for;\nend configuration c;\n`);
  const use = (arch, binding) => run(T, top(`u : t${MAP}`, component('t')), cfg(arch, binding));
  assert.equal(use('rtl', 'entity work.t(buf)'), '01');
  assert.equal(use('rtl', 'entity work.t'), '01');
  assert.deepEqual(use('rtl', 'entity work.t(inv)'), ["c.vhd:3: error: configuration 'c' is not applied: 't' has its architecture 'buf', the last one, not 'inv': instantiate entity work.t(inv)"]);
  assert.deepEqual(use('rtl', 'entity work.t(nope)'), ["c.vhd:3: error: entity 't' has no architecture 'nope' (it has inv, buf)"]);
  assert.deepEqual(use('beh', 'entity work.t(buf)'), ["c.vhd:2: error: entity 'top' has no architecture 'beh' (it has rtl)"]);
  assert.deepEqual(use('rtl', 'entity work.other(rtl)'), ["c.vhd:3: error: configuration 'c' is not applied: the component 't' is the entity of its name, not 'other'"]);
  assert.deepEqual(use('rtl', 'open'), ["c.vhd:3: error: configuration 'c' is not applied: 'use open' is not supported"]);
  assert.deepEqual(run(T, src('top.vhd', `${ENTITY.replace('entity t', 'entity top')}${INV.replace('of t', 'of top')}${BUF.replace('of t', 'of top')}`), src('c.vhd', 'configuration c of top is\nfor inv\nend for;\nend c;\n')),
    ["c.vhd:2: error: configuration 'c' is not applied: 'top' has its architecture 'buf', the last one, not 'inv'"]);
});

test('#10264 every message of the configurations has its Portuguese', () => {
  for (const m of ["configuration specification: no instance 'v' of the component 't' in its region", "'use open' is not supported", "'use configuration' is not supported: name the entity and its architecture",
    "a configuration's generic map or port map is not supported: write it in the instance", 'configuration instantiation is not supported: name the entity and its architecture',
    "configuration 'c' is not applied: 't' has its architecture 'buf', the last one, not 'inv': instantiate entity work.t(inv)", "configuration 'c' is not applied: 'top' has its architecture 'buf', the last one, not 'inv'",
    "configuration 'c' is not applied: the component 't' is the entity of its name, not 'other'", "configuration 'c' is not applied: 'use open' is not supported",
    "configuration 'c' is not applied: 'use configuration' is not supported: name the entity and its architecture",
    "configuration 'c' is not applied: a configuration's generic map or port map is not supported: write it in the instance"]) {
    const pt = hdlText(m);
    assert.notEqual(pt, m);
    assert.doesNotMatch(pt, /undefined|\$\d|supported|applied/, m);
  }
});

// structural (of half adders) and behavioural: the hierarchy under an instance is its architecture's
const HA = src('ha.vhd', `${HEAD}entity ha is ${PORTS} end;\narchitecture rtl of ha is begin y <= not x; end;\n`);
const ADD = src('add.vhd', `${HEAD}entity add is ${PORTS} end;\narchitecture structural of add is begin h : entity work.ha${MAP} end;\narchitecture behavioural of add is begin y <= not x; end;\n`);
const bench = arch => src('tb.vhd', `${HEAD}entity tb is end;\narchitecture sim of tb is signal x, y : std_logic; begin\nuut : entity work.add${arch}${MAP}\nend;\n`);

test('#10264 the hierarchy lists the instances of the architecture named', () => {
  const under = arch => { const lib = compile([HA, ADD, bench(arch)]); return { tree: instanceTree(lib, 'tb'), roots: topCandidates(lib), lib }; };
  const s = under('(structural)'), b = under('(behavioural)');
  const uut = children => [{ instance: 'uut', module: 'add', children }];
  assert.deepEqual(s.tree, uut([{ instance: 'h', module: 'ha', children: [] }]));
  assert.deepEqual(b.tree, uut([]));
  assert.deepEqual(under('').tree, uut([]));
  // (ha is instantiated by an architecture nothing takes: a root, as a module no other uses)
  assert.deepEqual([s.roots, b.roots], [['tb'], ['ha', 'tb']]);
  assert.deepEqual(moduleUses(s.lib).find(m => m.name === 'ha').uses, [{ in: 'add', instance: 'h' }]);
  assert.deepEqual(moduleUses(b.lib).find(m => m.name === 'ha').uses, []);
  const list = lib => libSimBenches(lib, { isBench: f => f === 'tb.vhd' })[0];
  assert.deepEqual(list(s.lib).children, [{ module: 'add', inst: 'uut', uut: true, children: [{ module: 'ha', inst: 'h', uut: false, children: [] }] }]);
  assert.deepEqual(list(b.lib).children[0].children, []);
  assert.deepEqual(signalDrivers(s.lib, 'tb')('uut.h.y').map(x => [x.file, x.line]), [['ha.vhd', 4]]);
  assert.deepEqual(signalDrivers(b.lib, 'tb')('uut.y').map(x => [x.file, x.line]), [['add.vhd', 5]]);
});

test('#10264 in Verilog and in a schematic an entity has its last architecture: an instance of another is refused', async () => {
  const verilog = arch => { const s = [T, top(`u : entity work.t(${arch})${MAP}`)]; return translateSource(s[1].text, { path: 'top.vhd', to: 'verilog', sources: s }); };
  assert.equal(verilog('buf').ok, true);
  assert.deepEqual(verilog('inv').errors, [{ line: 8, message: "the architecture 'inv' of 't' (a module has one in Verilog: the last, 'buf') cannot be translated to Verilog" }]);
  await assert.rejects(convertModuleToSchematic({ sources: [T, top(`u : entity work.t(inv)${MAP}`)], module: 'top' }),
    /^Error: 'top' cannot be a schematic: its instance 'u' takes the architecture 'inv' of 't', and a block takes the last one, 'buf'\.$/);
});
