// A VHDL case whose choices miss values of its expression, with no others (#11789): an error at its line, as in ISE, in Check Syntax
// and in the synthesis, naming the values missing when they are few; and the cases that are complete, or whose values are not
// known, with nothing said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { hdlCheck } from '../core/hdl-check.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { hintFor } from '../core/hints.js';
import { vhdlTypeText } from '../web/js/i18n-vhdl-types.js';

const design = (on, choices, decl = '', port = 's : in std_logic_vector(1 downto 0)') => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is generic (g : integer := 3); port (${port}; q : out std_logic); end t;
architecture a of t is
  type col is (red, green, blue); subtype cold is col range green to blue; signal c : col; signal w : cold;
  type arr is array (0 to 3) of integer range 0 to 3; signal m : arr; type rec is record f : integer range 0 to 4; end record; signal r : rec;
  signal b : bit_vector(1 downto 0); signal n : integer range 0 to 5; signal l : std_logic; signal u : unsigned(1 downto 0); signal o : boolean;
  signal nat : natural; signal ng : integer range 0 to g; signal ch : character; subtype known is std_logic range 'X' to '1'; signal x : known;
  constant K0 : std_logic_vector(1 downto 0) := "00"; constant K1 : std_logic_vector(1 downto 0) := K0; constant A5 : integer := 5;
  ${decl}
begin
  process (s, c, w, m, r, b, n, l, u, o, nat, ng, ch, x) begin
    q <= '0';
    for i in 0 to 1 loop
      case ${on} is
        ${choices}
      end case;
    end loop;
  end process;
end a;
`;
const when = (...cs) => cs.map(c => `when ${c} => q <= '1';`).join(' ');
const LINE = 14, REST = "the values of std_logic other than '0' and '1'";
const says = what => `The case does not cover ${what}: add a choice for each value, or when others.`;
const errors = (text) => {
  const sources = [{ path: 't.vhd', lang: 'vhdl', text }], lib = compile(sources), d = elaborate(lib, 't');
  assert.deepEqual([...lib.errors, ...d.diags].filter(x => x.severity === 'error'), [], 'the compiler itself takes it');
  return designChecks(lib, d, { sources, lint: false }).map(x => `${x.line} ${x.check} ${x.message}`);
};

const MISSING = [
  ['a vector, half of it', 's', when('"00"', '"01"'), `"10", "11", nor ${REST}`],
  ['a vector, every 0 and 1', 's', when('"00"', '"01"', '"10"', '"11"'), REST],
  ['an unsigned', 'u', when('"00"', '"01"', '"10"', '"11"'), REST],
  ['a vector by its constants', 's', when('K0', 'K1'), `"01", "10", "11", nor ${REST}`],
  ['a std_logic', 'l', when("'0'", "'1'"), REST],
  ['a std_logic, one value', 'l', when("'1'"), `'0', nor ${REST}`],
  ['a bit_vector', 'b', when('"00"', '"01" | "10"'), '"11"'],
  ['an enumeration', 'c', when('red', 'green'), 'blue'],
  ['an enumeration, two', 'c', when('green'), 'red, blue'],
  ['a boolean', 'o', when('true'), 'false'],
  ['an integer range', 'n', when('0', '2 to 3'), '1, 4 to 5'],
  ['a natural', 'nat', when('0 to 3'), 'every value of its expression'],
  ['an expression, of the whole type', 'n + 1', when('0 to 6'), 'every value of its expression'],
  ['a conversion', 'to_integer(u)', when('0 to 3'), 'every value of its expression'],
  ['a record\'s field', 'r.f', when('0 to 3'), '4'],
  ['a character', 'ch', when("'0' to '9'"), '246 values of its expression'],
  ['a loop\'s parameter', 'i', when('0'), '1'],
];
for (const [name, on, choices, what] of MISSING) {
  test(`#11789 ${name}: what the case misses is an error at its line, with its Portuguese`, () => {
    const text = design(on, choices);
    assert.deepEqual(errors(text), [`${LINE} case-choices ${says(what)}`]);
    const pt = vhdlTypeText(says(what));
    assert.match(pt, /^O case não cobre .+: acrescente uma escolha para cada valor, ou when others\.$/);
    assert.doesNotMatch(pt, /\b(?:nor|values?|every|other|expression|the)\b/);
  });
}

const COVERED = [
  ['others', 's', when('"00"', 'others')], ['the four of a bit_vector', 'b', when('"00"', '"01"', '"10"', '"11"')], ['a slice of one', 'b(0 downto 0)', when('"0"', '"1"')],
  ['the nine of a std_logic', 'l', when("'0' | '1'", "'U' | 'X' | 'Z' | 'W' | 'L' | 'H' | '-'")], ['an enumeration', 'c', when('red', 'green | blue')],
  ['a subtype of one', 'w', when('green', 'blue')], ['a range of one', 'c', when('red to blue')], ['a subtype of std_logic', 'x', when("'X'", "'0'", "'1'")], ['an integer range', 'n', when('0', '4 downto 1', 'A5')],
  ['an array\'s element', 'm(2)', when('0 to 3')], ['a loop\'s parameter', 'i', when('0', '1')], ['a qualified expression', "cold'(w)", when('green', 'blue')],
  ['a generic\'s range', 'ng', when('0 to 3')], ['a generic in a choice', 'n', when('0 to g')],
];
test('#11789 a case that covers its values, or whose values a generic gives, has nothing said', () => {
  for (const [name, on, choices] of COVERED) assert.deepEqual(errors(design(on, choices)), [], name);
});

test('#11789 a function\'s case and an unused one\'s too', () => {
  const f = 'function f (v : col) return integer is begin case v is when red => return 1; when blue => return 2; end case; return 0; end f;';
  assert.deepEqual(errors(design('s', when('others'), f)), [`9 case-choices ${says('green')}`]);
});

test('#11789 Check Syntax says the error alone for its line, its help beside it, and a comment silences it; the synthesis refuses it', () => {
  const text = design('s', when('"00"', '"01"', '"10"', '"11"')), source = t => [{ path: 't.vhd', lang: 'vhdl', text: t }];
  const at = t => hdlCheck({ path: 't.vhd', sources: source(t) }).diags.filter(d => d.line === LINE).map(d => `${d.severity} ${d.check} ${d.message}`);
  assert.deepEqual(at(text), [`error case-choices ${says(REST)}`]);
  assert.equal(hintFor({ message: says(REST) }).id, 'case-choices');
  assert.deepEqual(at(text.replace('case s is', 'case s is   -- silinx: ignore case-choices')), ["warning case-default Case statement without 'when others' choice"]);
  const front = t => flowFrontEnd(source(t), 't');
  assert.deepEqual(front(text).errors, [`t.vhd:${LINE} ${says(REST)}`]);
  const ok = front(design('s', when('"00"', '"01"', '"10"', 'others')));
  assert.deepEqual([ok.errors, ok.warnings], [[], []]);
});

test('#11789 a complete case of a type of its own values is not warned of, as without others or as a latch', () => {
  const checked = (decl, given, on, choices) => hdlCheck({ path: 't.vhd', sources: [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b : in std_logic; s : in std_logic_vector(1 downto 0); y : out std_logic); end;
architecture r of t is ${decl}
begin ${given}
process (all) begin case ${on} is ${choices.map((c, i) => `when ${c} => y <= ${['a', 'b', "'0'", "'1'"][i]};`).join(' ')} end case; end process; end;
` }] }).diags.map(d => `${d.severity} ${d.check} ${d.message}`);
  const int = ['signal n : integer range 0 to 2;', 'n <= 0 when s = "00" else 2;'], bits = ['signal u, v : bit_vector(1 downto 0);', 'u <= to_bitvector(s); v <= not u;'];
  const one = ['signal u : bit_vector(1 downto 0);', 'u <= to_bitvector(s);'], four = ['"00"', '"01"', '"10"', '"11"'];
  for (const [with_, on, choices] of [[int, 'n', ['0', '1', '2']], [int, 'n', ['0 to 1', '2']], [one, 'u', four], [bits, 'u and v', four], [bits, 'v(0)', ["'0'", "'1'"]]]) {
    assert.deepEqual(checked(...with_, on, choices), [], `${on}: ${choices}`);
  }
  assert.match(checked(...int, 'n', ['0', '2']).join(), /^error case-choices The case does not cover 1:/);
});
