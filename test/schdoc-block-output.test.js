// A schematic's HDL block whose output port something else on the sheet reads (#11588): in VHDL-93 the port cannot be read,
// so it goes through q_int, and the block's text names q_int where it named the port. Each sheet generated, its messages
// exact, Check Syntax's too, simulated against its values; what nobody else reads, and the Verilog, as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { newDoc, normalizeDoc, generateHdl, symbolPins } from '../core/schdoc.js';
import { namesIn, renamed } from '../core/schdoc-hdl-block.js';

const HEAD = 'library ieee; use ieee.std_logic_1164.all;\n';
const pins = (list) => list.map(([name, dir, width = 1]) => ({ name, dir, width }));
const MODULES = { inv1: { name: 'inv1', ports: pins([['a', 'in'], ['y', 'out']]) }, inv4: { name: 'inv4', ports: pins([['a', 'in', 4], ['y', 'out', 4]]) } };
const SUBS = `${HEAD}entity inv1 is port (a : in std_logic; y : out std_logic); end inv1;
architecture r of inv1 is begin y <= not a; end r;
${HEAD}entity inv4 is port (a : in std_logic_vector(3 downto 0); y : out std_logic_vector(3 downto 0)); end inv4;
architecture r of inv4 is begin y <= not a; end r;
`;
// a sheet: ports [name, dir, width], parts [type, name, params, { pin: net }, text]
function sheet(ports, parts, lang = 'vhdl') {
  const d = newDoc('dut', lang);
  parts.forEach(([type, name, params, nets, hdl], i) => {
    const s = { id: `S${i + 1}`, type, x: 400, y: 100 + 300 * i, rot: 0, mirror: false, name, params, ...(hdl == null ? {} : { hdl }) };
    d.symbols.push(s);
    for (const p of symbolPins(s, MODULES)) {
      const net = nets[p.name];
      if (net == null) continue;
      const k = d.wires.length + 1, x = p.x + (p.dir === 'out' ? 70 : -70);
      d.wires.push({ id: `W${k}`, points: [{ x: p.x, y: p.y }, { x, y: p.y }] });
      d.labels.push({ id: `L${k}`, x, y: p.y, net });
    }
  });
  ports.forEach(([name, dir, width = 1], i) => d.ports.push({ id: `P${i + 1}`, name, dir, width, x: 2000, y: 100 + 50 * i }));
  return normalizeDoc(d);
}
const block = (name, ins, outs, nets, hdl) => ['hdlblock', name, { title: 't', inputs: ins.map(([n, w = 1]) => ({ name: n, width: w })), outputs: outs.map(([n, w = 1]) => ({ name: n, width: w })) }, nets, hdl];
const inst = (module, name, a, y) => ['module', name, { module, lang: 'vhdl', ports: MODULES[module].ports }, { a, y }];
const made = (doc) => { const g = generateHdl(doc, { modules: MODULES }); return { code: g.code, said: g.diagnostics.map((d) => `${d.severity} ${d.message}`) }; };
const checked = (code) => {
  const sources = [{ path: 's.vhd', lang: 'vhdl', text: SUBS }, { path: 'dut.vhd', lang: 'vhdl', text: code }], lib = compile(sources), d = elaborate(lib, 'dut');
  return [...lib.errors, ...d.diags, ...designChecks(lib, d, { sources })].map((x) => `${x.severity} ${x.line} ${x.message}`);
};
const lineOf = (code, text) => code.split('\n').findIndex((l) => l.includes(text)) + 1;
// the outputs after each value of a (clk rises after each when there is one)
function run(code, ports, values) {
  const outs = ports.filter((p) => p[1] === 'out'), clk = ports.some((p) => p[0] === 'clk');
  const T = ([, , w = 1]) => (w > 1 ? `std_logic_vector(${w - 1} downto 0)` : 'std_logic');
  const show = outs.flatMap(([n, , w = 1]) => (w > 1 ? Array.from({ length: w }, (_, i) => `std_logic'image(${n}(${w - 1 - i}))`) : [`std_logic'image(${n})`]));
  const tb = `${HEAD}entity tb is end;\narchitecture s of tb is\n${ports.map((p) => `signal ${p[0]} : ${T(p)}${p[1] === 'in' ? " := '0'" : ''};`).join('\n')}\nbegin
u : entity work.dut port map (${ports.map(([n]) => `${n} => ${n}`).join(', ')});\nprocess begin\n${values.map((v) => `a <= '${v}'; wait for 5 ns;${clk ? " clk <= '1'; wait for 5 ns; clk <= '0'; wait for 5 ns;" : ''} report ${show.join(' & ')};`).join('\n')}\nwait;\nend process;\nend s;\n`;
  const r = simulate([{ path: 's.vhd', text: SUBS }, { path: 'dut.vhd', text: code }, { path: 'tb.vhd', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual([...r.errors, ...(r.warnings || [])].map((e) => e.message), [], code);
  return r.sim.log.map((l) => l.text.replace(/'/g, ''));
}

const P1 = [['a', 'in'], ['q', 'out'], ['n', 'out']], P4 = [['a', 'in'], ['q', 'out', 4], ['n', 'out']];

test('#11588 a block drives the whole port, an instance or a gate reads it: through q_int, the text\'s lines kept', () => {
  const text = '-- q, inverted\nq <=\n  not a;';
  for (const reader of [inst('inv1', 'M1', 'q', 'n'), ['inv', 'G1', {}, { I: 'q', O: 'n' }]]) {
    const { code, said } = made(sheet(P1, [block('B1', [['a']], [['q']], { a: 'a', q: 'q' }, text), reader]));
    assert.deepEqual([said, checked(code)], [[], []]);
    assert.match(code, /signal q_int : std_logic;/);
    assert.match(code, /\n {2}q <= q_int;\n/);
    assert.match(code, /\n {2}-- B1: HDL block \(t\)\n {2}-- q, inverted\n {2}q_int <=\n {4}not a;\n/);
    assert.deepEqual(run(code, P1, ['0', '1']), ['10', '01']);
  }
});

test('#11588 some bits of the port in one text, by a process and by an instance; the bits not driven stay so', () => {
  const text = "process (clk)\n  variable v : std_logic;\nbegin\n  if rising_edge(clk) then\n    v := not a;\n    q(3 downto 2) <= v & a;\n  end if;\nend process;\nu1 : entity work.inv1 port map (a => a, y => q(1));";
  const ports = [['clk', 'in'], ...P4];
  const { code, said } = made(sheet(ports, [block('B1', [['clk'], ['a']], [['q', 4]], { clk: 'clk', a: 'a', q: 'q' }, text), ['slice', 'T1', { msb: 2, lsb: 2 }, { I: 'q', O: 'n' }]]));
  assert.deepEqual(said, []);
  assert.match(code, /q_int\(3 downto 2\) <= v & a;/);
  assert.match(code, /port map \(a => a, y => q_int\(1\)\);/);
  assert.deepEqual(run(code, ports, ['0', '1']), ['101X0', '010X1']);
});

test('#11588 two blocks, each some bits of the port by wires of its own: one signal, no driver of the others\' bits', () => {
  const { code, said } = made(sheet(P4, [
    block('B1', [['a']], [['h', 2]], { a: 'a', h: 'q(3:2)' }, 'h <= a & not a;'),
    block('B2', [['a']], [['l', 2]], { a: 'a', l: 'q(1:0)' }, 'l <= not a & a;'),
    ['slice', 'T1', { msb: 2, lsb: 2 }, { I: 'q', O: 'n' }]]));
  assert.deepEqual([said, checked(code)], [[], []]);
  assert.deepEqual(run(code, P4, ['0', '1']), ['01101', '10010']);
  // (both with the whole port as their pin: two drivers for the sheet, its own error as before; the VHDL is right)
  const half = (name, text) => block(name, [['a']], [['q', 4]], { a: 'a', q: 'q' }, text);
  const two = made(sheet(P4, [half('B1', 'q(3 downto 2) <= a & not a;'), half('B2', 'q(1 downto 0) <= not a & a;'), ['slice', 'T1', { msb: 2, lsb: 2 }, { I: 'q', O: 'n' }]]));
  assert.deepEqual([two.said, checked(two.code)], [["error net 'q' has 2 drivers (B1.q, B2.q)"], []]);
  assert.deepEqual(run(two.code, P4, ['0', '1']), ['01101', '10010']);
});

test('#11588 a block that reads, by its input pin, an output driven by a gate', () => {
  const { code, said } = made(sheet(P1, [['inv', 'G1', {}, { I: 'a', O: 'q' }], block('B1', [['q']], [['n']], { q: 'q', n: 'n' }, 'n <= not q;')]));
  assert.deepEqual([said, checked(code)], [[], []]);
  assert.match(code, /n <= not q_int;/);
  assert.deepEqual(run(code, P1, ['0', '1']), ['10', '01']);
});

test('#11588 a text that reads the output it drives stays refused, at its own line', () => {
  const doc = sheet(P1, [block('B1', [['a']], [['q']], { a: 'a', q: 'q' }, 'process (a, q) begin\n  q <= a and\n    not q;\nend process;'), inst('inv1', 'M1', 'q', 'n')]);
  const { code } = made(doc);
  assert.doesNotMatch(code, /q_int/);
  // (its sensitivity list, its operand and the instance's input: the lines XST names, #11591)
  assert.deepEqual(checked(code).filter((m) => m.startsWith('error')), ['process (a, q)', 'not q;', 'a => q,'].map((t) => `error ${lineOf(code, t)} Object <q> of mode OUT can not be read.`));
  // (an instance of the text's own that reads it: the same)
  const own = made(sheet(P1, [block('B1', [['a']], [['q']], { a: 'a', q: 'q' }, 'q <= a;\nu : entity work.inv1 port map (a => q, y => open);'), inst('inv1', 'M1', 'q', 'n')])).code;
  assert.doesNotMatch(own, /q_int/);
});

test('#11588 the port nobody else reads, an inout port, the Verilog: as they were', () => {
  const B = block('B1', [['a']], [['q']], { a: 'a', q: 'q' }, 'q <= not a;');
  const alone = made(sheet([['a', 'in'], ['q', 'out']], [B])).code;
  assert.doesNotMatch(alone, /q_int/);
  assert.match(alone, /begin\n {2}-- B1: HDL block \(t\)\n {2}q <= not a;\nend architecture/);
  const both = made(sheet([['a', 'in'], ['q', 'inout'], ['n', 'out']], [B, inst('inv1', 'M1', 'q', 'n')])).code;
  assert.doesNotMatch(both, /q_int/);
  assert.match(both, /q <= not a;[\s\S]*a => q,/);
  const V = block('B1', [['a']], [['q']], { a: 'a', q: 'q' }, 'assign q = ~a;');
  const ver = made(sheet(P1, [V, ['inv', 'G1', {}, { I: 'q', O: 'n' }]], 'verilog'));
  assert.deepEqual(ver.said, []);
  assert.doesNotMatch(ver.code, /q_int/);
  assert.match(ver.code, /assign q = ~a;/);
});

test('#11588 a name of the text\'s own: q_int taken, the copy has another; q taken, the text left as it is', () => {
  const taken = made(sheet(P1, [block('B1', [['a']], [['q']], { a: 'a', q: 'q' }, 'process (a)\n  variable q_int : std_logic;\nbegin\n  q_int := not a;\n  q <= q_int;\nend process;'), inst('inv1', 'M1', 'q', 'n')])).code;
  assert.deepEqual(checked(taken), []);
  assert.deepEqual(run(taken, P1, ['0', '1']), ['10', '01']);
  const own = made(sheet(P1, [block('B1', [['a']], [['q']], { a: 'a', q: 'q' }, 'p : process (a)\n  variable q : std_logic;\nbegin\n  q := not a;\nend process;'), inst('inv1', 'M1', 'q', 'n')])).code;
  assert.doesNotMatch(own, /q_int/);
});

test('#11588 namesIn: where a text names the port, and how', () => {
  const dir = (unit, port, k) => (unit === 'inv1' ? { a: 'in', y: 'out' }[port ?? ['a', 'y'][k]] : undefined);
  const uses = (text) => namesIn(text, 'q', dir)?.map((u) => `${text.slice(u.at, u.at + u.len)}@${u.at} ${u.use}`) ?? null;
  const how = (text) => namesIn(text, 'q', dir)?.map((u) => u.use) ?? null;
  assert.deepEqual(uses('Q <= a; -- q\n'), ['Q@0 write']);
  for (const [text, want] of Object.entries({
    'l1: q(1) <= a;': ['write'],
    'with s select q <= a when others;': ['write'],
    'process (a) begin if a = b then q <= c; else q(i)(2) <= d; end if; end process;': ['write', 'write'],
    'process (a) begin case s is when others => q <= c; end case; end process;': ['write'],
    'y <= q;': ['read'],
    'y <= a when (q <= b) else c;': ['read'],
    'y <= f(q);': ['read'],
    'y(q\'length - 1) <= a;': [null],
    'process (q) begin if q\'event then null; end if; end process;': ['read', 'read'],
    'y <= r.q & \'q\' & "q";': [],
    'u : entity work.inv1 port map (a => q, y => x);': ['read'],
    'u : entity work.inv1 port map (a => x, y => q(2));': ['write'],
    'u : inv1 port map (x, q);': ['write'],
    'u : component inv1 port map (q, x);': ['read'],
    'u : entity work.other port map (q => q);': ['write'],
    'u : entity work.other port map (d => f(q));': ['read'],
    'u : entity work.other port map (q(1) => x, q(0) => q(3));': ['write'],
    'process variable q : bit; begin end process;': null,
    'process variable p, q : bit; begin end process;': null,
    'g : for q in 0 to 3 generate end generate;': null,
    'q : process begin wait; end process;': null,
  })) assert.deepEqual(how(text), want, text);
  assert.equal(renamed('q <= a; Q(1) <= b;', namesIn('q <= a; Q(1) <= b;', 'q'), 'q_int'), 'q_int <= a; q_int(1) <= b;');
});
