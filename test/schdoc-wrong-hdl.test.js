// Schematics whose HDL was wrong or invalid with no message: an output bus driven in parts by bus taps and by the names
// of its bits (#10821), a flip-flop's and a counter's clock left open (#10822), a bus named d(4:7) and d(7:4) on one
// sheet, a Verilog type of an I/O marker in VHDL, an instance's range that is no array (#10823). Each generated in VHDL
// and in Verilog, its messages exact, compiled, elaborated and simulated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { newDoc, normalizeDoc, generateHdl, symbolPins } from '../core/schdoc.js';
import { renameError } from '../core/schname.js';

const LANGS = ['vhdl', 'verilog'];
// a schematic of parts [type, name, params, { pin: net name }], each pin's net joined by its name to the I/O markers
// [name, dir, width, more]
function sheet(lang, ports, parts, modules = {}) {
  const d = newDoc('dut', lang);
  parts.forEach(([type, name, params, nets], i) => {
    const s = { id: `S${i + 1}`, type, x: 400, y: 100 + 300 * i, rot: 0, mirror: false, name, params };
    d.symbols.push(s);
    for (const p of symbolPins(s, modules)) {
      if (nets[p.name] == null) continue;
      const k = d.wires.length + 1, x = p.x + (p.dir === 'out' ? 70 : -70);
      d.wires.push({ id: `W${k}`, points: [{ x: p.x, y: p.y }, { x, y: p.y }] });
      d.labels.push({ id: `L${k}`, x, y: p.y, net: nets[p.name] });
    }
  });
  ports.forEach(([name, dir, width, more], i) => d.ports.push({ id: `P${i + 1}`, name, dir, width, x: 2000, y: 100 + 50 * i, ...more }));
  return normalizeDoc(d);
}
const inv = (name, i, o, width = 2) => ['inv', name, { width }, { I: i, O: o }];
const tap = (name, msb, lsb, i, o) => ['slice', name, { msb, lsb }, { I: i, O: o }];
const said = (g) => g.diagnostics.map((d) => `${d.severity} ${d.message}`);

// the outputs' bits after each step of the inputs (bit strings), the module's ports with their range in the bench
function run(lang, code, ports, steps) {
  const vhd = lang === 'vhdl', w = (n) => ports.find((p) => p[0] === n)[2], outs = ports.filter((p) => p[1] === 'out');
  const map = ports.map(([n]) => (vhd ? `${n} => ${n}` : `.${n}(${n})`)).join(', ');
  const lit = (n, v) => (vhd ? (w(n) > 1 ? `"${v}"` : `'${v}'`) : `${w(n)}'b${v}`);
  // (in VHDL a character a bit, std_logic'image's)
  const show = outs.flatMap(([n, , k]) => (k > 1 ? Array.from({ length: k }, (_, i) => `std_logic'image(${n}(${k - 1 - i}))`) : [`std_logic'image(${n})`]));
  const tb = vhd ? `library ieee; use ieee.std_logic_1164.all;\nentity tb is end;\narchitecture s of tb is\n${ports.map(([n, , k]) => `signal ${n} : ${k > 1 ? `std_logic_vector(${k - 1} downto 0)` : 'std_logic'};`).join('\n')}\nbegin\nu : entity work.dut port map (${map});\nprocess begin\n${steps.map((s) => `${Object.entries(s).map(([n, v]) => `${n} <= ${lit(n, v)};`).join(' ')} wait for 1 ns; report ${show.join(' & ')};`).join('\n')}\nwait; end process;\nend;`
    : `module tb;\n${ports.map(([n, dir, k]) => `${dir === 'in' ? 'reg' : 'wire'} [${k - 1}:0] ${n};`).join('\n')}\ndut u(${map});\ninitial begin\n${steps.map((s) => `${Object.entries(s).map(([n, v]) => `${n} = ${lit(n, v)};`).join(' ')} #1 $display("${outs.map(() => '%b').join('')}", ${outs.map(([n]) => n).join(', ')});`).join('\n')}\nend\nendmodule`;
  const ext = vhd ? 'vhd' : 'v', r = simulate([{ path: `dut.${ext}`, text: code }, { path: `tb.${ext}`, text: tb }], 'tb', { until: 1e8 });
  assert.deepEqual([...r.errors, ...(r.warnings || [])].map((e) => `${e.file}:${e.line} ${e.message}`), [], `${lang}: compiled and elaborated, no errors, no warnings\n${code}`);
  return r.sim.log.map((l) => l.text.replace(/'/g, '').toLowerCase());
}
const not = (v) => [...v].map((b) => (b === '1' ? '0' : '1')).join('');

const AB = [['a', 'in', 2], ['b', 'in', 2], ['d', 'out', 4]], STEPS = [{ a: '01', b: '01' }, { a: '11', b: '00' }, { a: '00', b: '10' }];
const D = STEPS.map((s) => not(s.b) + not(s.a));

test('#10821 an output bus driven in parts by bus taps, by its bits\' names, by both: the same value in VHDL and Verilog, no message', () => {
  const drawings = {
    taps: [inv('U1', 'a', 't'), inv('U2', 'b', 'u'), tap('T1', 1, 0, 'd', 't'), tap('T2', 3, 2, 'd', 'u')],
    'taps, their wires named by their bits': [inv('U1', 'a', 'd(1:0)'), inv('U2', 'b', 'd(3:2)'), tap('T1', 1, 0, 'd', 'd(1:0)'), tap('T2', 3, 2, 'd', 'd(3:2)')],
    names: [inv('U1', 'a', 'd(1:0)'), inv('U2', 'b', 'd(3:2)')],
  };
  for (const [what, parts] of Object.entries(drawings)) for (const lang of LANGS) {
    const g = generateHdl(sheet(lang, AB, parts), { lang });
    assert.deepEqual(said(g), [], `${what}, ${lang}`);
    assert.doesNotMatch(g.code, /d_int/, `${what}, ${lang}: d is not read inside`);
    assert.deepEqual(run(lang, g.code, AB, STEPS), D, `${what}, ${lang}`);
  }
});

test('#10821 an output bus read inside, whole and some of its bits, driven whole and in parts: read through d_int in VHDL', () => {
  const ports = [...AB, ['y', 'out', 4], ['z', 'out', 2]], read = [inv('U3', 'd', 'y', 4), inv('U4', 'd(1:0)', 'z')];
  const want = D.map((d) => d + not(d) + not(d.slice(2)));
  const drawings = {
    names: [inv('U1', 'a', 'd(1:0)'), inv('U2', 'b', 'd(3:2)'), ...read],
    taps: [inv('U1', 'a', 't'), inv('U2', 'b', 'u'), tap('T1', 1, 0, 'd', 't'), tap('T2', 3, 2, 'd', 'u'), ...read],
  };
  for (const [what, parts] of Object.entries(drawings)) for (const lang of LANGS) {
    const g = generateHdl(sheet(lang, ports, parts), { lang });
    assert.deepEqual(said(g), [], `${what}, ${lang}`);
    if (lang === 'vhdl') assert.doesNotMatch(g.code, /<=.*\bd\(/, `${what}: no bit of the output port read`);
    assert.deepEqual(run(lang, g.code, ports, STEPS), want, `${what}, ${lang}`);
  }
  // driven whole, only some of its bits read
  const P2 = [['a', 'in', 4], ['d', 'out', 4], ['z', 'out', 2]];
  for (const lang of LANGS) {
    const g = generateHdl(sheet(lang, P2, [inv('U1', 'a', 'd', 4), inv('U2', 'd(1:0)', 'z')]), { lang });
    assert.deepEqual(said(g), []);
    if (lang === 'vhdl') assert.match(g.code, /z <= not d_int\(1 downto 0\);/);
    assert.deepEqual(run(lang, g.code, P2, [{ a: '0110' }, { a: '1101' }]), ['100110', '001001'].map((v) => v.slice(0, 4) + not(v.slice(2, 4))), lang);
  }
});

test('#10822 the clock of a flip-flop or a counter left open: the warnings, a signal at 0, HDL that compiles and keeps its first value', () => {
  const ff = [['a', 'in', 1], ['y', 'out', 1]], cnt = [['a', 'in', 1], ['y', 'out', 4]];
  const open = (s, u, pins, type) => [...pins.map((p) => `warning input pin ${p} of ${s} (${type}) is not connected`), ...pins.map((p) => `warning ${s}: input pin ${p} of ${u} (${type}) is not connected`)];
  for (const lang of LANGS) {
    let g = generateHdl(sheet(lang, ff, [['fd', 'F1', {}, { D: 'a', Q: 'y' }]]), { lang });
    assert.deepEqual(said(g), [...open('F1', 'U1', ['C'], 'fd'), 'warning F1: input C unconnected, tied to 0'], lang);
    assert.deepEqual(run(lang, g.code, ff, [{ a: '1' }, { a: '0' }, { a: '1' }]), ['0', '0', '0'], lang);
    g = generateHdl(sheet(lang, cnt, [['counter', 'C1', { width: 4 }, { CE: 'a', Q: 'y' }]]), { lang });
    assert.deepEqual(said(g), [...open('C1', 'U1', ['C', 'CLR'], 'counter'), 'warning C1: input C unconnected, tied to 0', 'warning C1: input CLR unconnected, inactive'], lang);
    assert.deepEqual(run(lang, g.code, cnt, [{ a: '1' }, { a: '0' }]), ['0000', '0000'], lang);
    // (drawn as one architecture, as the symbol's own HDL)
    g = generateHdl(sheet(lang, ff, [['fdc', 'F1', {}, { D: 'a', CLR: 'a', Q: 'y' }]]), { lang, structural: false });
    assert.deepEqual(run(lang, g.code, ff, [{ a: '0' }, { a: '1' }]), ['0', '0'], lang);
  }
});

test('#10823 a bus named d(4:7) and d(7:4), or (0:3) of a marker, on one sheet: one bus, in VHDL and Verilog', () => {
  const ports = [['a', 'in', 4], ['y', 'out', 4]], steps = [{ a: '0011' }, { a: '1000' }];
  for (const lang of LANGS) {
    for (const [from, to] of [['d(4:7)', 'd(7:4)'], ['d(7:4)', 'd(4:7)'], ['d(4:7)', 'd(4:7)']]) {
      const g = generateHdl(sheet(lang, ports, [inv('U1', 'a', from, 4), inv('U2', to, 'y', 4)]), { lang });
      assert.deepEqual(said(g), [], `${from} ${to}`);
      assert.match(g.code, lang === 'vhdl' ? /signal d : std_logic_vector\(7 downto 4\);/ : /wire \[7:4\] d;/);
      assert.deepEqual(run(lang, g.code, ports, steps), ['0011', '1000'], `${from} ${to} ${lang}`);
    }
    // a part named ascending, d(4:5) of d(7:4): its bits 5 downto 4
    const half = [['a', 'in', 4], ['y', 'out', 2]];
    let g = generateHdl(sheet(lang, half, [inv('U1', 'a', 'd(7:4)', 4), inv('U2', 'd(4:5)', 'y')]), { lang });
    assert.deepEqual([said(g), run(lang, g.code, half, steps)], [[], ['11', '00']], lang);
    g = generateHdl(sheet(lang, ports, [inv('U1', 'a(0:3)', 'y', 4)]), { lang });
    assert.deepEqual([said(g), run(lang, g.code, ports, steps)], [[], ['1100', '0111']], lang);
  }
});

test('#10823 an I/O marker\'s type in the other language, none kept in the schematic: its range there, never copied', () => {
  const ports = (type) => [['a', 'in', 4, { type }], ['y', 'out', 4]];
  const cases = [['signed [4:1]', 'a : in std_logic_vector(4 downto 1);', 'input wire signed [4:1] a,'], ['[0:3]', 'a : in std_logic_vector(0 to 3);', 'input wire [0:3] a,'],
    ['signed(4 downto 1)', 'a : in signed(4 downto 1);', 'input wire signed [4:1] a,'], ['std_logic_vector(0 to 3)', 'a : in std_logic_vector(0 to 3);', 'input wire [0:3] a,']];
  for (const [type, vhdl, verilog] of cases) for (const lang of LANGS) {
    const g = generateHdl(sheet(lang, ports(type), [inv('U1', 'a', 'y', 4)]), { lang });
    assert.deepEqual(said(g), [], type);
    assert.ok(g.code.includes(lang === 'vhdl' ? vhdl : verilog), `${type} in ${lang}:\n${g.code}`);
    if (type !== 'signed(4 downto 1)') assert.deepEqual(run(lang, g.code, ports(type), [{ a: '0011' }]), ['1100'], `${type} ${lang}`);
  }
});

test('#10823 an instance named with a range that is no array: refused by Rename…, an error of Check Schematic', () => {
  const modules = { r: { name: 'r', lang: 'vhdl', ports: [{ name: 'i', dir: 'in', width: 1 }, { name: 'o', dir: 'out', width: 1 }] } };
  for (const lang of LANGS) for (const name of ['r(2:2)', 'r(1024:0)', 'reg[2:2]']) {
    const d = sheet(lang, [['a', 'in', 1], ['y', 'out', 1]], [['module', name, { module: 'r' }, { i: 'a', o: 'y' }]], modules);
    assert.deepEqual(said(generateHdl(d, { lang, modules })), [`error instance name '${name}' is not a valid ${lang.toUpperCase()} identifier`]);
    assert.equal(renameError({ ...d, symbols: [{ ...d.symbols[0], name: 'x' }] }, 'sym', 'S1', name), `'${name}' is not an array of instances: its range is of 2 to 1024 copies.`);
  }
  const d = { symbols: [{ id: 'S1', type: 'module', name: 'x' }, { id: 'S2', type: 'and2', name: 'g' }] };
  assert.deepEqual(['r(3:0)', 'r(1023:0)', 'r'].map((n) => renameError(d, 'sym', 'S1', n)), [null, null, null]);
  assert.equal(renameError(d, 'sym', 'S2', 'r(2:2)'), "'r(2:2)' is not a valid name: use a letter, then letters, digits and single _ (not at the end).");
});
