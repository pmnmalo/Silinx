// The messages on the types of VHDL's expressions (#9697): each rule's and each way to correct it, made by the pass
// (core/vhdl-types*.js) on wrong code, has its Portuguese (web/js/i18n-vhdl-types.js), with no English left, the design's
// names as they are; its help (core/hints.js); another message is left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkVhdlTypes, TYPE_RULES } from '../core/vhdl-types.js';
import { hintFor } from '../core/hints.js';
import { hdlText } from '../web/js/i18n-hdl.js';
import { vhdlTypeText } from '../web/js/i18n-vhdl-types.js';

const design = (body, uses = 'use ieee.std_logic_1164.all; use ieee.numeric_std.all;') => `package late is constant k : integer; end late;
package body late is constant k : integer := 1; end late;
library ieee; ${uses}
entity sub is generic (g : integer := 1); port (d : in std_logic_vector(3 downto 0)); end sub;
architecture r of sub is begin end r;
library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is generic (num : integer := 1); port (a, b, c : in std_logic; v : in std_logic_vector(3 downto 0); u : in unsigned(3 downto 0); y : out std_logic; q : out std_logic_vector(3 downto 0)); end t;
architecture rtl of t is
  type st is (idle, run); signal s : st; signal k : boolean; signal n : integer range 0 to 15; signal m : unsigned(3 downto 0); signal txt : string(1 to 4);
  function f (x : integer) return std_logic is begin return 1; end f;
  function g2 (x, z : integer) return integer is begin return x; end g2;
begin
  ${body}
end rtl;
`;
const inProc = s => `process (a) begin ${s} end process;`;
// [the wrong code, its rule, its message in English, in Portuguese]
const CASES = [
  [inProc('if a then null; end if;'), 'condition', "A condition is a boolean, and a is a std_logic: write a = '1'. (VHDL-2008 accepts it)", "Uma condição é um boolean, e a é um std_logic: escreva a = '1'. (o VHDL-2008 aceita-o)"],
  [inProc('if v then null; end if;'), 'condition', 'A condition is a boolean, and v is a std_logic_vector: compare it, as in v = "…".', 'Uma condição é um boolean, e v é um std_logic_vector: compare-o, como em v = "…".'],
  [inProc("if '1' then null; end if;"), 'condition', "A condition is a boolean, and '1' is a character literal: compare a signal with it.", "Uma condição é um boolean, e '1' é um literal de carácter: compare um sinal com ele."],
  [inProc('if s then null; end if;'), 'condition', 'A condition is a boolean, and s is a st: compare it with a value.', 'Uma condição é um boolean, e s é um st: compare-o com um valor.'],
  ['q <= v + 1;', 'operator', "No '+' takes a std_logic_vector and an integer: convert it, as in std_logic_vector(unsigned(v) + 1).", "Nenhum '+' aceita um std_logic_vector e um integer: converta, como em std_logic_vector(unsigned(v) + 1)."],
  ["y <= '1' when a = 1 else '0';", 'operator', "No '=' takes a std_logic and an integer: a std_logic is '0' or '1', with the quotes.", "Nenhum '=' aceita um std_logic e um integer: um std_logic é '0' ou '1', com as plicas."],
  ["y <= '1' when k = '1' else '0';", 'operator', "No '=' takes a boolean and a character literal: a boolean is a condition by itself: k, or not k.", "Nenhum '=' aceita um boolean e um literal de carácter: um boolean já é uma condição: k, ou not k."],
  ["y <= '1' when a = true else '0';", 'operator', "No '=' takes a std_logic and a boolean: compare the std_logic with '1' or '0'.", "Nenhum '=' aceita um std_logic e um boolean: compare o std_logic com '1' ou '0'."],
  ["y <= '1' when a = '1' and b else '0';", 'operator', "No 'and' takes a boolean and a std_logic: compare the std_logic, as in a = '1'.", "Nenhum 'and' aceita um boolean e um std_logic: compare o std_logic, como em a = '1'."],
  ["y <= '1' when k and v else '0';", 'operator', 'No \'and\' takes a boolean and a std_logic_vector: compare the vector, as in v = "0000".', 'Nenhum \'and\' aceita um boolean e um std_logic_vector: compare o vetor, como em v = "0000".'],
  ['q <= v and u;', 'operator', "No 'and' takes a std_logic_vector and an unsigned: convert one to the other's type, as in std_logic_vector(u).", "Nenhum 'and' aceita um std_logic_vector e um unsigned: converta um para o tipo do outro, como em std_logic_vector(u)."],
  ['n <= n and 1;', 'operator', "No 'and' takes an integer and an integer: it is for std_logic, vectors and booleans; a number is compared first, as in n = 1.", "Nenhum 'and' aceita um integer e um integer: é para std_logic, vetores e booleans; um número compara-se primeiro, como em n = 1."],
  [inProc('report "n " & n;'), 'operator', "No '&' takes a string literal and an integer: a number goes in a text as integer'image(n), in a vector as to_unsigned(n, 8).", "Nenhum '&' aceita um literal de texto e um integer: um número entra num texto como integer'image(n), num vetor como to_unsigned(n, 8)."],
  ['n <= abs s;', 'operator', "No 'abs' takes a st: convert it to a type that has it.", "Nenhum 'abs' aceita um st: converta para um tipo que o tenha."],
  ["y <= '1' when s = n else '0';", 'operator', "No '=' takes a st and an integer: convert one of them to the type of the other.", "Nenhum '=' aceita um st e um integer: converta um deles para o tipo do outro."],
  ['y <= a and b or c;', 'mixed-logic', "'and' and 'or' have the same precedence in VHDL: put brackets, as in (a and b) or c.", "'and' e 'or' têm a mesma precedência em VHDL: use parênteses, como em (a and b) or c."],
  ['y <= a nand b nand c;', 'mixed-logic', "'nand' does not chain in VHDL: put brackets, as in (a nand b) nand c.", "'nand' não se encadeia em VHDL: use parênteses, como em (a nand b) nand c."],
  ['n <= to_integer(v);', 'argument', 'to_integer takes an unsigned or signed here, and v is a std_logic_vector: write unsigned(v).', 'to_integer aceita aqui um unsigned ou signed, e v é um std_logic_vector: escreva unsigned(v).'],
  ['n <= g2(1);', 'argument-count', 'No g2 takes one argument: see their number and their names in its declaration.', 'Nenhum g2 aceita um só argumento: veja o seu número e os seus nomes na declaração.'],
  ['n <= g2(1, 2, 3);', 'argument-count', 'No g2 takes these 3 arguments: see their number and their names in its declaration.', 'Nenhum g2 aceita estes 3 argumentos: veja o seu número e os seus nomes na declaração.'],
  ['q <= std_logic_vector(n);', 'conversion', 'std_logic_vector(…) does not convert an integer: write std_logic_vector(to_unsigned(n, 8)), with the width wanted.', 'std_logic_vector(…) não converte um integer: escreva std_logic_vector(to_unsigned(n, 8)), com a largura pretendida.'],
  ['m <= unsigned("0101");', 'conversion-literal', "unsigned(…) does not convert a string literal: write unsigned'(…), with an apostrophe.", "unsigned(…) não converte um literal de texto: escreva unsigned'(…), com um apóstrofo."],
  ["m <= unsigned(('0', '1', '0', '1'));", 'conversion-aggregate', "unsigned(…) does not convert an aggregate: write unsigned'(…), with an apostrophe.", "unsigned(…) não converte um agregado: escreva unsigned'(…), com um apóstrofo."],
  ["m <= unsigned'(v);", 'qualified', "unsigned'(…) takes an unsigned, and v is a std_logic_vector: write unsigned(v).", "unsigned'(…) aceita um unsigned, e v é um std_logic_vector: escreva unsigned(v)."],
  ['i : entity work.sub port map (d => u);', 'port', 'Port d of sub is a std_logic_vector, and u is an unsigned: write std_logic_vector(u).', 'O porto d de sub é um std_logic_vector, e u é um unsigned: escreva std_logic_vector(u).'],
  ["i : entity work.sub generic map (g => '1') port map (d => v);", 'generic', "Generic g of sub is an integer, and '1' is a character literal: convert it.", "O genérico g de sub é um integer, e '1' é um literal de carácter: converta-o."],
  [inProc('case a is when 1 => null; when others => null; end case;'), 'choice', "The case is on a std_logic, and 1 is an integer: write '0' or '1', with the quotes.", "O case é sobre um std_logic, e 1 é um integer: escreva '0' ou '1', com as plicas."],
  ['y <= a(0);', 'indexed', 'Only an array takes an index, and a is a std_logic: leave the index out.', 'Só um array aceita um índice, e a é um std_logic: tire o índice.'],
  ["y <= '1' when n(0) = '1' else '0';", 'indexed', 'Only an array takes an index, and n is an integer: convert it to a vector first, as in to_unsigned(n, 8).', 'Só um array aceita um índice, e n é um integer: converta-o primeiro para um vetor, como em to_unsigned(n, 8).'],
  ['y <= v(u);', 'index', 'An index here is an integer, and u is an unsigned: write to_integer(u).', 'Um índice aqui é um integer, e u é um unsigned: escreva to_integer(u).'],
  [inProc('for i in v to v loop null; end loop;'), 'range', 'A range goes over whole numbers or the values of an enumeration, not a std_logic_vector.', 'Um intervalo percorre números inteiros ou os valores de uma enumeração, não um std_logic_vector.'],
  [inProc("for i in 0 to '1' loop null; end loop;"), 'range', "A range's two bounds are of one type, and these are an integer and a character.", 'Os dois limites de um intervalo são do mesmo tipo, e estes são um integer e um character.'],
  ['q <= (others => 0);', 'element', "An element of std_logic_vector is a std_logic, and 0 is an integer: write '0' or '1', with the quotes.", "Um elemento de std_logic_vector é um std_logic, e 0 é um integer: escreva '0' ou '1', com as plicas."],
  ['y <= v;', 'value', 'y is a std_logic, and v is a std_logic_vector: take one of its bits, as in v(0).', 'y é um std_logic, e v é um std_logic_vector: tire um dos seus bits, como em v(0).'],
  ['y <= k;', 'value', "y is a std_logic, and k is a boolean: write '1' when k else '0'.", "y é um std_logic, e k é um boolean: escreva '1' when k else '0'."],
  ['y <= "1";', 'value', "y is a std_logic, and \"1\" is a string literal: write '0' or '1', with single quotes.", "y é um std_logic, e \"1\" é um literal de texto: escreva '0' ou '1', com plicas."],
  ["q <= '0';", 'value', 'q is a std_logic_vector, and \'0\' is a character literal: a vector is written with double quotes, "0".', 'q é um std_logic_vector, e \'0\' é um literal de carácter: um vetor escreve-se com aspas, "0".'],
  ["y <= 'q';", 'value', "y is a std_logic, and 'q' is a character literal: its characters are '0', '1', 'Z', 'X', 'U', 'W', 'L', 'H' and '-'.", "y é um std_logic, e 'q' é um literal de carácter: os seus caracteres são '0', '1', 'Z', 'X', 'U', 'W', 'L', 'H' e '-'."],
  [inProc('case s is when idle => null; end case;'), 'choice-missing', 'The case does not cover run: add a choice for each value, or when others.', 'O case não cobre run: acrescente uma escolha para cada valor, ou when others.'],
  [inProc("case a is when '0' | '1' => null; end case;"), 'choice-missing', "The case does not cover the values of std_logic other than '0' and '1': add a choice for each value, or when others.", "O case não cobre os valores de std_logic que não são '0' nem '1': acrescente uma escolha para cada valor, ou when others."],
  [inProc('case v is when std_logic_vector(u) => null; when others => null; end case;'), 'choice-static', 'A choice is a constant value, and u is a signal: compare it with an if, as in if v = std_logic_vector(u) then.', 'Uma escolha é um valor constante, e u é um sinal: compare com um if, como em if v = std_logic_vector(u) then.'],
  ['process (a) variable x : integer; begin case n is when x => null; when others => null; end case; end process;', 'choice-static', 'A choice is a constant value, and x is a variable: compare it with an if, as in if n = x then.', 'Uma escolha é um valor constante, e x é uma variável: compare com um if, como em if n = x then.'],
  [inProc('for i in 0 to 1 loop case n is when i => null; when others => null; end case; end loop;'), 'choice-static', "A choice is a constant value, and i is a loop's parameter: compare it with an if, as in if n = i then.", 'Uma escolha é um valor constante, e i é o parâmetro de um ciclo: compare com um if, como em if n = i then.'],
  ['with n select y <= a when num, b when others;', 'choice-select', "ISE's XST loses the assignment of a with … select when a choice is neither a literal nor a constant with a literal, as num: write one of the two.", 'O XST do ISE perde a atribuição de um with … select quando uma escolha não é um literal nem uma constante com um literal, como num: escreva um dos dois.'],
  [inProc('case n is when work.late.k => null; when others => null; end case;'), 'choice-deferred', "ISE's XST stops at a choice with a constant whose value is in the package's body, work.late.k: write a literal, or give the constant its literal in the package.", 'O XST do ISE para numa escolha com uma constante cujo valor está no corpo do package, work.late.k: escreva um literal, ou dê à constante o seu literal no package.'],
  ["q <= (4 => a, others => '0');", 'choice-range', 'Choice 4 is not in the range 3 downto 0 of q: an aggregate with others takes the indexes of its target.', 'A escolha 4 não está na gama 3 downto 0 de q: um agregado com others usa os índices do seu destino.'],
  ['b1 : block function h (x : bit) return integer is begin return 1; end; function h (x : std_logic) return integer is begin return 2; end; begin n <= h(a); end block;', 'other-overload', 'This is a call of h(std_logic) return integer, declared at line 13, and Silinx would call h(bit) return integer, declared at line 13: give one of them another name.', 'Isto é uma chamada de h(std_logic) return integer, declarada na linha 13, e o Silinx chamaria h(bit) return integer, declarada na linha 13: dê outro nome a uma delas.'],
  ['b0 : block function "+" (l, r : integer) return integer is begin return l; end; begin n <= n + 1; end block;', 'declared-operator', "The design's operator \"+\", declared at line 13, is not called: Silinx would use VHDL's own. Declare it as a function with a name, and call that.", 'O operador "+" do projeto, declarado na linha 13, não é chamado: o Silinx usaria o do VHDL. Declare-o como uma função com nome, e chame-a.'],
];

test('each message, exactly, and its Portuguese, exactly', () => {
  for (const [body, rule, en, pt] of CASES) {
    const at = design(body).split('\n').findIndex(l => l.includes(body)) + 1;
    const found = checkVhdlTypes([{ path: 't.vhd', text: design(body) }]).findings.filter(f => f.line === at);
    assert.deepEqual(found.map(f => [f.rule, f.message]), [[rule, en]], body);
    assert.equal(vhdlTypeText(en), pt);
    assert.equal(hdlText(en), pt, 'the interface\'s dictionary has it');
  }
  // (every rule is here)
  assert.deepEqual([...new Set(CASES.map(c => c[1]))].sort(), [...TYPE_RULES].sort());
});

test('every way to correct written in the code has its Portuguese; what is not a type message is left alone', () => {
  // (the code's own texts, their ${…} filled: a new one with no Portuguese fails)
  const code = fs.readFileSync(new URL('../core/vhdl-types-messages.js', import.meta.url), 'utf8');
  const part = code.slice(code.indexOf('function operatorHint'), code.indexOf('/** The message of a finding')).replace(/^\s*(\/\/|\/\*).*$/gm, '');
  const fill = s => { let t = s; while (/\$\{[^{}]*\}/.test(t)) t = t.replace(/\$\{[^{}]*\}/g, 'x'); return t; };
  const texts = [...part.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/gs)].map(m => fill(m[2]).replaceAll("\\'", "'"))
    .filter(s => /^(write|convert|compare|take|add|an? |its|it is|both) ?/.test(s) && s.length > 9 && s !== 'compare the x');   // (its two texts in CASES)
  assert.ok(texts.length > 25, `${texts.length} texts read`);
  for (const t of texts) {
    const en = `y is a std_logic, and v is a std_logic_vector: ${t}.`, pt = vhdlTypeText(en);
    assert.ok(pt, `no Portuguese: ${t}`);
    assert.doesNotMatch(pt.replace(/'[^' ]*'/g, ''), /\b(write|convert|the|with|its|is|take)\b|\$\d|undefined/, `${t}\n${pt}`);
  }
  for (const other of ["Object <q> of mode OUT can not be read.", 'x is not declared.', 'y is a std_logic, and v is odd.']) assert.equal(vhdlTypeText(other), null);
});

test('each message has its help, found by its text too', () => {
  for (const [, rule, en] of CASES) {
    const id = { 'mixed-logic': 'operator-brackets', 'choice-static': 'static-choice', 'choice-missing': 'case-choices', 'choice-range': 'aggregate-range', 'choice-select': 'literal-choice', 'choice-deferred': 'literal-choice' }[rule] || 'expression-type', h = hintFor({ check: id, message: en });
    assert.equal(h.id, id);
    if (['mixed-logic', 'condition', 'operator', 'choice-static', 'choice-missing', 'choice-range', 'choice-select', 'choice-deferred'].includes(rule)) assert.equal(hintFor({ message: en })?.id, id);
  }
});
