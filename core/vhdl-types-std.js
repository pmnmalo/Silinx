// The standard packages as the VHDL type pass sees them (#9697): what each declares, by the standard it is read with
// ('93' or '2008'), as VHDL text its reader reads. Written from the packages' declarations as IEEE 1076, 1076.3 and
// 1164 describe them, and Synopsys's std_logic_arith, _unsigned, _signed; types and profiles only, no body.
// A package not here and not the design's own is unknown: nothing is said of an operator or a call it might declare.
import { readDecls } from './vhdl-types-parse.js';

const CONTROL = 'nul soh stx etx eot enq ack bel bs ht lf vt ff cr so si dle dc1 dc2 dc3 dc4 nak syn etb can em sub esc fsp gsp rsp usp'.split(' ');
const characters = () => [...CONTROL, ...Array.from({ length: 95 }, (_, k) => `'${String.fromCharCode(32 + k)}'`), 'del',
  ...Array.from({ length: 128 }, (_, k) => (k < 32 ? `c${128 + k}` : `'${String.fromCharCode(128 + k)}'`))];

// ---------------------------------------------------------------- the text's helpers
const LOGICAL = ['and', 'or', 'nand', 'nor', 'xor', 'xnor'];
const RELATION = ['=', '/=', '<', '<=', '>', '>='];
const fn = (name, params, ret) => `function ${name} (${params}) return ${ret};`;
/** Operators: each of `ops` on each of `pairs`: 'l r : result' ('r : result': one operand). */
const operators = (ops, pairs) => ops.flatMap(o => pairs.map((p) => {
  const [args, ret] = p.split(' : '), [a, b] = args.split(' ');
  return fn(`"${o}"`, b ? `l : ${a}; r : ${b}` : `l : ${a}`, ret);
}));
const procs = (names, ps) => names.flatMap(n => ps.map(p => `procedure ${n} (${p});`));

// (the bounds without their sign: STANDARD is read before its operators are there)
const standard = v2008 => [
  'type boolean is (false, true); type bit is (\'0\', \'1\');',
  'type severity_level is (note, warning, error, failure);',
  'type integer is range 0 to 2147483647; type real is range 0.0 to 1.0e308;',
  'type time is range 0 to 2147483647 units fs; ps = 1000 fs; ns = 1000 ps; us = 1000 ns; ms = 1000 us; sec = 1000 ms; min = 60 sec; hr = 60 min; end units;',
  'subtype delay_length is time range 0 fs to time\'high; impure function now return delay_length;',
  'subtype natural is integer range 0 to integer\'high; subtype positive is integer range 1 to integer\'high;',
  'type string is array (positive range <>) of character; type bit_vector is array (natural range <>) of bit;',
  'type file_open_kind is (read_mode, write_mode, append_mode); type file_open_status is (open_ok, status_error, name_error, mode_error);',
  'attribute foreign : string;',
  ...(v2008 ? ['type boolean_vector is array (natural range <>) of boolean; type integer_vector is array (natural range <>) of integer;',
    'type real_vector is array (natural range <>) of real; type time_vector is array (natural range <>) of time;'] : []),
];

const std_logic_1164 = (v2008) => {
  const vectors = v2008 ? ['std_ulogic_vector'] : ['std_logic_vector', 'std_ulogic_vector'];
  const x01 = ['to_x01', 'to_x01z', 'to_ux01'];
  return [
    'type std_ulogic is (\'U\', \'X\', \'0\', \'1\', \'Z\', \'W\', \'L\', \'H\', \'-\');',
    'type std_ulogic_vector is array (natural range <>) of std_ulogic;',
    'function resolved (s : std_ulogic_vector) return std_ulogic; subtype std_logic is resolved std_ulogic;',
    v2008 ? 'subtype std_logic_vector is (resolved) std_ulogic_vector;' : 'type std_logic_vector is array (natural range <>) of std_logic;',
    'subtype x01 is resolved std_ulogic range \'X\' to \'1\'; subtype x01z is resolved std_ulogic range \'X\' to \'Z\';',
    'subtype ux01 is resolved std_ulogic range \'U\' to \'1\'; subtype ux01z is resolved std_ulogic range \'U\' to \'Z\';',
    ...operators(LOGICAL, ['std_ulogic std_ulogic : std_ulogic', ...vectors.map(v => `${v} ${v} : ${v}`)]),
    ...operators(['not'], ['std_ulogic : std_ulogic', ...vectors.map(v => `${v} : ${v}`)]),
    fn('to_bit', 's : std_ulogic; xmap : bit := \'0\'', 'bit'),
    ...vectors.map(v => fn('to_bitvector', `s : ${v}; xmap : bit := '0'`, 'bit_vector')),
    fn('to_stdulogic', 'b : bit', 'std_ulogic'),
    ...['bit_vector', 'std_ulogic_vector'].map(v => fn('to_stdlogicvector', `${v === 'bit_vector' ? 'b' : 's'} : ${v}`, 'std_logic_vector')),
    ...['bit_vector', 'std_logic_vector'].map(v => fn('to_stdulogicvector', `${v === 'bit_vector' ? 'b' : 's'} : ${v}`, 'std_ulogic_vector')),
    ...x01.flatMap(f => [...vectors.map(v => fn(f, `s : ${v}`, v)), fn(f, 's : std_ulogic', 'std_ulogic'), fn(f, 'b : bit', 'std_ulogic'),
      ...vectors.map(v => fn(f, 'b : bit_vector', v))]),
    fn('rising_edge', 'signal s : std_ulogic', 'boolean'), fn('falling_edge', 'signal s : std_ulogic', 'boolean'),
    ...['std_ulogic', ...vectors].map(v => fn('is_x', `s : ${v}`, 'boolean')),
    ...(v2008 ? [
      ...operators(LOGICAL, ['std_ulogic_vector std_ulogic : std_ulogic_vector', 'std_ulogic std_ulogic_vector : std_ulogic_vector', 'std_ulogic_vector : std_ulogic']),
      ...operators(['sll', 'srl', 'rol', 'ror'], ['std_ulogic_vector integer : std_ulogic_vector']),
      ...operators(['??'], ['std_ulogic : boolean']),
      fn('to_01', 's : std_ulogic_vector; xmap : std_ulogic := \'0\'', 'std_ulogic_vector'), fn('to_01', 's : std_ulogic; xmap : std_ulogic := \'0\'', 'std_ulogic'),
      ...['to_ostring', 'to_hstring', 'to_bstring', 'to_binary_string', 'to_octal_string', 'to_hex_string'].map(f => fn(f, 'value : std_ulogic_vector', 'string')),
      ...['to_slv', 'to_std_logic_vector', 'to_sulv', 'to_std_ulogic_vector'].flatMap(f => [fn(f, 'b : bit_vector', 'std_ulogic_vector'), fn(f, 's : std_ulogic_vector', 'std_ulogic_vector')]),
      ...['to_bv', 'to_bit_vector'].map(f => fn(f, 's : std_ulogic_vector; xmap : bit := \'0\'', 'bit_vector')),
      ...logicTextio(['std_ulogic', 'std_ulogic_vector']).map(d => d.replace(/\bline\b/g, 'std.textio.line').replace(/\bside\b/g, 'std.textio.side').replace(/:= right/g, ':= std.textio.right').replace(/\bwidth\b/g, 'natural'))] : []),
  ];
};
// the reads and writes of a line, for the types given (std_logic_textio's; std_logic_1164's own in VHDL-2008)
const write = t => `l : inout line; value : in ${t}; justified : in side := right; field : in width := 0`;
const reads = t => [`l : inout line; value : out ${t}`, `l : inout line; value : out ${t}; good : out boolean`];
const logicTextio = types => types.flatMap(t => [
  ...procs(['read', ...(/vector|signed/.test(t) ? ['hread', 'oread', 'bread'] : [])], reads(t)),
  ...procs(['write', ...(/vector|signed/.test(t) ? ['hwrite', 'owrite', 'bwrite'] : [])], [write(t)])]);

// numeric_std and numeric_bit: the same declarations on std_logic and on bit
const numeric = bit => v2008 => [
  ...(v2008 && bit === 'std_logic' ? ['type unresolved_unsigned is array (natural range <>) of std_ulogic; type unresolved_signed is array (natural range <>) of std_ulogic;',
    'subtype unsigned is (resolved) unresolved_unsigned; subtype signed is (resolved) unresolved_signed; subtype u_unsigned is unresolved_unsigned; subtype u_signed is unresolved_signed;']
    : [`type unsigned is array (natural range <>) of ${bit}; type signed is array (natural range <>) of ${bit};`]),
  ...operators(['abs', '-'], ['signed : signed']),
  ...operators(['+', '-', '*', '/', 'rem', 'mod'], ['unsigned unsigned : unsigned', 'signed signed : signed', 'unsigned natural : unsigned',
    'natural unsigned : unsigned', 'integer signed : signed', 'signed integer : signed']),
  ...operators(RELATION, ['unsigned unsigned : boolean', 'signed signed : boolean', 'unsigned natural : boolean', 'natural unsigned : boolean',
    'integer signed : boolean', 'signed integer : boolean']),
  ...operators(LOGICAL, ['unsigned unsigned : unsigned', 'signed signed : signed']),
  ...operators(['not'], ['unsigned : unsigned', 'signed : signed']),
  ...operators(['sll', 'srl', 'rol', 'ror', ...(v2008 ? ['sla', 'sra'] : [])], ['unsigned integer : unsigned', 'signed integer : signed']),
  ...['unsigned', 'signed'].flatMap(t => [
    ...['shift_left', 'shift_right', 'rotate_left', 'rotate_right'].map(f => fn(f, `arg : ${t}; count : natural`, t)),
    fn('resize', `arg : ${t}; new_size : natural`, t), fn('to_integer', `arg : ${t}`, t === 'signed' ? 'integer' : 'natural'),
    fn('to_01', `s : ${t}; xmap : ${bit} := '0'`, t), fn('std_match', `l, r : ${t}`, 'boolean')]),
  fn('to_unsigned', 'arg, size : natural', 'unsigned'), fn('to_signed', 'arg : integer; size : natural', 'signed'),
  ...(bit === 'bit' ? [fn('rising_edge', 'signal s : bit', 'boolean'), fn('falling_edge', 'signal s : bit', 'boolean')]
    : [fn('std_match', 'l, r : std_ulogic', 'boolean'), ...(v2008 ? ['std_ulogic_vector'] : ['std_logic_vector', 'std_ulogic_vector']).map(v => fn('std_match', `l, r : ${v}`, 'boolean'))]),
  ...(v2008 ? [
    ...operators(['+', '-'], ['unsigned', 'signed'].flatMap(t => [`${t} ${bit} : ${t}`, `${bit} ${t} : ${t}`])),
    ...operators(LOGICAL, ['unsigned', 'signed'].flatMap(t => [`${t} ${bit} : ${t}`, `${bit} ${t} : ${t}`, `${t} : ${bit}`])),
    ...operators(RELATION.map(o => `?${o}`), ['unsigned unsigned', 'signed signed', 'unsigned natural', 'natural unsigned', 'integer signed', 'signed integer'].map(p => `${p} : ${bit}`)),
    ...['minimum', 'maximum'].flatMap(f => ['unsigned; r : unsigned', 'signed; r : signed', 'unsigned; r : natural', 'natural; r : unsigned', 'signed; r : integer', 'integer; r : signed']
      .map(p => fn(f, `l : ${p}`, /unsigned/.test(p) ? 'unsigned' : 'signed'))),
    ...['unsigned', 'signed'].flatMap(t => [
      ...['find_leftmost', 'find_rightmost'].map(f => fn(f, `arg : ${t}; y : ${bit}`, 'integer')),
      ...['to_ostring', 'to_hstring', 'to_bstring', 'to_octal_string', 'to_hex_string', 'to_binary_string'].map(f => fn(f, `value : ${t}`, 'string')),
      fn('is_x', `s : ${t}`, 'boolean'), fn('resize', `arg, size_res : ${t}`, t),
      ...['to_x01', 'to_x01z', 'to_ux01'].map(f => fn(f, `s : ${t}`, t))]),
    fn('to_unsigned', 'arg : natural; size_res : unsigned', 'unsigned'), fn('to_signed', 'arg : integer; size_res : signed', 'signed')] : []),
];

// Synopsys's packages
const std_logic_arith = () => {
  const both = ['unsigned unsigned : unsigned', 'signed signed : signed', 'unsigned signed : signed', 'signed unsigned : signed'];
  const mixed = ['unsigned', 'signed'].flatMap(t => ['integer', 'std_ulogic'].flatMap(o => [`${t} ${o} : ${t}`, `${o} ${t} : ${t}`]));
  const asVector = list => [...list, ...list.map(p => p.replace(/: \w+$/, ': std_logic_vector'))];
  return ['type unsigned is array (natural range <>) of std_logic; type signed is array (natural range <>) of std_logic; subtype small_int is integer range 0 to 1;',
    ...operators(['+', '-'], asVector([...both, ...mixed])), ...operators(['*'], asVector(both)),
    ...operators(['+'], asVector(['unsigned : unsigned', 'signed : signed'])), ...operators(['-', 'abs'], asVector(['signed : signed'])),
    ...operators(RELATION, ['unsigned unsigned', 'signed signed', 'unsigned signed', 'signed unsigned', 'unsigned integer', 'integer unsigned', 'signed integer', 'integer signed'].map(p => `${p} : boolean`)),
    ...['shl', 'shr'].flatMap(f => ['unsigned', 'signed'].map(t => fn(f, `arg : ${t}; count : unsigned`, t))),
    ...['integer', 'unsigned', 'signed', 'std_ulogic'].flatMap(t => [
      fn('conv_integer', `arg : ${t}`, 'integer'), fn('conv_unsigned', `arg : ${t}; size : integer`, 'unsigned'),
      fn('conv_signed', `arg : ${t}; size : integer`, 'signed'), fn('conv_std_logic_vector', `arg : ${t}; size : integer`, 'std_logic_vector')]),
    fn('ext', 'arg : std_logic_vector; size : integer', 'std_logic_vector'), fn('sxt', 'arg : std_logic_vector; size : integer', 'std_logic_vector')];
};
const onVectors = signed => () => ['use ieee.std_logic_arith.all;',
  ...operators(['+', '-'], ['v v', 'v integer', 'integer v', 'v std_logic', 'std_logic v'].map(p => `${p} : v`)), ...operators(['*'], ['v v : v']),
  ...operators(signed ? ['+', '-', 'abs'] : ['+'], ['v : v']),
  ...operators(RELATION, ['v v : boolean', 'v integer : boolean', 'integer v : boolean']),
  ...['shl', 'shr'].map(f => fn(f, 'arg : v; count : v', 'v')), fn('conv_integer', 'arg : v', 'integer')].map(d => d.replace(/\bv\b/g, 'std_logic_vector'));

const std_logic_misc = v2008 => ['and', 'or', 'nand', 'nor', 'xor', 'xnor'].flatMap(o => (v2008 ? ['std_logic_vector'] : ['std_logic_vector', 'std_ulogic_vector']).map(v => fn(`${o}_reduce`, `arg : ${v}`, 'std_ulogic')));

const numeric_std_unsigned = () => [
  ...operators(['+', '-', '*', '/', 'rem', 'mod'], ['v v : v', 'v natural : v', 'natural v : v']), ...operators(['+', '-'], ['v std_ulogic : v', 'std_ulogic v : v']),
  ...operators(RELATION, ['v v : boolean', 'v natural : boolean', 'natural v : boolean']), ...operators(RELATION.map(o => `?${o}`), ['v v : std_ulogic', 'v natural : std_ulogic', 'natural v : std_ulogic']),
  ...['minimum', 'maximum'].flatMap(f => [fn(f, 'l, r : v', 'v'), fn(f, 'l : v; r : natural', 'v'), fn(f, 'l : natural; r : v', 'v')]),
  ...operators(['sla', 'sra'], ['v integer : v']), ...['shift_left', 'shift_right', 'rotate_left', 'rotate_right'].map(f => fn(f, 'arg : v; count : natural', 'v')),
  fn('resize', 'arg : v; new_size : natural', 'v'), fn('resize', 'arg, size_res : v', 'v'), fn('to_integer', 'arg : v', 'natural'),
  ...['find_leftmost', 'find_rightmost'].map(f => fn(f, 'arg : v; y : std_ulogic', 'integer')),
  ...['to_stdlogicvector', 'to_stdulogicvector', 'to_slv', 'to_sulv', 'to_std_logic_vector', 'to_std_ulogic_vector'].flatMap(f => [fn(f, 'arg, size : natural', 'v'), fn(f, 'arg : natural; size_res : v', 'v')]),
].map(d => d.replace(/\bv\b/g, 'std_ulogic_vector'));

const math_real = () => [
  ...'e 1_over_e pi 2_pi 1_over_pi pi_over_2 pi_over_3 pi_over_4 3_pi_over_2 log_of_2 log_of_10 log2_of_e log10_of_e sqrt_2 1_over_sqrt_2 sqrt_pi deg_to_rad rad_to_deg'
    .split(' ').map(c => `constant math_${c} : real := 1.0;`),
  ...'sign ceil floor round trunc sqrt cbrt exp log log2 log10 sin cos tan arcsin arccos sinh cosh tanh arcsinh arccosh arctanh'.split(' ').map(f => fn(f, 'x : real', 'real')),
  fn('"mod"', 'x, y : real', 'real'), fn('realmax', 'x, y : real', 'real'), fn('realmin', 'x, y : real', 'real'), fn('"**"', 'x : integer; y : real', 'real'),
  fn('"**"', 'x : real; y : real', 'real'), fn('log', 'x : real; base : real', 'real'), fn('arctan', 'y : real', 'real'), fn('arctan', 'y : real; x : real', 'real'),
  'procedure uniform (variable seed1, seed2 : inout positive; variable x : out real);'];

const textio = v2008 => ['type line is access string; type text is file of string; type side is (right, left); subtype width is natural;',
  'file input : text; file output : text;',
  'procedure readline (file f : text; l : inout line); procedure writeline (file f : text; l : inout line); procedure tee (file f : text; l : inout line);',
  ...['bit', 'bit_vector', 'boolean', 'character', 'integer', 'string'].flatMap(t => [...procs(['read'], reads(t)), ...procs(['write'], [write(t)])]),
  ...procs(['read'], [...reads('real'), ...reads('time')]),
  ...procs(['write'], [`${write('real')}; digits : in natural := 0`, `${write('time')}; unit : in time := ns`]),
  ...(v2008 ? [...procs(['sread', 'string_read'], ['l : inout line; value : out string; strlen : out natural']), ...procs(['swrite', 'string_write'], [write('string')]),
    ...procs(['hread', 'oread', 'bread'], reads('bit_vector')), ...procs(['hwrite', 'owrite', 'bwrite'], [write('bit_vector')]),
    fn('justify', 'value : string; justified : side := right; field : width := 0', 'string')] : [])];

const PACKAGES = {
  'std.standard': standard,
  'std.textio': textio,
  'std.env': () => ['procedure stop; procedure stop (status : integer); procedure finish; procedure finish (status : integer); function resolution_limit return delay_length;'],
  'ieee.std_logic_1164': std_logic_1164,
  'ieee.numeric_std': numeric('std_logic'),
  'ieee.numeric_bit': numeric('bit'),
  'ieee.std_logic_arith': std_logic_arith,
  'ieee.std_logic_unsigned': onVectors(false),
  'ieee.std_logic_signed': onVectors(true),
  'ieee.std_logic_misc': std_logic_misc,
  'ieee.numeric_std_unsigned': numeric_std_unsigned,
  'ieee.math_real': math_real,
  'ieee.std_logic_textio': v2008 => (v2008 ? [] : logicTextio(['std_ulogic', 'std_ulogic_vector', 'std_logic_vector'])),
};
// what each needs of the others
const USES = {
  'std.textio': [], 'std.env': [], 'ieee.std_logic_1164': [], 'ieee.math_real': [], 'ieee.numeric_bit': [],
  'ieee.std_logic_textio': ['ieee.std_logic_1164', 'std.textio'],
};
export const COMPONENTS_ONLY = new Set(['unisim', 'simprim', 'unimacro', 'xilinxcorelib', 'secureip']);   // (libraries with no operator)

const cache = new Map();
/** The package `lib.name` in the standard `std`: { decls, uses: [its packages' names] }, or null (not one known). */
export function standardPackage(lib, name, std) {
  const id = `${lib}.${name}`;
  if (!Object.hasOwn(PACKAGES, id)) return null;
  const key = `${id} ${std}`;
  if (!cache.has(key)) {
    const decls = readDecls(PACKAGES[id](std === '2008').filter(d => !d.startsWith('use ')).join('\n'));
    if (name === 'standard') decls.unshift({ k: 'type', name: 'character', def: { k: 'enum', lits: characters() }, line: 0, col: 0 });
    cache.set(key, { decls, uses: name === 'standard' ? [] : USES[id] || ['ieee.std_logic_1164'] });
  }
  return cache.get(key);
}
