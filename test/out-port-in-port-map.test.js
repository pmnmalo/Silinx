// An out port connected to an instance's input (#11584; IEEE 1076-1993 "Ports", clause 1.1.1): it reads the port, so Check Syntax refuses
// it in VHDL-93 as it does one read by a statement, and takes it in VHDL-2008. XST 14.7 refuses each form of READ below, a
// primitive's and a black box's (HDLParsers:1411), and takes an inout and a buffer port (Spartan-3E, 14 designs, 2026-12-29).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { quickFixes, applyFix } from '../core/quickfix.js';
import { primitiveSources } from '../core/unisim.js';
import { generateHdl } from '../core/schdoc.js';

const HEAD = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
// the instances' entities: s of one bit, w of two, i with an inout, z with an output of two
const SUBS = `${HEAD}entity s is port (a : in std_logic; y : out std_logic); end s;
architecture r of s is begin y <= not a; end r;
${HEAD}entity w is port (a : in std_logic_vector(1 downto 0); y : out std_logic); end w;
architecture r of w is begin y <= a(1) xor a(0); end r;
${HEAD}entity i is port (b : inout std_logic; y : out std_logic); end i;
architecture r of i is begin b <= 'Z'; y <= b; end r;
${HEAD}entity z is port (a : in std_logic; y : out std_logic_vector(1 downto 0)); end z;
architecture r of z is begin y <= a & a; end r;
`;
const said = (sources, top) => {
  const lib = compile(sources), d = elaborate(lib, top);
  return [...lib.errors, ...d.diags, ...designChecks(lib, d, { sources })].map(x => `${x.severity} ${x.file}:${x.line}: ${x.message}`);
};
const PORTS = 'a : in std_logic; q : out std_logic_vector(3 downto 0); n : out std_logic';
const DRIVE = 'q <= a & a & a & a;';
const topOf = ({ ports = PORTS, decl = '', drive = DRIVE, inst }) => `${HEAD}entity t is
  port (${ports}); end t;
architecture r of t is
${decl}
begin
  ${drive}
  ${inst}
end r;
`;
const LINE = 8;   // (the instance's)
const check = (x, more = {}) => said([{ path: 's.vhd', lang: 'vhdl', text: SUBS }, { path: 't.vhd', lang: 'vhdl', text: topOf(x), ...more }], 't');
const refused = (...names) => names.map(n => `error t.vhd:${LINE}: Object <${n}> of mode OUT can not be read.`);

const ONE = 'a : in std_logic; q, n : out std_logic';
const COMP = 'component s port (a : in std_logic; y : out std_logic); end component;';
const READ = {
  'the whole port': { ports: ONE, drive: 'q <= a;', inst: 'u : entity work.s port map (a => q, y => n);' },
  'by position': { ports: ONE, drive: 'q <= a;', inst: 'u : entity work.s port map (q, n);' },
  'of a component': { ports: ONE, decl: COMP, drive: 'q <= a;', inst: 'u : s port map (a => q, y => n);' },
  'another case of its letters': { ports: ONE.replace('q', 'Q'), drive: 'q <= a;', inst: 'u : entity work.s port map (a => Q, y => n);', name: 'Q' },
  'a bit': { inst: 'u : entity work.s port map (a => q(2), y => n);' },
  'a slice': { inst: 'u : entity work.w port map (a => q(2 downto 1), y => n);' },
  'its input in parts': { inst: 'u : entity work.w port map (a(1) => q(2), a(0) => a, y => n);' },
  'a type conversion': { ports: PORTS.replace('std_logic_vector', 'unsigned'), inst: 'u : entity work.w port map (a => std_logic_vector(q(2 downto 1)), y => n);' },
  'an inout': { ports: ONE, drive: '', inst: 'u : entity work.i port map (b => q, y => n);' },
};
for (const [what, x] of Object.entries(READ)) test(`#11584 an out port read by an instance's input, ${what}: refused in VHDL-93, accepted in VHDL-2008 with no warning`, () => {
  const rest = x.drive === '' ? ['warning t.vhd:3: Input <a> is never used.'] : [];
  assert.deepEqual(check(x), [...refused(x.name || 'q'), ...rest]);
  assert.deepEqual(check(x, { vhdl2008: true }), rest);
});

test('#11584 a primitive of the library: its input given an out port', () => {
  const of = (q, more = {}) => { const src = [{ path: 't.vhd', lang: 'vhdl', ...more, text: topOf({ ports: ONE, decl: q === 'q' ? '' : 'signal q_i : std_logic;', drive: q === 'q' ? 'q <= a;' : 'q_i <= a; q <= q_i;',
    inst: `u : LUT1 generic map (INIT => "01") port map (O => n, I0 => ${q});` }).replace(HEAD, `${HEAD.trimEnd()} library unisim; use unisim.vcomponents.all;\n`) }]; return said([...primitiveSources(src), ...src], 't'); };
  assert.deepEqual(of('q'), refused('q'));
  assert.deepEqual(of('q', { vhdl2008: true }), []);
  assert.deepEqual(of('q_i'), []);
});

test('#11584 what does not read an out port: no message', () => {
  const none = {
    'an instance\'s output': { drive: '', inst: 'u : entity work.z port map (a => a, y => q(3 downto 2)); q(1 downto 0) <= "00"; n <= a;' },
    'its length': { decl: 'signal v : std_logic_vector(3 downto 0);', drive: `${DRIVE} v <= a & a & a & a;`, inst: 'u : entity work.s port map (a => v(q\'length - 1), y => n);' },
    'an inout port': { ports: ONE.replace('q, n : out', 'q : inout std_logic; n : out'), drive: 'q <= a;', inst: 'u : entity work.s port map (a => q, y => n);' },
    'a buffer port': { ports: ONE.replace('q, n : out', 'q : buffer std_logic; n : out'), drive: 'q <= a;', inst: 'u : entity work.s port map (a => q, y => n);' },
    'a signal of the port\'s own copy': { ports: ONE, decl: 'signal q_i : std_logic;', drive: 'q_i <= a; q <= q_i;', inst: 'u : entity work.s port map (a => q_i, y => n);' },
  };
  for (const [what, x] of Object.entries(none)) assert.deepEqual(check(x), [], what);
});

test('#11584 an instance that reads the output it drives itself, and one another instance drives', () => {
  const g = `${HEAD}entity g is port (a1, a2 : in std_logic; y1, y2 : out std_logic); end g;\narchitecture r of g is begin y1 <= not a1; y2 <= not a2; end r;\n`;
  const of = (inst, ports = ONE) => said([{ path: 's.vhd', lang: 'vhdl', text: SUBS + g }, { path: 't.vhd', lang: 'vhdl', text: topOf({ ports, drive: '', inst }) }], 't');
  assert.deepEqual(of('u : entity work.g port map (a1 => a, y1 => q, a2 => q, y2 => n);'), refused('q'));
  assert.deepEqual(of('v : entity work.s port map (a => a, y => q); u : entity work.s port map (a => q, y => n);'), refused('q'));
  // (two inputs on one line: said once)
  assert.deepEqual(of('v : entity work.s port map (a => a, y => q); u : entity work.g port map (a1 => q, a2 => q, y1 => n, y2 => open);'), refused('q'));
});

test('#11584 the quick fix: an internal signal, the instance reads it', () => {
  const x = topOf({ ports: ONE, drive: 'q <= a;', inst: 'u : entity work.s port map (a => q, y => n);' });
  const [f] = quickFixes(x, 'vhdl', { line: LINE, message: 'Object <q> of mode OUT can not be read.' });
  assert.equal(f.title, "Use an internal signal 'q_int' (and q <= q_int)");
  const fixed = applyFix(x, f);
  assert.match(fixed, /q_int <= a;\n {2}u : entity work\.s port map \(a => q_int, y => n\);\n {2}q <= q_int;/);
  assert.deepEqual(said([{ path: 's.vhd', lang: 'vhdl', text: SUBS }, { path: 't.vhd', lang: 'vhdl', text: fixed }], 't'), []);
});

test('#11584 traffic-circuit\'s crossing: its VHDL accepted, that of before #10821 (phase given to lamps bit by bit) refused', () => {
  const doc = JSON.parse(fs.readFileSync(new URL('../examples/traffic-circuit/src/crossing.sch.json', import.meta.url), 'utf8'));
  const now = generateHdl(doc, { lang: 'vhdl' }).code;
  const before = now.replace(/^.*signal phase_int.*\n/m, '').replace('  phase <= phase_int;\n', '').replaceAll('phase_int', 'phase');
  const subs = `${HEAD}entity traffic is port (clk, rst, req, done, night : in std_logic; phase : out std_logic_vector(2 downto 0)); end traffic;
architecture r of traffic is begin process (clk) begin if rising_edge(clk) then phase <= (others => rst and req and done and night); end if; end process; end r;
${HEAD}entity lamps is port (phase2, phase1, phase0, blink : in std_logic; car_r, car_y, car_g, walk_r, walk_g : out std_logic); end lamps;
architecture r of lamps is begin car_r <= phase2; car_y <= phase1; car_g <= phase0; walk_r <= blink; walk_g <= blink; end r;
`;
  const of = text => said([{ path: 'subs.vhd', lang: 'vhdl', text: subs }, { path: 'c.vhd', lang: 'vhdl', text }], 'crossing');
  assert.deepEqual(of(now), []);
  const at = before.split('\n').findIndex(l => l.includes('phase2 =>')) + 1;
  assert.deepEqual(of(before), [0, 1, 2].map(k => `error c.vhd:${at + k}: Object <phase> of mode OUT can not be read.`));
});
